#!/usr/bin/env node
/**
 * Check a built site before it goes live:
 *
 *   node scripts/check.mjs my-shop              site.json + dist/, and a real browser if one is available
 *   node scripts/check.mjs my-shop --no-browser  skip the browser part
 *   node scripts/check.mjs my-shop --json        machine-readable findings
 *
 * Three layers:
 *   1. the words in site.json (scripts/copy.mjs)
 *   2. the built HTML, read as text: head tags, images, links, page weight
 *   3. the pages in a headless browser at 320, 390, 768, 1024, 1440 and 1920 px: sideways scroll, tap targets,
 *      text contrast, broken files, fonts, layout shift; full-page screenshots land in my-shop/check/
 *
 * The browser layer uses Playwright when it can be imported (npm i -D playwright, or set
 * PLACEPAGE_PLAYWRIGHT to its index.mjs) and any installed Chromium, Chrome or Edge.
 * Exit code 1 when anything fails.
 */
import { readFile, stat, mkdir } from "node:fs/promises"
import { existsSync } from "node:fs"
import { createServer } from "node:http"
import { join, resolve, extname, dirname, normalize } from "node:path"
import { pathToFileURL } from "node:url"
import { validate, noticesOf, pagesOf, tableNames, placeLabel } from "./build.mjs"
import { lintCopy, unread } from "./copy.mjs"
import { langFor, fill } from "./i18n.mjs"

const KB = 1024
const BUDGET = { page: 1200 * KB, pageFail: 3000 * KB, photo: 400 * KB }
const WIDTHS = [320, 390, 768, 1024, 1440, 1920]

const size = async (p) => (existsSync(p) ? (await stat(p)).size : 0)

/** Layer 2: the built HTML as text. */
export async function checkHtml(site, dist) {
  const found = []
  const add = (level, where, rule, message) => found.push({ level, field: where, rule, message })
  const css = existsSync(join(dist, "style.css")) ? await readFile(join(dist, "style.css"), "utf8") : ""
  // The offline copy: every file it keeps must exist, or the phone never installs it.
  if (!existsSync(join(dist, "sw.js"))) add("fail", "sw.js", "offline", "No sw.js: build again, so the site opens with no signal after one visit.")
  else {
    const listed = JSON.parse((await readFile(join(dist, "sw.js"), "utf8")).match(/const FILES = (\[.*\])/)?.[1] ?? "[]")
    for (const f of listed) if (!existsSync(join(dist, f, f.endsWith("/") ? "index.html" : ""))) add("fail", "sw.js", "offline", `sw.js keeps ${f}, which is not in dist/: build again.`)
  }

  for (const [lang, rel, kind] of pagesOf(site)) {
    const file = join(dist, rel, "index.html")
    const where = `${rel || "/"}index.html`
    if (!existsSync(file)) { add("fail", where, "missing-page", `No page for ${lang}; run the build.`); continue }
    const html = await readFile(file, "utf8")
    const head = html.slice(0, html.indexOf("</head>"))

    const htmlLang = langFor(site, lang).htmlLang
    if (!html.includes(`<html lang="${htmlLang}"`)) add("fail", where, "lang", `<html lang> should be "${htmlLang}".`)
    if (!/<meta name="viewport"[^>]*width=device-width/.test(head)) add("fail", where, "viewport", "Missing the mobile viewport tag.")
    const title = head.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""
    if (!title) add("fail", where, "title", "Missing <title>.")
    else if ([...title].length > 70) add("warn", where, "title-length", `The title is ${[...title].length} characters; Google cuts it near 60. Shorten the tagline.`)
    const desc = head.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ""
    if (!desc) add("fail", where, "description", "Missing meta description.")
    else if ([...desc].length > 165) add("warn", where, "description-length", "The search description is over 160 characters; set a shorter `description` in site.json.")
    const ogImage = head.match(/<meta property="og:image" content="([^"]*)"/)?.[1]
    if (!ogImage) add("warn", where, "share-image", site.domain ? "No share picture: build with Playwright installed (npm i -D playwright), so links shared on WhatsApp show the shop's card." : "Set `domain` in site.json: without it, links shared on WhatsApp show no picture and Google gets no canonical address.")
    else if (site.domain && ogImage.startsWith(site.domain)) {
      const img = join(dist, decodeURIComponent(ogImage.slice(site.domain.length)))
      if (!existsSync(img)) add("fail", where, "share-image", `The share picture ${ogImage} is not in dist/.`)
      else if ((await stat(img)).size > 300_000) add("warn", where, "share-image-size", "The share picture is over 300 KB; WhatsApp may show no preview.")
    }
    const h1s = html.match(/<h1[\s>]/g)?.length ?? 0
    if (h1s !== 1) add("fail", where, "h1", `The page has ${h1s} <h1>; it needs exactly one: the shop's name, or the menu's title on the menu page.`)

    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try { JSON.parse(m[1]) } catch { add("fail", where, "json-ld", "The structured data for Google is not valid JSON.") }
    }

    const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ")
    const leak = visible.match(/\b(?:undefined|null|NaN)\b|\[object Object\]|\{\w+\}/)
    if (leak) add("fail", where, "template-leak", `"${leak[0]}" is showing on the page: a field in site.json is missing or misspelt.`)

    let weight = Buffer.byteLength(html)
    for (const m of html.matchAll(/<img\b[^>]*>/g)) {
      const tag = m[0]
      const src = tag.match(/src="([^"]+)"/)?.[1]
      if (!/\balt="[^"]+"/.test(tag)) add("fail", where, "img-alt", `${src}: no alt text.`)
      if (!/\bwidth="\d+"/.test(tag) || !/\bheight="\d+"/.test(tag)) add("warn", where, "img-size", `${src}: no width and height, so the page jumps while it loads.`)
      if (!src || /^https?:/.test(src)) continue
      const p = normalize(join(dist, rel, src))
      if (!existsSync(p)) { add("fail", where, "broken-file", `${src} is missing from dist.`); continue }
      const s = await size(p)
      weight += s
      if (s > BUDGET.photo) add("warn", where, "photo-weight", `${src} is ${Math.round(s / KB)} KB; keep photos under ${BUDGET.photo / KB} KB (install sharp, or compress them).`)
    }
    for (const m of html.matchAll(/<(?:link|script)\b[^>]*(?:href|src)="([^"]+)"/g)) {
      const src = m[1]
      if (/^(?:https?:|data:|#)/.test(src) || !/\.(?:css|js)$/.test(src)) continue
      const p = normalize(join(dist, rel, src))
      if (!existsSync(p)) add("fail", where, "broken-file", `${src} is missing from dist.`)
      else weight += await size(p)
    }
    // Fonts the page can use: Latin plus its own script.
    const scripts = new Set(["latin", langFor(site, lang).script])
    for (const m of css.matchAll(/url\((fonts\/[^)]+)\)/g)) if ([...scripts].some((s) => m[1].includes(`-${s}-`))) weight += await size(join(dist, m[1]))

    for (const m of html.matchAll(/href="([^"]+)"/g)) {
      const href = m[1].replace(/&amp;/g, "&")
      if (href.startsWith("http:")) add("fail", where, "insecure-link", `${href} uses http; use https.`)
      if (href.startsWith("https://wa.me/") && !/^https:\/\/wa\.me\/\d{10,15}(?:\?|$)/.test(href)) add("fail", where, "whatsapp-link", `${href} is not a valid WhatsApp link (country code + number, digits only).`)
      if (href.startsWith("tel:") && !/^tel:\+\d{8,15}$/.test(href)) add("fail", where, "tel-link", `${href} is not a valid phone link.`)
      if (!/^(?:[a-z]+:|#|\/\/)/i.test(href)) {
        const target = normalize(join(dist, rel, href.split("#")[0]))
        if (!existsSync(target) && !existsSync(join(target, "index.html"))) add("fail", where, "broken-link", `${href} points to nothing in dist.`)
      }
    }

    const kb = Math.round(weight / KB)
    if (weight > BUDGET.pageFail) add("fail", where, "page-weight", `The page loads ${kb} KB before the map; on 4G that is several seconds. Shrink the photos.`)
    else if (weight > BUDGET.page) add("warn", where, "page-weight", `The page loads ${kb} KB before the map; aim for under ${BUDGET.page / KB} KB.`)
  }
  return found
}

/** Serve a folder on 127.0.0.1 for the browser checks. */
function serve(root) {
  const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain" }
  const server = createServer(async (req, res) => {
    let p = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)))
    if (!p.startsWith(normalize(root))) { res.writeHead(403).end(); return }
    if (existsSync(p) && (await stat(p)).isDirectory()) p = join(p, "index.html")
    if (!existsSync(p)) { res.writeHead(404).end(); return }
    res.writeHead(200, { "content-type": types[extname(p)] ?? "application/octet-stream" }).end(await readFile(p))
  })
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)))
}

async function loadPlaywright() {
  const tries = [process.env.PLACEPAGE_PLAYWRIGHT && pathToFileURL(process.env.PLACEPAGE_PLAYWRIGHT).href, "playwright", "playwright-core"].filter(Boolean)
  for (const t of tries) { try { return await import(t) } catch {} }
  return null
}

async function launch(pw) {
  for (const opts of [{}, { channel: "chrome" }, { channel: "msedge" }]) {
    try { return await pw.chromium.launch(opts) } catch {}
  }
  return null
}

// Runs inside the page: everything a phone visitor would trip over.
function inspect() {
  const vw = document.documentElement.clientWidth
  const out = { overflow: [], taps: [], contrast: [], fontErrors: 0, fontUnused: [], statusEmpty: false, h1Below: false }
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect()
    if (r.width && r.right > vw + 1 && getComputedStyle(el).position !== "fixed" && !el.closest("iframe")) out.overflow.push(el.tagName.toLowerCase() + (el.className ? "." + String(el.className).split(" ")[0] : ""))
  }
  out.overflow = [...new Set(out.overflow)].slice(0, 4)
  if (document.documentElement.scrollWidth <= vw + 1) out.overflow = []

  for (const el of document.querySelectorAll("a[href], button, summary, [role=button]")) {
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!r.width || cs.visibility === "hidden" || r.right < 0 || r.bottom < 0) continue
    // A link inside a sentence is fine at text size; WCAG exempts inline links.
    if (cs.display === "inline" && el.parentElement && el.parentElement.textContent.trim().length > el.textContent.trim().length + 3) continue
    if (r.height < 44 || r.width < 44) out.taps.push(`${(el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30)} (${Math.round(r.width)}x${Math.round(r.height)})`)
  }

  const cv = document.createElement("canvas"); cv.width = cv.height = 1
  const ctx = cv.getContext("2d", { willReadFrequently: true })
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = "#000"; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]))
  for (const el of document.body.querySelectorAll("*")) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!r.width || cs.visibility === "hidden" || +cs.opacity === 0 || el.closest("[aria-hidden=true]")) continue
    let bg = null, node = el, layers = []
    while (node && node.nodeType === 1) {
      const s = getComputedStyle(node)
      if (s.backgroundImage !== "none" && !layers.length) { bg = "image"; break }
      const c = rgba(s.backgroundColor)
      if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break }
      node = node.parentElement
    }
    if (bg === "image") continue
    let base = [255, 255, 255]
    for (const l of layers.reverse()) base = over(l, base)
    const fg = over(rgba(cs.color), base)
    const [a, b] = [lum(fg), lum(base)].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const px = parseFloat(cs.fontSize)
    const large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700)
    if (ratio < (large ? 3 : 4.5)) out.contrast.push(`"${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}:1`)
  }
  out.contrast = [...new Set(out.contrast)].slice(0, 5)
  out.fontErrors = [...document.fonts].filter((f) => f.status === "error").length
  // A font can be sent and still never be used: every family the page's text asks for needs a loaded face.
  const plain = (s) => s.replace(/["']/g, "").trim()
  const loaded = new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => plain(f.family)))
  out.fontUnused = [...new Set([document.body, document.querySelector("h1")].filter(Boolean).map((el) => plain(getComputedStyle(el).fontFamily.split(",")[0])))].filter((f) => !loaded.has(f))
  const st = document.querySelector("[data-status]")
  out.statusEmpty = !!st && !st.textContent.trim()
  const h1 = document.querySelector("h1")
  out.h1Below = !!h1 && h1.getBoundingClientRect().bottom > innerHeight
  return out
}

/** Layer 3: the pages in a real browser. Returns null when no browser is available. */
export async function checkBrowser(site, dir) {
  const pw = await loadPlaywright()
  if (!pw) return null
  const browser = await launch(pw)
  if (!browser) return null
  const server = await serve(join(dir, "dist"))
  const base = `http://127.0.0.1:${server.address().port}/`
  const shots = join(dir, "check")
  await mkdir(shots, { recursive: true })
  const found = []
  const add = (level, where, rule, message) => { if (!found.some((f) => f.field === where && f.rule === rule)) found.push({ level, field: where, rule, message }) }
  try {
    const runs = [...WIDTHS.map((w) => [w, "light"]), [390, "dark"], [1440, "dark"]]
    for (const [lang, rel, kind] of pagesOf(site)) {
      for (const [w, scheme] of runs) {
        const where = `${rel || "/"} @${w}${scheme === "dark" ? " dark" : ""}`
        const page = await browser.newPage({ viewport: { width: w, height: { 320: 640, 390: 844, 768: 1024, 1024: 768, 1440: 900, 1920: 1080 }[w] ?? 900 }, deviceScaleFactor: w < 500 ? 2 : 1, reducedMotion: "reduce", colorScheme: scheme })
        const errors = []
        page.on("pageerror", (e) => errors.push(e.message))
        page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
        page.on("response", (r) => { if (r.url().startsWith(base) && r.status() >= 400) errors.push(`${r.status()} ${r.url().slice(base.length)}`) })
        await page.addInitScript(() => {
          window.__cls = 0
          new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: "layout-shift", buffered: true })
        })
        await page.goto(base + rel, { waitUntil: "load" })
        await page.evaluate(() => document.fonts.ready)
        const first = await page.evaluate(inspect)
        for (let y = 0; y < 15000; y += 700) { await page.mouse.wheel(0, 700); await page.waitForTimeout(60) }
        await page.waitForTimeout(800)
        const r = await page.evaluate(inspect)
        const cls = await page.evaluate(() => window.__cls)

        if (r.overflow.length) add("fail", where, "sideways-scroll", `The page scrolls sideways; too wide: ${r.overflow.join(", ")}.`)
        if (r.taps.length) add("fail", where, "tap-size", `Too small to tap (44x44 px minimum): ${r.taps.slice(0, 5).join("; ")}.`)
        if (r.contrast.length) add("fail", where, "contrast", `Text too faint to read in sunlight: ${r.contrast.join("; ")}.`)
        if (r.fontErrors) add("fail", where, "font", `${r.fontErrors} font file(s) failed to load.`)
        if (r.fontUnused.length) add("fail", where, "font", `The page shows a system font instead of ${r.fontUnused.join(" and ")}.`)
        if (r.statusEmpty) add("fail", where, "status", "The open-now line is empty; app.js did not run.")
        if (first.h1Below && w >= 390) add("warn", where, "name-below-fold", "The shop's name is not fully on the first screen.")
        if (errors.length) add("fail", where, "errors", errors.slice(0, 3).join(" | "))
        if (cls > 0.1) add("warn", where, "layout-shift", `The page jumps while loading (shift ${cls.toFixed(2)}; keep it under 0.1).`)
        if (w !== 320) {
          await page.evaluate(() => scrollTo(0, 0))
          await page.screenshot({ path: join(shots, `${lang}${kind === "menu" ? "-menu" : ""}-${w}${scheme === "dark" ? "-dark" : ""}.png`), fullPage: true })
        }
        await page.close()
      }
    }
    // A table QR code: the page opened with ?t= must say the table on screen and in every WhatsApp message.
    const tables = tableNames(site)
    if (tables.length) {
      const [lang, rel] = pagesOf(site).find(([, , kind]) => kind === (site.menu ? "menu" : "home"))
      const label = placeLabel(site, langFor(site, lang), tables.at(-1))
      const where = `${rel || "/"}?t=${tables.at(-1)}`
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      await page.goto(base + rel + "?t=" + encodeURIComponent(tables.at(-1)), { waitUntil: "load" })
      const r = await page.evaluate(() => ({
        note: document.querySelector("[data-table]:not([hidden])")?.textContent ?? "",
        wa: [...document.querySelectorAll('a[href^="https://wa.me/"]')].map((a) => decodeURIComponent(a.href.split("text=")[1] ?? "")),
      }))
      if (!r.note.includes(label)) add("fail", where, "table-note", `Opened from the QR code for "${tables.at(-1)}", the page does not say "${label}".`)
      if (!r.wa.length || r.wa.some((m) => !m.includes(label))) add("fail", where, "table-order", `A WhatsApp button opened from that QR code does not mention "${label}", so the order would not say which table.`)
      await page.goto(base + "print/tables.html", { waitUntil: "load" })
      await page.screenshot({ path: join(shots, "print-tables.png"), fullPage: true })
      await page.close()
    }
    // Holidays and dated notices: set the clock to those days and read what the page says.
    const [lang0, rel0] = pagesOf(site)[0]
    const L0 = langFor(site, lang0)
    const at = async (iso) => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      await page.clock.install({ time: new Date(iso + "T10:00:00Z") })
      await page.goto(base + rel0, { waitUntil: "load" })
      const r = await page.evaluate(() => ({
        status: document.querySelector("[data-status]:not([hidden])")?.textContent ?? "",
        notices: [...document.querySelectorAll("[data-notice]:not([hidden])")].map((n) => n.dataset.until ?? ""),
        closures: document.querySelectorAll(".closures li").length,
      }))
      await page.close()
      return r
    }
    const fullDay = site.closures?.find((c) => !c.hours)
    if (fullDay && site.hours) {
      const c = fullDay
      const r = await at(c.from)
      if (!r.status.startsWith(L0.closedNow)) add("fail", `/ on ${c.from}`, "closure-status", `On ${c.from}, a closed day, the page says "${r.status}" instead of "${L0.closedNow}…".`)
      if (!r.closures) add("fail", `/ on ${c.from}`, "closure-list", "The closure is not listed under the opening hours on that day.")
    }
    for (const n of noticesOf(site).filter((n) => n.until)) {
      const after = new Date(Date.parse(n.until + "T00:00:00Z") + 2 * 864e5).toISOString().slice(0, 10)
      if ((await at(after)).notices.includes(n.until)) add("fail", `/ on ${after}`, "notice-expired", `The notice ending ${n.until} still shows after its end date.`)
      if (!(await at(n.from ?? n.until)).notices.includes(n.until)) add("fail", "/", "notice-hidden", `The notice ending ${n.until} does not show on a day inside its dates.`)
    }
    // A booking request: fill the form the way a customer would and read the WhatsApp message it opens.
    if (site.booking && site.whatsapp) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      let sent = null
      await page.route("https://wa.me/**", (route) => { sent = decodeURIComponent(route.request().url().split("text=")[1] ?? ""); route.abort() })
      await page.goto(base, { waitUntil: "load" })
      const empty = await page.evaluate(() => { const f = document.querySelector("[data-book]"); f.requestSubmit(); return !f.checkValidity() })
      if (!empty) add("fail", "/#book", "book-empty", "The booking form sends with nothing filled in.")
      const plus = (d) => { const t = new Date(Date.now() + d * 864e5); return t.toISOString().slice(0, 10) }
      for (const [sel, val] of [["#bk-in", plus(10)], ["#bk-date", plus(10)], ["#bk-time", "19:30"], ["#bk-name", "Test Customer"]]) {
        if (await page.$(sel)) await page.fill(sel, val)
      }
      if (await page.$("#bk-in")) await page.dispatchEvent("#bk-in", "change")
      await page.click(".book-send button")
      await page.waitForTimeout(500)
      if (!sent) add("fail", "/#book", "book-send", "Sending the booking form did not open WhatsApp.")
      else if (!sent.includes("Test Customer") || sent.split("\n").length < 3) add("fail", "/#book", "book-message", `The booking message is missing details: "${sent.slice(0, 120)}".`)
      await page.close()
    }
    // The print kit renders, for a look.
    if (existsSync(join(dir, "dist", "print", "kit.html"))) {
      const page = await browser.newPage({ viewport: { width: 900, height: 1200 } })
      await page.goto(base + "print/kit.html", { waitUntil: "load" })
      await page.screenshot({ path: join(shots, "print-kit.png"), fullPage: true })
      await page.close()
    }
  } finally {
    await browser.close()
    server.close()
  }
  return { found, shots }
}

export async function check(dir, { browser = true } = {}) {
  const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"))
  const found = [
    ...validate(site).map((m) => ({ level: "fail", field: "site.json", rule: "invalid", message: m })),
    ...lintCopy(site),
    ...unread(site),
  ]
  const dist = join(dir, "dist")
  if (!existsSync(dist)) found.push({ level: "fail", field: "dist", rule: "not-built", message: "No dist/ folder: run scripts/build.mjs first." })
  else {
    found.push(...(await checkHtml(site, dist)))
    if (browser) {
      const b = await checkBrowser(site, dir)
      if (b) return { found: [...found, ...b.found], shots: b.shots }
      return { found, browser: "unavailable" }
    }
  }
  return { found }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const dir = args.find((a) => !a.startsWith("--"))
  if (!dir) { console.error("usage: node scripts/check.mjs <business folder> [--no-browser] [--json]"); process.exit(2) }
  const result = await check(resolve(dir), { browser: !args.includes("--no-browser") })
  const fails = result.found.filter((f) => f.level === "fail")
  const warns = result.found.filter((f) => f.level === "warn")
  if (args.includes("--json")) console.log(JSON.stringify(result, null, 2))
  else {
    for (const f of [...fails, ...warns]) console.log(`${f.level.toUpperCase().padEnd(4)} ${f.field}  [${f.rule}]  ${f.message}`)
    if (result.browser === "unavailable") console.log("NOTE browser checks skipped: install Playwright (npm i -D playwright) to test phone layout, tap sizes and contrast.")
    if (result.shots) console.log(`Screenshots: ${result.shots}`)
    console.log(`CHECK: ${fails.length ? "FAIL" : "PASS"} (${fails.length} to fix, ${warns.length} to review)`)
  }
  process.exit(fails.length ? 1 : 0)
}
