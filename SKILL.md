---
name: placepage
description: Turn a Google Maps link into a fast website for a local business (shop, clinic, restaurant, salon, service) in any country and any language written in Latin letters (tuned for India, Brazil, Indonesia, Nigeria and Kenya), in the shop's own language, with WhatsApp, call, directions and the country's own payments (UPI, Pix, QRIS, M-Pesa, bank transfer) built in. Use when someone pastes a Google Maps link or asks for a website for a local shop, cafe, hotel, clinic or salon, sends photos of a shop (its signboard, price board, visiting card) to make a site from, wants to change a site because the owner sent a message ("dosa is ₹60 now", "closed tomorrow"), or wants to find local businesses that have no website and pitch them one.
---

# placepage: a Google Maps link to a shop website

You build a one-page static website for a local business from its Google Maps link and the
owner's own facts. The result is plain HTML and CSS, loads fast on a cheap phone over mobile data,
is written in the language the shop's customers speak, and sends visitors straight to WhatsApp, a
phone call, directions or the way people pay in that country.

**Countries.** Tuned: India (IN), Brazil (BR), Indonesia (ID), Nigeria (NG), Kenya (KE): local
phone numbers, post codes, time zones and payments are checked. **Any other country** works too:
set `country` (two-letter code), `timezone` and `currency`, and write phone numbers with the
country code (`+971 50 123 4567`); payment there is `bank` or `link`.

**Languages.** Built in: English (en), Portuguese (pt), Indonesian (id), Swahili (sw), Kannada
(kn), Hindi (hi). **Any other language written in Latin letters** (Spanish, French, Vietnamese,
Turkish, Tagalog, Polish...): you write its labels into `site.json` under `labels` (below).
Scripts other than Latin, Devanagari and Kannada (Arabic, Thai, Tamil, Chinese...) are not
supported yet: tell the user so, and offer English or the shop's Latin-script language.

`<skill>` below is this skill's folder. It needs Node 22 or newer and nothing else (Playwright, if installed, adds the browser check and share cards).

## Rules that always hold

1. **Never copy Google's content into the site.** Google Maps Platform terms forbid storing
   reviews, ratings, photos or place details taken from Google. The site *links* to the Google
   listing (reviews, directions) and only stores what the owner gives you. Do not open the Maps
   page to read reviews, photos or hours; the resolver only reads the redirect URL.
2. **Every fact comes from the owner** (or the person building the site for them): hours, phone,
   WhatsApp, payment details, prices, photos. If you do not have a fact, ask, or leave it out. Never invent
   prices, hours, reviews, years in business or awards. The one exception is a **preview** made to
   pitch a business (below): it may start from OpenStreetMap's public data, stays marked as a
   preview, and every fact is confirmed with the owner before it becomes their site.
3. **Photos are the owner's own**, taken on their phone: the shop front, the counter, the
   products, the team. No stock photos passed off as the shop.
4. **Translations are drafts until a native speaker reads them.** You write the second language's
   text; tell the user to have someone who speaks it check the page before it goes live.
5. **Clinics and other medical businesses:** no claims of cures or guaranteed results, no
   before-and-after photos, no patient testimonials, no "best doctor in the city". State the
   doctor's qualifications and registration as given, and add a short disclaimer (`disclaimer`
   field). Medical-advertising rules are strict in every supported country; keep it factual.

## The run

### 1. Resolve the link

```bash
node <skill>/scripts/place.mjs "<google maps link>"
```

This follows the share link's redirects (headers only) and prints the business name as written
on Maps, its CID (the number Google uses to open the listing), and a pin if the link has one.

### 2. Ask the owner for what the link cannot give

Ask only for what is missing, in one short message. In order of importance:

- **Country**, and for Brazil or Indonesia the time zone if the shop is outside São Paulo's or
  Jakarta's (see `timezone` below).
- **WhatsApp number** and **phone number**, as they write them; local forms like `0712 345 678`
  are fine once the country is set.
- **Opening hours** for each day, including a lunch break if there is one, and the weekly holiday.
- **Address**: street (no house number needed), area (locality), city, post code, exactly as they write it.
- **Holidays and news**: days they close this year (festivals, family events), and anything to announce now.
- **Bookings**: does a customer ask before coming (a room, an appointment, a table)? Then add `booking`.
- **Tables or rooms** (cafe, restaurant, hotel): how many, or their names. Each gets a printable QR card
  that opens the menu and puts the table number in the WhatsApp order.
- **The full menu or price list**, if they have one (a cafe, restaurant, salon, tailor, hardware shop):
  group it the way their board or card does (Coffee, Food; Haircuts, Colour) into `menu`. Take it from a
  photo of their menu card if they have one; prices exactly as printed.
- **What they sell or offer**, the 4 to 10 things customers ask about most, with prices only if
  they want prices shown.
- **Photos**: 3 to 8 of their own, the shop front first.
- **How customers pay**, the country's usual way (all optional):

  | Country | Ask for |
  |---|---|
  | India | UPI ID (`name@okaxis`) and a photo of their printed UPI QR |
  | Brazil | Pix key (CPF, CNPJ, e-mail, phone or random key), with the name and city registered to it |
  | Indonesia | a photo of their QRIS sticker |
  | Kenya | M-Pesa Till number, or Paybill number plus the account customers type |
  | Nigeria | bank name, account name, 10-digit account number (NUBAN) |
  | any | a payment link they made themselves (Paystack, Flutterwave, Mercado Pago, Midtrans...) |

  Read the numbers back to the owner before building: a wrong digit sends a customer's money to
  a stranger.
- **Shop colour**: the colour of their signboard or logo, as a hex value (pick it from a photo of
  the board if they do not know).
- **Languages**: the language most customers read first, then a second only if the shop really
  serves two groups (Portuguese alone is normal in Brazil; English and Swahili in Kenya).
- **Exact map pin** (strongly recommended): in Google Maps, open the shop, press *Share*, then
  *Embed a map*, and copy the `src="..."` link from the code. That is free, official and exact. If
  they cannot, ask for the pin's coordinates (long-press the pin, copy the numbers).
- **Domain**, if they already have one (for the sitemap and Google's structured data).

### 2b. A language that is not built in

Write every label in `labels.<code>`, in the shop's own register, and say in your report that a
native speaker should read them. The build names any you missed. Copy the English set from
`<skill>/scripts/i18n.mjs` (`LABELS.en`) as your list; `{t}` is a time, `{day}` a day name,
`{name}` the shop's name. `days` is the seven day names, Monday first. `clock` is how the
country writes times: `"24"` (13:00, the default), `"12"` (1 pm), `"h"` (13h) or `"dot"` (13.00).
Where "opens today" is not "opens" + the word for today (Spanish: "abre el lunes" but "abre hoy"),
add `opensTodayAt` (`"abre hoy a las {t}"`). Give `daysInline` when day names are lower-case mid-sentence.

### 3. Write `site.json`

Make a folder for the business with `site.json` and a `photos/` folder. Text fields take either
plain text or one value per language: `{ "pt": "...", "en": "..." }`. Full field list:

| Field | Example | Notes |
|---|---|---|
| `name` | `{ "en": "Ravi Stores", "kn": "ರವಿ ಸ್ಟೋರ್ಸ್" }` | as on their signboard |
| `tagline` | what they sell, and where | one line, a noun and a place: "Fresh vegetables and groceries in Jayanagar" |
| `trade` | `shop` · `clinic` · `restaurant` · `salon` · `service` | sets Google's business type |
| `country` | `"IN"` · `"BR"` · `"ID"` · `"NG"` · `"KE"` | phone codes, time zone, currency, post code |
| `timezone` | `"America/Manaus"`, `"Asia/Dubai"` | where a tuned country has several (default São Paulo, Jakarta); required for any other country |
| `currency` | `"AED"`, `"MXN"` | ISO code; required outside the tuned countries |
| `labels` | `{ "es": { ... } }` | only for a language that is not built in; see below |
| `languages` | `["pt", "en"]` | first one is the main page; others get `/en/`, `/sw/`... |
| `layout` | `"menu"` | leave it out and the trade picks: `sign` (shop, service: the painted signboard, then prices), `menu` (restaurant: a colour panel that stays put beside the menu), `place` (hotel, clinic, salon: the photo, then the booking form or hours in a card). Set `"menu"` for a bakery, cafe or anyone people visit to read a list; two clients on one street should not get the same one if another fits |
| `proofread` | `["pt"]` | languages a native speaker has read and approved. Add one only when the user says a real person did; never on your own |
| `brand.color` | `"#1e3a8a"` | the signboard colour; text colour is chosen for contrast automatically |
| `phone`, `whatsapp` | `"0712 345 678"`, `"+55 11 91234-5678"` | at least one; local or international form |
| `whatsappMessage` | per language | optional prefilled message; default says they found the website |
| `address` | `{ street, locality, city, postcode, state }` | `locality` and `city` required |
| `address.landmark` | per language: `"Opposite the Ganesha temple"` | the one landmark people give as the address, under 80 characters. Ask the owner "what do you tell people on the phone?" Also goes on the share card |
| `address.way` | 1 to 4 steps, each per language | from a place everyone knows (bus stop, station, main road) to the door, ending in what the shop looks like ("red board, after the medical shop"). Never invent one: only from the owner |
| `map.embed` | `"https://www.google.com/maps/embed?pb=..."` | from Share > Embed a map; best option |
| `geo` | `{ "lat": 12.97, "lng": 77.59, "approximate": false }` | used when there is no embed; OpenStreetMap is shown |
| `maps.cid` | from step 1 | links "Read our Google reviews" |
| `maps.placeId` | `"ChIJ..."` | adds "Write a review" links and printable review cards. Free, no key: search the shop in Google's Place ID Finder (developers.google.com/maps/documentation/javascript/examples/places-placeid-finder) and copy the id |
| `hours` | `{ "mon": [["09:00","13:00"],["16:00","21:00"]], "sun": [] }` | 24-hour times; an empty list is a holiday |
| `offer.items` | `[{ "name": ..., "price": "R$ 19,90", "note": ... }]` | `offer.title` overrides the heading |
| `notice` | `{ "text": ..., "from": "2026-12-20", "until": "2027-01-05" }` | one line across the top of every page: a festival offer, new hours, "closed for Diwali". Dates optional; outside them it hides itself, so the owner never has to take it down. Under 120 characters. Several (one ending, the next waiting) go in a list |
| `closures` | `[{ "from": "2027-01-14", "until": "2027-01-15", "note": "Sankranti" }]`; a short day adds `"hours": [["07:00", "14:00"]]` | holidays and short days: listed under the hours, the open-now line says closed and when it opens again, and Google gets the closed days. Past ones hide themselves |
| `booking` | `{ "kind": "stay", "maxGuests": 6 }` · `{ "kind": "appointment", "services": [...] }` · `{ "kind": "table" }` | a request form on the home page: dates and guests (hotel, guesthouse), date, part of day and service (clinic, salon), date, time and people (restaurant). It opens WhatsApp with the request written out; the owner replies to confirm. Use `"trade": "hotel"` for places to stay |
| `tables` | `{ "count": 12 }` · `{ "kind": "room", "names": ["101", "102"] }` · `{ "names": ["1", "Terrace 2"] }` | cafes, restaurants, hotels: a QR code per table or room. Scanning it opens the menu, and every WhatsApp button then says "Table 7" in the order. Needs `domain` and `whatsapp`. Builds `dist/print/tables.html`: one fold-in-half card per table on A4 |
| `menu` | `{ "title": ..., "groups": [{ "name": "Coffee", "note": ..., "items": [...] }] }` | the full menu, catalogue or service list, on its own page (`/menu/`, `/en/menu/`) with jump links; items as in `offer`. The home page keeps `offer` (or the menu's first 6 items) and links to it |
| `photos` | `[{ "src": "photos/front.jpg", "alt": ... }]` | first photo is the shop front beside the signboard |
| `pay` | `{ "pix": { "key": "...", "name": "...", "city": "..." } }` | any of `upi`, `pix`, `qris`, `mpesa`, `bank`, `link`; see step 2 |
| `description` | per language | the search-result description; defaults to the tagline |
| `disclaimer` | per language | clinics |
| `domain` | `"https://padariapaodemel.com.br/"` | enables sitemap, canonical and hreflang links |
| `sameAs` | `["https://instagram.com/..."]` | their other official pages |

#### How to write the words

The page is read on a phone, in a few seconds, by someone deciding whether to walk in. Write
for them:

- **The tagline says what is sold and where**, in one line under 95 characters, a noun and a
  place: "Sarees, dress materials and blouse stitching in Chickpet". Never a slogan.
- **Name things.** The brands they stock, the dishes they cook, the services they do. "LG, Samsung
  and Whirlpool fridges" beats "a wide range of appliances".
- **Facts beat claims.** "Since 1998", "3 branches", "open till 11 pm" tell a customer something;
  "best", "No. 1", "cheapest", "guaranteed" do not, and only stay if the owner can prove them.
- **No filler**: no "one-stop", "trusted partner", "world-class", "quality you can trust",
  "solutions", "and more". No exclamation marks, emoji or words in capitals.
- **Prices as customers see them**, with the currency: ₹1,450, R$ 89,90, Rp 25.000, KSh 500,
  ₦2,000. Only show prices the owner wants shown.
- **Alt text describes the picture** ("Shop front with the red signboard"), not "image of" and
  never a file name.
- **Clinics**: no cures, guarantees, "permanent", "painless", "no side effects", before-and-after
  or "best doctor", in any language; add a `disclaimer`. The check fails a clinic page that
  breaks this.
- **Every language is written, not machine-literal**: the Portuguese tagline should read as a
  Brazilian would say it, the Swahili as a Nairobi shopkeeper would. The check
  catches filler in English, Portuguese, Indonesian, Swahili, Hindi and Kannada; in any other language, reread
  the text for it yourself. It warns about every language not in `proofread`: ask the user to have the
  owner read that page, and pass on what the warning says.

### 4. Build

```bash
node <skill>/scripts/build.mjs <business folder>
```

It checks `site.json` first and names every problem; fix them and build again. The output in
`<business folder>/dist/` is the whole site. With `domain` set and Playwright installed, it also
draws `dist/share/<lang>.jpg`, the card a link shows when it is shared on WhatsApp (the shop's name
in its colour and script, the tagline, the landmark, its photo beside them if it has one); look at
it. The site works offline after one visit (`sw.js`), and on a phone with a voice for the page's
language a Listen button reads out the name, open now, today's hours and the way. If `sharp` is installed (`npm i sharp` in the
business folder or globally) photos are resized and compressed; otherwise the build warns about
any photo over 500 KB, and you should compress those before shipping (phones on mobile data wait for them).

The build also writes things to print, in `dist/print/` (open in a browser, print on A4 at 100%):
`kit.html`, a window sticker whose QR opens the shop's WhatsApp and, with `maps.placeId`, four
review cards to cut out and hand to happy customers; `tables.html` with `tables`.

### 5. Check it, then look at it

```bash
node <skill>/scripts/check.mjs <business folder>
```

The check reads the words (the rules above), the built HTML (titles, descriptions, images, links,
page weight) and, when Playwright is installed (`npm i -D playwright`), opens every page in a
real browser at six widths from 320 to 1920 px, light and dark: sideways scroll, buttons too small to tap, text too faint
to read, broken files, fonts, the page jumping while it loads. It ends with `CHECK: PASS` or
`CHECK: FAIL`. Fix every FAIL in `site.json` (or the photos), build again and check again; read
every WARN and fix it or tell the user why it stays. Never hand-edit `dist/`, and never change
the check to make it pass.

Then look at the screenshots it saves in `<business folder>/check/` (every language, phone and
desktop), with your own eyes: the name fits, the layout suits the business, the photos are the right way up and
show the shop, the open-now line is right for the current time where the shop is, the map shows the right
place. Without Playwright, serve `dist/` (`npx serve dist`) and look at it at 390 px and at
desktop width instead.

### 6. Put it online (free)

```bash
node <skill>/scripts/publish.mjs <business folder>                  # a live site: Cloudflare Pages (npx wrangler, logged in)
node <skill>/scripts/publish.mjs <business folder> --to github      # GitHub Pages instead (gh, logged in)
node <skill>/scripts/publish.mjs <business folder> --dry-run        # what it would do
```

It builds with the published link (or the site's own `domain`), runs the check again and stops
without uploading if anything FAILs, then uploads `dist/`, prints the link
and writes `.publish.json`. It uses the user's own `gh` or `wrangler` login: if one is missing,
tell the user to run `gh auth login` or `npx wrangler login` themself; never ask for a token.
A live site defaults to Cloudflare because GitHub's docs say Pages is not meant as free hosting
to run an online business. Without either tool, drag `dist/` onto Cloudflare Pages or Netlify.

Before the site goes live for a paying client, walk the user through
[docs/handoff.md](docs/handoff.md): the domain in the owner's name with auto-renew, and a copy of
the folder for the owner.

Then tell them to add the website link to their Google Business Profile (Edit profile > Website).
That is what makes the site show up next to their Maps listing.

### 7. Report

Tell the user, briefly: the `CHECK:` line, where the site is, which facts are still missing (and where they would
appear), which translations need a native speaker's check, and whether the map pin is exact or
approximate, and the printouts in `dist/print/` and what each is for.

## All the user's clients

```bash
node <skill>/scripts/clients.mjs <directory with the client folders>
```

One table of every site (preview, pitched or live; where it is online; last change) and a to-do
list, most urgent first: changed since publishing, not online, preview without a pitch, holidays in
the next 30 days, no change in 60 days. Use it when the user asks what needs doing.

## Festival reminders

A few weeks before festivals and public holidays, ask the owner whether they will close:

```bash
node <skill>/scripts/festivals.mjs <folder> [--days 45]
```

It lists what is coming where the shop is (India, Brazil, Indonesia, Kenya, Nigeria) that the site
does not already have a closure for, and writes the question in the owner's language for the user
to send. Islamic dates are marked "around": the local moon sighting decides them. Hindu and
Balinese dates are kept by year in the script: add the next year's from an announced calendar. The
answer goes on the site as "Updates from the owner" describes.

## Updates from the owner

After launch the owner sends changes the way they send everything: a WhatsApp message, in their
language, often mixed ("toor dal 175 ಆಗಿದೆ", "dia 24 a gente fecha às 14h"). When the user pastes
one (or a photo of a new price board, read as in "Start from photos"):

**1. Turn the message into changes.** Read `site.json` first, so names match. Write a JSON list:

| The owner says | Change |
|---|---|
| a new price | `{ "op": "price", "item": "Toor dal", "price": "₹175" }`: the price in the same shape as now (one string, or one per language, each written the way that language writes prices) |
| something new to sell | `{ "op": "add", "item": { "name": {...}, "price": {...} }, "group": "Salgados", "after": "Coxinha" }`: group only on a menu |
| stopped selling, out of stock for a while | `{ "op": "remove", "item": "..." }`: tell the user to add it back when it returns |
| closed on a day | `{ "op": "closed", "from": "2026-12-25", "until": ..., "note": {...} }` |
| open shorter on a day | `{ "op": "special", "from": "2026-12-24", "hours": [["07:00", "14:00"]], "note": {...} }`: keep the usual opening time unless they gave one |
| open after all | `{ "op": "open", "from": "..." }` |
| new hours every week | `{ "op": "hours", "day": "sun", "spans": [["07:00", "13:00"]] }`, one per day |
| an offer or news | `{ "op": "notice", "text": {...}, "from": ..., "until": ... }`; `"remove": "<words>"` takes one down |
| a new number, a new tagline | `{ "op": "set", "field": "phone", "value": "..." }` (phone, whatsapp, tagline, description, email) |

Dates: "tomorrow", "next Sunday", "on the 24th" are counted from today **where the shop is**
(`node -e` with the site's time zone if unsure), never from your own clock. Write every text
in each of the site's languages. If a message is unclear ("prices up 10%" on which items?), ask
the user to ask the owner; never guess a price or a date.

**2. Show what changes,** then apply:

```bash
node <skill>/scripts/update.mjs <folder> changes.json            # what would change, in plain words, with weekdays
node <skill>/scripts/update.mjs <folder> changes.json --apply    # then build, check, put dist/ online
```

It finds items by any of their names, changes an item everywhere it is listed, and refuses
anything unclear rather than half-applying it: a name that fits two items, a date already past,
a price in the wrong shape, a notice that would hide one still running. It removes closures and
notices that ended over a week ago. The old `site.json` goes to `.history/`; `--undo` puts it back.

**3. Build, check, and put it online** (sections 4 to 6), then **write the owner's reply** in
their language, one line per change, with the dates as weekdays ("ಮಂಗಳವಾರ 22 ಡಿಸೆಂಬರ್ ಮುಚ್ಚಿರುತ್ತದೆ ಎಂದು
ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲಿ ಹಾಕಿದ್ದೇವೆ"), for the user to send.

## Start from photos of the shop

Use this when the user has photos and no Maps link, or both. A signboard, a price board, an
hours board and a visiting card usually hold most of `site.json`. The owner's own boards are the
owner's facts; your reading of them can still be wrong, so the owner confirms it (step 4).

**1. Prepare the photos.** Put them, as they came from the phone or WhatsApp, in
`<folder>/inbox/`, then:

```bash
node <skill>/scripts/photos.mjs prep <folder>
```

Each becomes `<folder>/photos/<name>.jpg`: the right way up, at most 1600 px, compressed, with the
GPS location and camera details removed (a phone photo taken at the owner's home would otherwise
publish where they live). It needs `sharp` or Playwright. HEIC photos from iPhones: ask for them
through WhatsApp, which sends JPEG.

**2. Read every photo yourself** (open each file) and write down only what is written:

| Photo | What to take from it |
|---|---|
| Signboard | the name in every script on it (each is `name` in that language: `{ "kn": "ಶ್ರೀ ಲಕ್ಷ್ಮಿ ಸ್ವೀಟ್ಸ್", "en": "Sri Lakshmi Sweets" }`), the words painted under it (the start of the tagline), phone numbers, "since 1985" only as painted |
| Price board, menu card | each item and price exactly, with the unit ("per kg", "per piece"); a board that says "today's rates" changes, so tell the user |
| Hours board, a note on the shutter | `hours`, and the weekly day off ("Monday holiday" is `"mon": []`) |
| Visiting card | phone, WhatsApp, the street |
| UPI or QRIS sticker | the UPI ID printed under the code; then cut the code out, square, as `pay.upi.qr` or `pay.qris.qr`: `photos.mjs crop photos/sticker.jpg photos/upi.jpg --crop l,t,w,h` |
| Shop front, counter, products | nothing to read: these are the site's photos |

Never take a number or a name from someone else's board in the photo: a poster, a "to let"
sign, the shop next door, a vehicle.

**3. Take the shop's colour from the signboard:**

```bash
node <skill>/scripts/photos.mjs colors <folder>/photos/<signboard>.jpg --crop 0.1,0.2,0.8,0.35
```

Set the crop (left, top, width, height, as fractions of the photo) to frame just the board,
having looked at it. It prints the board's colours and `"brand": { "color": ... }`. A white,
black or grey board has no colour to take: ask, or use the logo's.

**4. Show the user what you read** before you build, as a table: the field, what you read, which
photo, and "check" on anything blurred, half hidden, handwritten or in a script you read less
surely. Prices and hours are confirmed by the owner before the site goes live.

**5. Pick the site's photos.** The first is the shop front with the signboard; then the counter,
the products, the inside. Price boards and stickers are sources, not gallery photos: what they
say is already on the page. Leave out photos where customers' faces or number plates can be
read. Write `alt` as what the photo shows, in each language.

Then carry on from section 3: ask only for what the photos did not give (usually the street and
the map pin, WhatsApp if it is another number, payments).

## Finding clients: Scout and the pitch kit

Use this when the user wants businesses to build for, rather than a link for one they already
have. Run it for a person, one area at a time.

**1. Scout an area.**

```bash
node <skill>/scripts/scout.mjs "Jayanagar, Bengaluru" --radius 1000 --out leads
```

It asks OpenStreetMap (free, no key) for named businesses around the place and keeps the ones
with no website, leaving out chains and hospitals. `leads/leads.csv` opens in any spreadsheet;
the best leads come first: a phone (most of all a mobile, which probably has WhatsApp), already on
Instagram or Facebook, hours and a street on the map. Show the user the top ten and let them pick.
The radius is 100 to 3000 m: the servers are run by volunteers, so never loop it over a city.

**2. Draft a preview.**

```bash
node <skill>/scripts/scout.mjs draft leads/leads.json <id> <folder> --by "<the user's name>" [--contact "<their number>"]
```

It writes `site.json` with `preview` set, from the map's facts only, and prints what is missing.
Improve the draft the way section 3 says (a real tagline in each language, the name as the
signboard writes it, if the user knows it), but invent nothing: no prices, no photos, no
payments until the owner gives them. A `preview` site:

- shows a yellow bar on every page: "A preview <by> made for <name>. It is not the official
  website yet." (in the page's language);
- is `noindex` with a `robots.txt` that disallows everything, and has no structured data, so it
  never competes with the business on Google;
- prints no window sticker or table cards.

Build and check it as usual (sections 4 and 5).

**3. Make the pitch kit.**

```bash
node <skill>/scripts/publish.mjs <folder>        # the preview on the user's GitHub Pages: prints the link
node <skill>/scripts/pitch.mjs <folder> --url <that link> --price "<the user's price>"
```

`<folder>/pitch/` gets `pitch.html` (one A4 page in the owner's language: their site on a phone,
a QR code to it, what it does, what is still needed, the price, who made it; print it or show it),
`phone.png` and `message.txt`, a short WhatsApp message in the owner's language. It prints a
`wa.me` link that opens the message in WhatsApp: **the user reads it and sends it themself.**
Never send it, never send it to several businesses at once, and say plainly to the user: one
message per business, to its business number, and no second message if they say no.

`publish.mjs` puts a preview in a public repository `<shop>-preview` on the user's GitHub account
(their `gh` login). Or skip it and `--url`, and show the preview on the user's
phone in person, which works best for shops anyway.

**4. When the owner says yes,** remove `preview` from `site.json`, replace the map's facts with the
owner's (section 2), and continue from section 3. Map data is © OpenStreetMap contributors (ODbL).
