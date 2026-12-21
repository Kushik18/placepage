#!/usr/bin/env node
/**
 * Change a live site the way the owner asked: "dosa is ₹60 now", "closed on Ugadi", "Sundays
 * only till 2". Claude turns the owner's message into changes; this checks them, shows exactly
 * what will change on the site, and applies them with a copy kept for undo.
 *
 *   node scripts/update.mjs <folder> <changes.json | '[...]'>           show what would change
 *   node scripts/update.mjs <folder> <changes.json | '[...]'> --apply   change site.json (then build)
 *   node scripts/update.mjs <folder> --undo                             put the last site.json back
 *
 * A change is one of:
 *   { "op": "price",  "item": "Dosa", "price": "₹60" }                  (or a price per language)
 *   { "op": "add",    "item": { "name": ..., "price": ..., "note": ... }, "group": "Drinks", "after": "Coffee" }
 *   { "op": "remove", "item": "Kaju Barfi" }
 *   { "op": "rename", "item": "Mixture", "name": { "en": "Bombay Mixture", "kn": "ಬಾಂಬೆ ಮಿಕ್ಸ್ಚರ್" } }
 *   { "op": "closed", "from": "2027-03-19", "until": "2027-03-20", "note": { "en": "Ugadi" } }
 *   { "op": "special", "from": "2026-12-24", "hours": [["07:00", "14:00"]], "note": ... }  (short day: open only then)
 *   { "op": "open",   "from": "2027-03-19" }                                  (cancel a closure or a short day)
 *   { "op": "hours",  "day": "sun", "spans": [["08:00", "14:00"]] }           (every week; [] = closed)
 *   { "op": "notice", "text": { "en": ... }, "from": "2027-03-01", "until": "2027-03-10" }
 *   { "op": "notice", ..., "replace": true }                                  (replace a notice whose dates overlap)
 *   { "op": "notice", "remove": "delivery" }                                  (remove the notice with these words; true = all)
 *   { "op": "set",    "field": "phone", "value": "+91 98450 00000" }          (phone, whatsapp, tagline, description, email)
 */

import { readFile, writeFile, mkdir, readdir, copyFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { validate, noticesOf } from "./build.mjs"
import { t, DAY_KEYS } from "./i18n.mjs"
import { timeZoneOf } from "./countries.mjs"
import { compactJson } from "./scout.mjs"

const SETTABLE = new Set(["phone", "whatsapp", "tagline", "description", "email"])
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"))
const fold = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()
const show = (v, lang) => (v == null ? "(none)" : typeof v === "string" ? v : Object.entries(v).map(([l, x]) => `${l}: ${x}`).join(" / "))

/** Today in the shop's own time zone, as YYYY-MM-DD. */
export const shopToday = (site, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: timeZoneOf(site) }).format(now)

/** "2027-03-19" -> "Fri 19 Mar 2027", so a wrong "tomorrow" is caught before it goes live. */
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

/** Every price-list item on the site, with where it lives. */
function allItems(site) {
  const out = []
  for (const [i, it] of (site.offer?.items ?? []).entries()) out.push({ list: site.offer.items, i, it, where: "price list" })
  for (const g of site.menu?.groups ?? []) for (const [i, it] of g.items.entries()) out.push({ list: g.items, i, it, where: `menu, ${t(g.name, "en")}` })
  return out
}

/**
 * The item whose name (in any language) is `name`: exact first, then a partial match. The same
 * item can sit in the home price list and in the menu: every place it is listed comes back.
 */
export function findItem(site, name) {
  const want = fold(name)
  const names = (it) => (typeof it.name === "string" ? [it.name] : Object.values(it.name)).map(fold)
  const items = allItems(site)
  let hits = items.filter((x) => names(x.it).includes(want))
  if (!hits.length) hits = items.filter((x) => names(x.it).some((n) => n.includes(want) || want.includes(n)))
  const key = (x) => fold(t(x.it.name, "en"))
  if (hits.length && hits.every((x) => key(x) === key(hits[0]))) return { ...hits[0], all: hits }
  const list = (xs) => xs.map((x) => `"${t(x.it.name, "en")}" (${x.where})`).join(", ")
  throw new Error(hits.length ? `"${name}" could be ${list(hits)}: say which` : `no item "${name}" on the site. It has: ${list(items) || "no price list"}`)
}

const sameShape = (old, value, what) => {
  if (old && typeof old === "object" && typeof value === "string") throw new Error(`${what} is written per language (${Object.keys(old).join(", ")}): give it per language too`)
}

/**
 * Apply changes to a copy of the site. Returns { site, lines }: `lines` says in plain words what
 * changes on the page. Throws on anything unclear, so nothing half-applied is ever written.
 */
export function applyChanges(site, changes, { today = shopToday(site) } = {}) {
  const s = structuredClone(site)
  const lines = []
  if (!Array.isArray(changes) || !changes.length) throw new Error("changes is a list: [{ \"op\": ... }]")
  for (const c of changes) {
    switch (c?.op) {
      case "price": {
        const x = findItem(s, c.item)
        sameShape(x.it.price, c.price, `the price of "${t(x.it.name, "en")}"`)
        lines.push(`Price of ${t(x.it.name, "en")}: ${show(x.it.price)} -> ${show(c.price)}${x.all.length > 1 ? ` (${x.all.map((y) => y.where).join(" and ")})` : ""}`)
        for (const y of x.all) y.it.price = c.price
        break
      }
      case "add": {
        if (!c.item?.name) throw new Error('add needs "item": { "name": ..., "price": ... }')
        let list
        if (c.group != null) {
          const g = (s.menu?.groups ?? []).find((g) => [t(g.name, "en"), ...Object.values(typeof g.name === "object" ? g.name : {})].some((n) => fold(n) === fold(c.group)))
          if (!g) throw new Error(`no menu group "${c.group}". Groups: ${(s.menu?.groups ?? []).map((g) => t(g.name, "en")).join(", ") || "none"}`)
          list = g.items
        } else {
          s.offer ??= { items: [] }
          list = s.offer.items
        }
        const at = c.after ? Math.max(0, ...findItem(s, c.after).all.map((y) => (y.list === list ? list.indexOf(y.it) + 1 : 0))) : list.length
        if (c.after && at === 0) throw new Error(`"${c.after}" is not in ${c.group ? `the group "${c.group}"` : "the price list"}`)
        list.splice(at, 0, c.item)
        lines.push(`New item: ${t(c.item.name, "en")}${c.item.price ? `, ${show(c.item.price)}` : ""}${c.group ? ` (in ${c.group})` : ""}`)
        break
      }
      case "remove": {
        const x = findItem(s, c.item)
        for (const y of x.all) y.list.splice(y.list.indexOf(y.it), 1)
        lines.push(`Removed: ${t(x.it.name, "en")} (${x.all.map((y) => y.where).join(" and ")})`)
        break
      }
      case "rename": {
        const x = findItem(s, c.item)
        sameShape(x.it.name, c.name, `the name "${t(x.it.name, "en")}"`)
        lines.push(`Renamed: ${show(x.it.name)} -> ${show(c.name)}`)
        for (const y of x.all) y.it.name = c.name
        break
      }
      case "closed":
      case "special": {
        if (!isDate(c.from)) throw new Error(`${c.op} needs "from": a date like 2027-03-19`)
        if (c.op === "special" && !c.hours) throw new Error('special needs "hours": the hours open that day, like [["07:00", "14:00"]]')
        if (c.op === "closed" && c.hours) throw new Error('closed means closed all day; for short hours use "op": "special"')
        if (c.until != null && !(isDate(c.until) && c.until >= c.from)) throw new Error(`${c.op} "until" is a date on or after "from"`)
        const clash = (s.closures ?? []).find((x) => x.from <= (c.until ?? c.from) && c.from <= (x.until ?? x.from))
        if (clash) throw new Error(`${day(clash.from)} already has a closure or short day: remove it first with "open"`)
        if ((c.until ?? c.from) < today) throw new Error(`${day(c.until ?? c.from)} is already past (today is ${day(today)} at the shop): check the date`)
        s.closures = [...(s.closures ?? []), { from: c.from, ...(c.until && c.until !== c.from ? { until: c.until } : {}), ...(c.hours ? { hours: c.hours } : {}), ...(c.note ? { note: c.note } : {}) }].sort((a, b) => a.from.localeCompare(b.from))
        const when = c.until && c.until !== c.from ? `${day(c.from)} to ${day(c.until)}` : day(c.from)
        lines.push(c.hours
          ? `Short day ${when}: open only ${c.hours.map(([a, b]) => `${a}-${b}`).join(", ")}${c.note ? ` (${t(c.note, "en")})` : ""}`
          : `Closed ${when}${c.note ? ` (${t(c.note, "en")})` : ""}: the page will say closed, and tell Google`)
        break
      }
      case "open": {
        const before = (s.closures ?? []).length
        s.closures = (s.closures ?? []).filter((x) => !(x.from <= c.from && c.from <= (x.until ?? x.from)))
        if (s.closures.length === before) throw new Error(`no closure covers ${c.from}`)
        if (!s.closures.length) delete s.closures
        lines.push(`Open again on ${day(c.from)}: closure removed`)
        break
      }
      case "hours": {
        if (!DAY_KEYS.includes(c.day)) throw new Error(`hours "day" is one of ${DAY_KEYS.join(", ")}`)
        if (!Array.isArray(c.spans)) throw new Error('hours "spans" is a list like [["08:00", "14:00"]], [] for closed')
        const fmt = (sp) => (sp?.length ? sp.map(([a, b]) => `${a}-${b}`).join(", ") : "closed")
        lines.push(`Every ${c.day}: ${fmt(s.hours?.[c.day])} -> ${fmt(c.spans)}`)
        s.hours = { ...(s.hours ?? {}), [c.day]: c.spans }
        break
      }
      case "notice": {
        let list = noticesOf(s)
        const ends = (n) => (n.until ? ` (until ${day(n.until)})` : "")
        if (c.remove) {
          const gone = c.remove === true ? list : list.filter((n) => Object.values(typeof n.text === "string" ? { x: n.text } : n.text).some((v) => fold(v).includes(fold(c.remove))))
          if (!gone.length) throw new Error(list.length ? `no notice mentions "${c.remove}". Notices: ${list.map((n) => `"${t(n.text, "en")}"`).join(", ")}` : "there is no notice to remove")
          for (const n of gone) lines.push(`Notice removed: "${t(n.text, "en")}"`)
          list = list.filter((n) => !gone.includes(n))
        } else {
          if (!c.text) throw new Error('notice needs "text" (or "remove")')
          for (const k of ["from", "until"]) if (c[k] != null && !isDate(c[k])) throw new Error(`notice "${k}" is a date like 2027-01-05`)
          if (c.until && c.until < today) throw new Error(`the notice would end ${day(c.until)}, already past`)
          const overlaps = list.filter((n) => (n.from ?? "0000") <= (c.until ?? "9999") && (c.from ?? "0000") <= (n.until ?? "9999"))
          if (overlaps.length && !c.replace) throw new Error(`the site already shows "${t(overlaps[0].text, "en")}"${ends(overlaps[0])} at the same time. Give this one dates after it, or "replace": true to take it down`)
          for (const n of overlaps) lines.push(`Notice replaced: "${t(n.text, "en")}"`)
          list = [...list.filter((n) => !overlaps.includes(n)), { text: c.text, ...(c.from ? { from: c.from } : {}), ...(c.until ? { until: c.until } : {}) }]
            .sort((x, y) => (x.from ?? "").localeCompare(y.from ?? ""))
          lines.push(`Notice bar: "${t(c.text, "en")}"${c.from ? ` from ${day(c.from)}` : ""}${c.until ? ` until ${day(c.until)}` : ""}`)
        }
        if (!list.length) delete s.notice
        else s.notice = list.length === 1 ? list[0] : list
        break
      }
      case "set": {
        if (!SETTABLE.has(c.field)) throw new Error(`set changes one of: ${[...SETTABLE].join(", ")}. Anything else: edit site.json`)
        sameShape(s[c.field], c.value, c.field)
        lines.push(`${c.field}: ${show(s[c.field])} -> ${show(c.value)}`)
        s[c.field] = c.value
        break
      }
      default:
        throw new Error(`unknown change ${JSON.stringify(c?.op)}: use price, add, remove, rename, closed, open, hours, notice or set`)
    }
  }
  // Tidy: closures and a notice that ended over a week ago.
  const weekAgo = new Date(Date.parse(today + "T00:00:00Z") - 7 * 864e5).toISOString().slice(0, 10)
  const old = (s.closures ?? []).filter((x) => (x.until ?? x.from) < weekAgo)
  if (old.length) { s.closures = s.closures.filter((x) => !old.includes(x)); if (!s.closures.length) delete s.closures; lines.push(`Tidied: ${old.length} past closure${old.length > 1 ? "s" : ""} removed`) }
  const stale = noticesOf(s).filter((n) => n.until && n.until < weekAgo)
  if (stale.length) {
    const keep = noticesOf(s).filter((n) => !stale.includes(n))
    lines.push(`Tidied: ${stale.length} notice${stale.length > 1 ? "s" : ""} that ended removed`)
    if (!keep.length) delete s.notice; else s.notice = keep.length === 1 ? keep[0] : keep
  }
  const errs = validate(s)
  if (errs.length) throw new Error("after these changes site.json would have problems:\n  - " + errs.join("\n  - "))
  return { site: s, lines }
}

async function readChanges(arg) {
  const text = arg.trim().startsWith("[") || arg.trim().startsWith("{") ? arg : await readFile(arg, "utf8")
  const v = JSON.parse(text)
  return Array.isArray(v) ? v : [v]
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const apply = args.includes("--apply"), undo = args.includes("--undo")
  const [dir, changesArg] = args.filter((a) => !a.startsWith("--"))
  const history = join(dir ?? ".", ".history")
  try {
    if (!dir) throw new Error("usage: node scripts/update.mjs <folder> <changes.json | '[...]'> [--apply]  |  <folder> --undo")
    if (undo) {
      const copies = (await readdir(history).catch(() => [])).filter((f) => f.endsWith(".json")).sort()
      if (!copies.length) throw new Error("nothing to undo")
      const last = copies.at(-1)
      await copyFile(join(history, last), join(dir, "site.json"))
      await (await import("node:fs/promises")).rm(join(history, last))
      const when = new Date(last.replace(".json", "").replace(/T(\d\d)-(\d\d)-(\d\d)$/, "T$1:$2:$3Z")).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
      console.log(`site.json is back to how it was before the change made ${when}. Build again and put it online.`)
    } else {
      if (!changesArg) throw new Error("give the changes: a file or a JSON list")
      const raw = await readFile(join(dir, "site.json"), "utf8")
      const { site, lines } = applyChanges(JSON.parse(raw), await readChanges(changesArg))
      console.log(lines.map((l) => `  ${l}`).join("\n"))
      if (!apply) console.log("\nNothing changed yet. Read it through, then run again with --apply.")
      else {
        await mkdir(history, { recursive: true })
        await writeFile(join(history, new Date().toISOString().replace(/:/g, "-").replace(/\..+/, "") + ".json"), raw)
        await writeFile(join(dir, "site.json"), compactJson(site) + "\n")
        await writeFile(join(dir, "updates.log"), JSON.stringify({ at: new Date().toISOString(), changes: await readChanges(changesArg) }) + "\n", { flag: "a" })
        console.log(`\nsite.json updated (the old one is in .history/: --undo puts it back).\nNext: node scripts/build.mjs ${dir}, check it, and put dist/ online.`)
      }
    }
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
