import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, utimesSync, existsSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { slugOf, planPublish, publish } from "../scripts/publish.mjs"
import { statusOf, clients, findSites } from "../scripts/clients.mjs"

const padaria = JSON.parse(readFileSync(new URL("../examples/padaria-pinheiros/site.json", import.meta.url), "utf8"))

test("slugOf turns a shop name into a safe repository name", () => {
  assert.equal(slugOf(padaria), "padaria-pao-de-mel")
  assert.equal(slugOf({ name: { en: "Ravi & Sons' Stores!!" } }), "ravi-sons-stores")
  assert.equal(slugOf({ name: "ನಮ್ಮ ಅಂಗಡಿ", languages: ["kn"] }), "shop")
})

test("a preview goes to the user's GitHub Pages, a live site to Cloudflare", () => {
  const preview = planPublish({ ...padaria, preview: { by: "Asha" } }, { owner: "Asha-Dev", dist: "/tmp/d" })
  assert.equal(preview.to, "github")
  assert.equal(preview.url, "https://asha-dev.github.io/padaria-pao-de-mel-preview/")
  assert.equal(preview.repo, "Asha-Dev/padaria-pao-de-mel-preview")
  assert.ok(preview.steps.some((s) => s.cmd === "gh" && s.args.includes("--public")))
  assert.ok(preview.steps.every((s) => !s.args.join(" ").match(/token|password/i)), "never handles a token")
  const live = planPublish(padaria, { dist: "/tmp/d" })
  assert.equal(live.to, "cloudflare")
  assert.equal(live.url, "https://padaria-pao-de-mel.pages.dev/")
  assert.throws(() => planPublish(padaria, { to: "github", dist: "d" }), /gh auth login/)
  assert.throws(() => planPublish(padaria, { to: "ftp", dist: "d" }), /github or cloudflare/)
})

test("publish checks the site first and uploads nothing when it fails", async () => {
  const folder = (extra) => {
    const dir = mkdtempSync(join(tmpdir(), "pp-publish-"))
    writeFileSync(join(dir, "site.json"), JSON.stringify({ ...padaria, photos: [], ...extra }))
    return dir
  }
  const ran = []
  const opts = { to: "cloudflare", browser: false, exec: (s) => { ran.push(s.cmd); return "" } }
  const bad = folder({ tagline: { pt: "TODO: tagline da padaria em Pinheiros", en: "TODO: a tagline for Pinheiros" } })
  await assert.rejects(publish(bad, opts), /placeholder[\s\S]*CHECK: FAIL[\s\S]*Nothing was uploaded/)
  assert.deepEqual(ran, [], "no upload command may run")
  assert.ok(!existsSync(join(bad, ".publish.json")))
  const good = folder({})
  await publish(good, opts)
  assert.deepEqual(ran, ["npx", "npx"])
  assert.ok(existsSync(join(good, ".publish.json")))
})

test("statusOf puts what is out of date first", () => {
  const day = 864e5, now = Date.parse("2026-12-10")
  const fresh = statusOf(padaria, { times: { site: now, dist: now + 1, published: now + 2, lastChange: now }, publish: { url: "https://x.pages.dev/" }, today: "2026-12-10" })
  assert.equal(fresh.state, "live")
  assert.ok(!fresh.todo.some((x) => /publish again|build/.test(x.what)))
  const stale = statusOf(padaria, { times: { site: now, dist: now - day, published: now - day, lastChange: now }, publish: { url: "u" }, today: "2026-12-10" })
  assert.match(stale.todo[0].what, /changed after the last build/)
  assert.ok(stale.todo.some((x) => /publish again/.test(x.what)))
  const preview = statusOf({ ...padaria, preview: { by: "A" } }, { times: { site: now, dist: now, published: now, lastChange: now }, publish: { url: "https://a.github.io/p/" }, pitched: false, today: "2026-12-10" })
  assert.equal(preview.state, "preview")
  assert.ok(preview.todo.some((x) => /no pitch yet.*--url https:\/\/a\.github\.io\/p\//.test(x.what)))
  const quiet = statusOf(padaria, { times: { site: now - 90 * day, dist: now, published: null, lastChange: now - 90 * day }, publish: null, today: "2026-12-10" })
  assert.ok(quiet.todo.some((x) => /no change in 90 days/.test(x.what)))
})

test("clients finds every site.json and reads the folders without changing them", async () => {
  const root = mkdtempSync(join(tmpdir(), "pp-clients-"))
  for (const [name, extra] of [["a", {}], ["b", { preview: { by: "A" } }]]) {
    mkdirSync(join(root, "2026", name, "dist"), { recursive: true })
    writeFileSync(join(root, "2026", name, "site.json"), JSON.stringify({ ...padaria, ...extra, name: name.toUpperCase() }))
    writeFileSync(join(root, "2026", name, "dist", "index.html"), "<!doctype html>")
  }
  utimesSync(join(root, "2026", "a", "dist", "index.html"), new Date("2020-01-01"), new Date("2020-01-01"))
  mkdirSync(join(root, "broken")); writeFileSync(join(root, "broken", "site.json"), "{ nope")
  assert.equal((await findSites(root)).length, 3)
  const list = await clients(root)
  assert.equal(list[0].state, "broken")
  const a = list.find((c) => c.name === "A")
  assert.match(a.todo[0].what, /changed after the last build/)
  assert.equal(list.find((c) => c.name === "B").state, "preview")
})
