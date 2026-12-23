#!/usr/bin/env node
// Maintainer script: download the WOFF2 subsets placepage ships (all SIL Open Font License).
// Run once; the files are committed under template/fonts/. "node scripts/fetch-fonts.mjs anek tiro" fetches only those.
import { writeFile, mkdir } from "node:fs/promises"

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
const WANT = [
  // [css family query, file prefix, subsets]
  ["Baloo+2:wght@600;800", "baloo2", ["latin", "latin-ext", "vietnamese", "devanagari"]],
  ["Baloo+Tamma+2:wght@600;800", "baloo-tamma2", ["kannada"]],
  ["Hind:wght@400;600", "hind", ["latin", "latin-ext", "devanagari"]],
  // Hind Mysuru drops Kannada vowel signs (ೆ, ೈ) in Chromium, so Kannada body text uses Noto Sans Kannada.
  ["Noto+Sans+Kannada:wght@400;600", "noto-sans", ["kannada"]], // one variable file for both weights: keep it once, as noto-sans-kannada-var.woff2, declared twice, 400 and 600: as a range it hides the other scripts' files in Chrome 159
  // The menu layout: Anek (Ek Type), condensed. One weight; the CSS declares it 400 800 so no browser fakes a bold.
  ["Anek+Latin:wdth,wght@75,700", "anek", ["latin", "latin-ext", "vietnamese"]],
  ["Anek+Devanagari:wdth,wght@75,700", "anek", ["devanagari"]],
  ["Anek+Kannada:wdth,wght@75,700", "anek", ["kannada"]],
  // The place layout: Tiro (Tiro Typeworks), a book serif with one weight.
  ["Tiro+Devanagari+Hindi", "tiro", ["latin", "latin-ext", "devanagari"]],
  ["Tiro+Kannada", "tiro", ["kannada"]],
]
const only = process.argv.slice(2)
const out = new URL("../template/fonts/", import.meta.url)
await mkdir(out, { recursive: true })
for (const [q, prefix, subsets] of WANT.filter(([, p]) => !only.length || only.includes(p))) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${q}&display=swap`, { headers: { "user-agent": UA } })).text()
  for (const block of css.split("/* ").slice(1)) {
    const subset = block.slice(0, block.indexOf(" */"))
    if (!subsets.includes(subset)) continue
    const weight = block.match(/font-weight:\s*(\d+)/)[1]
    const src = block.match(/url\((https:[^)]+\.woff2)\)/)[1]
    const file = `${prefix}-${subset}-${weight}.woff2`
    await writeFile(new URL(file, out), Buffer.from(await (await fetch(src)).arrayBuffer()))
    const family = /^(?:baloo|anek|tiro)/.test(prefix) ? "Placepage Display" : "Placepage Text"
    const range = block.match(/unicode-range:\s*([^;]+);/)[1]
    console.log(`@font-face { font-family: "${family}"; src: url(fonts/${file}) format("woff2"); font-weight: ${/^(?:anek|tiro)$/.test(prefix) ? "400 800" : weight}; font-display: swap; unicode-range: ${range}; }`)
  }
}
