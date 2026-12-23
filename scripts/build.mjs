#!/usr/bin/env node
/**
 * Build a static site from a business folder:
 *
 *   my-shop/
 *     site.json      the business's facts (see examples/ and README)
 *     photos/        the owner's own photos, referenced from site.json
 *
 *   node scripts/build.mjs my-shop          -> my-shop/dist/
 */
import { readFile, writeFile, mkdir, copyFile, stat, readdir, rm } from "node:fs/promises"
import { dirname, join, resolve, basename } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { LANGS, DAY_KEYS, REQUIRED_LABELS, langFor, t, fill, formatTime } from "./i18n.mjs"
export { formatTime }
import { mapsLinks } from "./place.mjs"
import { imageSize } from "./image-size.mjs"
import { COUNTRIES, countryOf, timeZoneOf, normalizePhone, isTimeZone, isCurrency } from "./countries.mjs"
import { qrSvg } from "./qr.mjs"
import { makeShareCards, CARD } from "./share.mjs"
import { validatePay, renderPay, payNames, payPhotos, upiLink } from "./pay.mjs"
export { upiLink, normalizePhone }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const TEMPLATE = join(ROOT, "template")

// Three pages that are built differently, not one page in three colours. `display` is the font file
// prefix per script; the layout's own CSS (template/layout-*.css) goes on top of style.css.
//   sign   the shop's painted signboard, then the price list
//   menu   a tall panel in the shop's colour that stays put while the menu scrolls beside it
//   place  the photo and a serif name, with the booking form or the hours in a card
export const LAYOUTS = {
  sign: { fonts: /^baloo/, display: { latin: "baloo2-latin-800", devanagari: "baloo2-devanagari-800", kannada: "baloo-tamma2-kannada-800" } },
  menu: { fonts: /^anek/, display: { latin: "anek-latin-700", devanagari: "anek-devanagari-700", kannada: "anek-kannada-700" } },
  place: { fonts: /^tiro/, display: { latin: "tiro-latin-400", devanagari: "tiro-devanagari-400", kannada: "tiro-kannada-400" } },
}
const LAYOUT_FOR = { restaurant: "menu", hotel: "place", clinic: "place", salon: "place" }
/** The page a business gets: its own choice, else the one that fits its trade. */
export const layoutOf = (site) => site.layout ?? LAYOUT_FOR[site.trade] ?? "sign"

// ---------- small pure helpers (exported for tests) ----------

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

export const digits = (phone) => String(phone ?? "").replace(/\D/g, "")

/** wa.me wants the full international number, digits only: "0712 345 678" in Kenya -> 254712345678. */
export function whatsappLink(phone, message, country = "IN") {
  const n = normalizePhone(phone, country) ?? digits(phone)
  return `https://wa.me/${n}${message ? `?text=${encodeURIComponent(message)}` : ""}`
}

export function telLink(phone, country = "IN") {
  const n = normalizePhone(phone, country) ?? digits(phone)
  return `tel:+${n}`
}



/** WCAG relative luminance and contrast. */
function lum(hex) {
  const [r, g, b] = hex.replace("#", "").match(/../g).map((x) => {
    const c = parseInt(x, 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
function mix(hex, toward, amount) {
  const a = hex.replace("#", "").match(/../g).map((x) => parseInt(x, 16))
  const b = toward.replace("#", "").match(/../g).map((x) => parseInt(x, 16))
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, "0")).join("")
}

const PAPER = "#fbf7ef"
const INK = "#1d1a15"
const NIGHT = "#17140f" // the dark-mode page

/** Derive the page palette from the shop's own colour, keeping text readable. */
export function palette(brand, layout = "sign") {
  if (!/^#[0-9a-f]{6}$/i.test(brand)) throw new Error(`brand.color must be a #rrggbb colour, got ${brand}`)
  const boardInk = contrast(brand, "#ffffff") >= contrast(brand, INK) ? "#ffffff" : INK
  // The place page is tinted with the shop's colour; the menu page is plain white; the sign hangs on warm paper.
  const paper = layout === "place" ? mix("#ffffff", brand, 0.07) : layout === "menu" ? "#ffffff" : PAPER
  let accent = brand
  for (let i = 0; i < 20 && contrast(accent, paper) < 4.5; i++) accent = mix(accent, INK, 0.12)
  // In dark mode links and buttons sit on a near-black page: lighten until they read.
  let accentDark = brand
  for (let i = 0; i < 20 && contrast(accentDark, NIGHT) < 4.5; i++) accentDark = mix(accentDark, "#ffffff", 0.12)
  return { board: brand, boardInk, accent, accentDark, paper, paper2: mix(paper, brand, 0.08), rule: mix(paper, brand, 0.22), ink: INK, night: NIGHT }
}

const SCHEMA_TYPES = { hotel: "LodgingBusiness", shop: "Store", clinic: "MedicalClinic", restaurant: "Restaurant", salon: "BeautySalon", service: "LocalBusiness" }

/** The notice bars: `notice` is one { text, from, until } or a list of them (one ending, the next waiting). */
export const noticesOf = (site) => (site.notice == null ? [] : Array.isArray(site.notice) ? site.notice : [site.notice])

/** Check site.json before building; returns a list of problems (empty = fine). */
export function validate(site) {
  const errs = []
  const need = (cond, msg) => { if (!cond) errs.push(msg) }
  need(site.name, "name is required")
  need(Array.isArray(site.languages) && site.languages.length, "languages needs at least one of: " + Object.keys(LANGS).join(", "))
  for (const [i, n] of noticesOf(site).entries()) {
    const at = Array.isArray(site.notice) ? `notice[${i}]` : "notice"
    need(n?.text, `${at} is { "text": ..., "from": "2026-12-20", "until": "2027-01-05" } (dates optional); several go in a list`)
    for (const k of ["from", "until"]) if (n?.[k] != null) need(isDate(n[k]), `${at}.${k} is a date like 2026-12-24`)
    if (isDate(n?.from) && isDate(n?.until)) need(n.from <= n.until, `${at}.from is after ${at}.until`)
  }
  if (site.closures != null) {
    need(Array.isArray(site.closures), 'closures is a list: [{ "from": "2026-12-25", "until": "2026-12-26", "note": "Christmas" }]')
    ;(Array.isArray(site.closures) ? site.closures : []).forEach((c, i) => {
      need(isDate(c?.from), `closures[${i}].from is a date like 2026-12-25`)
      if (c?.until != null) need(isDate(c.until) && c.until >= c.from, `closures[${i}].until is a date on or after from`)
      if (c?.hours != null) need(Array.isArray(c.hours) && c.hours.length && c.hours.every((s) => Array.isArray(s) && s.length === 2 && s.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) && s[0] < s[1]), `closures[${i}].hours are the hours open that day, like [["07:00", "14:00"]] (leave it out for closed all day)`)
    })
  }
  if (site.booking != null) {
    need(["stay", "appointment", "table"].includes(site.booking.kind), 'booking.kind is "stay" (hotel, guesthouse), "appointment" (clinic, salon) or "table" (restaurant)')
    need(site.whatsapp, "booking needs `whatsapp`: requests are sent there")
    if (site.booking.services) need(Array.isArray(site.booking.services) && site.booking.services.length, "booking.services is a list of what can be booked")
  }
  if (site.tables != null) {
    const tb = site.tables
    need(["table", "room"].includes(tb.kind ?? "table"), 'tables.kind is "table" or "room"')
    need(tb.names ? Array.isArray(tb.names) && tb.names.length && tb.names.every((n) => /^[\p{L}\p{N} -]{1,12}$/u.test(String(n))) && new Set(tb.names.map(String)).size === tb.names.length
      : Number.isInteger(tb.count) && tb.count >= 1 && tb.count <= 200, 'tables is { "count": 12 } or { "names": ["1", "Terrace 2"] }: names up to 12 letters or digits, no repeats')
    need(site.domain, "tables need `domain`: the QR codes must point to the live site")
    need(site.whatsapp, "tables need `whatsapp`: orders are sent there")
  }
  if (site.menu != null) {
    const ok = Array.isArray(site.menu.groups) && site.menu.groups.length > 0
    need(ok, 'menu is { "title": ..., "groups": [{ "name": ..., "items": [{ "name": ..., "price": ... }] }] }')
    if (ok) site.menu.groups.forEach((g, i) => need(g?.name && Array.isArray(g.items) && g.items.length && g.items.every((it) => it?.name), `menu.groups[${i}] needs a name and items, each with a name`))
  }
  if (site.preview != null) need(typeof site.preview?.by === "string" && site.preview.by.trim(), 'preview is { "by": "your name", "contact": "+91 ..." }: a preview says who made it')
  if (site.offer != null) need(Array.isArray(site.offer.items) && site.offer.items.every((it) => it && it.name), 'offer is { "items": [{ "name": ..., "price": ..., "note": ... }] }')
  if (site.proofread != null) need(Array.isArray(site.proofread) && site.proofread.every((l) => site.languages?.includes(l)), 'proofread lists the languages a native speaker has read, from "languages", like ["pt"]')
  for (const l of site.languages ?? []) {
    if (LANGS[l]) continue
    const own = site.labels?.[l]
    if (!own) { errs.push(`language "${l}" is not built in (${Object.keys(LANGS).join(", ")}): write its labels under "labels": { "${l}": { ... } } (see SKILL.md)`); continue }
    const missing = [...REQUIRED_LABELS, ...(site.closures?.length ? ["closedDates"] : []), ...(site.closures?.some((c) => c.hours) ? ["specialHours"] : []), ...(site.menu ? ["fullList"] : []), ...(site.whatsapp ? ["stickerChat", "scanToChat"] : []), ...(site.maps?.placeId ? ["reviewAsk", "scanToReview"] : site.maps?.cid ? ["findUs"] : []), ...(site.booking ? ["bookStay", "bookAppointment", "bookTable", "bookNote", "date", "yourName", "nameLine", "sendRequest", "msgStay", "msgAppointment", "msgTable", "checkIn", "checkOut", "guests", "people", "time", "partOfDay", "morning", "afternoon", "evening", "service", "anyService"] : []), ...(site.tables ? ["orderMessage", "orderHint", "scanToOrder", site.tables.kind === "room" ? "roomN" : "tableN"] : [])].filter((k) => own[k] == null)
    need(!missing.length, `labels.${l} is missing: ${missing.join(", ")}`)
    if (own.days) need(Array.isArray(own.days) && own.days.length === 7, `labels.${l}.days needs the 7 day names, Monday first`)
    if (own.clock) need(["12", "24", "h", "dot"].includes(own.clock), `labels.${l}.clock is one of "12", "24", "h", "dot"`)
  }
  need(SCHEMA_TYPES[site.trade], `trade must be one of: ${Object.keys(SCHEMA_TYPES).join(", ")}`)
  if (site.layout != null) need(LAYOUTS[site.layout], `layout is one of: ${Object.keys(LAYOUTS).join(", ")} (leave it out and the trade picks one)`)
  need(site.phone || site.whatsapp, "give a phone or a whatsapp number so visitors can reach the business")
  const country = site.country ?? "IN"
  const C = countryOf(site)
  need(C, `country "${country}" is not a two-letter country code (like "BR", "AE", "MX")`)
  if (C?.generic) {
    need(site.timezone && isTimeZone(site.timezone), `${C.name} is not one of placepage's tuned countries (${Object.keys(COUNTRIES).join(", ")}), so give "timezone", like "Asia/Dubai"`)
    need(isCurrency(site.currency), `${C.name}: give "currency" as a 3-letter code, like "AED"`)
    for (const k of ["phone", "whatsapp"]) if (site[k]) need(normalizePhone(site[k], country), `${k} "${site[k]}": outside ${Object.keys(COUNTRIES).join(", ")}, write numbers with the country code, like +971 50 123 4567`)
  } else if (C) {
    for (const k of ["phone", "whatsapp"]) if (site[k]) need(normalizePhone(site[k], country), `${k} "${site[k]}" is not a ${C.name} number; write it with the country code, like ${C.sample}`)
    if (site.timezone) need(C.tz.includes(site.timezone), `timezone must be one of ${C.name}'s: ${C.tz.join(", ")}`)
    const pc = site.address?.postcode ?? site.address?.pincode
    if (pc) need(C.postcode.test(String(pc)), `address.postcode "${pc}" does not look like a ${C.name} post code (${C.postcodeHint})`)
  }
  if (site.upi) errs.push('upi moved into pay: write "pay": { "upi": { "id": "...", "qr": "..." } }')
  errs.push(...validatePay(site))
  need(site.address?.locality && site.address?.city, "address.locality and address.city are required")
  for (const l of site.languages ?? []) {
    const lm = t(site.address?.landmark, l)
    if (lm) need([...lm].length <= 80, `address.landmark (${l}) is over 80 characters: one landmark people know ("opposite the Ganesha temple"), the steps go in address.way`)
  }
  const way = site.address?.way
  if (way !== undefined) {
    need(Array.isArray(way) && way.length >= 1 && way.length <= 4, "address.way is 1 to 4 short steps, from a place everyone knows (a bus stop, a station) to the door")
    for (const [i, s] of (Array.isArray(way) ? way : []).entries()) for (const l of site.languages ?? []) need(t(s, l) && [...t(s, l)].length <= 140, `address.way[${i}] needs a ${l} text under 140 characters`)
  }
  if (site.map?.embed) need(/^https:\/\/www\.google\.com\/maps\/embed\?/.test(site.map.embed), "map.embed must be the src of Google Maps' Share > Embed a map code (https://www.google.com/maps/embed?...)")
  for (const [day, spans] of Object.entries(site.hours ?? {})) {
    need(DAY_KEYS.includes(day), `hours: unknown day "${day}" (use ${DAY_KEYS.join(", ")})`)
    for (const s of spans ?? []) need(Array.isArray(s) && s.length === 2 && s.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) && s[0] < s[1], `hours.${day}: each span is ["HH:MM", "HH:MM"], opening before closing`)
  }
  if (site.brand?.color) { try { palette(site.brand.color) } catch (e) { errs.push(e.message) } }
  for (const [i, p] of (site.photos ?? []).entries()) need(p.src && p.alt, `photos[${i}] needs src and alt (alt describes the photo for blind visitors and Google)`)
  return errs
}

/** schema.org LocalBusiness JSON-LD for the page. */
export function jsonLd(site, lang, pageUrl) {
  const a = site.address
  const ld = {
    "@context": "https://schema.org",
    "@type": SCHEMA_TYPES[site.trade],
    name: t(site.name, lang),
    description: t(site.tagline, lang) || undefined,
    telephone: site.phone ? telLink(site.phone, site.country).slice(4) : undefined,
    url: pageUrl || undefined,
    image: site.photos?.length && pageUrl ? new URL(`photos/${basename(site.photos[0].src)}`, pageUrl).href : undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: t(a.street, "en") || undefined,
      addressLocality: [t(a.locality, "en"), t(a.city, "en")].join(", "),
      addressRegion: a.state || undefined,
      postalCode: a.postcode ?? a.pincode ?? undefined,
      addressCountry: site.country ?? "IN",
    },
    geo: site.geo && !site.geo.approximate ? { "@type": "GeoCoordinates", latitude: site.geo.lat, longitude: site.geo.lng } : undefined,
    hasMenu: site.menu && pageUrl && site.trade === "restaurant" ? new URL("menu/", pageUrl).href : undefined,
    hasMap: site.maps?.cid ? `https://maps.google.com/?cid=${site.maps.cid}` : undefined,
    openingHoursSpecification: Object.entries(site.hours ?? {}).flatMap(([d, spans]) =>
      spans.map(([opens, closes]) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${LANGS.en.days[DAY_KEYS.indexOf(d)]}`, opens, closes }))),
    specialOpeningHoursSpecification: (site.closures ?? []).filter((c) => (c.until ?? c.from) >= new Date().toISOString().slice(0, 10))
      .flatMap((c) => (c.hours ?? [["00:00", "00:00"]]).map(([opens, closes]) => ({ "@type": "OpeningHoursSpecification", opens, closes, validFrom: c.from, validThrough: c.until ?? c.from }))),
    paymentAccepted: site.pay ? payNames(site).join(", ") : undefined,
    currenciesAccepted: countryOf(site)?.currency,
    sameAs: site.sameAs?.length ? site.sameAs : undefined,
  }
  return JSON.stringify(ld, (k, v) => (v === undefined || (Array.isArray(v) && !v.length) ? undefined : v))
}

// ---------- icons ----------

const ICON = {
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M5 3h3.5l1.8 4.6-2.3 1.5a12 12 0 0 0 6.9 6.9l1.5-2.3L21 15.5V19a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></g></svg>',
  route: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></g></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></g></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M7 17 17 7M9 7h8v8"/></svg>',
}

// ---------- page ----------

function pagePath(site, lang) {
  return lang === site.languages[0] ? "" : `${lang}/`
}

/** The table or room names: { count: 12 } -> "1".."12", or { names: ["1", "Terrace 2"] }. */
export function tableNames(site) {
  const tb = site.tables
  if (!tb) return []
  return tb.names ? tb.names.map(String) : Array.from({ length: tb.count }, (_, i) => String(i + 1))
}

/** "7" -> "Table 7"; a named table ("Terrace 2") keeps its own name. */
export const placeLabel = (site, L, n) => (/^\d+$/.test(n) ? fill(site.tables.kind === "room" ? L.roomN : L.tableN, { n }) : n)

/** The address a table's QR code opens: the menu when there is one, else the home page. */
export function tableUrl(site, name) {
  return new URL(`${site.menu ? "menu/" : ""}?t=${encodeURIComponent(name)}`, site.domain).href
}

const BOOK = { stay: ["bookStay", "msgStay"], appointment: ["bookAppointment", "msgAppointment"], table: ["bookTable", "msgTable"] }

/**
 * A booking request with no server: the form writes the request out and opens WhatsApp with it
 * (template/app.js). The message lines are the visible field labels, so it reads in the page's language.
 */
function bookingForm(site, lang, L, name) {
  const bk = site.booking
  if (!bk || !site.whatsapp) return ""
  const field = (id, label, input, line) => `<p class="field"${line ? ` data-line="${esc(line)}"` : ""}><label for="bk-${id}">${esc(label)}</label>${input}</p>`
  const text = (id, type, extra = "") => `<input id="bk-${id}" name="${id}" type="${type}" required${extra}>`
  const count = (id, max) => `<select id="bk-${id}" name="${id}">${Array.from({ length: max }, (_, i) => `<option${i === 1 ? " selected" : ""}>${i + 1}</option>`).join("")}</select>`
  const fields = {
    stay: [field("in", L.checkIn, text("in", "date")), field("out", L.checkOut, text("out", "date")), field("guests", L.guests, count("guests", bk.maxGuests ?? 10))],
    table: [field("date", L.date, text("date", "date")), field("time", L.time, text("time", "time")), field("people", L.people, count("people", bk.maxGuests ?? 12))],
    appointment: [field("date", L.date, text("date", "date")),
      field("part", L.partOfDay, `<select id="bk-part" name="part"><option>${esc(L.morning)}</option><option>${esc(L.afternoon)}</option><option>${esc(L.evening)}</option></select>`),
      ...(bk.services ? [field("service", L.service, `<select id="bk-service" name="service">${bk.services.map((s) => `<option>${esc(t(s, lang))}</option>`).join("")}<option>${esc(L.anyService)}</option></select>`)] : [])],
  }[bk.kind]
  const [heading, intro] = BOOK[bk.kind]
  return `<h2 id="book-h">${esc(L[heading])}</h2>
      <form class="book-form" data-book data-to="${esc(normalizePhone(site.whatsapp, site.country ?? "IN") ?? "")}" data-intro="${esc(fill(L[intro], { name }))}">
        <div class="fields">${fields.join("")}${field("name", L.yourName, text("name", "text", ' autocomplete="name" maxlength="60"'), L.nameLine)}</div>
        <p class="book-send"><button class="btn btn-wa" type="submit">${ICON.whatsapp}<span>${esc(L.sendRequest)}</span></button></p>
        <p class="book-note">${esc(L.bookNote)}</p>
      </form>`
}

/** Every page the site has: [lang, folder, kind]. The menu page sits under each language's folder. */
export function pagesOf(site) {
  return site.languages.flatMap((l) => [[l, pagePath(site, l), "home"], ...(site.menu ? [[l, pagePath(site, l) + "menu/", "menu"]] : [])])
}

const slug = (s, i) => (String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "g") + "-" + (i + 1)

function priceItems(items, lang) {
  return items.map((it) => `
        <li><span class="item">${esc(t(it.name, lang))}</span>${it.price ? `<span class="leader" aria-hidden="true"></span><span class="price">${esc(t(it.price, lang))}</span>` : ""}${it.note ? `<span class="note">${esc(t(it.note, lang))}</span>` : ""}</li>`).join("")
}

/** The full menu, catalogue or service list: one block per group, a row of jump links on top. */
function menuMain(site, lang, L) {
  const groups = site.menu.groups.map((g, i) => ({ ...g, id: slug(t(g.name, "en") || t(g.name, lang), i) }))
  const jump = groups.length > 1 ? `
  <nav class="menu-jump" aria-label="${esc(t(site.menu.title, lang) || L.offer)}"><div class="wrap"><ul>${groups.map((g) =>
    `<li><a href="#${g.id}">${esc(t(g.name, lang))}</a></li>`).join("")}</ul></div></nav>` : ""
  return jump + groups.map((g) => `
  <section class="menu-group side" id="${g.id}" aria-labelledby="${g.id}-h">
    <div class="wrap">
      <div class="menu-group-head"><h2 id="${g.id}-h">${esc(t(g.name, lang))}</h2>${g.note ? `<p class="menu-group-note">${esc(t(g.note, lang))}</p>` : ""}</div>
      <ul class="pricelist">${priceItems(g.items, lang)}
      </ul>
    </div>
  </section>`).join("")
}

function mapBlock(site, L) {
  if (site.map?.embed) {
    return `<iframe class="map" src="${esc(site.map.embed)}" title="${esc(L.visit)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`
  }
  if (site.geo) {
    const { lat, lng } = site.geo
    const d = site.geo.approximate ? 0.012 : 0.004
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik${site.geo.approximate ? "" : `&marker=${lat},${lng}`}`
    return `<iframe class="map" src="${esc(src)}" title="${esc(L.visit)}" loading="lazy"></iframe>
      <p class="map-note">${site.geo.approximate ? esc(L.approx) + " " : ""}Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors</p>`
  }
  return ""
}

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"))
const utc = (iso) => new Date(iso + "T00:00:00Z")

/** The locale for dates: the page's language as written in the shop's country (en + IN -> en-IN: "14 January"). */
export const dateLocale = (site, L) => (L.htmlLang.includes("-") ? L.htmlLang : `${L.htmlLang}-${site.country ?? "IN"}`)

/** "14 – 15 January" in the page's language; the year only when it is not the build year. */
export function dateRange(from, until, htmlLang) {
  const opts = { day: "numeric", month: "long", timeZone: "UTC" }
  if (utc(from).getUTCFullYear() !== new Date().getUTCFullYear()) opts.year = "numeric"
  const f = new Intl.DateTimeFormat(htmlLang, opts)
  return !until || until === from ? f.format(utc(from)) : f.formatRange(utc(from), utc(until))
}

/** Holiday closures under the hours table; the page hides the ones already past. */
function closuresList(site, lang, L) {
  if (!site.closures?.length) return ""
  return `<ul class="closures">${site.closures.map((c) => `<li data-until="${c.until ?? c.from}">${esc(c.hours
    ? fill(L.specialHours, { dates: dateRange(c.from, c.until, dateLocale(site, L)), hours: c.hours.map(([o, e]) => `${formatTime(o, L.clock)} – ${formatTime(e, L.clock)}`).join(", ") })
    : fill(L.closedDates, { dates: dateRange(c.from, c.until, dateLocale(site, L)) }))}${c.note ? ` · ${esc(t(c.note, lang))}` : ""}</li>`).join("")}</ul>`
}

function hoursTable(site, L) {
  if (!site.hours) return ""
  const rows = DAY_KEYS.map((d, i) => {
    const spans = site.hours[d] ?? []
    const text = spans.length ? spans.map(([o, c]) => esc(`${formatTime(o, L.clock)} – ${formatTime(c, L.clock)}`)).join("<br>") : esc(L.closed)
    return `<tr data-day="${i}"><th scope="row">${esc(L.days[i])}</th><td>${text}</td></tr>`
  }).join("")
  return `<table class="hours"><caption>${esc(L.hours)}</caption><tbody>${rows}</tbody></table>`
}

/** "Name · Area, City", trimmed to what Google shows (about 60 characters). */
export function pageTitle(name, locality, city) {
  const area = String(locality ?? "").split(",").map((s) => s.trim()).filter(Boolean).pop()
  for (const tail of [[area, city], [city], []]) {
    const s = [name, tail.filter(Boolean).join(", ")].filter(Boolean).join(" · ")
    if ([...s].length <= 60 || !tail.length) return s
  }
}

function favicon(name, pal) {
  const letter = esc([...String(name).trim()][0] ?? "")
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${pal.board}"/><text x="32" y="45" font-family="system-ui,sans-serif" font-size="38" font-weight="800" text-anchor="middle" fill="${pal.boardInk}">${letter}</text></svg>`
  return "data:image/svg+xml," + encodeURIComponent(svg)
}

export function render(site, lang, { pageUrl, sizes = {}, kind = "home", share = {} } = {}) {
  const L = langFor(site, lang)
  const name = t(site.name, lang)
  const tagline = t(site.tagline, lang)
  const layout = layoutOf(site)
  const pal = palette(site.brand?.color ?? "#b3261e", layout)
  const isMenu = kind === "menu"
  const sub = isMenu ? "menu/" : ""
  const base = (pagePath(site, lang) ? "../" : "") + (isMenu ? "../" : "")
  const home = isMenu ? "../" : "./"
  const menuTitle = site.menu ? t(site.menu.title, lang) || L.offer : null
  const links = mapsLinks({
    name: t(site.name, "en"),
    cid: site.maps?.cid,
    lat: site.geo && !site.geo.approximate ? site.geo.lat : null,
    lng: site.geo && !site.geo.approximate ? site.geo.lng : null,
    address: [t(site.address.street, "en"), t(site.address.locality, "en"), t(site.address.city, "en")].filter(Boolean).join(", "),
  })
  const wa = site.whatsapp ? whatsappLink(site.whatsapp, fill(t(site.whatsappMessage, lang) || L.message, { name }), site.country) : null
  const tel = site.phone ? telLink(site.phone, site.country) : null
  const postcode = site.address.postcode ?? site.address.pincode
  const address = [t(site.address.street, lang), t(site.address.locality, lang), `${t(site.address.city, lang)}${postcode ? " " + postcode : ""}`].filter(Boolean)
  const [lead, ...more] = site.photos ?? []
  const dims = (src) => { const d = sizes[basename(src)]; return d ? ` width="${d.width}" height="${d.height}"` : "" }
  const photo = (p, cls, eager) => `<img class="${cls}" src="${base}photos/${esc(basename(p.src))}" alt="${esc(t(p.alt, lang))}"${dims(p.src)} ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`

  const langSwitch = site.languages.length > 1
    ? `<nav class="langs" aria-label="${esc(L.menu)}">${site.languages.map((l) =>
        l === lang ? `<span aria-current="page" lang="${langFor(site, l).htmlLang}">${esc(langFor(site, l).label)}</span>`
                   : `<a href="${base}${pagePath(site, l)}${sub}" lang="${langFor(site, l).htmlLang}" hreflang="${langFor(site, l).htmlLang}">${esc(langFor(site, l).label)}</a>`).join("")}</nav>`
    : ""

  const shortList = site.offer?.items?.length ? site.offer.items : site.menu ? site.menu.groups.flatMap((g) => g.items).slice(0, 6) : []
  const offer = shortList.length ? `
  <section class="offer side" aria-labelledby="offer-h">
    <div class="wrap">
      <h2 id="offer-h">${esc(t(site.offer?.title, lang) || menuTitle || L.offer)}</h2>
      <div>
        <ul class="pricelist">${priceItems(shortList, lang)}
        </ul>
        ${site.menu ? `<p class="more"><a class="btn btn-board" href="menu/">${esc(L.fullList)}${ICON.arrow}</a></p>` : ""}
      </div>
    </div>
  </section>` : ""

  const form = bookingForm(site, lang, L, name)
  const booking = form ? `
  <section class="book side" id="book" aria-labelledby="book-h">
    <div class="wrap">
      ${form}
    </div>
  </section>` : ""
  const gallery = more.length ? `
  <section class="photos" aria-labelledby="photos-h">
    <div class="wrap">
      <h2 id="photos-h">${esc(L.photos)}</h2>
      <div class="gallery">${more.map((p) => photo(p, "", false)).join("")}</div>
    </div>
  </section>` : ""

  const pay = renderPay(site, lang, L, { esc, icon: ICON, photoSrc: (src) => `${base}photos/${esc(basename(src))}` })

  const writeReview = site.maps?.placeId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(site.maps.placeId)}` : null
  const reviews = site.maps?.cid || writeReview ? `
  <section class="reviews side" aria-labelledby="rev-h">
    <div class="wrap">
      <h2 id="rev-h">${esc(L.reviews)}</h2>
      <p class="review-links">
        <a class="btn btn-quiet" href="${esc(links.open)}" rel="noopener">${ICON.star}<span>${esc(L.reviewsRead)}</span></a>
        ${writeReview ? `<a class="btn btn-quiet" href="${esc(writeReview)}" rel="noopener">${ICON.arrow}<span>${esc(L.reviewsWrite)}</span></a>` : ""}
      </p>
    </div>
  </section>` : ""

  const disclaimer = t(site.disclaimer, lang)
  const status = site.hours ? `<p class="status" data-status hidden></p>` : ""
  const alternates = pageUrl ? site.languages.map((l) =>
    `<link rel="alternate" hreflang="${langFor(site, l).htmlLang}" href="${esc(new URL(pagePath(site, l) + sub, site.domain).href)}">`).join("") : ""
  const title = isMenu ? [...`${menuTitle} · ${name}`].length <= 60 ? `${menuTitle} · ${name}` : menuTitle : pageTitle(name, t(site.address.locality, lang), t(site.address.city, lang))

  const find = `<h2 id="visit-h">${esc(L.visit)}</h2>
        <address>${address.map(esc).join("<br>")}</address>
        ${site.address.landmark ? `<p class="landmark">${ICON.route}<span>${esc(t(site.address.landmark, lang))}</span></p>` : ""}
        ${site.address.way ? `<ol class="way">${site.address.way.map((s) => `<li>${esc(t(s, lang))}</li>`).join("")}</ol>` : ""}
        <p class="visit-actions"><a class="btn btn-board" href="${esc(links.directions)}" rel="noopener">${ICON.route}<span>${esc(L.directions)}</span></a>${L.listen ? `<button class="btn btn-quiet" type="button" data-listen data-stop="${esc(L.stopListening)}" hidden>${ICON.sound}<span>${esc(L.listen)}</span></button>` : ""}</p>`
  const times = hoursTable(site, L) + closuresList(site, lang, L)
  const visit = `<section class="visit" aria-labelledby="visit-h">
    <div class="wrap visit-grid">
      <div>
        ${find}
        ${times}
      </div>
      <div>${mapBlock(site, L)}</div>
    </div>
  </section>`
  const waButton = wa ? `<a class="btn btn-wa" href="${esc(wa)}">${ICON.whatsapp}<span>${esc(L.whatsapp)}</span></a>` : ""
  const callButton = (cls) => tel ? `<a class="btn ${cls}" href="${esc(tel)}">${ICON.phone}<span>${esc(L.call)}</span></a>` : ""

  /** The menu layout: the panel, then a taste of every group of the menu, then the rest of the page. */
  const menuHome = () => {
    const inMenu = new Set((site.menu?.groups ?? []).flatMap((g) => g.items.map((it) => t(it.name, lang))))
    const extra = (site.offer?.items ?? []).filter((it) => !inMenu.has(t(it.name, lang)))
    const groups = [...(extra.length ? [{ name: site.menu ? site.offer.title : null, items: extra }] : []), ...(site.menu?.groups ?? []).map((g) => ({ ...g, items: g.items.slice(0, 5) }))]
    const list = groups.length ? `
      <section class="offer" aria-labelledby="offer-h">
        <div class="wrap">
          <h2 id="offer-h">${esc(menuTitle || t(site.offer?.title, lang) || L.offer)}</h2>
          <div class="card-groups${groups.length === 1 ? " one" : ""}">${groups.map((g) => `
            <div class="card-group">${g.name ? `<h3>${esc(t(g.name, lang))}</h3>` : ""}${g.note ? `<p class="card-note">${esc(t(g.note, lang))}</p>` : ""}
              <ul class="pricelist">${priceItems(g.items, lang)}
              </ul>
            </div>`).join("")}
          </div>
          ${site.menu ? `<p class="more"><a class="btn btn-board" href="menu/">${esc(L.fullList)}${ICON.arrow}</a></p>` : ""}
        </div>
      </section>` : ""
    return `
  <div class="split">
    <section class="panel${lead ? " has-photo" : ""}">
      ${langSwitch}
      ${lead ? `<figure class="panel-photo">${photo(lead, "", true)}</figure>` : ""}
      <div class="panel-main" data-enter>
        <h1>${esc(name)}</h1>
        ${tagline ? `<p class="tagline">${esc(tagline)}</p>` : ""}
        ${status}
        <p class="actions">${waButton}${site.booking ? `<a class="btn btn-on-board btn-book" href="#book"><span>${esc(L[BOOK[site.booking.kind][0]])}</span></a>` : callButton("btn-on-board")}</p>
      </div>
      <div class="panel-foot" aria-hidden="true">
        <p>${address.map(esc).join("<br>")}</p>
        ${site.phone || site.whatsapp ? `<p class="board-phone">${esc(site.phone || site.whatsapp)}</p>` : ""}
      </div>
    </section>
    <div class="flow">${list}${booking}${gallery}
      ${visit}
      ${pay}
      ${reviews}
    </div>
  </div>
</main>`
  }

  /** The place layout: photo, serif name, and what a guest needs next (the form, the hours, else the address) in a card. */
  const placeHome = () => {
    const card = form ? form : times ? times : `<p class="board-address">${address.map(esc).join("<br>")}</p>${site.phone || site.whatsapp ? `<p class="board-phone">${esc(site.phone || site.whatsapp)}</p>` : ""}`
    const tiles = shortList.length && shortList.length <= 6 && !site.menu
    return `
  <section class="place-hero${lead ? " has-photo" : ""}">
    ${lead ? `<figure class="place-photo">${photo(lead, "", true)}</figure>` : ""}
    <div class="wrap place-top">
      <div class="place-intro" data-enter>
        <h1>${esc(name)}</h1>
        ${tagline ? `<p class="tagline">${esc(tagline)}</p>` : ""}
        ${status}
        <p class="actions">${waButton}${callButton("btn-quiet")}</p>
      </div>
      <div class="place-card"${form ? ' id="book" role="group" aria-labelledby="book-h"' : ""}>${card}</div>
    </div>
  </section>${gallery}${tiles ? `
  <section class="offer" aria-labelledby="offer-h">
    <div class="wrap">
      <h2 id="offer-h">${esc(t(site.offer?.title, lang) || L.offer)}</h2>
      <ul class="tiles">${priceItems(shortList, lang)}
      </ul>
    </div>
  </section>` : offer}
  <section class="visit" aria-labelledby="visit-h">
    <div class="wrap">
      <div class="place-visit">
        <div>${find}</div>
        ${form && times ? `<div>${times}</div>` : ""}
      </div>
      ${mapBlock(site, L)}
    </div>
  </section>
  ${pay}
  ${reviews}
</main>`
  }

  return `<!doctype html>
<html lang="${L.htmlLang}" data-script="${L.script}" data-layout="${layout}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(isMenu ? `${menuTitle}: ${name}, ${t(site.address.locality, lang)}. ${site.menu.groups.map((g) => t(g.name, lang)).join(", ")}.` : t(site.description, lang) || tagline || name)}">
<meta name="theme-color" content="${pal.board}">
<meta name="color-scheme" content="light dark">${site.preview ? `
<meta name="robots" content="noindex">` : ""}
${pageUrl ? `<link rel="canonical" href="${esc(pageUrl)}">${alternates}` : ""}
<meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(tagline)}">
<meta property="og:type" content="website">
<link rel="icon" href="${favicon(name, pal)}">
${pageUrl ? `<meta property="og:url" content="${esc(pageUrl)}">\n<meta property="og:locale" content="${esc(dateLocale(site, L).replace("-", "_"))}">` : ""}${pageUrl && share[lang] ? `
<meta property="og:image" content="${esc(new URL(share[lang], site.domain).href)}">
<meta property="og:image:width" content="${CARD.width}">
<meta property="og:image:height" content="${CARD.height}">
<meta property="og:image:alt" content="${esc([name, tagline].filter(Boolean).join(": "))}">
<meta name="twitter:card" content="summary_large_image">` : lead && pageUrl ? `
<meta property="og:image" content="${esc(new URL(`photos/${basename(lead.src)}`, site.domain).href)}">` : ""}
<link rel="preload" href="${base}fonts/${LAYOUTS[layout].display[L.script] ?? LAYOUTS[layout].display.latin}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${base}fonts/${L.script === "kannada" ? "noto-sans-kannada-var" : L.script === "devanagari" ? "hind-devanagari-400" : "hind-latin-400"}.woff2" as="font" type="font/woff2" crossorigin>
${(noticesOf(site).length || site.preview) && L.script !== "kannada" ? `<link rel="preload" href="${base}fonts/${L.script === "devanagari" ? "hind-devanagari-600" : "hind-latin-600"}.woff2" as="font" type="font/woff2" crossorigin>` : ""}
<link rel="stylesheet" href="${base}style.css">
<style>:root{--board:${pal.board};--board-ink:${pal.boardInk};--accent:${pal.accent}}@media (prefers-color-scheme:dark){:root{--accent:${pal.accentDark}}}${layout === "sign" ? "" : `@media (prefers-color-scheme:light){:root{--paper:${pal.paper};--paper-2:${pal.paper2};--rule:${pal.rule}}}`}</style>
${isMenu || site.preview ? "" : `<script type="application/ld+json">${jsonLd(site, lang, pageUrl).replace(/</g, "\\u003c")}</script>`}
</head>
<body>
<a class="skip" href="#main">${esc(L.skip)}</a>${site.preview ? `
<p class="preview-bar">${esc(fill(L.previewBar, { name, by: site.preview.by }))}${site.preview.contact ? ` · ${esc(site.preview.contact)}` : ""}</p>` : ""}${noticesOf(site).map((n) => `
<p class="notice" data-notice${n.from ? ` data-from="${n.from}"` : ""}${n.until ? ` data-until="${n.until}"` : ""}${n.from || n.until ? " hidden" : ""}>${esc(t(n.text, lang))}</p>${n.from || n.until ? `<script>(function(n){var d=new Intl.DateTimeFormat("en-CA",{timeZone:${JSON.stringify(timeZoneOf(site))}}).format(new Date());if((!n.dataset.from||n.dataset.from<=d)&&(!n.dataset.until||d<=n.dataset.until))n.hidden=false})(document.currentScript.previousElementSibling)</script>` : ""}`).join("")}
${layout === "menu" && !isMenu ? "" : `<header class="top wrap">
  ${isMenu ? `<a class="mark" href="${home}">${esc(name)}</a>` : `<span class="mark">${esc(name)}</span>`}
  ${langSwitch}
</header>
`}<main id="main">${site.tables ? `
  <p class="table-note" data-table hidden></p>` : ""}${isMenu ? `
  <section class="hero menu-hero">
    <div class="wrap">
      <div class="board board-compact" data-enter>
        <div class="board-main">
          <h1>${esc(menuTitle)}</h1>
          <p class="tagline">${esc(name)} · ${esc(t(site.address.locality, lang))}</p>
          ${status}
        </div>
        ${wa ? `<p class="actions"><a class="btn btn-wa" href="${esc(wa)}">${ICON.whatsapp}<span>${esc(L.whatsapp)}</span></a></p>` : ""}
      </div>
    </div>
  </section>${menuMain(site, lang, L)}
</main>` : layout === "menu" ? menuHome() : layout === "place" ? placeHome() : `
  <section class="hero">
    <div class="wrap hero-grid${lead ? "" : " solo"}">
      <div class="board" data-enter>
        <div class="board-main">
          <h1>${esc(name)}</h1>
          ${tagline ? `<p class="tagline">${esc(tagline)}</p>` : ""}
          ${status}
          <p class="actions">
            ${wa ? `<a class="btn btn-wa" href="${esc(wa)}">${ICON.whatsapp}<span>${esc(L.whatsapp)}</span></a>` : ""}
            ${site.booking ? `<a class="btn btn-on-board btn-book" href="#book"><span>${esc(L[BOOK[site.booking.kind][0]])}</span></a>` : tel ? `<a class="btn btn-on-board" href="${esc(tel)}">${ICON.phone}<span>${esc(L.call)}</span></a>` : ""}
          </p>
        </div>
        ${lead ? "" : `<div class="board-side" aria-hidden="true">
          <p class="board-address">${address.map(esc).join("<br>")}</p>
          ${site.phone || site.whatsapp ? `<p class="board-phone">${esc(site.phone || site.whatsapp)}</p>` : ""}
        </div>`}
      </div>
      ${lead ? `<figure class="storefront">${photo(lead, "", true)}</figure>` : ""}
    </div>
  </section>
  ${booking}
  ${offer}
  ${gallery}
  ${visit}
  ${pay}
  ${reviews}
</main>`}
<footer class="foot">
  <div class="wrap">
    ${disclaimer ? `<p class="disclaimer">${esc(disclaimer)}</p>` : ""}
    <p><strong>${esc(name)}</strong> · ${address.map(esc).join(", ")}${tel ? ` · <a href="${esc(tel)}">${esc(site.phone)}</a>` : ""}</p>
    <p class="made">Made with <a href="https://github.com/Kushik18/placepage">placepage</a></p>
  </div>
</footer>
<nav class="dock" aria-label="${esc(name)}">
  ${tel ? `<a href="${esc(tel)}">${ICON.phone}<span>${esc(L.call)}</span></a>` : ""}
  ${wa ? `<a class="dock-wa" href="${esc(wa)}">${ICON.whatsapp}<span>WhatsApp</span></a>` : ""}
  <a href="${esc(links.directions)}" rel="noopener">${ICON.route}<span>${esc(L.directions)}</span></a>
</nav>
${`<script>window.PLACEPAGE=${JSON.stringify({
    tables: site.tables ? tableNames(site) : undefined, placeLabel: site.tables ? (site.tables.kind === "room" ? L.roomN : L.tableN) : undefined,
    orderMessage: site.tables ? fill(L.orderMessage, { name, place: "{place}" }) : undefined, orderHint: site.tables ? L.orderHint : undefined,
    hours: site.hours ?? null, tz: timeZoneOf(site), locale: dateLocale(site, L), closures: site.closures?.map((c) => [c.from, c.until ?? c.from, ...(c.hours ? [c.hours] : [])]),
    days: L.days, daysInline: L.daysInline, todayInline: L.todayInline, clock: L.clock, openNow: L.openNow, closedNow: L.closedNow, closesAt: L.closesAt, opensAt: L.opensAt, opensTodayAt: L.opensTodayAt, today: L.today,
  }).replace(/</g, "\\u003c")}</script><script src="${base}app.js" defer></script>
<script>if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("${base}sw.js").catch(() => {})</script>`}
</body>
</html>
`
}

/**
 * Fold-in-half table tents, one per A4 page: the top half is printed upside down, so after folding
 * both sides read the right way up. Each QR opens the menu with the table filled in.
 */
export function renderTents(site) {
  const lang = site.tables.lang ?? site.languages[0]
  const L = langFor(site, lang)
  const name = t(site.name, lang)
  const pal = palette(site.brand?.color ?? "#b3261e")
  const label = site.tables.kind === "room" ? L.roomN : L.tableN
  const host = new URL(site.domain).host
  const panel = (n, flip) => `
    <div class="panel${flip ? " flip" : ""}">
      <p class="tent-name">${esc(name)}</p>
      <div class="tent-body">
        <div class="tent-words"><p class="tent-place">${esc(placeLabel(site, L, n))}</p><p class="tent-scan">${esc(L.scanToOrder)}</p><p class="tent-host">${esc(host)}</p></div>
        <div class="tent-qr">${qrSvg(tableUrl(site, n), { label: esc(tableUrl(site, n)) })}</div>
      </div>
    </div>`
  return `<!doctype html>
<html lang="${L.htmlLang}" data-script="${L.script}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(name)}: ${esc(fill(label, { n: "QR" }))}</title>
<link rel="stylesheet" href="../style.css">
<style>
  :root { --board: ${pal.board}; --board-ink: ${pal.boardInk}; }
  @page { size: A4; margin: 0; }
  body { margin: 0; background: #ddd; color: #1d1a15; }
  .sheet { width: 210mm; height: 297mm; margin: 8mm auto; background: #fff; display: grid; grid-template-rows: 1fr 1fr; break-after: page; position: relative; overflow: hidden; }
  .sheet::after { content: ""; position: absolute; left: 6mm; right: 6mm; top: 50%; border-top: .3mm dashed #999; }
  .panel { padding: 14mm 16mm; display: flex; flex-direction: column; gap: 8mm; }
  .flip { transform: rotate(180deg); }
  .tent-name { margin: 0; background: var(--board); color: var(--board-ink); font: 800 9mm/1.15 var(--display); padding: 5mm 7mm; border-radius: 2mm; }
  .tent-body { flex: 1; display: grid; grid-template-columns: 1fr 72mm; gap: 8mm; align-items: center; }
  .tent-place { margin: 0 0 4mm; font: 800 20mm/1 var(--display); letter-spacing: -.02em; }
  .tent-scan { margin: 0 0 3mm; font: 600 5.6mm/1.35 var(--text); }
  .tent-host { margin: 0; font: 400 4mm/1.3 var(--text); color: #5c5347; }
  .tent-qr svg { width: 72mm; height: 72mm; display: block; }
  @media print { body { background: none; } .sheet { margin: 0; } }
  @media (prefers-color-scheme: dark) { body { background: #333; color: #1d1a15; } }
</style>
</head>
<body>${tableNames(site).map((n) => `
<section class="sheet" aria-label="${esc(placeLabel(site, L, n))}">${panel(n, true)}${panel(n, false)}
</section>`).join("")}
</body>
</html>
`
}

/**
 * The print kit, on A4: a window sticker with a WhatsApp QR code, then four review cards to cut out
 * and hand to happy customers (Google's own write-a-review link when the place id is known).
 */
export function renderKit(site) {
  const lang = site.languages[0]
  const L = langFor(site, lang)
  const name = t(site.name, lang)
  const pal = palette(site.brand?.color ?? "#b3261e")
  const wa = site.whatsapp ? whatsappLink(site.whatsapp, fill(t(site.whatsappMessage, lang) || L.message, { name }), site.country) : null
  const review = site.maps?.placeId ? ["review", `https://search.google.com/local/writereview?placeid=${encodeURIComponent(site.maps.placeId)}`]
    : site.maps?.cid ? ["find", `https://maps.google.com/?cid=${site.maps.cid}`] : null
  if (!wa && !review) return null
  const sticker = wa ? `
<section class="sheet sticker" aria-label="${esc(L.stickerChat)}">
  <p class="k-name">${esc(name)}</p>
  <p class="k-ask">${esc(L.stickerChat)}</p>
  <div class="k-qr">${qrSvg(wa)}</div>
  <p class="k-hint">${esc(L.scanToChat)}</p>
  <p class="k-num">${esc(site.whatsapp)}</p>
</section>` : ""
  const card = review ? `
  <div class="card">
    <p class="c-name">${esc(name)}</p>
    <p class="c-ask">${esc(review[0] === "review" ? L.reviewAsk : L.findUs)}</p>
    <div class="c-qr">${qrSvg(review[1])}</div>
    ${review[0] === "review" ? `<p class="c-hint">${esc(L.scanToReview)}</p>` : ""}
  </div>` : ""
  return `<!doctype html>
<html lang="${L.htmlLang}" data-script="${L.script}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(name)}: print kit</title>
<link rel="stylesheet" href="../style.css">
<style>
  :root { --board: ${pal.board}; --board-ink: ${pal.boardInk}; }
  @page { size: A4; margin: 0; }
  body { margin: 0; background: #ddd; color: #1d1a15; }
  .sheet { width: 210mm; height: 297mm; margin: 8mm auto; background: #fff; break-after: page; box-sizing: border-box; overflow: hidden; }
  .sticker { padding: 18mm; display: flex; flex-direction: column; align-items: center; text-align: center; border: 6mm solid var(--board); }
  .k-name { margin: 0; font: 800 15mm/1.05 var(--display); letter-spacing: -.02em; }
  .k-ask { margin: 8mm 0 0; font: 800 10mm/1.15 var(--display); color: #0b6b34; }
  .k-qr svg { width: 125mm; height: 125mm; display: block; margin: 8mm auto 4mm; }
  .k-hint { margin: 0; font: 600 6mm/1.3 var(--text); }
  .k-num { margin: 5mm 0 0; font: 800 11mm/1 var(--display); font-variant-numeric: tabular-nums; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }
  .card { border: .3mm dashed #999; padding: 10mm; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4mm; }
  .c-name { margin: 0; background: var(--board); color: var(--board-ink); font: 800 6mm/1.15 var(--display); padding: 3mm 5mm; border-radius: 1.5mm; align-self: stretch; }
  .c-ask { margin: 2mm 0 0; font: 800 6.4mm/1.2 var(--display); }
  .c-qr svg { width: 62mm; height: 62mm; display: block; }
  .c-hint { margin: 0; font: 600 4.2mm/1.35 var(--text); }
  @media print { body { background: none; } .sheet { margin: 0; } }
</style>
</head>
<body>${sticker}${card ? `
<section class="sheet cards" aria-label="${esc(review[0] === "review" ? L.reviewAsk : L.findUs)}">${card.repeat(4)}
</section>` : ""}
</body>
</html>
`
}

// ---------- build ----------

async function optimisePhoto(from, to) {
  let sharp
  try { sharp = (await import("sharp")).default } catch { sharp = null }
  if (sharp) {
    await sharp(from).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 78, mozjpeg: true }).toFile(to)
    return "optimised"
  }
  await copyFile(from, to)
  const { size } = await stat(to)
  return size > 500_000 ? `copied (${Math.round(size / 1024)} KB: install sharp or compress it, phones on 4G will wait)` : "copied"
}

/** The service worker: pages network-first, everything else from the cache, the cache named after the build. */
export function serviceWorker(files, stamp) {
  let h = 0
  for (const c of stamp + files.join()) h = (h * 31 + c.charCodeAt(0)) | 0
  return `// placepage: keeps this site readable offline. Made by scripts/build.mjs.
const CACHE = "placepage-${(h >>> 0).toString(36)}"
const FILES = ${JSON.stringify(files.map((f) => "./" + f))}
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("placepage-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener("fetch", (e) => {
  const r = e.request
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); return res }).catch(() => caches.match(r).then((m) => m || caches.match("./"))))
    return
  }
  e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)) } return res })))
})
`
}

export async function build(dir, { domain } = {}) {
  const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"))
  if (domain) site.domain = domain // the live demo: links and share cards point where the copy is hosted
  const errs = validate(site)
  if (errs.length) throw new Error("site.json has problems:\n  - " + errs.join("\n  - "))
  const out = join(dir, "dist")
  await rm(out, { recursive: true, force: true }) // start clean: no page, photo or card from an older build goes online
  await mkdir(join(out, "photos"), { recursive: true })
  await mkdir(join(out, "fonts"), { recursive: true })

  await copyFile(join(TEMPLATE, "app.js"), join(out, "app.js"))
  // One stylesheet per site: the shared rules, then the layout's own. The sign's lettering stays out of the other two.
  const layout = layoutOf(site)
  const css = (await readFile(join(TEMPLATE, "style.css"), "utf8")).split("\n")
  await writeFile(join(out, "style.css"), layout === "sign" ? css.join("\n")
    : css.filter((line) => !line.includes("fonts/baloo")).join("\n") + "\n" + (await readFile(join(TEMPLATE, `layout-${layout}.css`), "utf8")))
  const scripts = new Set(["latin", ...site.languages.map((l) => langFor(site, l).script)])
  const others = Object.values(LAYOUTS).filter((l) => l !== LAYOUTS[layout]).map((l) => l.fonts)
  for (const f of await readdir(join(TEMPLATE, "fonts"))) {
    if (others.some((re) => re.test(f))) continue
    if ([...scripts].some((s) => f.includes(`-${s}-`)) || f.includes("-vietnamese-")) await copyFile(join(TEMPLATE, "fonts", f), join(out, "fonts", f))
  }

  const report = []
  const sizes = {}
  for (const p of [...(site.photos ?? []).map((x) => x.src), ...payPhotos(site)]) {
    const to = join(out, "photos", basename(p))
    report.push(`photos/${basename(p)}: ${await optimisePhoto(join(dir, p), to)}`)
    const d = imageSize(await readFile(to))
    if (d) sizes[basename(p)] = d
  }

  // The link preview picture. Without a domain, shared links cannot show one, so do not draw it.
  const share = site.domain ? await makeShareCards(site, out, { pal: palette(site.brand?.color ?? "#b3261e"), display: LAYOUTS[layout].display, photo: site.photos?.[0]?.src }) : {}
  for (const f of Object.values(share)) report.push(`${f} (the picture shown when the link is shared)`)
  if (site.domain && !Object.keys(share).length) report.push("No share card: install Playwright (npm i -D playwright) so shared links show the shop's card")

  const urls = []
  for (const [lang, rel, kind] of pagesOf(site)) {
    const pageUrl = site.domain ? new URL(rel, site.domain).href : null
    if (pageUrl) urls.push(pageUrl)
    await mkdir(join(out, rel), { recursive: true })
    await writeFile(join(out, rel, "index.html"), render(site, lang, { pageUrl, sizes, kind, share }))
    report.push(`${rel}index.html (${lang})`)
  }
  // Works offline after one visit: a phone with no signal at the shop's door still shows the
  // hours, the way and the number. Pages come from the network first, so changes show at once.
  const files = [...pagesOf(site).map(([, rel]) => rel), "style.css", "app.js", ...(await readdir(join(out, "fonts"))).filter((f) => f.endsWith(".woff2") && !f.includes("-vietnamese-")).map((f) => "fonts/" + f)]
  await writeFile(join(out, "sw.js"), serviceWorker(files, JSON.stringify(site)))
  report.push("sw.js (works offline after one visit)")

  const kit = site.preview ? null : renderKit(site) // nothing to print for a shop that has not said yes
  if (kit) {
    await mkdir(join(out, "print"), { recursive: true })
    await writeFile(join(out, "print", "kit.html"), kit)
    report.push("print/kit.html (window sticker, review cards)")
  }
  if (site.tables && !site.preview) {
    await mkdir(join(out, "print"), { recursive: true })
    await writeFile(join(out, "print", "tables.html"), renderTents(site))
    report.push(`print/tables.html (${tableNames(site).length} ${site.tables.kind === "room" ? "room" : "table"} cards)`)
  }
  if (site.preview) await writeFile(join(out, "robots.txt"), "User-agent: *\nDisallow: /\n")
  else if (site.domain) {
    await writeFile(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join("\n")}\n</urlset>\n`)
    await writeFile(join(out, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${new URL("sitemap.xml", site.domain).href}\n`)
  }
  return { out, report }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]
  if (!dir) { console.error("usage: node scripts/build.mjs <business folder with site.json>"); process.exit(2) }
  try {
    const { out, report } = await build(resolve(dir))
    console.log(report.map((r) => "  " + r).join("\n") + `\nBuilt ${out}`)
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
