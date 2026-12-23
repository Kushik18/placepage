#!/usr/bin/env node
/**
 * Put a site online in one command, on the user's own free account, and print its link.
 *
 *   node scripts/publish.mjs <folder>                      a preview: GitHub Pages (needs the gh CLI, logged in)
 *   node scripts/publish.mjs <folder> --to cloudflare      Cloudflare Pages (npx wrangler, logged in)
 *   node scripts/publish.mjs <folder> --to github          the owner's live site on GitHub Pages anyway
 *   node scripts/publish.mjs <folder> --dry-run            print what it would do, change nothing
 *
 * It builds the folder with the right link (so the QR code and share card point to it), runs
 * check.mjs on the result and stops there if anything FAILs, uploads dist/, and writes <folder>/.publish.json ({ to, url, at }), which clients.mjs reads. Run it again
 * after every change: it replaces what is online.
 *
 * Where: a preview goes to GitHub Pages, a public repository named <shop>-preview on the user's
 * account. A live site goes to Cloudflare Pages by default: GitHub's docs say Pages is not meant
 * as free hosting to run an online business, and Cloudflare's free plan allows commercial sites.
 * It never asks for or stores a token: it uses the gh or wrangler login the user already has.
 */

import { readFile, writeFile, mkdtemp, cp, rm } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { spawnSync } from "node:child_process"
import { pathToFileURL } from "node:url"
import { t } from "./i18n.mjs"
import { build } from "./build.mjs"
import { check } from "./check.mjs"

/** A repository / project name from the shop's name: "Padaria Pão de Mel" -> "padaria-pao-de-mel". */
export function slugOf(site) {
  const name = t(site.name, "en") || t(site.name, site.languages?.[0])
  const s = String(name).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50).replace(/-$/, "")
  return s || "shop"
}

/** Where the site goes and the commands that put it there. Pure: the tests read it. */
export function planPublish(site, { to, owner, dist }) {
  to ??= site.preview ? "github" : "cloudflare"
  const base = slugOf(site)
  if (to === "github") {
    if (!owner) throw new Error("GitHub needs your login: run `gh auth login` first")
    const repo = `${base}${site.preview ? "-preview" : ""}`
    const url = `https://${owner.toLowerCase()}.github.io/${repo}/`
    const helper = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"]
    return {
      to, url, repo: `${owner}/${repo}`,
      steps: [
        { cmd: "git", args: ["init", "-q", "-b", "main"], cwd: dist },
        { cmd: "git", args: ["add", "-A"], cwd: dist },
        { cmd: "git", args: ["-c", "user.name=placepage", "-c", "user.email=placepage@users.noreply.github.com", "commit", "-q", "-m", `${site.preview ? "Preview" : "Site"} ${new Date().toISOString().slice(0, 10)}`], cwd: dist },
        { cmd: "gh", args: ["repo", "create", `${owner}/${repo}`, "--public", "--description", `${site.preview ? "A preview website for " : "Website of "}${t(site.name, "en") || base}`], ok: /already exists|Name already exists/i },
        { cmd: "git", args: [...helper, "push", "-q", "-f", `https://github.com/${owner}/${repo}.git`, "main"], cwd: dist },
        { cmd: "gh", args: ["api", "-X", "POST", `repos/${owner}/${repo}/pages`, "-f", "source[branch]=main", "-f", "source[path]=/"], ok: /already enabled|409/i },
      ],
    }
  }
  if (to === "cloudflare") {
    const project = `${base}${site.preview ? "-preview" : ""}`
    return {
      to, url: `https://${project}.pages.dev/`, project,
      steps: [
        { cmd: "npx", args: ["--yes", "wrangler", "pages", "project", "create", project, "--production-branch", "main"], ok: /already exists|8000002/i },
        { cmd: "npx", args: ["--yes", "wrangler", "pages", "deploy", dist, "--project-name", project, "--branch", "main", "--commit-dirty=true"] },
      ],
    }
  }
  throw new Error(`--to is github or cloudflare, not ${to}`)
}

function run({ cmd, args, cwd, ok }) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", shell: process.platform === "win32" && cmd === "npx" })
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`
  if (r.status !== 0 && !(ok && ok.test(out))) throw new Error(`${cmd} ${args[0]} failed:\n${out.trim() || r.error?.message}`)
  return out
}

/** Check the built site; throw on any FAIL, so nothing that fails goes online. */
async function gate(dir, browser) {
  console.log("Checking the site before it goes online (can take a minute or two)...")
  const { found, browser: ran, shots } = await check(dir, { browser })
  const fails = found.filter((f) => f.level === "fail")
  const line = (f) => `  ${f.level.toUpperCase().padEnd(4)} ${f.field}  [${f.rule}]  ${f.message}`
  if (fails.length) throw new Error(`${fails.map(line).join("\n")}\nCHECK: FAIL (${fails.length} to fix). Nothing was uploaded. Fix these, then publish again.`)
  const warns = found.filter((f) => f.level === "warn")
  for (const f of warns) console.log(line(f))
  if (ran === "unavailable") console.log("  WARNING: only half checked. Phone layout, tap sizes, contrast and the booking form were NOT tested: install Playwright (npm i -D playwright).")
  console.log(`CHECK: PASS (${warns.length} to review)${shots ? `. Screenshots: ${shots}` : ""}`)
}

// exec and browser are for the tests: a fake runner, and no browser.
export async function publish(dir, { to, dryRun = false, exec = run, browser = true } = {}) {
  const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"))
  to ??= site.preview ? "github" : "cloudflare"
  let owner = null
  if (to === "github") {
    try { owner = exec({ cmd: "gh", args: ["api", "user", "-q", ".login"] }).trim() } catch (e) { if (!dryRun) throw new Error("GitHub needs your login: run `gh auth login` first\n" + e.message); owner = "<your-github-login>" }
  }
  const probe = planPublish(site, { to, owner, dist: "dist" })
  // A live site with its own domain keeps it; otherwise the pages point to where they are published.
  const domain = !site.preview && site.domain ? site.domain : probe.url
  if (dryRun) {
    console.log(`Would build ${dir} for ${domain}, check it (a FAIL stops here), then:`)
    for (const s of probe.steps) console.log(`  ${s.cmd} ${s.args.join(" ")}`)
    console.log(`Link: ${probe.url}`)
    return probe
  }
  const { report } = await build(dir, { domain })
  // Show what the build could not do (a share card without Playwright, a photo it could not shrink).
  for (const r of report.filter((r) => /^No |install|could not|too big/i.test(r))) console.log("  " + r)
  await gate(dir, browser)
  const tmp = await mkdtemp(join(tmpdir(), "placepage-"))
  try {
    await cp(join(dir, "dist"), tmp, { recursive: true })
    await writeFile(join(tmp, ".nojekyll"), "")
    const plan = planPublish(site, { to, owner, dist: tmp })
    for (const s of plan.steps) exec(s)
    await writeFile(join(dir, ".publish.json"), JSON.stringify({ to: plan.to, url: plan.url, at: new Date().toISOString() }, null, 2) + "\n")
    return plan
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const i = args.indexOf("--to")
  const to = i >= 0 ? args.splice(i, 2)[1] : undefined
  const dryRun = args.includes("--dry-run")
  const dir = args.find((a) => !a.startsWith("--"))
  try {
    if (!dir || !existsSync(join(dir, "site.json"))) throw new Error("usage: node scripts/publish.mjs <folder with site.json> [--to github|cloudflare] [--dry-run]")
    const plan = await publish(resolve(dir), { to, dryRun })
    if (!dryRun) {
      console.log(`\nOnline at ${plan.url}  (the first time, it can take a minute or two to appear)`)
      const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"))
      if (site.preview) console.log(`Next: node scripts/pitch.mjs ${dir} --url ${plan.url} --price "<your price>"`)
      else console.log(`Next: put ${plan.url} in the shop's Google Business Profile (Edit profile > Website).`)
    }
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
