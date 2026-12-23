# placepage

[![tests](https://github.com/Kushik18/placepage/actions/workflows/ci.yml/badge.svg)](https://github.com/Kushik18/placepage/actions/workflows/ci.yml)

**Paste a Google Maps link, get a website for the shop.** placepage is a Claude Code skill for freelancers who build sites for local businesses. It makes a fast page in the shop's own language, with WhatsApp, call, directions and the way people actually pay in that country, then checks it at phone sizes before you ship.

Works for shops, cafes, restaurants, guesthouses, clinics, salons and services **in any country**, in any language written in Latin letters plus Hindi and Kannada. India, Brazil, Indonesia, Nigeria and Kenya get extra care: local phone formats, post codes and payments.

**[Open the live demo](https://kushik18.github.io/placepage/)** (four made-up shops, best on a phone).

[![The 30-second film: a shop's Google Maps link and the owner's message become its website](docs/demo-poster.jpg)](docs/placepage-demo.mp4)

*[Watch the 30-second film](docs/placepage-demo.mp4) (with sound). The shops in it are made up.*

<img src="docs/demo.gif" width="300" alt="A bakery's site on a phone: its name in its own colour, open now, the menu by group, the full menu, then the menu opened from table Varanda 2's QR card, where WhatsApp opens with 'Varanda 2 aqui. Quero pedir:'">

![Three layouts: a grocer's painted signboard, a bakery's menu beside a panel in its colour, a guesthouse's name in a serif with the booking form](docs/layouts.jpg)

*Three layouts, picked by the kind of business: a signboard for shops, a menu for places to eat, a calm page with the booking form for places to stay, clinics and salons. `"layout"` in `site.json` changes the pick.*

| A bakery in São Paulo, a hardware shop in Nairobi and a grocer in Bengaluru, on a phone |
|---|
| ![Portuguese, Swahili and Kannada pages on a phone](docs/phones.jpg) |

*All the shops are made up: [padaria-pinheiros](examples/padaria-pinheiros/site.json), [baraka-hardware](examples/baraka-hardware/site.json), [ravi-stores](examples/ravi-stores/site.json), [wisma-melati](examples/wisma-melati/site.json). Their numbers and payment details are zeros on purpose, and the bakery's and guesthouse's photos are [free-licence stand-ins](examples/PHOTOS.md). A real site uses the owner's own photos.*

## What the site does

- **Gets customers to the shop.** WhatsApp with a prefilled message, call, and Google Maps directions on every screen; on a phone they sit in a bar at the bottom.
- **Says if the shop is open right now,** on the shop's own clock, in the visitor's language: "Aberto agora · fecha às 13h", "Tumefunga sasa · tunafungua Jumatatu 07:30", "ಈಗ ತೆರೆದಿದೆ · ರಾತ್ರಿ 9 ಗಂಟೆಗೆ ಮುಚ್ಚುತ್ತದೆ". Lunch breaks and days off included.
- **Takes the country's payments.** No payment account or API key: the page shows the shop's own details with copy buttons.

  | Country | Payment |
  |---|---|
  | India | UPI ID, an "open UPI app" button, the shop's QR |
  | Brazil | Pix key and a ready "Pix copia e cola" code, built to the Central Bank's spec |
  | Indonesia | the shop's QRIS |
  | Kenya | M-Pesa Till or Paybill |
  | Nigeria and anywhere | bank transfer details, or the shop's own payment link |

- **Understands local phone numbers.** `0712 345 678` in Kenya, `(11) 91234-5678` in Brazil and `0803 123 4567` in Nigeria all become the right international WhatsApp link. A number that can't belong to the country is refused, never quietly given another country's code.
- **Shows up on Google.** A page per language linked with `hreflang`, `LocalBusiness` structured data with the address, hours, currency and payment methods, and a sitemap.
- **Shows the whole menu.** A full menu, catalogue or service list gets its own page in every language, grouped the way the shop's own board is, with jump links to each group.
- **Takes orders from the table.** Each table or room gets a printable fold-in-half card with a QR code. Scanning it opens the menu, and every WhatsApp button then says "Mesa 7 aqui. Quero pedir:".
- **Takes booking requests** without a server: a room (dates and guests), an appointment (day, time and service) or a table. The form opens WhatsApp with the request written out, and the owner replies to confirm.
- **Prints what the shop needs:** a window sticker whose QR opens the shop's WhatsApp, and Google review cards to hand to happy customers.
- **Keeps itself current.** Notice bars for an offer or news that appear and hide themselves on their dates; holidays and short days ("Christmas Eve, open till 2 pm") that show under the hours, change the open-now line, and tell Google.
- **Looks right when shared.** Every link sent on WhatsApp shows a card set like the shop's signboard: its name in its own colour and script, what it sells, where it is. One per language.
- **Finds the door.** The landmark people actually give ("near the 4th Block bus stand") and a few steps from it, in the shop's language, under the address.
- **Works offline and out loud.** After one visit the site opens with no signal, fonts and all. Where the phone has a voice for the page's language, a Listen button reads out the name, whether it is open, today's hours and the way there.
- **Asks about festivals.** Before Diwali, Carnaval or Lebaran, `festivals.mjs` lists the days coming up and writes the owner a question in their language: closed, open shorter, or as usual?

![Share cards drawn for the four examples, in Kannada, Portuguese, Swahili and Indonesian](docs/share-cards.jpg)

- **Works on every screen.** Built for phones first, laid out properly on tablets and big screens, and dark when the phone is in dark mode.
- **Loads fast on a cheap phone.** Plain HTML and one small stylesheet, no framework, photo sizes set so nothing jumps. Fonts load only for the script on the page.
- **Looks like the shop.** Everything takes the shop's own colour, in one of three layouts with its own lettering and order: `sign` (Baloo, the painted board), `menu` (Anek condensed, the menu first) and `place` (Tiro, the photo and the booking form first).

## Change it the way the owner asks

Owners don't log in to anything. They send a WhatsApp message, in their language, often mixed: *"toor dal 175 ಆಗಿದೆ. groundnut oil ಸ್ವಲ್ಪ ದಿನ ಇಲ್ಲ. Sunday ಇನ್ನು ಮುಂದೆ 1 ಗಂಟೆವರೆಗೆ ಮಾತ್ರ."* Paste it into Claude. Claude turns it into changes, and placepage shows you exactly what will change before anything does:

```
  Price of Toor dal, 1 kg: ₹165 -> ₹175
  Removed: Cold-pressed groundnut oil, 1 L (price list)
  Every sun: 07:00-12:00 -> 07:00-13:00
```

It finds an item by any of its names, changes it everywhere it is listed, and refuses rather than guesses: a name that fits two items, "tomorrow" worked out to a date already past, a new offer that would hide one still running. Every change can be undone. Then Claude writes the owner's reply in their language.

## Or start from a photo of the signboard

No Maps link needed. Send Claude the photos from the owner's phone (the signboard, the price board, the visiting card) and it reads them: the name in every script painted on the board, the phone number, the prices, "Monday holiday". It shows you everything it read for the owner to confirm, then builds the site.

```bash
node scripts/photos.mjs prep my-shop                        # inbox/ -> photos/: upright, 1600 px, GPS location removed
node scripts/photos.mjs colors my-shop/photos/board.jpg     # the signboard's colour becomes the site's
```

Phone photos carry the GPS position where they were taken, which is often the owner's home; `prep` strips it along with the camera details before anything is published.

## Find the shops that need a site

Other "Maps to website" tools make a site for a business you already have. placepage also finds the businesses, and gets you through the door.

```bash
node scripts/scout.mjs "Jayanagar, Bengaluru"            # businesses nearby with a phone and no website, best first
node scripts/scout.mjs draft leads/leads.json <id> my-lead --by "Asha"   # a preview site from the map's facts
node scripts/publish.mjs my-lead                          # the preview online on your free GitHub account, with its link
node scripts/pitch.mjs my-lead --url <that link> --price "₹3,500"   # a one-page pitch and a WhatsApp message
```

- **Scout** asks OpenStreetMap, free and without a key, for named businesses in the area. It leaves out the ones with a website, chains and hospitals, and puts first the ones you can reach: a mobile number that probably has WhatsApp, an Instagram page but no site, hours on the map. In 800 m of Jayanagar, Bengaluru it found 282 businesses, 222 of them with no website.
- **The draft** is a real, working site in the area's language, built only from public map data and marked as a **preview** on every page: a yellow bar says who made it and that it is not the official site yet, and search engines are told to skip it.
- **The pitch kit** is an A4 sheet in the owner's language (their site on a phone, a QR code to it, what it does, what you still need from them, your price) and a short WhatsApp message, also in their language, that opens in WhatsApp for you to read and send yourself. Nothing is sent for you, and the message ends with an easy way to say no.

<img src="docs/pitch.jpg" width="520" alt="A one-page pitch in Portuguese for a made-up bakery: its preview site on a phone, a QR code, what the site does, what is still needed, the price and who made it">

## Run it as a business

```bash
node scripts/publish.mjs my-shop          # online in one command: previews on GitHub Pages, live sites on Cloudflare Pages
node scripts/clients.mjs ~/clients        # every client on one screen: what changed, what is not online, holidays to ask about
```

- **Publish** uses the `gh` or `wrangler` login you already have: no token is asked for or stored. It builds the site for its link (so the QR code and share card point to it), uploads it, and prints the link and the next step. Run it again after every change.
- **Clients** reads your folders and lists what needs doing, most urgent first: a site changed since it went online, a preview with no pitch yet, a holiday in the next 30 days the owner hasn't been asked about, a shop with no change in two months.
- **[Handing a site to a client](docs/handoff.md)**: who should own the domain, where to host, what a monthly plan includes, how to work out your price, and how to leave cleanly.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/how-it-works-dark.svg">
  <img src="docs/how-it-works-light.svg" alt="placepage's data flow: a Google Maps link goes through place.mjs for the name and listing ID; the owner's facts, update.mjs changes and scout.mjs preview drafts all land in site.json; build.mjs writes plain static files to dist/, which check.mjs opens in a real browser from 320 to 1920 px; pitch.mjs makes the pitch sheet and message from the preview link.">
</picture>

Everything about a shop lives in one file, `site.json`. The link gives only the name and listing ID (no API key, no scraping); every other fact comes from the owner. **[Open the clickable diagram](https://kushik18.github.io/placepage/how-it-works.html)**: each box links to the line of code that does it.

## Use it in Claude Code

```bash
git clone https://github.com/Kushik18/placepage ~/.claude/skills/placepage
```

Then, in Claude Code:

> make a website for this bakery: https://maps.app.goo.gl/... it's in São Paulo, Portuguese and English

Claude reads the link and asks only for what Google can't give: WhatsApp, hours, payment details and photos. It writes `site.json` with the translations, builds the site, runs the check, looks at the screenshots and walks you through putting it online for free. The full workflow is in [SKILL.md](SKILL.md).

## Use it without Claude

Node 22 or newer, no dependencies. [Playwright](https://playwright.dev) is optional: with it, the check opens every page at phone sizes and the build draws the share cards.

```bash
node scripts/place.mjs "https://maps.app.goo.gl/..."      # name and Google listing ID from the link
node scripts/build.mjs examples/padaria-pinheiros         # site.json -> examples/padaria-pinheiros/dist/
node scripts/check.mjs examples/padaria-pinheiros         # words, HTML, and (with Playwright) every page at six widths, light and dark
```

**The build** checks `site.json` first and names each problem: a phone number that isn't from the shop's country, a Pix key that isn't one, closing time before opening time.

**The check:**
- **Fails** a page that scrolls sideways on a phone, has buttons too small to tap, text too faint to read outdoors, missing files or a weight over 3 MB. It also fails a clinic that makes medical claims ("cure", "guaranteed", "permanent") in any supported language.
- **Warns** about filler copy ("one-stop", "world-class"), claims nobody can check ("best", "No. 1") and prices without a currency.
- **Uses the site like a customer:** opens it from a table's QR code and checks the WhatsApp order names the table, fills in the booking form and reads the message it sends, and sets the clock to a holiday to check the page says closed.
- **Saves screenshots** of every page at 320, 390, 768, 1024, 1440 and 1920 px, in light and dark, to `check/` for a last look.

Every field of `site.json` is described in [SKILL.md](SKILL.md#3-write-sitejson).

## Google's rules, kept

Google's Maps Platform terms don't allow copying reviews, ratings, photos or place details from Google into another site, and many "Maps to website" tools do exactly that. placepage doesn't:

- **Reading the link:** it is resolved by following its redirect. The Maps page itself is never read.
- **Reviews and directions** are links to the shop's Google listing.
- **The map** is Google's official *Embed a map* code, which the owner copies from Maps, or OpenStreetMap.
- **Everything else** (hours, prices, photos, payments) comes from the owner.

No Google Cloud account, API key or card is needed.

## Countries and languages

| Country | Phone | Clock | Payment | Languages that fit |
|---|---|---|---|---|
| India | +91 | 9 pm, ರಾತ್ರಿ 9 ಗಂಟೆ, रात 9 बजे | UPI | English, Kannada, Hindi |
| Brazil | +55 | 21h | Pix | Portuguese, English |
| Indonesia | +62 | 21.00 | QRIS | Indonesian, English |
| Nigeria | +234 | 9 pm | bank transfer, payment link | English |
| Kenya | +254 | 21:00 | M-Pesa | English, Swahili |
| Anywhere else | written with the country code | 13:00 or as the language writes it | bank transfer, payment link | English, or any Latin-script language |

Swahili uses the 24-hour clock on purpose. In Swahili time "saa tatu" is 9 am, so a bare "9" would mislead someone either way.

**Any other language in Latin letters** (Spanish, French, Vietnamese, Turkish...) works without a code change: Claude writes its button and heading words into `site.json`, and the build names any it missed. Arabic, Thai, Tamil and other scripts are not supported yet.

**Native speakers wanted.** See [CONTRIBUTING.md](CONTRIBUTING.md). Claude wrote the Portuguese, Indonesian, Swahili, Kannada and Hindi labels in [scripts/i18n.mjs](scripts/i18n.mjs). Corrections are the most useful pull request you can send.

**Adding a country** takes a row in [scripts/countries.mjs](scripts/countries.mjs) (phone format, time zones, post code), a payment method in [scripts/pay.mjs](scripts/pay.mjs) if it has its own, and a language in `i18n.mjs` if needed.

## Tests

```bash
npm test
```

**What the tests cover:**
- every country's phone formats, including refusing the wrong country
- the Pix code against the Brazilian Central Bank's published example
- each payment method's checks
- time formats in every language
- colour contrast for any brand colour
- the copy rules
- `site.json` validation
- Google's structured data
- HTML escaping
- the menu, table, booking, print, notice and holiday features
- Scout's lead scoring and opening-hours parsing, the pitch sheet and message
- owner updates: every change type, and what they refuse (two items with one name, a past date, a notice hiding another)
- festival dates, including Easter's and the Islamic calendar's
- share cards, the landmark and steps, the Listen button and the offline copy

The QR encoder is checked against OpenCV's reader while developing; the browser check runs on every push.

## Credits

**Fonts:** Baloo 2, Baloo Tamma 2 and Anek by Ek Type, Tiro Devanagari Hindi and Tiro Kannada by Tiro Typeworks, Hind by Indian Type Foundry and Noto Sans Kannada by Google, under the SIL Open Font License.

**Example photos:** public domain (CC0), listed in [examples/PHOTOS.md](examples/PHOTOS.md).

**WhatsApp icon:** from Simple Icons (CC0).

**QR codes:** placepage's own small encoder, laid out the way [Project Nayuki's QR Code generator](https://www.nayuki.io/page/qr-code-generator-library) (MIT) does it.

**Maps:** © OpenStreetMap contributors where used.

MIT licence. Built by [Kushik S K](https://github.com/Kushik18).
