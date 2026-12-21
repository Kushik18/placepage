#!/usr/bin/env node
/**
 * Scout: find local businesses with a phone number but no website, from OpenStreetMap.
 *
 *   node scripts/scout.mjs "Jayanagar, Bengaluru" [--radius 1000] [--out leads]
 *       -> leads/leads.json and leads/leads.csv, best leads first
 *   node scripts/scout.mjs draft leads/leads.json <lead id> <folder> --by "Your name" [--contact "+91 ..."]
 *       -> <folder>/site.json, a preview draft built from the lead's public map data
 *
 * Free and keyless: place names go to OpenStreetMap's Nominatim, the area query to a public
 * Overpass server. Both are run by volunteers: one search at a time, by a person, never in a loop.
 * Map data © OpenStreetMap contributors, ODbL.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { COUNTRIES, normalizePhone } from "./countries.mjs"

const UA = "placepage-scout/0.2 (open-source website builder for local shops)"
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]

const FOOD = /^(restaurant|cafe|fast_food|bar|pub|ice_cream|food_court|biergarten)$/
const HEALTH = /^(clinic|dentist|doctors|veterinary)$/
const STAY = /^(hotel|guest_house|hostel|motel|apartment)$/
const BEAUTY = /^(hairdresser|beauty|massage|tattoo|nails|cosmetics)$/
const SERVICE_AMENITY = /^(driving_school|language_school|music_school|car_wash|car_rental)$/
const SERVICE_SHOP = /^(laundry|dry_cleaning|tailor|copyshop|photo|travel_agency|repair|mobile_phone_repair|car_repair|bicycle_repair)$/
const OFFICE = /^(estate_agent|travel_agent|insurance|lawyer|accountant|architect|tax_advisor)$/

/** What kind of business an OpenStreetMap feature is: placepage's trade and a plain word for it. */
export function tradeOf(tags) {
  const word = (v) => String(v).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())
  if (STAY.test(tags.tourism ?? "")) return { trade: "hotel", kind: word(tags.tourism) }
  if (FOOD.test(tags.amenity ?? "")) return { trade: "restaurant", kind: word(tags.cuisine && tags.amenity === "restaurant" ? `${tags.cuisine.split(";")[0]} restaurant` : tags.amenity) }
  if (/^(hospital|blood_donation)$/.test(tags.healthcare ?? "")) return null // not a small business
  if (HEALTH.test(tags.amenity ?? "") || tags.healthcare) return { trade: "clinic", kind: word(tags.amenity ?? tags.healthcare) }
  if (BEAUTY.test(tags.shop ?? "")) return { trade: "salon", kind: word(tags.shop) }
  if (SERVICE_SHOP.test(tags.shop ?? "") || SERVICE_AMENITY.test(tags.amenity ?? "") || tags.craft || OFFICE.test(tags.office ?? "") || tags.leisure === "fitness_centre") {
    return { trade: "service", kind: word(tags.shop ?? tags.amenity ?? tags.craft ?? tags.office ?? "gym") }
  }
  if (tags.shop || tags.amenity === "pharmacy") return { trade: "shop", kind: word(tags.shop ?? "pharmacy") }
  return null
}

/** The Overpass query for named businesses within `radius` metres of a point. */
export function overpassQuery(lat, lon, radius) {
  const at = `(around:${radius},${lat},${lon})["name"]`
  return `[out:json][timeout:90];(
nwr${at}["shop"];
nwr${at}["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|food_court|pharmacy|clinic|dentist|doctors|veterinary|driving_school|language_school|music_school|car_wash|car_rental)$"];
nwr${at}["tourism"~"^(hotel|guest_house|hostel|motel|apartment)$"];
nwr${at}["healthcare"];
nwr${at}["craft"];
nwr${at}["office"~"^(estate_agent|travel_agent|insurance|lawyer|accountant|architect|tax_advisor)$"];
nwr${at}["leisure"="fitness_centre"];
);out center tags;`
}

const firstOf = (tags, keys) => {
  for (const k of keys) if (tags[k]) return String(tags[k]).split(/[;,/]/)[0].trim()
  return null
}

function metres(a, b) {
  const r = (d) => (d * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2
  return Math.round(12742000 * Math.asin(Math.sqrt(h)))
}

/**
 * A number that is a mobile, so it most likely has WhatsApp. Takes the normalized form, and the
 * number as written: in India "080 2663 7998" is a Bengaluru landline though 80... could start a mobile.
 */
export function isMobile(e164, country, written = null) {
  const d = String(e164 ?? "").replace(/\D/g, "")
  if (country === "IN" && written) {
    if (/^\s*0/.test(written)) return false // trunk 0: how landlines are written ("080 ...", "0821-...")
    const first = written.replace(/^\s*\+?91[\s-]*/, "").split(/[\s-]/)[0]
    if (first.length >= 2 && first.length <= 4) return false // an STD code group: "+91 80 4121 1945"
  }
  return ({
    IN: /^91[6-9]\d{9}$/, BR: /^55\d{2}9\d{8}$/, ID: /^628\d{7,11}$/, NG: /^234[789][01]\d{8}$/, KE: /^254(7|1)\d{8}$/,
  })[country]?.test(d) ?? false
}

/** Turn Overpass elements into leads: independent businesses with no website, best first. */
export function leadsFrom(elements, center, country = null) {
  const seen = new Set()
  const out = []
  for (const el of elements) {
    const tags = el.tags ?? {}
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon
    if (lat == null || !tags.name) continue
    const what = tradeOf(tags)
    if (!what) continue
    if (tags.website || tags["contact:website"] || tags.url || tags["brand:website"]) continue // has a site
    if (tags.brand || tags["brand:wikidata"] || tags["brand:wikipedia"]) continue // a chain's branch
    if (tags.disused || tags["disused:shop"] || tags.abandoned) continue
    const key = `${tags.name.toLowerCase()}|${lat.toFixed(3)}|${lon.toFixed(3)}`
    if (seen.has(key)) continue
    seen.add(key)
    const phone = firstOf(tags, ["contact:whatsapp", "contact:mobile", "mobile", "phone", "contact:phone"])
    const e164 = phone && country ? normalizePhone(phone, country) : null
    const social = firstOf(tags, ["contact:instagram", "instagram", "contact:facebook", "facebook"])
    const street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ") || null
    const lead = {
      id: `${el.type[0]}${el.id}`,
      name: tags.name,
      kind: what.kind,
      trade: what.trade,
      phone,
      whatsappLikely: Boolean(tags["contact:whatsapp"] || tags["contact:mobile"] || tags.mobile || (e164 && isMobile(e164, country, phone))),
      social,
      hours: tags.opening_hours ?? null,
      street,
      locality: tags["addr:suburb"] ?? tags["addr:neighbourhood"] ?? tags["addr:quarter"] ?? null,
      city: tags["addr:city"] ?? null,
      postcode: tags["addr:postcode"] ?? null,
      lat, lon,
      metres: metres(center, { lat, lon }),
      osm: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      tags,
    }
    // The ones worth visiting first: reachable, already online through social media, with facts to build from.
    lead.score = (phone ? 3 : 0) + (lead.whatsappLikely ? 1 : 0) + (social ? 2 : 0) + (lead.hours ? 1 : 0) + (street ? 1 : 0)
    out.push(lead)
  }
  return out.sort((a, b) => b.score - a.score || a.metres - b.metres)
}

const DAY = { Mo: "mon", Tu: "tue", We: "wed", Th: "thu", Fr: "fri", Sa: "sat", Su: "sun" }
const ORDER = Object.keys(DAY)

/**
 * Read the common forms of OpenStreetMap's opening_hours into placepage's hours:
 * "Mo-Sa 09:00-21:00; Su 10:00-13:00", "Mo-Fr 08:00-12:00,14:00-18:00", "24/7", "Su off".
 * Anything more involved (months, holidays, past midnight) returns null: ask the owner.
 */
export function parseHours(spec) {
  if (!spec) return null
  const s = spec.trim()
  if (s === "24/7") return Object.fromEntries(Object.values(DAY).map((d) => [d, [["00:00", "23:59"]]]))
  const hours = Object.fromEntries(Object.values(DAY).map((d) => [d, []]))
  for (const rule of s.split(";").map((r) => r.trim()).filter(Boolean)) {
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?\s*(.*)$/)
    if (!m) return null
    const days = []
    for (const part of (m[1] ?? "Mo-Su").split(",")) {
      const [a, b] = part.split("-")
      let i = ORDER.indexOf(a)
      const end = ORDER.indexOf(b ?? a)
      for (;;) { days.push(DAY[ORDER[i]]); if (i === end) break; i = (i + 1) % 7 }
    }
    const times = m[2].trim()
    if (/^(off|closed)$/.test(times)) { for (const d of days) hours[d] = []; continue }
    const spans = []
    for (const span of times.split(",")) {
      const t = span.trim().match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/)
      if (!t) return null
      const open = `${t[1].padStart(2, "0")}:${t[2]}`, close = t[3] === "24" && t[4] === "00" ? "23:59" : `${t[3].padStart(2, "0")}:${t[4]}`
      if (!(open < close) || close > "23:59") return null
      spans.push([open, close])
    }
    if (!spans.length) return null
    for (const d of days) hours[d] = spans
  }
  return hours
}

// Which languages a draft starts with: the shop's local language first where placepage has it.
const STATE_LANG = { "IN-KA": "kn", "IN-UP": "hi", "IN-MP": "hi", "IN-BR": "hi", "IN-RJ": "hi", "IN-DL": "hi", "IN-HR": "hi", "IN-UT": "hi", "IN-HP": "hi", "IN-JH": "hi", "IN-CT": "hi", "IN-CH": "hi" }
export function languagesFor(country, region) {
  if (country === "IN") return STATE_LANG[region] ? [STATE_LANG[region], "en"] : ["en"]
  return ({ BR: ["pt", "en"], ID: ["id", "en"], KE: ["en", "sw"], NG: ["en"] })[country] ?? ["en"]
}

const COLORS = { shop: "#1f5f8b", restaurant: "#8a3b12", clinic: "#0f6b6b", salon: "#8a1f4e", hotel: "#5a4a1f", service: "#2f4f2f" }

/**
 * A site.json draft from a lead, in preview mode. Returns { site, todo }: `todo` lists what
 * the map could not say and the owner must.
 */
export function draftSite(lead, { country, region, area = {}, by, contact } = {}) {
  const todo = []
  const languages = languagesFor(country, region)
  const tags = lead.tags ?? {}
  const name = languages.some((l) => tags[`name:${l}`] && tags[`name:${l}`] !== lead.name)
    ? Object.fromEntries([...languages.filter((l) => tags[`name:${l}`]).map((l) => [l, tags[`name:${l}`]]), ...(languages.includes("en") && !tags["name:en"] ? [["en", lead.name]] : [])])
    : lead.name
  const locality = lead.locality ?? area.locality ?? area.city
  const city = lead.city ?? area.city ?? locality
  const site = {
    name,
    tagline: `${tags["diet:vegetarian"] === "only" ? "Vegetarian " + lead.kind.toLowerCase() : lead.kind} in ${locality}${city && city !== locality ? `, ${city}` : ""}`,
    trade: lead.trade,
    country,
    languages,
    brand: { color: COLORS[lead.trade] },
    address: { ...(lead.street ? { street: lead.street } : {}), locality, city },
    geo: { lat: Number(lead.lat.toFixed(6)), lng: Number(lead.lon.toFixed(6)), approximate: false },
    preview: { by, ...(contact ? { contact } : {}) },
  }
  const langName = (l) => new Intl.DisplayNames(["en"], { type: "language" }).of(l)
  const local = languages.filter((l) => l !== "en").map(langName)
  if (local.length) todo.push(`write the tagline in ${local.join(" and ")}: it is in English for now`)
  if (local.length && typeof name === "string") todo.push(`the name as the signboard writes it in ${local.join(" and ")}, if it does`)
  if (!lead.street) todo.push("the street: the map has none")
  const C = COUNTRIES[country]
  if (lead.postcode && C?.postcode.test(lead.postcode)) site.address.postcode = lead.postcode
  if (lead.phone) {
    if (C && !normalizePhone(lead.phone, country)) todo.push(`the phone "${lead.phone}" is not a ${C.name} number: check it`)
    site.phone = lead.phone
    if (lead.whatsappLikely) { site.whatsapp = lead.phone; todo.push("check that the phone has WhatsApp (it is a mobile, so probably)") }
    else todo.push("which number has WhatsApp: the map's number looks like a landline")
  } else todo.push("a phone or WhatsApp number: the map has none")
  const hours = parseHours(lead.hours)
  if (hours) { site.hours = hours; todo.push(`check the hours with the owner (from the map: ${lead.hours})`) }
  else todo.push(lead.hours ? `the hours: the map says "${lead.hours}", too involved to read` : "the hours: the map has none")
  if (!C) todo.push(`${country} is not a tuned country: add "timezone" and "currency"`)
  todo.push("prices for the offer, payment details and 3 or 4 photos: from the owner")
  return { site, todo }
}

async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { "user-agent": UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(120000) })
  if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`)
  const type = res.headers.get("content-type") ?? ""
  if (!type.includes("json")) throw new Error(`${new URL(url).host}: busy or failing (sent ${type.split(";")[0] || "no type"})`)
  return res.json()
}

export async function geocode(place) {
  // A place (city, district, neighbourhood) first: an open search can land on a bus stop or an office
  // that shares the name. Fall back to it for areas that are not mapped as places ("Nairobi CBD").
  const find = async (extra) => (await getJson(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: place, format: "jsonv2", limit: "1", addressdetails: "1", ...extra })}`, { headers: { "accept-language": "en" } }))[0]
  const hit = (await find({ featureType: "settlement" })) ?? (await new Promise((r) => setTimeout(r, 1100)), await find({}))
  if (!hit) throw new Error(`OpenStreetMap does not know "${place}": try "<neighbourhood>, <city>"`)
  const a = hit.address ?? {}
  return {
    lat: Number(hit.lat), lon: Number(hit.lon), label: hit.display_name,
    country: a.country_code?.toUpperCase() ?? null,
    region: a["ISO3166-2-lvl4"] ?? null,
    locality: a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district ?? a.town ?? a.village ?? hit.name,
    city: a.city ?? a.town ?? a.village ?? a.county ?? null,
  }
}

async function overpass(query) {
  const errors = []
  for (const server of OVERPASS) {
    for (const wait of [0, 4000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait))
      try { return (await getJson(server, { method: "POST", body: new URLSearchParams({ data: query }) })).elements ?? [] }
      catch (e) { errors.push(e.message) }
    }
  }
  throw new Error(`every OpenStreetMap server was busy; try again in a minute.\n  ${errors.join("\n  ")}`)
}

const csvCell = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))

async function scout(place, { radius, out }) {
  const area = await geocode(place)
  console.log(`Searching ${radius} m around ${area.label}`)
  const elements = await overpass(overpassQuery(area.lat, area.lon, radius))
  const leads = leadsFrom(elements, area, area.country)
  const named = elements.filter((e) => e.tags?.name && tradeOf(e.tags)).length
  await mkdir(out, { recursive: true })
  await writeFile(join(out, "leads.json"), JSON.stringify({ area, radius, at: new Date().toISOString(), source: "© OpenStreetMap contributors, ODbL", leads }, null, 2))
  const cols = ["id", "name", "kind", "phone", "whatsappLikely", "social", "hours", "street", "metres", "maps", "osm"]
  const rows = leads.map((l) => ({ ...l, maps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([l.name, l.street, l.locality ?? area.locality, area.city].filter(Boolean).join(", "))}` }))
  await writeFile(join(out, "leads.csv"), [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n")
  console.log(`${named} businesses on the map, ${leads.length} with no website (chains left out).`)
  console.log(`${leads.filter((l) => l.phone).length} have a phone, ${leads.filter((l) => l.social).length} are on Instagram or Facebook but have no site.\n`)
  for (const l of leads.slice(0, 15)) {
    console.log(`  ${l.id.padEnd(12)} ${l.name.slice(0, 32).padEnd(32)} ${l.kind.slice(0, 18).padEnd(18)} ${(l.phone ?? "no phone").padEnd(17)} ${String(l.metres).padStart(5)} m${l.social ? "  social" : ""}`)
  }
  if (leads.length > 15) console.log(`  ... ${leads.length - 15} more in ${join(out, "leads.csv")}`)
  console.log(`\nNext: node scripts/scout.mjs draft ${join(out, "leads.json")} <id> <folder> --by "Your name"`)
  console.log("Map data © OpenStreetMap contributors. The map can be out of date: check a shop still has no site before you pitch.")
}

/** JSON with short lists on one line, the way the examples are written. */
export const compactJson = (v) => JSON.stringify(v, null, 2).replace(/\[[^[\]{}]*\]/g, (m) => m.replace(/\s*\n\s*/g, " ").replace(/\[ /, "[").replace(/ \]/, "]")).replace(/\[\s*\n\s*(\[.*?\])\s*\n\s*\]/g, "[$1]")

async function draft(file, id, folder, { by, contact }) {
  if (!by) throw new Error('give --by "Your name": the preview says who made it')
  const { area, leads } = JSON.parse(await readFile(file, "utf8"))
  const lead = leads.find((l) => l.id === id)
  if (!lead) throw new Error(`no lead "${id}" in ${file}`)
  if (existsSync(join(folder, "site.json"))) throw new Error(`${join(folder, "site.json")} exists: pick an empty folder`)
  const { site, todo } = draftSite(lead, { country: area.country, region: area.region, area, by, contact })
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, "site.json"), compactJson(site) + "\n")
  console.log(`Wrote ${join(folder, "site.json")}: a preview for ${lead.name}.`)
  console.log("Still to fill in from the owner:\n" + todo.map((t) => `  - ${t}`).join("\n"))
  console.log(`\nNext: node scripts/build.mjs ${folder}, then node scripts/pitch.mjs ${folder}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); if (i < 0) return fallback; const v = args[i + 1]; args.splice(i, 2); return v }
  const radius = Number(flag("radius", 1000)), out = flag("out", "leads"), by = flag("by"), contact = flag("contact")
  try {
    if (args[0] === "draft") {
      if (args.length < 4) throw new Error('usage: node scripts/scout.mjs draft <leads.json> <lead id> <folder> --by "Your name" [--contact "+91 ..."]')
      await draft(args[1], args[2], args[3], { by, contact })
    } else {
      if (!args[0]) throw new Error('usage: node scripts/scout.mjs "<neighbourhood>, <city>" [--radius 1000] [--out leads]')
      if (!(radius >= 100 && radius <= 3000)) throw new Error("--radius is in metres, 100 to 3000 (the servers are shared: keep searches small)")
      await scout(args[0], { radius, out })
    }
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
