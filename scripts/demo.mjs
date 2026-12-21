#!/usr/bin/env node
// Maintainer script: build every example into one folder with an index page, for the live demo.
//   node scripts/demo.mjs <out folder>
// The GitHub Pages workflow (.github/workflows/pages.yml) runs it and publishes the folder.
import { readFile, readdir, mkdir, cp, rm, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join, resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { build, esc } from "./build.mjs"
import { t, langFor } from "./i18n.mjs"
import { countryOf } from "./countries.mjs"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const out = resolve(process.argv[2] ?? "site")
const DEMO_URL = process.env.DEMO_URL ?? "https://kushik18.github.io/placepage/"
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

const shops = []
for (const name of (await readdir(join(ROOT, "examples"))).sort()) {
  const dir = join(ROOT, "examples", name)
  if (!existsSync(join(dir, "site.json"))) continue
  const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"))
  // Built for where the demo is hosted, so shared links show the right card.
  await build(dir, { domain: `${DEMO_URL}${name}/` })
  await cp(join(dir, "dist"), join(out, name), { recursive: true })
  shops.push({ name, site })
}
await cp(join(ROOT, "template", "style.css"), join(out, "style.css"))
await cp(join(ROOT, "docs", "how-it-works.html"), join(out, "how-it-works.html")) // the clickable diagram linked from the README
await cp(join(ROOT, "template", "fonts"), join(out, "fonts"), { recursive: true, filter: (f) => !f.endsWith(".woff2") || /latin-(?:400|600|800)|baloo2-latin-800/.test(f) })

const row = ({ name, site }) => {
  const lang = site.languages[0]
  const links = [[`${name}/`, "The site"],
    ...(site.menu ? [[`${name}/menu/`, "Full menu"]] : []),
    ...(site.booking ? [[`${name}/#book`, "Booking request"]] : []),
    ...(site.tables ? [[`${name}/menu/?t=${encodeURIComponent(site.tables.names?.[0] ?? "1")}`, "Opened from a table QR"], [`${name}/print/tables.html`, "Table cards to print"]] : []),
    ...(existsSync(join(out, name, "print", "kit.html")) ? [[`${name}/print/kit.html`, "Window sticker to print"]] : [])]
  const what = [
    site.languages.map((l) => langFor(site, l).label).join(" and "),
    site.pay ? Object.keys(site.pay).map((m) => ({ upi: "UPI", pix: "Pix", qris: "QRIS", mpesa: "M-Pesa", bank: "bank transfer", link: "payment link" })[m]).join(", ") : null,
  ].filter(Boolean).join(" · ")
  return `
    <li class="shop">
      <p class="shop-place">${esc(t(site.address.locality, "en"))}, ${esc(t(site.address.city, "en"))} · ${esc(countryOf(site).name)}</p>
      <h2>${esc(t(site.name, lang))}</h2>
      <p class="shop-what">${esc(t(site.tagline, "en"))}</p>
      <p class="shop-meta">${esc(what)}</p>
      <p class="shop-links">${links.map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join("")}</p>
    </li>`
}

await writeFile(join(out, "index.html"), `<!doctype html>
<html lang="en" data-script="latin">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>placepage demo: four made-up shops</title>
<meta name="description" content="Sites placepage built for four made-up shops in India, Brazil, Indonesia and Kenya: open them on your phone.">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="style.css">
<style>
  :root { --board: #1d1a15; --board-ink: #fbf7ef; --accent: #8a3b12; }
  @media (prefers-color-scheme: dark) { :root { --accent: #e3a47c; } }
  .intro { padding-block: clamp(2.5rem, 7vw, 5rem) 1rem; }
  .intro h1 { font-size: clamp(2.4rem, 1.4rem + 4vw, 4.25rem); line-height: var(--lh-display); max-width: 16ch; }
  .intro p { max-width: 54ch; font-size: 1.15rem; }
  .shops { list-style: none; margin: 0; padding: 0 0 4rem; }
  .shop { padding-block: 2rem; border-top: 1px solid var(--rule); display: grid; gap: .35rem; }
  .shop h2 { margin: 0; }
  .shop p { margin: 0; }
  .shop-place, .shop-meta { color: var(--muted); }
  .shop-what { font-size: 1.1rem; max-width: 60ch; }
  .shop-links { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .6rem !important; }
  .shop-links a { display: inline-flex; align-items: center; min-height: 44px; padding: .4rem 1rem; border: 1.5px solid var(--rule); border-radius: 999px; color: var(--ink); text-decoration: none; font-weight: 600; }
  .shop-links a:hover { border-color: var(--ink); }
  .shop-links a:first-child { background: var(--ink); color: var(--paper); border-color: var(--ink); }
</style>
</head>
<body>
<main class="wrap" id="main">
  <section class="intro">
    <h1>Four shops, four countries, one command each</h1>
    <p>These are sites <a href="https://github.com/Kushik18/placepage">placepage</a> built from a <code>site.json</code> per shop. The shops are made up and their numbers and payment details are zeros, so open them freely: on a phone is best.</p>
  </section>
  <ul class="shops">${shops.map(row).join("")}
  </ul>
</main>
</body>
</html>
`)
console.log(`Demo: ${shops.length} shops in ${out}`)
