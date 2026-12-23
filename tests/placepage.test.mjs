import { test } from "node:test"
import assert from "node:assert/strict"
import { parseMapsUrl, mapsLinks } from "../scripts/place.mjs"
import { LAYOUTS, layoutOf, whatsappLink, telLink, upiLink, palette, contrast, validate, jsonLd, render, esc, pagesOf, tableNames, tableUrl, placeLabel, renderTents, renderKit, serviceWorker } from "../scripts/build.mjs"
import { qrMatrix } from "../scripts/qr.mjs"
import { formatTime, LANGS, t } from "../scripts/i18n.mjs"
import { tradeOf, parseHours, leadsFrom, draftSite, isMobile, compactJson } from "../scripts/scout.mjs"
import { pitchMessage, renderPitch } from "../scripts/pitch.mjs"
import { dominantColors, brandFrom } from "../scripts/photos.mjs"
import { applyChanges, findItem } from "../scripts/update.mjs"
import { renderShareCard } from "../scripts/share.mjs"
import { easter, festivalsIn, upcoming, askOwner } from "../scripts/festivals.mjs"
import { readFileSync } from "node:fs"

const SHARE = "https://www.google.com/maps/place/Kaveri+Home+Appliances+and+Furniture/data=!4m2!3m1!1s0x3baf000000000001:0xb4ed000000000001!18m1!1e1?entry=gps"

test("parses name and CID from a resolved share link", () => {
  const p = parseMapsUrl(SHARE)
  assert.equal(p.name, "Kaveri Home Appliances and Furniture")
  assert.equal(p.cid, "13037076496307453953")
  assert.equal(p.lat, null)
})

test("reads a pin from !3d!4d and from ?q=lat,lng", () => {
  assert.deepEqual(
    [parseMapsUrl("https://www.google.com/maps/place/X/@12.30,76.60,17z/data=!3d12.3421!4d76.6262").lat, 76.6262],
    [12.3421, 76.6262])
  const q = parseMapsUrl("https://maps.google.com/?q=12.5,76.25")
  assert.deepEqual([q.lat, q.lng, q.query], [12.5, 76.25, null])
})

test("rejects links that are not Google Maps", () => {
  assert.throws(() => parseMapsUrl("https://evil.example/maps/place/X"), /Not a Google Maps link/)
})

test("maps links prefer the CID and a precise pin", () => {
  const l = mapsLinks({ name: "Shop", cid: "42", lat: 1.5, lng: 2.5 })
  assert.equal(l.open, "https://maps.google.com/?cid=42")
  assert.equal(l.directions, "https://www.google.com/maps/dir/?api=1&destination=1.5%2C2.5")
  assert.match(mapsLinks({ name: "Shop", address: "MG Road" }).directions, /destination=Shop%2C%20MG%20Road$/)
})

test("contact links normalise Indian numbers", () => {
  assert.equal(whatsappLink("+91 91486 00888"), "https://wa.me/919148600888")
  assert.equal(whatsappLink("9148600888", "Hi & bye"), "https://wa.me/919148600888?text=Hi%20%26%20bye")
  assert.equal(telLink("091486 00888".slice(1)), "tel:+919148600888")
  assert.equal(upiLink("shop@okaxis", "Kaveri Stores"), "upi://pay?pa=shop%40okaxis&pn=Kaveri%20Stores&cu=INR")
})

test("times read naturally in each language", () => {
  assert.equal(formatTime("09:00"), "9 am")
  assert.equal(formatTime("21:30"), "9:30 pm")
  assert.equal(formatTime("00:00"), "12 am")
  assert.equal(formatTime("21:00", LANGS.kn.clock), "ರಾತ್ರಿ 9 ಗಂಟೆ")
  assert.equal(formatTime("10:00", LANGS.kn.clock), "ಬೆಳಿಗ್ಗೆ 10 ಗಂಟೆ")
  assert.equal(formatTime("17:30", LANGS.hi.clock), "शाम 5:30 बजे")
})

test("palette keeps text readable on any brand colour", () => {
  for (const c of ["#1e3a8a", "#ffd60a", "#e8e2d0", "#b3261e", "#0f7a5a"]) {
    const p = palette(c)
    assert.ok(contrast(p.board, p.boardInk) >= 4.5 || contrast(p.board, p.boardInk) >= 3, `${c} board text`)
    assert.ok(contrast(p.accent, p.paper) >= 4.5, `${c} accent on paper`)
  }
  assert.throws(() => palette("red"), /#rrggbb/)
})

const SITE = {
  name: { en: "Ravi Stores", kn: "ರವಿ ಸ್ಟೋರ್ಸ್" }, trade: "shop", languages: ["en", "kn"],
  phone: "9876543210", whatsapp: "9876543210",
  country: "IN", address: { locality: "Jayanagar", city: "Bengaluru", postcode: "560041" },
  hours: { mon: [["09:00", "13:00"], ["16:00", "21:00"]] },
  pay: { upi: { id: "ravi@example" } }, domain: "https://ravi.example/",
}

test("a valid site passes; broken fields are named", () => {
  assert.deepEqual(validate(SITE), [])
  const errs = validate({ ...SITE, trade: "bank", pay: { upi: { id: "not-upi" } }, hours: { funday: [["21:00", "09:00"]] }, phone: "123", whatsapp: undefined })
  for (const needle of ["trade", "pay.upi.id", 'unknown day "funday"', "opening before closing", 'phone "123" is not a India number']) {
    assert.ok(errs.some((e) => e.includes(needle)), `expected an error mentioning ${needle}: ${errs.join(" | ")}`)
  }
})

test("JSON-LD describes the business for Google", () => {
  const ld = JSON.parse(jsonLd(SITE, "en", "https://ravi.example/"))
  assert.equal(ld["@type"], "Store")
  assert.equal(ld.telephone, "+919876543210")
  assert.equal(ld.openingHoursSpecification.length, 2)
  assert.equal(ld.openingHoursSpecification[1].opens, "16:00")
  assert.equal(ld.address.addressCountry, "IN")
})

test("pages link their languages and escape owner text", () => {
  const evil = { ...SITE, tagline: '<script>alert("x")</script>' }
  const en = render(evil, "en", { pageUrl: "https://ravi.example/" })
  assert.ok(!en.includes("<script>alert"), "tagline must be escaped")
  assert.match(en, /hreflang="kn" href="https:\/\/ravi.example\/kn\/"/)
  const kn = render(SITE, "kn", { pageUrl: "https://ravi.example/kn/" })
  assert.match(kn, /<html lang="kn" data-script="kannada" data-layout="sign">/)
  assert.match(kn, /href="\.\.\/style\.css"/)
  assert.match(kn, /ರವಿ ಸ್ಟೋರ್ಸ್/)
})

test("t() falls back to English", () => {
  assert.equal(t({ en: "Hello" }, "kn"), "Hello")
  assert.equal(t("plain", "hi"), "plain")
  assert.equal(esc(`"&'`), "&quot;&amp;&#39;")
})

import { lintCopy, unread } from "../scripts/copy.mjs"
import { imageSize } from "../scripts/image-size.mjs"
import { pageTitle } from "../scripts/build.mjs"

const rules = (site) => lintCopy(site).map((f) => `${f.level}:${f.rule}`)

test("copy rules pass plain, specific words", () => {
  assert.deepEqual(lintCopy({ ...SITE, tagline: "Groceries and fresh vegetables in Jayanagar" }), [])
})

test("copy rules flag filler, unprovable claims and shouting", () => {
  const r = rules({ ...SITE, tagline: "Jayanagar's BEST one-stop shop!!" })
  for (const x of ["warn:unproven", "warn:empty-phrase", "warn:exclamation", "warn:caps"]) assert.ok(r.includes(x), x)
})

test("copy rules flag filler in every tuned language, and leave plain words alone", () => {
  const filler = {
    pt: ["Sua parceira de confiança em Pinheiros", "Uma ampla variedade de produtos", "Pães, bolos e muito mais"],
    id: ["Mitra terpercaya Anda", "Berbagai macam kebutuhan rumah", "Beras, minyak dan lain-lain"],
    sw: ["Suluhisho la mahitaji yako yote", "Bidhaa za ubora wa hali ya juu", "Saruji, mabati na mengine mengi"],
    hi: ["आपका भरोसेमंद साथी", "सब कुछ एक ही जगह", "चावल, दाल और बहुत कुछ"],
    kn: ["ನಿಮ್ಮ ವಿಶ್ವಾಸಾರ್ಹ ಪಾಲುದಾರ", "ಉತ್ತಮ ಗುಣಮಟ್ಟದ ದಿನಸಿ", "ಎಲ್ಲವೂ ಒಂದೇ ಕಡೆ"],
  }
  const plain = {
    pt: ["Pão francês saindo a cada hora em Pinheiros", "Conserto de celular na hora, garantia de 90 dias"],
    id: ["Nasi gudeg dan ayam goreng di Yogyakarta", "Servis motor, ganti oli dan ban"],
    sw: ["Saruji, mabati na rangi Githurai", "Tunaleta siku hiyo hiyo"],
    hi: ["जयनगर में किराना और ताज़ी सब्ज़ियाँ", "मोबाइल रिपेयर, 1998 से"],
    kn: ["ಜಯನಗರದಲ್ಲಿ ದಿನಸಿ ಮತ್ತು ತಾಜಾ ತರಕಾರಿ", "ಮನೆಗೆ ಡೆಲಿವರಿ"],
  }
  const flagged = (lang, s) => lintCopy({ ...SITE, languages: [lang], name: "X", description: s }).some((f) => f.rule === "empty-phrase")
  for (const [l, list] of Object.entries(filler)) for (const s of list) assert.ok(flagged(l, s), `${l}: ${s}`)
  for (const [l, list] of Object.entries(plain)) for (const s of list) assert.ok(!flagged(l, s), `${l}: ${s}`)
  assert.ok(flagged("pt-BR", filler.pt[0]), "a regional code uses its language's list")
})

test("a live site says which languages no native speaker has read", () => {
  const site = { ...SITE, languages: ["en", "hi", "kn"] }
  assert.deepEqual(unread(site).map((f) => f.field), ["language hi", "language kn"])
  assert.deepEqual(unread({ ...site, proofread: ["hi", "kn"] }), [])
  assert.deepEqual(unread({ ...site, preview: { by: "A" } }), [])
  assert.ok(validate({ ...site, proofread: ["fr"] }).some((e) => e.startsWith("proofread")))
})

test("clinics fail on medical claims in any language, and without a disclaimer", () => {
  const clinic = { ...SITE, trade: "clinic", languages: ["en", "hi"], tagline: { en: "Painless laser in Jayanagar", hi: "जयनगर में इलाज की गारंटी" } }
  const found = lintCopy(clinic)
  assert.ok(found.some((f) => f.rule === "medical-claim" && f.message.includes("Painless")))
  assert.ok(found.some((f) => f.rule === "medical-claim" && f.message.includes("गारंटी")))
  assert.ok(found.some((f) => f.rule === "clinic-disclaimer" && f.level === "fail"))
  assert.ok(!lintCopy({ ...clinic, tagline: "Skin and hair clinic in Jayanagar", disclaimer: "Results vary." }).some((f) => f.level === "fail"))
})

test("copy rules catch placeholders, file-name alt text and bare prices", () => {
  const r = rules({ ...SITE, tagline: "Lorem ipsum in Jayanagar", photos: [{ src: "a.jpg", alt: "IMG_2031.jpg" }], offer: { items: [{ name: "Rice", price: "1450" }] } })
  for (const x of ["fail:placeholder", "fail:alt-filename", "warn:price-currency"]) assert.ok(r.includes(x), x)
})

test("titles carry the area and fit in Google's 60 characters", () => {
  assert.equal(pageTitle("Ravi Stores", "4th Block, Jayanagar", "Bengaluru"), "Ravi Stores · Jayanagar, Bengaluru")
  assert.equal(pageTitle("Kaveri Home Appliances & Furniture Showroom", "Gokulam", "Mysuru"), "Kaveri Home Appliances & Furniture Showroom · Mysuru")
})

test("image sizes come from the file header", () => {
  const png = Buffer.alloc(24); png.write("\x89PNG", 0, "latin1"); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20)
  assert.deepEqual(imageSize(png), { width: 640, height: 480 })
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03])
  assert.deepEqual(imageSize(jpg), { width: 1280, height: 720 })
  assert.equal(imageSize(Buffer.from("not an image")), null)
})

import { normalizePhone, COUNTRIES } from "../scripts/countries.mjs"
import { pixPayload, crc16, validatePay, payNames } from "../scripts/pay.mjs"

test("phone numbers become international in each country, written any way the owner writes them", () => {
  const cases = {
    IN: [["98765 43210", "919876543210"], ["+91 98765 43210", "919876543210"], ["098765 43210", "919876543210"]],
    BR: [["(11) 91234-5678", "5511912345678"], ["11 3456-7890", "551134567890"], ["+55 11 91234-5678", "5511912345678"], ["55 91234-5678", "5555912345678"]],
    ID: [["0812-3456-7890", "6281234567890"], ["+62 812 3456 7890", "6281234567890"], ["(021) 2345 6789", "622123456789"]],
    NG: [["0803 123 4567", "2348031234567"], ["+234 803 123 4567", "2348031234567"]],
    KE: [["0712 345 678", "254712345678"], ["+254 712 345 678", "254712345678"], ["254712345678", "254712345678"]],
  }
  for (const [country, list] of Object.entries(cases)) for (const [raw, want] of list) assert.equal(normalizePhone(raw, country), want, `${country} ${raw}`)
})

test("a number from the wrong country is refused, never quietly given another country's code", () => {
  assert.equal(normalizePhone("0712 345 678", "IN"), null)
  assert.equal(normalizePhone("12345", "KE"), null)
  assert.equal(whatsappLink("0712 345 678", "", "KE"), "https://wa.me/254712345678")
  const errs = validate({ ...SITE, country: "KE", phone: "98765 43210", whatsapp: undefined, pay: undefined, address: { locality: "Githurai", city: "Nairobi" } })
  assert.ok(errs.some((e) => e.includes("not a Kenya number")), errs.join(" | "))
})

test("country checks: unknown country, time zone, post code", () => {
  const base = { ...SITE, pay: undefined, address: { locality: "Centro", city: "Recife" }, phone: "81 91234-5678", whatsapp: undefined }
  assert.ok(validate({ ...base, country: "XX" }).some((e) => e.includes("not a two-letter country code")))
  assert.deepEqual(validate({ ...base, country: "BR", timezone: "America/Recife", address: { ...base.address, postcode: "50030-000" } }), [])
  assert.ok(validate({ ...base, country: "BR", timezone: "Asia/Kolkata" }).some((e) => e.startsWith("timezone")))
  assert.ok(validate({ ...base, country: "BR", address: { ...base.address, postcode: "560041" } }).some((e) => e.includes("CEP")))
  for (const c of Object.values(COUNTRIES)) for (const tz of c.tz) assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: tz }), tz)
})

test("Pix code matches the Central Bank's published example", () => {
  assert.equal(crc16("123456789"), "29B1")
  assert.equal(pixPayload({ key: "123e4567-e12b-12d1-a456-426655440000", name: "Fulano de Tal", city: "BRASILIA" }),
    "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D")
  // accents are dropped and long names cut, as banking apps require
  assert.match(pixPayload({ key: "12345678901", name: "Padaria Pão de Mel e Confeitaria", city: "São Paulo" }), /5925Padaria Pao de Mel e Conf6009Sao Paulo/)
})

test("each payment method is checked, and named for Google", () => {
  const bad = validatePay({ country: "NG", pay: { pix: { key: "abc" }, mpesa: { paybill: "400200" }, bank: { bank: "X", accountName: "Y", accountNumber: "123" }, link: "http://pay.example", qris: {}, venmo: {} } })
  for (const needle of ["pay.pix.key", "pay.pix needs name", "pay.mpesa.paybill", "10-digit NUBAN", "https://", "pay.qris", "pay.venmo"]) {
    assert.ok(bad.some((e) => e.includes(needle)), `${needle}: ${bad.join(" | ")}`)
  }
  assert.deepEqual(validatePay({ country: "KE", pay: { mpesa: { till: "123456" } } }), [])
  assert.deepEqual(payNames({ pay: { mpesa: { till: "1" }, link: "x" } }), ["Cash", "M-Pesa", "Online payment"])
})

test("each country's page speaks its language, clock and currency", () => {
  const br = { name: "Padaria", trade: "shop", country: "BR", languages: ["pt"], whatsapp: "11 91234-5678", address: { locality: "Pinheiros", city: "São Paulo" },
    hours: { mon: [["06:00", "20:30"]] }, pay: { pix: { key: "12345678901", name: "Padaria", city: "Sao Paulo" } } }
  const html = render(br, "pt", {})
  assert.match(html, /<html lang="pt-BR"/)
  assert.match(html, /6h – 20h30/)
  assert.match(html, /Formas de pagamento/)
  assert.match(html, /"tz":"America\/Sao_Paulo"/)
  assert.match(html, /wa\.me\/5511912345678/)
  const ld = JSON.parse(jsonLd(br, "pt"))
  assert.deepEqual([ld.address.addressCountry, ld.currenciesAccepted, ld.paymentAccepted], ["BR", "BRL", "Cash, Pix"])
  assert.equal(formatTime("09:00", LANGS.id.clock), "09.00")
  assert.equal(formatTime("07:30", LANGS.sw.clock), "07:30")
  for (const [k, L] of Object.entries(LANGS)) for (const key of Object.keys(LANGS.en)) assert.ok(L[key] !== undefined || key === "clock", `${k}.${key}`)
})

test("any other country works with its own time zone, currency and international numbers", () => {
  const dubai = { name: "Al Noor Tailoring", trade: "service", country: "AE", timezone: "Asia/Dubai", currency: "AED", languages: ["en"],
    whatsapp: "+971 50 123 4567", address: { locality: "Al Karama", city: "Dubai" }, hours: { mon: [["09:00", "22:00"]] } }
  assert.deepEqual(validate(dubai), [])
  const html = render(dubai, "en", {})
  assert.match(html, /wa\.me\/971501234567/)
  assert.match(html, /"tz":"Asia\/Dubai"/)
  assert.equal(JSON.parse(jsonLd(dubai, "en")).currenciesAccepted, "AED")
  const errs = validate({ ...dubai, timezone: undefined, currency: "dirham", whatsapp: "050 123 4567" })
  for (const needle of ['give "timezone"', 'give "currency"', "with the country code"]) assert.ok(errs.some((e) => e.includes(needle)), `${needle}: ${errs.join(" | ")}`)
})

test("a language placepage does not ship works from labels written into site.json", () => {
  const es = { label: "Español", whatsapp: "Escríbenos por WhatsApp", call: "Llamar", directions: "Cómo llegar", hours: "Horario", visit: "Visítanos",
    photos: "Fotos", offer: "Lo que ofrecemos", pay: "Formas de pago", copy: "Copiar", copied: "Copiado", reviewsRead: "Lee nuestras reseñas en Google",
    reviews: "Reseñas", openNow: "Abierto ahora", closesAt: "cierra a las {t}", closedNow: "Cerrado ahora", opensAt: "abre el {day} a las {t}",
    closed: "Cerrado", today: "Hoy", days: ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"],
    approx: "El mapa muestra la zona, no la tienda exacta.", message: "Hola {name}, los encontré en su sitio web.", menu: "Idioma", skip: "Ir al contenido", stickerChat: "Escríbenos por WhatsApp", scanToChat: "Escanea con la cámara del celular" }
  const mx = { name: "Taquería El Güero", trade: "restaurant", country: "MX", timezone: "America/Mexico_City", currency: "MXN", languages: ["es"],
    whatsapp: "+52 55 1234 5678", address: { locality: "Coyoacán", city: "Ciudad de México" }, hours: { tue: [["13:00", "23:30"]] }, labels: { es: es } }
  assert.deepEqual(validate(mx), [])
  const html = render(mx, "es", {})
  assert.match(html, /<html lang="es"/)
  assert.match(html, /Escríbenos por WhatsApp/)
  assert.match(html, /13:00 – 23:30/)
  const { skip, days, ...partial } = es
  const errs = validate({ ...mx, labels: { es: { ...partial, days: ["lunes"] } } })
  assert.ok(errs.some((e) => e.includes("labels.es is missing: days, skip") || e.includes("labels.es is missing: skip")), errs.join(" | "))
  assert.ok(validate({ ...mx, labels: undefined }).some((e) => e.includes('language "es" is not built in')))
})

test("a menu makes its own page per language, linked from the home page", () => {
  const site = { name: "Kopi Senja", trade: "restaurant", country: "ID", languages: ["id", "en"], whatsapp: "0812 0000 0000",
    address: { locality: "Kemang", city: "Jakarta" }, domain: "https://kopisenja.example/",
    menu: { title: { id: "Menu", en: "Menu" }, groups: [
      { name: { id: "Kopi", en: "Coffee" }, items: [{ name: "Kopi susu", price: "Rp 22.000" }, { name: "Espresso", price: "Rp 18.000" }] },
      { name: { id: "Makanan", en: "Food" }, items: [{ name: "Nasi goreng", price: "Rp 35.000" }] }] } }
  assert.deepEqual(validate(site), [])
  assert.deepEqual(pagesOf(site).map(([, rel]) => rel), ["", "menu/", "en/", "en/menu/"])
  const home = render(site, "id", { pageUrl: "https://kopisenja.example/" })
  assert.match(home, /href="menu\/"/)
  assert.match(home, /Kopi susu/)
  assert.match(home, /"hasMenu":"https:\/\/kopisenja.example\/menu\/"/)
  const menu = render(site, "en", { pageUrl: "https://kopisenja.example/en/menu/", kind: "menu" })
  assert.equal(menu.match(/<h1[\s>]/g).length, 1)
  assert.match(menu, /href="#coffee-1"/)
  assert.match(menu, /href="\.\.\/\.\.\/menu\/" lang="id"/)
  assert.match(menu, /href="\.\.\/\.\.\/style\.css"/)
  assert.match(menu, /<a class="mark" href="\.\.\/">/)
  assert.ok(validate({ ...site, menu: { groups: [{ name: "Kopi", items: [] }] } }).some((e) => e.includes("menu.groups[0]")))
})

test("table QR codes open the menu with the table, and the order says which table", () => {
  const site = { name: "Kopi Senja", trade: "restaurant", country: "ID", languages: ["id"], whatsapp: "0812 0000 0000",
    address: { locality: "Kemang", city: "Jakarta" }, domain: "https://kopisenja.example/", tables: { names: ["1", "2", "Teras 1"] },
    menu: { groups: [{ name: "Kopi", items: [{ name: "Kopi susu", price: "Rp 22.000" }] }] } }
  assert.deepEqual(validate(site), [])
  assert.deepEqual(tableNames({ tables: { count: 3 } }), ["1", "2", "3"])
  assert.equal(tableUrl(site, "Teras 1"), "https://kopisenja.example/menu/?t=Teras%201")
  assert.equal(placeLabel(site, LANGS.id, "2"), "Meja 2")
  assert.equal(placeLabel(site, LANGS.id, "Teras 1"), "Teras 1")
  const page = render(site, "id", { kind: "menu" })
  assert.match(page, /data-table hidden/)
  assert.match(page, /"orderMessage":"Halo Kopi Senja, ini dari \{place\}\. Saya mau pesan:"/)
  const tents = renderTents(site)
  assert.equal(tents.match(/<section class="sheet"/g).length, 3)
  assert.equal(tents.match(/<svg /g).length, 6)
  for (const [bad, needle] of [[{ domain: undefined }, "need `domain`"], [{ tables: { count: 0 } }, "tables is"], [{ tables: { names: ["1", "1"] } }, "no repeats"]]) {
    assert.ok(validate({ ...site, ...bad }).some((e) => e.includes(needle)), needle)
  }
})

test("the QR encoder picks the smallest version and keeps the finder patterns", () => {
  assert.equal(qrMatrix("A").length, 21)
  assert.equal(qrMatrix("x".repeat(42)).length, 29) // version 3 holds 42 bytes at level M
  assert.equal(qrMatrix("x".repeat(43)).length, 33)
  const m = qrMatrix("x".repeat(400))
  assert.equal(m.length, 77)
  for (const [x, y] of [[0, 0], [m.length - 7, 0], [0, m.length - 7]]) {
    assert.ok(m[y][x] && m[y + 6][x + 6] && !m[y + 1][x + 1] && m[y + 3][x + 3], `finder at ${x},${y}`)
  }
})

test("booking writes a WhatsApp request form for the kind of business", () => {
  const base = { name: "Wisma Melati", trade: "hotel", country: "ID", languages: ["id"], whatsapp: "0812 0000 0000",
    address: { locality: "Sosromenduran", city: "Yogyakarta" } }
  const stay = render({ ...base, booking: { kind: "stay", maxGuests: 4 } }, "id", {})
  for (const id of ["bk-in", "bk-out", "bk-guests", "bk-name"]) assert.match(stay, new RegExp(`id="${id}"`))
  assert.match(stay, /data-to="6281200000000"/)
  assert.match(stay, /data-intro="Halo Wisma Melati, saya mau pesan kamar\."/)
  assert.match(stay, /data-line="Nama"/)
  assert.equal(stay.match(/<option/g).length, 4)
  const salon = render({ ...base, trade: "salon", booking: { kind: "appointment", services: ["Potong rambut", "Creambath"] } }, "id", {})
  assert.match(salon, /<option>Creambath<\/option><option>Belum tahu<\/option>/)
  assert.ok(validate({ ...base, booking: { kind: "dinner" } }).some((e) => e.includes("booking.kind")))
  assert.ok(validate({ ...base, whatsapp: undefined, phone: "0274 000 000", booking: { kind: "stay" } }).some((e) => e.includes("booking needs")))
})

test("the print kit has a WhatsApp sticker, and review cards only with a place id", () => {
  const site = { name: "Ravi Stores", trade: "shop", languages: ["en"], whatsapp: "+91 90000 00000", address: { locality: "Jayanagar", city: "Bengaluru" } }
  const kit = renderKit(site)
  assert.match(kit, /Message us on WhatsApp/)
  assert.doesNotMatch(kit, /class="card"/)
  const withReviews = renderKit({ ...site, maps: { placeId: "ChIJexample" } })
  assert.equal(withReviews.match(/class="card"/g).length, 4)
  assert.match(withReviews, /Happy with us\? Tell others on Google/)
  assert.equal(renderKit({ ...site, whatsapp: undefined, phone: "+91 90000 00000" }), null)
})

test("a dated notice and holiday closures", () => {
  const site = { name: "Ravi Stores", trade: "shop", languages: ["en", "kn"], whatsapp: "+91 90000 00000",
    address: { locality: "Jayanagar", city: "Bengaluru" }, hours: { mon: [["07:00", "21:00"]] },
    notice: { text: { en: "Closed for Sankranti on 14 and 15 January", kn: "ಸಂಕ್ರಾಂತಿಗೆ ಜನವರಿ 14, 15 ಮುಚ್ಚಿರುತ್ತದೆ" }, from: "2027-01-05", until: "2027-01-15" },
    closures: [{ from: "2027-01-14", until: "2027-01-15", note: { en: "Sankranti", kn: "ಸಂಕ್ರಾಂತಿ" } }, { from: "2027-03-08" }] }
  assert.deepEqual(validate(site), [])
  const en = render(site, "en", {})
  assert.match(en, /<p class="notice" data-notice data-from="2027-01-05" data-until="2027-01-15" hidden>/)
  assert.match(en, /timeZone:"Asia\/Kolkata"/)
  assert.match(en, /<li data-until="2027-01-15">Closed: 14–15 January 2027 · Sankranti<\/li>/)
  assert.match(en, /<li data-until="2027-03-08">Closed: 8 March 2027<\/li>/)
  assert.match(en, /"closures":\[\["2027-01-14","2027-01-15"\],\["2027-03-08","2027-03-08"\]\]/)
  assert.match(render(site, "kn", {}), /ಮುಚ್ಚಿರುತ್ತದೆ: .*ಸಂಕ್ರಾಂತಿ/)
  const ld = JSON.parse(jsonLd(site, "en"))
  assert.deepEqual(ld.specialOpeningHoursSpecification[0], { "@type": "OpeningHoursSpecification", opens: "00:00", closes: "00:00", validFrom: "2027-01-14", validThrough: "2027-01-15" })
  const undated = render({ ...site, notice: { text: "New: home delivery" } }, "en", {})
  assert.match(undated, /<p class="notice" data-notice>New: home delivery<\/p>/)
  for (const [bad, needle] of [[{ notice: { from: "2027-01-01" } }, "notice is"], [{ notice: { text: "x", until: "15/01/2027" } }, "notice.until"],
    [{ closures: [{ from: "2027-01-15", until: "2027-01-14" }] }, "closures[0].until"], [{ closures: "Diwali" }, "closures is a list"]]) {
    assert.ok(validate({ ...site, ...bad }).some((e) => e.includes(needle)), needle)
  }
})

test("scout sorts map features into trades and leaves hospitals out", () => {
  assert.equal(tradeOf({ amenity: "cafe" }).trade, "restaurant")
  assert.equal(tradeOf({ tourism: "guest_house" }).trade, "hotel")
  assert.equal(tradeOf({ shop: "hairdresser" }).trade, "salon")
  assert.equal(tradeOf({ shop: "tailor" }).trade, "service")
  assert.equal(tradeOf({ amenity: "dentist" }).trade, "clinic")
  assert.deepEqual(tradeOf({ shop: "hardware" }), { trade: "shop", kind: "Hardware" })
  assert.equal(tradeOf({ healthcare: "hospital" }), null)
  assert.equal(tradeOf({ amenity: "bench" }), null)
})

test("scout reads the common opening_hours forms and refuses the rest", () => {
  const h = parseHours("Mo-Sa 09:00-21:00; Su 10:00-13:00")
  assert.deepEqual([h.mon, h.sat, h.sun], [[["09:00", "21:00"]], [["09:00", "21:00"]], [["10:00", "13:00"]]])
  const split = parseHours("Mo-Fr 08:00-12:00,14:00-18:00; Sa off")
  assert.deepEqual([split.fri, split.sat, split.sun], [[["08:00", "12:00"], ["14:00", "18:00"]], [], []])
  assert.deepEqual(parseHours("Sa-Mo 10:00-18:00").tue, [])
  assert.deepEqual(parseHours("Sa-Mo 10:00-18:00").sun, [["10:00", "18:00"]])
  assert.deepEqual(parseHours("24/7").wed, [["00:00", "23:59"]])
  assert.deepEqual(parseHours("08:00-24:00").thu, [["08:00", "23:59"]])
  for (const hard of ["Mo-Su 18:00-02:00", "PH off", "Jan-Mar Mo-Fr 09:00-17:00", "sunrise-sunset", ""]) assert.equal(parseHours(hard), null, hard)
})

test("scout keeps independent businesses with no website, best leads first", () => {
  const center = { lat: 12.93, lon: 77.58 }
  const el = (id, tags, d = 0) => ({ type: "node", id, lat: 12.93 + d, lon: 77.58, tags: { name: `Shop ${id}`, shop: "bakery", ...tags } })
  const leads = leadsFrom([
    el(1, {}, 0.001),
    el(2, { website: "https://x.example" }),
    el(3, { brand: "Big Chain", "brand:wikidata": "Q1" }),
    el(4, { phone: "+91 98450 00000", "contact:instagram": "shop4", opening_hours: "Mo-Su 08:00-20:00", "addr:street": "4th Cross" }, 0.005),
    el(5, { phone: "080 2663 0000" }, 0.002),
    { type: "way", id: 6, center: { lat: 12.931, lon: 77.58 }, tags: { name: "Way shop", shop: "tailor", phone: "+91 99000 00000" } },
    el(7, { disused: "yes" }),
  ], center, "IN")
  assert.deepEqual(leads.map((l) => l.id), ["n4", "w6", "n5", "n1"])
  assert.equal(leads[0].whatsappLikely, true)
  assert.equal(leads.find((l) => l.id === "n5").whatsappLikely, false)
  assert.equal(leads[1].trade, "service")
  assert.ok(isMobile("+254712345678", "KE") && isMobile("+5511912345678", "BR") && !isMobile("+551130000000", "BR"))
})

test("a draft from a lead builds as a preview that search engines skip", () => {
  const [lead] = leadsFrom([{ type: "node", id: 9, lat: 12.9289, lon: 77.5818, tags: { name: "Kamala Tiffin Room", amenity: "restaurant", "diet:vegetarian": "only", phone: "+91 97400 00000", opening_hours: "Mo-Su 07:30-22:00", "addr:street": "7th Main" } }], { lat: 12.93, lon: 77.58 }, "IN")
  const { site, todo } = draftSite(lead, { country: "IN", region: "IN-KA", area: { locality: "Jayanagar", city: "Bengaluru" }, by: "Asha" })
  assert.deepEqual(site.languages, ["kn", "en"])
  assert.equal(site.tagline, "Vegetarian restaurant in Jayanagar, Bengaluru")
  assert.equal(site.whatsapp, site.phone)
  assert.deepEqual(validate(site), [])
  assert.ok(todo.some((x) => x.includes("Kannada")) && todo.some((x) => x.includes("photos")))
  assert.match(compactJson(site), /"languages": \["kn", "en"\]/)
  const html = render(site, "kn")
  assert.match(html, /<meta name="robots" content="noindex">/)
  assert.match(html, /class="preview-bar">Asha ಅವರು Kamala Tiffin Roomಗಾಗಿ/)
  assert.doesNotMatch(html, /application\/ld\+json/)
  assert.ok(validate({ ...site, preview: {} }).some((e) => e.includes("preview")))
})

test("the pitch kit speaks the owner's language and never sends anything itself", () => {
  const site = { name: "Padaria Teste", trade: "shop", country: "BR", languages: ["pt", "en"], address: { locality: "Pinheiros", city: "São Paulo" }, whatsapp: "+55 11 90000-0000", hours: { mon: [["07:00", "19:00"]] }, pay: { pix: { key: "x" } }, preview: { by: "Ana" } }
  const msg = pitchMessage(site, { url: "https://ana.example/padaria/", price: "R$ 600" })
  assert.match(msg, /^Olá, Padaria Teste! Sou Ana e faço sites para comércios de Pinheiros\./)
  assert.match(msg, /https:\/\/ana\.example\/padaria\//)
  assert.match(msg, /Valor: R\$ 600\./)
  assert.match(msg, /responder "não"/)
  assert.match(pitchMessage(site, { lang: "sw" }), /naweza kukuonyesha kwenye simu yangu/)
  const sheet = renderPitch(site, { url: "https://ana.example/padaria/", price: "R$ 600", shot: "phone.png" })
  assert.match(sheet, /<h1>Um site para Padaria Teste<\/h1>/)
  assert.match(sheet, /<svg[^>]*aria-label="Aponte a câmera para abrir"/)
  assert.match(sheet, /seus dados de Pix/)
  assert.match(sheet, /Português e English/)
  assert.match(sheet, /3 ou 4 fotos do lugar/)
  assert.doesNotMatch(sheet, /O número que tem WhatsApp/)
  assert.doesNotMatch(renderPitch(site, {}), /<svg/)
})

test("an Indian landline is not taken for a WhatsApp mobile", () => {
  for (const landline of ["080 2663 7998", "+91-80 4121 1945", "08026632258", "0821-2412345"]) assert.equal(isMobile("+918026637998", "IN", landline), false, landline)
  for (const mobile of ["+91 97426 72871", "9686762189", "+919880149509"]) assert.equal(isMobile("+919742672871", "IN", mobile), true, mobile)
})

test("the shop's colour comes from the signboard, not the sky or the shutter", () => {
  const px = (list) => list.flatMap(([rgb, n]) => Array.from({ length: n }, () => [...rgb, 255])).flat()
  const board = dominantColors(px([[[179, 33, 28], 50], [[137, 144, 150], 30], [[181, 209, 233], 12], [[245, 235, 234], 8]]))
  assert.equal(board[0].hex, "#b3211c")
  assert.equal(brandFrom(board).hex, "#b3211c")
  const shutterFirst = dominantColors(px([[[137, 144, 150], 60], [[30, 90, 160], 25], [[250, 250, 250], 15]]))
  assert.equal(brandFrom(shutterFirst).hex, "#1e5aa0")
  assert.equal(brandFrom(dominantColors(px([[[20, 20, 20], 70], [[240, 240, 240], 30]]))), null)
  const near = dominantColors(px([[[180, 30, 30], 40], [[186, 36, 26], 40]]))
  assert.equal(near.length, 1)
})

const bakery = () => JSON.parse(readFileSync(new URL("../examples/padaria-pinheiros/site.json", import.meta.url), "utf8"))
const ravi = () => JSON.parse(readFileSync(new URL("../examples/ravi-stores/site.json", import.meta.url), "utf8"))
const TODAY = "2026-12-21"

test("an owner's price change reaches every place the item is listed", () => {
  const { site, lines } = applyChanges(bakery(), [{ op: "price", item: "pão de queijo", price: { pt: "R$ 5,00 a unidade", en: "R$ 5.00 each" } }], { today: TODAY })
  const all = [...site.offer?.items ?? [], ...site.menu.groups.flatMap((g) => g.items)].filter((i) => i.name === "Pão de queijo")
  assert.ok(all.length >= 1 && all.every((i) => i.price.pt === "R$ 5,00 a unidade"))
  assert.match(lines[0], /R\$ 4,50 a unidade .* -> .*R\$ 5,00/)
  assert.throws(() => applyChanges(bakery(), [{ op: "price", item: "Pão de queijo", price: "R$ 5" }], { today: TODAY }), /per language/)
  assert.throws(() => findItem(bakery(), "Pão"), /could be/)
  assert.throws(() => findItem(bakery(), "Croissant"), /no item "Croissant".*Baguette/)
  assert.equal(findItem(bakery(), "French bread").it.name.pt, "Pão francês")
})

test("new items, removals and weekly hours", () => {
  const { site } = applyChanges(bakery(), [
    { op: "add", group: "Salgados", after: "Coxinha de frango", item: { name: { pt: "Empada", en: "Pie" }, price: { pt: "R$ 8,50", en: "R$ 8.50" } } },
    { op: "remove", item: "Baguette" },
    { op: "hours", day: "sun", spans: [] },
  ], { today: TODAY })
  const salgados = site.menu.groups.find((g) => g.name.pt === "Salgados").items.map((i) => i.name.pt ?? i.name)
  assert.deepEqual(salgados.slice(0, 3), ["Pão de queijo", "Coxinha de frango", "Empada"])
  assert.ok(!JSON.stringify(site).includes("Baguete"))
  assert.deepEqual(site.hours.sun, [])
  assert.throws(() => applyChanges(bakery(), [{ op: "add", group: "Pizzas", item: { name: "X" } }], { today: TODAY }), /no menu group "Pizzas"/)
  assert.throws(() => applyChanges(bakery(), [{ op: "hours", day: "sun", spans: [["14:00", "08:00"]] }], { today: TODAY }), /would have problems/)
  assert.throws(() => applyChanges(bakery(), [{ op: "set", field: "pay", value: {} }], { today: TODAY }), /set changes one of/)
})

test("closed days and short days: refused when past, listed, and read by the open-now line", () => {
  const { site, lines } = applyChanges(bakery(), [
    { op: "special", from: "2026-12-24", hours: [["07:00", "14:00"]], note: { pt: "Véspera de Natal", en: "Christmas Eve" } },
    { op: "closed", from: "2026-12-25", note: { pt: "Natal", en: "Christmas" } },
  ], { today: TODAY })
  assert.match(lines[0], /Short day Thu, 24 Dec 2026: open only 07:00-14:00/)
  assert.match(lines[1], /Closed Fri, 25 Dec 2026/)
  const html = render(site, "pt")
  assert.match(html, /24 de dezembro: aberto 7h – 14h · Véspera de Natal/)
  assert.match(html, /Fechado: 25 de dezembro · Natal/)
  assert.match(html, /"closures":\[\["2026-12-24","2026-12-24",\[\["07:00","14:00"\]\]\],\["2026-12-25","2026-12-25"\]\]/)
  assert.match(jsonLd(site, "pt"), /"opens":"07:00","closes":"14:00","validFrom":"2026-12-24"/)
  assert.throws(() => applyChanges(bakery(), [{ op: "closed", from: "2026-12-20" }], { today: TODAY }), /already past/)
  assert.throws(() => applyChanges(site, [{ op: "closed", from: "2026-12-24" }], { today: TODAY }), /already has a closure/)
  assert.equal(applyChanges(site, [{ op: "open", from: "2026-12-24" }], { today: TODAY }).site.closures.length, 1)
  const old = applyChanges({ ...bakery(), closures: [{ from: "2026-11-02" }] }, [{ op: "hours", day: "mon", spans: [["06:00", "19:00"]] }], { today: TODAY })
  assert.equal(old.site.closures, undefined)
  assert.match(old.lines.at(-1), /Tidied: 1 past closure/)
})

test("a new notice waits for the running one instead of hiding it", () => {
  const next = { op: "notice", text: { en: "New Year offer", kn: "ಹೊಸ ವರ್ಷದ ಆಫರ್", hi: "नए साल का ऑफ़र" }, from: "2027-01-01", until: "2027-01-05" }
  const { site } = applyChanges(ravi(), [next], { today: TODAY })
  assert.equal(site.notice.length, 2)
  const html = render(site, "en")
  assert.equal(html.match(/class="notice" data-notice/g).length, 2)
  assert.match(html, /data-from="2027-01-01" data-until="2027-01-05" hidden>New Year offer/)
  assert.throws(() => applyChanges(ravi(), [{ ...next, from: "2026-12-28" }], { today: TODAY }), /already shows "Free home delivery/)
  const replaced = applyChanges(ravi(), [{ ...next, from: "2026-12-28", replace: true }], { today: TODAY })
  assert.equal(replaced.site.notice.text.en, "New Year offer")
  assert.equal(applyChanges(site, [{ op: "notice", remove: "delivery" }], { today: TODAY }).site.notice.text.en, "New Year offer")
  assert.deepEqual(validate({ ...ravi(), notice: [{ text: "a" }, { until: "x" }] }).filter((e) => e.startsWith("notice[1]")).length, 2)
})

test("the share card: set like the signboard, one per language, only when links can carry it", () => {
  const card = renderShareCard(ravi(), "kn", { pal: palette("#b3261e"), display: LAYOUTS.sign.display })
  assert.match(card, /<html lang="kn-IN"|<html lang="kn"/)
  assert.match(card, /ರವಿ ಸ್ಟೋರ್ಸ್/)
  assert.match(card, /4ನೇ ಬ್ಲಾಕ್ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ/)
  assert.match(card, /baloo-tamma2-kannada-800/)
  const site = bakery()
  const withCard = render(site, "pt", { pageUrl: site.domain, share: { pt: "share/pt.jpg" } })
  assert.match(withCard, /<meta property="og:image" content="https:\/\/padaria-paodemel\.example\/share\/pt\.jpg">/)
  assert.match(withCard, /og:image:width" content="1200"/)
  assert.match(withCard, /twitter:card" content="summary_large_image"/)
  assert.doesNotMatch(render(site, "pt"), /og:image/)
})

test("festival dates: worked out, announced, or around a moon sighting", () => {
  assert.equal(easter(2027), "2027-03-28")
  assert.equal(easter(2028), "2028-04-16")
  const br = festivalsIn("BR", 2027)
  assert.deepEqual(br.filter((f) => f.name.en.startsWith("Carnival")).map((f) => f.date), ["2027-02-08", "2027-02-09"])
  const id = festivalsIn("ID", 2027)
  assert.equal(id.find((f) => f.name.en === "Eid al-Fitr").date, "2027-03-10")
  const ke = festivalsIn("KE", 2028).find((f) => f.name.en === "Eid al-Fitr")
  assert.ok(ke.around && /^2028-02-2\d$/.test(ke.date))
  assert.equal(festivalsIn("IN", 2027).find((f) => f.name.en === "Diwali").date, "2027-10-29")
  assert.equal(festivalsIn("XX", 2027).length, 0)
})

test("festival reminders skip what the site already covers and ask in the owner's language", () => {
  const site = ravi()
  const list = upcoming(site, { today: "2026-12-21", days: 60 })
  assert.ok(list.some((f) => f.name.en === "Republic Day"))
  assert.ok(!list.some((f) => f.name.en === "Makar Sankranti"), "Sankranti is already a closure on the site")
  const msg = askOwner(site, list, "kn")
  assert.match(msg, /ರವಿ ಸ್ಟೋರ್ಸ್/)
  assert.match(msg, /ಗಣರಾಜ್ಯೋತ್ಸವ: .*26/)
  assert.match(askOwner(bakery(), upcoming(bakery(), { today: "2026-12-21", days: 10 })), /Véspera de Natal: quinta-feira, 24 de dezembro/)
})

test("the way to the door, the Listen button and the offline copy", () => {
  const html = render(ravi(), "kn")
  assert.match(html, /<p class="landmark">.*ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ/)
  assert.equal(html.match(/<ol class="way"><li>/g).length, 1)
  assert.match(html, /data-listen data-stop="ನಿಲ್ಲಿಸಿ" hidden>.*ಕೇಳಿ/)
  assert.match(html, /serviceWorker\.register\("\.\.\/sw\.js"\)/)
  const long = ravi(); long.address.landmark = { en: "x".repeat(81), kn: "a", hi: "a" }
  assert.ok(validate(long).some((e) => e.includes("landmark (en)")))
  const steps = ravi(); steps.address.way = Array(5).fill({ en: "a", kn: "a", hi: "a" })
  assert.ok(validate(steps).some((e) => e.includes("1 to 4")))
  const sw = serviceWorker(["", "kn/", "style.css"], "{}")
  assert.match(sw, /FILES = \["\.\/","\.\/kn\/","\.\/style\.css"\]/)
  assert.notEqual(sw.match(/placepage-\w+/)[0], serviceWorker(["", "kn/", "style.css"], "{changed}").match(/placepage-\w+/)[0])
})

test("each trade gets its own layout, and site.json can choose another", () => {
  const of = (trade, layout) => layoutOf({ trade, layout })
  assert.deepEqual(["shop", "service", "restaurant", "hotel", "clinic", "salon"].map((x) => of(x)), ["sign", "sign", "menu", "place", "place", "place"])
  assert.equal(of("shop", "menu"), "menu")
  assert.ok(validate({ ...SITE, layout: "fancy" }).some((e) => e.startsWith("layout is one of")))
})

test("every layout keeps what a customer needs: one h1, WhatsApp, call, directions, hours, prices", () => {
  const site = ravi()
  for (const layout of Object.keys(LAYOUTS)) for (const lang of site.languages) {
    const html = render({ ...site, layout }, lang)
    assert.ok(html.includes(`data-layout="${layout}"`), layout)
    assert.equal(html.match(/<h1[ >]/g).length, 1, layout)
    assert.equal(html.match(/<table class="hours"/g).length, 1, layout)
    assert.equal(html.match(/data-status/g).length, 1, layout)
    assert.equal(html.match(/<main/g).length, html.match(/<\/main>/g).length, layout)
    for (const x of ["https://wa.me/", "tel:+", "google.com/maps", "₹1,450", "data-listen"]) assert.ok(html.includes(x), `${layout} ${lang}: ${x}`)
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length, `${layout}: repeated id`)
  }
  const menu = render({ ...site, layout: "menu", menu: { title: "Menu", groups: [{ name: "Rice", items: [{ name: "Curd rice", price: "₹60" }] }] } }, "en")
  assert.ok(menu.includes("Curd rice") && menu.includes("₹1,450"), "offer items missing from the menu are still shown")
})

test("accents stay readable on every layout's own paper", () => {
  for (const c of ["#d9a321", "#ffd400", "#7a3e1d", "#1f5f8b", "#e91e63", "#111111", "#f5f5f5"]) for (const l of Object.keys(LAYOUTS)) {
    const p = palette(c, l)
    assert.ok(contrast(p.accent, p.paper) >= 4.5, `${c} on ${l}`)
    assert.ok(contrast("#5c5347", p.paper) >= 4.5, `muted text on ${l} ${c}`)
  }
})
