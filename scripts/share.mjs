// The picture a link shows when it is shared on WhatsApp, Facebook or X: a 1200x630 card set like
// the shop's signboard (name, what it sells, where), with the shop's photo beside it when there is one.
// One card per language, drawn by a headless Chrome or Edge through Playwright when it is installed.

import { writeFile, mkdir, rm } from "node:fs/promises"
import { join, basename } from "node:path"
import { pathToFileURL } from "node:url"
import { langFor, t } from "./i18n.mjs"

export const CARD = { width: 1200, height: 630 }

const escHtml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])

/** The card as an HTML page, for a browser to photograph. `fonts` and `photo` are paths from the page. */
export function renderShareCard(site, lang, { pal, fonts = "fonts/", photo = null } = {}) {
  const L = langFor(site, lang)
  const where = [t(site.address.locality, lang), t(site.address.city, lang)].filter((x, i, a) => x && a.indexOf(x) === i).join(", ")
  const landmark = t(site.address.landmark, lang)
  return `<!doctype html>
<html lang="${L.htmlLang}"><head><meta charset="utf-8">
<style>
  @font-face { font-family: D; src: url(${fonts}${L.script === "kannada" ? "baloo-tamma2-kannada-800" : L.script === "devanagari" ? "baloo2-devanagari-800" : "baloo2-latin-800"}.woff2); font-weight: 800; }
  @font-face { font-family: D; src: url(${fonts}baloo2-latin-800.woff2); font-weight: 800; unicode-range: U+0000-00FF; }
  @font-face { font-family: T; src: url(${fonts}${L.script === "kannada" ? "noto-sans-kannada-var" : L.script === "devanagari" ? "hind-devanagari-600" : "hind-latin-600"}.woff2); font-weight: 600; }
  @font-face { font-family: T; src: url(${fonts}hind-latin-600.woff2); font-weight: 600; unicode-range: U+0000-00FF; }
  html, body { margin: 0; }
  body { width: ${CARD.width}px; height: ${CARD.height}px; background: ${pal.board}; color: ${pal.boardInk}; display: flex; gap: 0; overflow: hidden; }
  .board { flex: 1; margin: 34px; border: 3px solid color-mix(in srgb, ${pal.boardInk} 55%, transparent); padding: 46px 54px; display: flex; flex-direction: column; justify-content: center; gap: 22px; min-width: 0; box-sizing: border-box; }
  h1 { font: 800 112px/1.08 D, sans-serif; margin: 0; letter-spacing: -0.01em; text-wrap: balance; }
  p { margin: 0; font: 600 34px/1.4 T, sans-serif; text-wrap: balance; }
  .tag { opacity: .92; max-height: 2.8em; overflow: hidden; }
  .where { opacity: .8; font-size: 30px; display: flex; gap: 12px; align-items: center; }
  .where svg { width: 30px; height: 30px; flex: none; }
  .photo { width: 430px; flex: none; background: center / cover no-repeat url("${photo ?? ""}"); }
</style></head>
<body>
  <div class="board">
    <h1>${escHtml(t(site.name, lang))}</h1>
    ${site.tagline ? `<p class="tag">${escHtml(t(site.tagline, lang))}</p>` : ""}
    <p class="where"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>${escHtml(landmark ? `${landmark} · ${t(site.address.city, lang)}` : where)}</p>
  </div>
  ${photo ? `<div class="photo"></div>` : ""}
  <script>
    // Long names: shrink the lettering until name and tagline fit the board.
    const h = document.querySelector("h1"), b = document.querySelector(".board")
    document.fonts.ready.then(() => {
      let s = 112
      // At most two lines of name, nothing wider than the board, and the whole board inside the card.
      const lines = () => Math.round(h.offsetHeight / (s * 1.08))
      while (s > 56 && (lines() > 2 || h.scrollWidth > h.clientWidth + 2 || b.scrollHeight > b.clientHeight + 2)) h.style.fontSize = (s -= 4) + "px"
      document.body.dataset.ready = "1"
    })
  </script>
</body></html>`
}

/**
 * Draw every language's card into <out>/share/<lang>.jpg. Returns { lang: "share/<lang>.jpg" },
 * or {} without Playwright (the pages then share the shop's photo, if any).
 */
export async function makeShareCards(site, out, { pal, photo = null } = {}) {
  let chromium
  try { ({ chromium } = await import(process.env.PLACEPAGE_PLAYWRIGHT ? pathToFileURL(process.env.PLACEPAGE_PLAYWRIGHT).href : "playwright")) } catch { return {} }
  let browser
  for (const channel of [undefined, "chrome", "msedge"]) { try { browser = await chromium.launch(channel ? { channel } : {}); break } catch { /* next */ } }
  if (!browser) return {}
  const made = {}
  try {
    await mkdir(join(out, "share"), { recursive: true })
    const page = await browser.newPage({ viewport: CARD })
    for (const lang of site.languages) {
      const tmp = join(out, `share/.card-${lang}.html`)
      await writeFile(tmp, renderShareCard(site, lang, { pal, fonts: "../fonts/", photo: photo ? `../photos/${basename(photo)}` : null }))
      await page.goto(pathToFileURL(tmp).href)
      await page.waitForSelector("body[data-ready]")
      await page.screenshot({ path: join(out, "share", `${lang}.jpg`), type: "jpeg", quality: 84 })
      await rm(tmp)
      made[lang] = `share/${lang}.jpg`
    }
  } finally { await browser.close() }
  return made
}
