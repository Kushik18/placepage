#!/usr/bin/env node
/**
 * Photos straight from the owner's phone, ready for the site.
 *
 *   node scripts/photos.mjs prep <folder>
 *       <folder>/inbox/*.jpg|png|webp -> <folder>/photos/*.jpg: turned the right way up, at most
 *       1600 px, compressed, and with the location and camera details removed.
 *   node scripts/photos.mjs crop <photo> <out.jpg> --crop left,top,width,height
 *       cut out part of a photo: a UPI or QRIS code from a photo of the sticker, a board.
 *   node scripts/photos.mjs colors <photo> [--crop left,top,width,height]
 *       the main colours of a signboard, and the one to use as the shop's colour. The crop is in
 *       fractions of the photo (0.1,0.2,0.8,0.3): frame the board, leave out sky and walls.
 *
 * Uses sharp when it is installed, otherwise Chrome or Edge through Playwright.
 */

import { readFile, writeFile, readdir, mkdir } from "node:fs/promises"
import { join, extname, basename } from "node:path"
import { pathToFileURL } from "node:url"
import { contrast, palette } from "./build.mjs"

const IN = new Set([".jpg", ".jpeg", ".png", ".webp"])
const MAX = 1600
const HEAVY = 380 * 1024 // the check warns at 400 KB; leaves and crowds need more squeezing than a wall
const QUALITIES = [80, 72, 64, 56]

// ---------- colour ----------

const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")

function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  return { s, l }
}

/**
 * The main colours in RGB pixel data (a flat array, 3 or 4 values a pixel), largest share first.
 * Pixels are grouped into 4096 bins, bins merged with their near neighbours, each group averaged.
 */
export function dominantColors(px, channels = 4) {
  const bins = new Map()
  for (let i = 0; i < px.length; i += channels) {
    if (channels === 4 && px[i + 3] < 128) continue
    const key = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | (px[i + 2] >> 4)
    const b = bins.get(key) ?? bins.set(key, { n: 0, r: 0, g: 0, b: 0 }).get(key)
    b.n++; b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2]
  }
  const total = [...bins.values()].reduce((a, b) => a + b.n, 0) || 1
  const groups = []
  for (const b of [...bins.values()].sort((x, y) => y.n - x.n)) {
    const c = [b.r / b.n, b.g / b.n, b.b / b.n]
    const near = groups.find((g) => Math.hypot(g.c[0] - c[0], g.c[1] - c[1], g.c[2] - c[2]) < 40)
    if (near) { const n = near.n + b.n; near.c = near.c.map((v, k) => (v * near.n + c[k] * b.n) / n); near.n = n }
    else groups.push({ c, n: b.n })
  }
  return groups.sort((a, b) => b.n - a.n).slice(0, 6).map((g) => ({ hex: hex(g.c), share: g.n / total, ...hsl(g.c) }))
}

/**
 * The shop's colour: the largest colour that is a colour (not white, black or grey) and is dark
 * enough for light lettering, as a signboard is. Null when the board is plain.
 */
export function brandFrom(colors) {
  const pick = colors.find((c) => c.share >= 0.06 && c.s >= 0.28 && c.l >= 0.12 && c.l <= 0.72)
  if (!pick) return null
  return { hex: pick.hex, share: pick.share, board: palette(pick.hex).board }
}

// ---------- pixels and resizing ----------

let sharpLib
async function sharp() {
  if (sharpLib === undefined) { try { sharpLib = (await import("sharp")).default } catch { sharpLib = null } }
  return sharpLib
}

let browser
async function page() {
  if (!browser) {
    let chromium
    try { ({ chromium } = await import(process.env.PLACEPAGE_PLAYWRIGHT ? pathToFileURL(process.env.PLACEPAGE_PLAYWRIGHT).href : "playwright")) }
    catch { throw new Error("needs sharp (npm i sharp) or Playwright (npm i -D playwright) to read photos") }
    for (const channel of [undefined, "chrome", "msedge"]) { try { browser = await chromium.launch(channel ? { channel } : {}); break } catch { /* next */ } }
    if (!browser) throw new Error("Playwright found no browser: npx playwright install chromium")
  }
  return browser.newPage()
}

// In the browser: decode (honouring the EXIF orientation), crop, scale, and either re-encode or read pixels.
async function inBrowser(buf, { crop, max, pixels }) {
  const p = await page()
  try {
    return await p.evaluate(async ({ b64, crop, max, pixels, heavy, qualities }) => {
      const blob = await (await fetch("data:application/octet-stream;base64," + b64)).blob()
      const img = await createImageBitmap(blob, { imageOrientation: "from-image" })
      const [l, t, w, h] = crop ?? [0, 0, 1, 1]
      const sx = l * img.width, sy = t * img.height, sw = w * img.width, sh = h * img.height
      const k = Math.min(1, max / Math.max(sw, sh))
      const c = new OffscreenCanvas(Math.round(sw * k), Math.round(sh * k))
      const g = c.getContext("2d")
      g.imageSmoothingQuality = "high"
      g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height)
      if (pixels) return { width: c.width, height: c.height, data: Array.from(g.getImageData(0, 0, c.width, c.height).data) }
      let out
      for (const q of qualities) { out = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: q / 100 })).arrayBuffer()); if (out.length <= heavy) break }
      let s = ""
      for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000))
      return { width: c.width, height: c.height, b64: btoa(s) }
    }, { b64: buf.toString("base64"), crop, max, pixels, heavy: HEAVY, qualities: QUALITIES })
  } finally { await p.close() }
}

/** A phone photo made web-ready: upright, at most 1600 px, JPEG, no metadata (no GPS). Optionally cropped. */
export async function prepPhoto(buf, crop = null) {
  const sh = await sharp()
  if (sh) {
    let img = sh(buf).rotate()
    if (crop) {
      const up = await img.toBuffer(), { width, height } = await sh(up).metadata()
      img = sh(up).extract({ left: Math.round(crop[0] * width), top: Math.round(crop[1] * height), width: Math.round(crop[2] * width), height: Math.round(crop[3] * height) })
    }
    img = img.resize({ width: MAX, height: MAX, fit: "inside", withoutEnlargement: true })
    let data, info
    for (const quality of QUALITIES) { ({ data, info } = await img.clone().jpeg({ quality, mozjpeg: true }).toBuffer({ resolveWithObject: true })); if (data.length <= HEAVY) break }
    return { buf: data, width: info.width, height: info.height }
  }
  const r = await inBrowser(buf, { max: MAX, crop })
  return { buf: Buffer.from(r.b64, "base64"), width: r.width, height: r.height }
}

export async function photoColors(buf, crop) {
  const sh = await sharp()
  let data, channels
  if (sh) {
    let img = sh(buf).rotate()
    if (crop) {
      const { width, height } = await sh(await img.toBuffer()).metadata()
      img = sh(await img.toBuffer()).extract({ left: Math.round(crop[0] * width), top: Math.round(crop[1] * height), width: Math.round(crop[2] * width), height: Math.round(crop[3] * height) })
    }
    const r = await img.resize({ width: 160, height: 160, fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    data = r.data; channels = 3
  } else {
    data = (await inBrowser(buf, { crop, max: 160, pixels: true })).data; channels = 4
  }
  return dominantColors(data, channels)
}

const done = () => browser?.close()

// ---------- commands ----------

async function prep(folder) {
  const inbox = join(folder, "inbox")
  let names
  try { names = (await readdir(inbox)).filter((f) => IN.has(extname(f).toLowerCase())).sort() } catch { names = [] }
  const skipped = (await readdir(inbox).catch(() => [])).filter((f) => /\.(heic|heif)$/i.test(f))
  if (!names.length) throw new Error(`put the owner's photos in ${inbox} first (JPEG, PNG or WebP${skipped.length ? "; HEIC photos: send them through WhatsApp or export as JPEG" : ""})`)
  await mkdir(join(folder, "photos"), { recursive: true })
  for (const f of names) {
    const raw = await readFile(join(inbox, f))
    const out = await prepPhoto(raw)
    const to = join(folder, "photos", basename(f, extname(f)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".jpg")
    await writeFile(to, out.buf)
    console.log(`  ${f.padEnd(28)} ${String(Math.round(raw.length / 1024)).padStart(6)} KB -> ${join("photos", basename(to))}  ${out.width}x${out.height}, ${Math.round(out.buf.length / 1024)} KB`)
  }
  if (skipped.length) console.log(`Skipped ${skipped.join(", ")}: HEIC. Ask for them through WhatsApp, which sends JPEG.`)
  console.log("Location and camera details removed. Look at each photo before you use it: no customers' faces, no number plates.")
}

async function colors(file, crop) {
  const list = await photoColors(await readFile(file), crop)
  for (const c of list) console.log(`  ${c.hex}  ${String(Math.round(c.share * 100)).padStart(3)}%  ${c.s < 0.15 ? "grey" : c.l > 0.8 ? "light" : c.l < 0.12 ? "near black" : "colour"}`)
  const brand = brandFrom(list)
  if (brand) {
    console.log(`\nShop colour: "brand": { "color": "${brand.hex}" }`)
    if (brand.board !== brand.hex) console.log(`  (the build darkens it to ${brand.board} on the signboard so white lettering reads: ${contrast(brand.board, "#ffffff").toFixed(1)}:1)`)
  } else console.log("\nNo clear colour: the board is white, black or grey. Ask the owner, or use their logo's colour.")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const i = args.indexOf("--crop")
  const crop = i >= 0 ? args.splice(i, 2)[1].split(",").map(Number) : null
  try {
    if (crop && !(crop.length === 4 && crop.every((v) => v >= 0 && v <= 1) && crop[0] + crop[2] <= 1.001 && crop[1] + crop[3] <= 1.001)) throw new Error("--crop is left,top,width,height in fractions of the photo, like 0.1,0.2,0.8,0.3")
    if (args[0] === "prep" && args[1]) await prep(args[1])
    else if (args[0] === "colors" && args[1]) await colors(args[1], crop)
    else if (args[0] === "crop" && args[2] && crop) {
      const out = await prepPhoto(await readFile(args[1]), crop)
      await writeFile(args[2], out.buf)
      console.log(`Wrote ${args[2]}: ${out.width}x${out.height}`)
    }
    else throw new Error("usage: node scripts/photos.mjs prep <folder>  |  crop <photo> <out.jpg> --crop l,t,w,h  |  colors <photo> [--crop l,t,w,h]")
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  } finally { await done() }
}
