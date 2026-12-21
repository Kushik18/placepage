#!/usr/bin/env node
/**
 * Resolve a Google Maps share link into the facts a site can link to, without an API key
 * and without reading Google's page content (only the redirect URL is parsed).
 *
 *   node scripts/place.mjs "https://maps.app.goo.gl/..."            -> JSON on stdout
 */

import { pathToFileURL } from "node:url"

/** Parse a full Google Maps URL. Pure: no network. */
export function parseMapsUrl(href) {
  const url = new URL(href)
  if (!/(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.hostname !== "maps.app.goo.gl") {
    throw new Error(`Not a Google Maps link: ${url.hostname}`)
  }
  const out = { name: null, cid: null, lat: null, lng: null, query: null }

  const place = url.pathname.match(/\/maps\/place\/([^/]+)/)
  if (place) out.name = decodeURIComponent(place[1].replace(/\+/g, " "))

  // Feature id "0x<hex>:0x<hex>" in the data= segment: the second half is the public CID.
  const fid = href.match(/0x[0-9a-f]+:0x([0-9a-f]+)/i)
  if (fid) out.cid = BigInt("0x" + fid[1]).toString()
  if (url.searchParams.get("cid")) out.cid = url.searchParams.get("cid")

  // "@12.34,76.62,17z" viewport, or "!3d12.34!4d76.62" pin, or "?q=12.34,76.62"
  const pin = href.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
  const at = url.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
  const q = url.searchParams.get("q") || url.searchParams.get("query")
  const qll = q && q.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/)
  const ll = pin || qll || at
  if (ll) { out.lat = Number(ll[1]); out.lng = Number(ll[2]) }
  if (q && !qll) out.query = q
  if (!out.name && out.query) out.name = out.query
  return out
}

/** Official Maps URLs (https://developers.google.com/maps/documentation/urls) plus the CID link. */
export function mapsLinks({ name, cid, lat, lng, address }) {
  const dest = lat != null ? `${lat},${lng}` : [name, address].filter(Boolean).join(", ")
  const enc = encodeURIComponent
  return {
    open: cid ? `https://maps.google.com/?cid=${cid}` : `https://www.google.com/maps/search/?api=1&query=${enc(dest)}`,
    directions: `https://www.google.com/maps/dir/?api=1&destination=${enc(dest)}`,
  }
}

/** Follow a short link's redirects and return the final URL (headers only, no page body). */
export async function resolveLink(href, hops = 5) {
  let current = href
  for (let i = 0; i < hops; i++) {
    const res = await fetch(current, { method: "HEAD", redirect: "manual" })
    const next = res.headers.get("location")
    if (!next || res.status < 300 || res.status >= 400) return current
    current = new URL(next, current).href
  }
  return current
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const link = process.argv[2]
  if (!link) { console.error('usage: node scripts/place.mjs "<google maps link>"'); process.exit(2) }
  const full = await resolveLink(link)
  const place = parseMapsUrl(full)
  console.log(JSON.stringify({ ...place, mapsUrl: link, links: mapsLinks(place) }, null, 2))
}
