# Changelog

## Unreleased

- Three layouts instead of one: `sign`, `menu` and `place`, each with its own structure, lettering and section order. The trade picks one; `layout` in `site.json` overrides it. **Rebuilding an existing restaurant, hotel, clinic or salon changes its look**: set `"layout": "sign"` to keep the old one.
- The bakery and guesthouse examples have photos (CC0, listed in `examples/PHOTOS.md`).
- `photos.mjs` lowers the quality step by step until a photo is under the check's 400 KB limit.
- Fixed: small text in Latin letters and Hindi showed in the phone's own font instead of Hind in current Chrome and Edge. Rebuild and publish again to fix a live site. The check now fails a page that does not use its fonts.
- Fixed: photos in the gallery were shown far too tall when their size was known.
- `publish.mjs`: a site online in one command with the user's own `gh` or `wrangler` login. Previews go to GitHub Pages, live sites to Cloudflare Pages; prints the link and the next step.
- `publish.mjs` runs `check.mjs` after building and uploads nothing if it fails; it says so when the browser half could not run.
- The copy rules catch filler phrases in Portuguese, Indonesian, Swahili, Hindi and Kannada, not only English.
- `proofread` in `site.json`: the check warns about every language no native speaker has read yet.
- `clients.mjs`: every client folder on one screen, with a to-do list (changed since publishing, not online, no pitch yet, holidays to ask about, no change in 60 days).
- `docs/handoff.md`: domain ownership, hosting, the monthly plan, pricing and leaving cleanly.

## 0.1.0 (2026-12-21)

The first public version.

**Make a site**
- From a Google Maps link and the owner's facts, or from photos of the signboard, price board and
  visiting card (photos are prepared on the machine: turned upright, resized, location removed).
- Any country; any language in Latin letters, plus Kannada and Hindi. Tuned for India, Brazil,
  Indonesia, Kenya and Nigeria: phone formats, post codes, and UPI, Pix, QRIS, M-Pesa.
- Open now on the shop's clock, hours, holidays and short days, notice bars with dates, a full menu
  page, table QR cards for ordering on WhatsApp, booking requests, printable window sticker and
  review cards.
- A WhatsApp share card per language, the landmark and steps to the door, offline after one visit,
  a Listen button where the phone has a voice for the language. Dark mode, phone to desktop.
- `check.mjs`: words, HTML, structured data, and with Playwright every page at six widths, light
  and dark (overflow, tap sizes, contrast, layout shift).

**Find and keep clients**
- `scout.mjs` finds businesses with no website on OpenStreetMap and drafts a marked preview site.
- `pitch.mjs` writes an A4 pitch and a WhatsApp message in the owner's language.
- `update.mjs` turns the owner's messages into checked changes, with a dry run and undo.
- `festivals.mjs` asks the owner about coming holidays in their language.
