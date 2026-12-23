#!/usr/bin/env node
// Maintainer script: record docs/demo.gif, a phone using the Brazil example.
//   PLACEPAGE_PLAYWRIGHT=<path to playwright> node scripts/demo-gif.mjs
// Needs Playwright (Chrome or Edge) and ffmpeg. Builds the example first.
import { createServer } from "node:http"
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises"
import { join, extname, resolve, dirname } from "node:path"
import { tmpdir } from "node:os"
import { execFileSync } from "node:child_process"
import { fileURLToPath, pathToFileURL } from "node:url"
import { build } from "./build.mjs"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const dir = join(ROOT, "examples", "padaria-pinheiros")
await build(dir)
const dist = join(dir, "dist")
const { chromium } = await import(process.env.PLACEPAGE_PLAYWRIGHT ? pathToFileURL(process.env.PLACEPAGE_PLAYWRIGHT).href : "playwright")

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png" }
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname)
  if (p.endsWith("/")) p += "index.html"
  let body
  try { body = await readFile(join(dist, p)) } catch { res.writeHead(404); return res.end() }
  res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" })
  res.end(body)
}).listen(0, "127.0.0.1")
await new Promise((r) => server.once("listening", r))
const base = `http://127.0.0.1:${server.address().port}/`

const W = 390, H = 780
const videos = await mkdtemp(join(tmpdir(), "placepage-gif-"))
let browser
for (const channel of [undefined, "chrome", "msedge"]) { try { browser = await chromium.launch(channel ? { channel } : {}); break } catch { /* next */ } }
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })
// A dot where the finger lands, so the GIF shows what was tapped.
await context.addInitScript(() => {
  addEventListener("pointerdown", (e) => {
    const d = document.createElement("div")
    d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgb(0 0 0 / .28);z-index:99;pointer-events:none;transition:transform .45s,opacity .45s`
    document.documentElement.append(d)
    requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transform = "scale(1.6)"; d.style.opacity = "0" }))
    setTimeout(() => d.remove(), 600)
  }, true)
  document.documentElement.style.scrollBehavior = "smooth"
})
const page = await context.newPage()
// Chrome's own screencast: a JPEG per painted frame with its time; ffmpeg turns them into the GIF.
const cdp = await context.newCDPSession(page)
const frames = []
cdp.on("Page.screencastFrame", async (f) => {
  frames.push({ data: f.data, t: f.metadata.timestamp })
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})
})
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: W * 2, maxHeight: H * 2, everyNthFrame: 1 })
// Saturday 10:00 in São Paulo, so the bakery shows as open.
await page.clock.setFixedTime(new Date("2027-01-09T13:00:00Z"))
const wait = (ms) => page.waitForTimeout(ms)
const glide = (y, ms = 900) => page.evaluate(([y, ms]) => new Promise((done) => {
  const from = scrollY, t0 = performance.now()
  const ease = (t) => 1 - Math.pow(1 - t, 3)
  const step = (now) => { const t = Math.min(1, (now - t0) / ms); scrollTo(0, from + (y - from) * ease(t)); t < 1 ? requestAnimationFrame(step) : done() }
  requestAnimationFrame(step)
}), [y, ms])
const tap = async (selector) => { await page.locator(selector).first().scrollIntoViewIfNeeded(); await wait(250); await page.locator(selector).first().click(); }

// 1. The home page: the signboard, open now, the price list.
await page.goto(base, { waitUntil: "load" })
await wait(1800)
await glide(await page.evaluate(() => document.querySelector(".offer").offsetTop - 20))
await wait(1300)
// 2. The full menu, then jump to drinks.
await tap(".offer .more a")
await page.waitForLoadState("load")
await wait(1200)
await tap(".menu-jump li:last-child a")
await wait(1500)
// 3. The same menu opened from the QR card on table "Varanda 2": the order says which table.
await page.goto(base + "menu/?t=Varanda%202", { waitUntil: "load" })
await wait(1400)
const message = await page.evaluate(() => {
  // Stay on the page: the GIF shows the message instead of leaving for WhatsApp.
  addEventListener("click", (e) => { if (e.target.closest('a[href^="https://wa.me/"]')) e.preventDefault() }, true)
  return decodeURIComponent(document.querySelector(".board .btn-wa").href.split("text=")[1])
})
await tap(".board .btn-wa")
await page.evaluate((text) => {
  const card = document.createElement("div")
  card.style.cssText = "position:fixed;left:16px;right:16px;bottom:96px;z-index:98;background:#1d1a15;color:#fbf7ef;border-radius:14px;padding:16px 18px;font:600 17px/1.4 system-ui,sans-serif;box-shadow:0 20px 40px -12px rgb(0 0 0 / .5)"
  card.innerHTML = '<div style="font-size:13px;opacity:.7;margin-bottom:6px">WhatsApp opens with</div>'
  card.append(text)
  document.body.append(card)
}, message)
await wait(2600)

await cdp.send("Page.stopScreencast")
await context.close()
await browser.close()
server.close()

// Each frame lasts until the next one; the last one holds a moment.
let list = ""
for (const [i, f] of frames.entries()) {
  await writeFile(join(videos, `${i}.jpg`), Buffer.from(f.data, "base64"))
  const next = frames[i + 1]?.t ?? f.t + 0.5
  list += `file '${i}.jpg'\nduration ${Math.max(0.01, next - f.t).toFixed(3)}\n`
}
list += `file '${frames.length - 1}.jpg'\n`
await writeFile(join(videos, "frames.txt"), list)
const gif = join(ROOT, "docs", "demo.gif")
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(videos, "frames.txt"), "-vf",
  "fps=12,scale=300:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", gif])
await rm(videos, { recursive: true, force: true })
console.log(`Wrote ${gif}`)
process.exit(0) // a kept-alive connection can hold the server open
