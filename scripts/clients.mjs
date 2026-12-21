#!/usr/bin/env node
/**
 * All your clients on one screen: every folder with a site.json under a directory, what state it
 * is in, and what to do next.
 *
 *   node scripts/clients.mjs <directory>          a table, then a to-do list, most urgent first
 *   node scripts/clients.mjs <directory> --json   the same, for a spreadsheet or a script
 *
 * It reads files only (site.json, dist/, .publish.json from publish.mjs, .history/ from update.mjs,
 * pitch/ from pitch.mjs) and changes nothing.
 */

import { readFile, readdir, stat } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join, relative } from "node:path"
import { pathToFileURL } from "node:url"
import { t } from "./i18n.mjs"
import { shopToday } from "./update.mjs"
import { upcoming } from "./festivals.mjs"

const mtime = async (p) => (existsSync(p) ? (await stat(p)).mtimeMs : null)

/** Folders under `root` (two levels deep) that hold a site.json. */
export async function findSites(root, depth = 2) {
  const found = []
  if (existsSync(join(root, "site.json"))) found.push(root)
  if (depth === 0) return found
  for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!e.isDirectory() || e.name.startsWith(".") || ["node_modules", "dist", "pitch", "photos"].includes(e.name)) continue
    found.push(...(await findSites(join(root, e.name), depth - 1)))
  }
  return found
}

/**
 * What one client needs, from facts about its folder. Pure: the tests feed it.
 * times: { site, dist, published, lastChange } in ms (null when missing); publish: .publish.json.
 */
export function statusOf(site, { times, publish, pitched, today = shopToday(site) }) {
  const todo = []
  const where = publish?.url ?? site.domain ?? null
  const built = times.dist != null && times.dist >= times.site
  if (times.dist == null) todo.push({ rank: 1, what: "build it: node scripts/build.mjs <folder>" })
  else if (!built) todo.push({ rank: 1, what: "site.json changed after the last build: build, check, publish" })
  if (!publish && !site.domain) todo.push({ rank: 2, what: "not online yet: node scripts/publish.mjs <folder>" })
  else if (publish && times.published != null && times.site > times.published) todo.push({ rank: 1, what: "changed since it went online: publish again" })
  if (site.preview && publish && !pitched) todo.push({ rank: 2, what: "online but no pitch yet: node scripts/pitch.mjs <folder> --url " + publish.url })
  if (!site.preview) {
    let fest = []
    try { fest = upcoming(site, { today, days: 30 }) } catch { /* no festival list for this country */ }
    if (fest.length) todo.push({ rank: 2, what: `ask the owner about ${fest.length === 1 ? t(fest[0].name, "en") + " (" + fest[0].date + ")" : fest.length + " holidays in the next 30 days"}: node scripts/festivals.mjs <folder>` })
    const old = (site.closures ?? []).filter((c) => (c.until ?? c.from) < today)
    if (old.length) todo.push({ rank: 3, what: `${old.length} past closure${old.length > 1 ? "s" : ""} still in site.json (hidden on the site; tidy when convenient)` })
  }
  const quiet = times.lastChange != null ? Math.floor((Date.parse(today) - times.lastChange) / 864e5) : null
  if (!site.preview && quiet != null && quiet >= 60) todo.push({ rank: 3, what: `no change in ${quiet} days: check prices and hours with the owner` })
  return {
    name: t(site.name, "en") || t(site.name, site.languages?.[0]),
    state: site.preview ? (pitched ? "pitched" : "preview") : "live",
    where,
    lastChange: times.lastChange ? new Date(times.lastChange).toISOString().slice(0, 10) : null,
    todo: todo.sort((a, b) => a.rank - b.rank),
  }
}

export async function clients(root) {
  const out = []
  for (const dir of await findSites(root)) {
    let site
    try { site = JSON.parse(await readFile(join(dir, "site.json"), "utf8")) } catch (e) { out.push({ dir, name: relative(root, dir) || dir, state: "broken", where: null, lastChange: null, todo: [{ rank: 0, what: "site.json does not parse: " + e.message }] }); continue }
    const publish = existsSync(join(dir, ".publish.json")) ? JSON.parse(await readFile(join(dir, ".publish.json"), "utf8")) : null
    const history = (await readdir(join(dir, ".history")).catch(() => [])).filter((f) => f.endsWith(".json")).sort()
    const siteTime = await mtime(join(dir, "site.json"))
    const times = {
      site: siteTime,
      dist: await mtime(join(dir, "dist", "index.html")),
      published: publish ? Date.parse(publish.at) : null,
      lastChange: history.length ? Math.max(siteTime, await mtime(join(dir, ".history", history.at(-1)))) : siteTime,
    }
    out.push({ dir, ...statusOf(site, { times, publish, pitched: existsSync(join(dir, "pitch", "message.txt")) }) })
  }
  return out.sort((a, b) => (a.todo[0]?.rank ?? 9) - (b.todo[0]?.rank ?? 9) || a.name.localeCompare(b.name))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const root = args.find((a) => !a.startsWith("--")) ?? "."
  const list = await clients(root)
  if (args.includes("--json")) { console.log(JSON.stringify(list, null, 2)); process.exit(0) }
  if (!list.length) { console.log(`No site.json found under ${root}.`); process.exit(0) }
  const w = Math.min(28, Math.max(...list.map((c) => c.name.length)))
  console.log(`${"Client".padEnd(w)}  ${"State".padEnd(8)}  ${"Changed".padEnd(10)}  Online at`)
  for (const c of list) console.log(`${c.name.slice(0, w).padEnd(w)}  ${c.state.padEnd(8)}  ${(c.lastChange ?? "-").padEnd(10)}  ${c.where ?? "-"}`)
  const todos = list.flatMap((c) => c.todo.map((x) => ({ ...x, who: c.name, dir: relative(".", c.dir) || "." })))
  console.log(todos.length ? `\nTo do (${todos.length}):` : "\nNothing to do: every site is built, online and current.")
  for (const x of todos.sort((a, b) => a.rank - b.rank)) console.log(`  ${x.who}: ${x.what.replaceAll("<folder>", x.dir)}`)
}
