#!/usr/bin/env node
// Draws docs/social.png, the 1280x640 picture GitHub shows when the repository's link is shared.
// Upload it in the repository's Settings > Social preview. Needs Playwright.
import { pathToFileURL, fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const u = (p) => pathToFileURL(join(root, p)).href
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><style>
@font-face { font-family: D; src: url(${u("template/fonts/baloo2-latin-800.woff2")}); font-weight: 800 }
@font-face { font-family: T; src: url(${u("template/fonts/hind-latin-400.woff2")}); font-weight: 400 }
@font-face { font-family: T; src: url(${u("template/fonts/hind-latin-600.woff2")}); font-weight: 600 }
html, body { margin: 0 }
body { width: 1280px; height: 640px; background: #efebdf; color: #1d1a15; display: grid; grid-template-columns: 520px 1fr; overflow: hidden; font-family: T, sans-serif }
.text { padding: 72px 0 64px 72px; display: flex; flex-direction: column; justify-content: center; gap: 26px }
h1 { font: 800 92px/1 D, sans-serif; margin: 0; letter-spacing: -0.01em }
.lede { font-size: 33px; line-height: 1.3; font-weight: 600; margin: 0; text-wrap: balance }
.list { margin: 0; font-size: 23px; line-height: 1.55; color: #4a4339 }
.phones { background: url(${u("docs/phones.jpg")}) left 24px top 40px / 860px auto no-repeat }
</style><body><div class="text">
<h1>placepage</h1>
<p class="lede">A Google Maps link in. A website for the shop out, in its own language.</p>
<p class="list">WhatsApp, local payments, open now.<br>Finds shops with no site.<br>Updates from the owner's messages.</p>
</div><div class="phones"></div></body></html>`
const { chromium } = await import(process.env.PLACEPAGE_PLAYWRIGHT ? pathToFileURL(process.env.PLACEPAGE_PLAYWRIGHT).href : "playwright")
let b
for (const channel of [undefined, "chrome", "msedge"]) { try { b = await chromium.launch(channel ? { channel } : {}); break } catch {} }
const p = await b.newPage({ viewport: { width: 1280, height: 640 } })
const tmp = join(tmpdir(), "placepage-social.html") // a file page may load the local fonts and picture
await writeFile(tmp, html)
await p.goto(pathToFileURL(tmp).href)
await p.evaluate(() => document.fonts.ready)
await rm(tmp)
await p.screenshot({ path: join(root, "docs/social.png") })
await b.close()
console.log("docs/social.png: upload it in Settings > Social preview")
