#!/usr/bin/env node
/**
 * The pitch kit for a preview site: a one-page sheet to print or show, and a WhatsApp message
 * in the owner's language that you send yourself.
 *
 *   node scripts/pitch.mjs <folder> [--url https://...] [--price "₹4,000 once"] [--lang en]
 *       -> <folder>/pitch/pitch.html, phone.png (with Playwright), message.txt
 *
 * Build the folder first. --url is where the preview is online, for the QR code and the message.
 * Nothing is sent: the message opens in WhatsApp for you to read and send, to one business at a time.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises"
import { existsSync } from "node:fs"
import { createServer } from "node:http"
import { join, extname, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { esc, palette, whatsappLink, pagesOf } from "./build.mjs"
import { qrSvg } from "./qr.mjs"
import { LANGS, t, fill } from "./i18n.mjs"

const PITCH = {
  en: {
    title: "A website for {name}", lede: "I made this preview from your business's public map listing. Open it on your phone: it already works.",
    scan: "Scan to open it", does: "What it does for you",
    f1: "Customers message you on WhatsApp or call with one tap", f2: "It says if you are open right now, and shows the way to your door",
    f3: "It opens fast on any phone, in {langs}", f4: "Google can read your address, hours and phone from it",
    fPay: "Customers see your {pay} details, with a copy button", fMenu: "Your full menu, with prices",
    need: "To finish it, I need", nPrices: "Your prices, or a photo of your price board", nPhotos: "3 or 4 photos of the place",
    nWa: "The number that has WhatsApp", nHours: "A quick check of the hours",
    cost: "What it costs", free: "Free to look at. Nothing goes online in your name until you say yes.", by: "Made by",
    hello: "Hello {name}! I am {by}. I make websites for shops, restaurants and clinics in {area}.",
    link: "I made a free preview of a website for you: {url}", noLink: "I made a free preview of a website for you, and I can show it to you on my phone.",
    body: "It shows your hours, the way to your door and a WhatsApp button for customers. If you like it, I will finish it with your prices and photos.",
    price: "Cost: {price}.", end: "If not, just reply \"no\" and I will not message again.",
  },
  kn: {
    title: "{name}ಗಾಗಿ ಒಂದು ವೆಬ್‌ಸೈಟ್", lede: "ನಕ್ಷೆಯಲ್ಲಿರುವ ನಿಮ್ಮ ಸಾರ್ವಜನಿಕ ಮಾಹಿತಿಯಿಂದ ಈ ಮಾದರಿಯನ್ನು ಮಾಡಿದ್ದೇನೆ. ನಿಮ್ಮ ಫೋನಿನಲ್ಲಿ ತೆರೆದು ನೋಡಿ: ಇದು ಈಗಲೇ ಕೆಲಸ ಮಾಡುತ್ತದೆ.",
    scan: "ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ತೆರೆಯಿರಿ", does: "ಇದು ನಿಮಗೆ ಏನು ಮಾಡುತ್ತದೆ",
    f1: "ಗ್ರಾಹಕರು ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ವಾಟ್ಸಾಪ್ ಮಾಡಬಹುದು ಅಥವಾ ಕರೆ ಮಾಡಬಹುದು", f2: "ಈಗ ತೆರೆದಿದೆಯೇ ಎಂದು ಹೇಳುತ್ತದೆ, ನಿಮ್ಮಲ್ಲಿಗೆ ದಾರಿ ತೋರಿಸುತ್ತದೆ",
    f3: "ಯಾವುದೇ ಫೋನಿನಲ್ಲಿ ಬೇಗ ತೆರೆಯುತ್ತದೆ. ಭಾಷೆಗಳು: {langs}", f4: "ನಿಮ್ಮ ವಿಳಾಸ, ಸಮಯ ಮತ್ತು ಫೋನ್ ಸಂಖ್ಯೆಯನ್ನು ಗೂಗಲ್ ಇದರಿಂದ ಓದಬಲ್ಲದು",
    fPay: "ಗ್ರಾಹಕರಿಗೆ ನಿಮ್ಮ {pay} ವಿವರಗಳು ಕಾಪಿ ಬಟನ್ ಜೊತೆ ಕಾಣುತ್ತವೆ", fMenu: "ಬೆಲೆಗಳೊಂದಿಗೆ ನಿಮ್ಮ ಪೂರ್ತಿ ಮೆನು",
    need: "ಇದನ್ನು ಮುಗಿಸಲು ನನಗೆ ಬೇಕಾದದ್ದು", nPrices: "ನಿಮ್ಮ ಬೆಲೆಗಳು, ಅಥವಾ ಬೆಲೆ ಫಲಕದ ಫೋಟೋ", nPhotos: "ನಿಮ್ಮಲ್ಲಿಯ 3 ಅಥವಾ 4 ಫೋಟೋಗಳು",
    nWa: "ವಾಟ್ಸಾಪ್ ಇರುವ ಸಂಖ್ಯೆ", nHours: "ಸಮಯ ಸರಿಯಾಗಿದೆಯೇ ಎಂದು ಒಮ್ಮೆ ನೋಡುವುದು",
    cost: "ಬೆಲೆ", free: "ನೋಡಲು ಉಚಿತ. ನೀವು ಒಪ್ಪುವವರೆಗೆ ನಿಮ್ಮ ಹೆಸರಿನಲ್ಲಿ ಏನೂ ಆನ್‌ಲೈನ್‌ಗೆ ಹೋಗುವುದಿಲ್ಲ.", by: "ಮಾಡಿದವರು",
    hello: "ನಮಸ್ಕಾರ {name}! ನಾನು {by}. {area} ಪ್ರದೇಶದ ಅಂಗಡಿ, ಹೋಟೆಲ್ ಮತ್ತು ಕ್ಲಿನಿಕ್‌ಗಳಿಗೆ ವೆಬ್‌ಸೈಟ್ ಮಾಡುತ್ತೇನೆ.",
    link: "ನಿಮಗಾಗಿ ಉಚಿತ ಮಾದರಿ ವೆಬ್‌ಸೈಟ್ ಮಾಡಿದ್ದೇನೆ: {url}", noLink: "ನಿಮಗಾಗಿ ಉಚಿತ ಮಾದರಿ ವೆಬ್‌ಸೈಟ್ ಮಾಡಿದ್ದೇನೆ, ನನ್ನ ಫೋನಿನಲ್ಲಿ ತೋರಿಸಬಲ್ಲೆ.",
    body: "ಇದರಲ್ಲಿ ನಿಮ್ಮ ಸಮಯ, ನಿಮ್ಮಲ್ಲಿಗೆ ದಾರಿ ಮತ್ತು ಗ್ರಾಹಕರಿಗೆ ವಾಟ್ಸಾಪ್ ಬಟನ್ ಇದೆ. ಇಷ್ಟವಾದರೆ ನಿಮ್ಮ ಬೆಲೆಗಳು ಮತ್ತು ಫೋಟೋಗಳೊಂದಿಗೆ ಪೂರ್ತಿ ಮಾಡಿಕೊಡುತ್ತೇನೆ.",
    price: "ಬೆಲೆ: {price}.", end: "ಬೇಡವಾದರೆ \"ಬೇಡ\" ಎಂದು ಉತ್ತರಿಸಿ, ಮತ್ತೆ ಮೆಸೇಜ್ ಮಾಡುವುದಿಲ್ಲ.",
  },
  hi: {
    title: "{name} के लिए एक वेबसाइट", lede: "यह नमूना मैप पर मौजूद आपकी सार्वजनिक जानकारी से बनाया गया है। इसे अपने फ़ोन पर खोलकर देखिए: यह अभी से काम करता है।",
    scan: "स्कैन करके खोलें", does: "यह आपके लिए क्या करता है",
    f1: "ग्राहक एक टैप में व्हाट्सऐप या कॉल कर सकते हैं", f2: "बताता है कि आप अभी खुले हैं या नहीं, और आप तक पहुँचने का रास्ता दिखाता है",
    f3: "किसी भी फ़ोन पर जल्दी खुलता है। भाषाएँ: {langs}", f4: "Google इससे आपका पता, समय और फ़ोन नंबर पढ़ सकता है",
    fPay: "ग्राहकों को आपकी {pay} जानकारी कॉपी बटन के साथ दिखती है", fMenu: "दामों के साथ आपका पूरा मेन्यू",
    need: "इसे पूरा करने के लिए चाहिए", nPrices: "आपके दाम, या दाम वाले बोर्ड की फ़ोटो", nPhotos: "आपकी जगह की 3 या 4 फ़ोटो",
    nWa: "वह नंबर जिस पर व्हाट्सऐप है", nHours: "समय एक बार जाँच लेना",
    cost: "कीमत", free: "देखना मुफ़्त है। आपकी हाँ के बिना आपके नाम से कुछ भी ऑनलाइन नहीं जाएगा।", by: "बनाने वाले",
    hello: "नमस्ते {name}! मैं {by} हूँ। मेरा काम {area} की दुकानों, होटलों और क्लिनिकों के लिए वेबसाइट बनाना है।",
    link: "मैंने आपके लिए एक मुफ़्त नमूना वेबसाइट बनाई है: {url}", noLink: "मैंने आपके लिए एक मुफ़्त नमूना वेबसाइट बनाई है। मिलने पर इसे फ़ोन पर दिखाया जा सकता है।",
    body: "इसमें आपका समय, आप तक पहुँचने का रास्ता और ग्राहकों के लिए व्हाट्सऐप बटन है। पसंद आए तो आपके दाम और फ़ोटो के साथ इसे पूरा कर दिया जाएगा।",
    price: "कीमत: {price}।", end: "पसंद न आए तो बस \"नहीं\" लिख दीजिए, फिर मैसेज नहीं आएगा।",
  },
  pt: {
    title: "Um site para {name}", lede: "Fiz esta prévia com os dados públicos do seu negócio no mapa. Abra no celular: já está funcionando.",
    scan: "Aponte a câmera para abrir", does: "O que ele faz por você",
    f1: "O cliente chama no WhatsApp ou liga com um toque", f2: "Mostra se está aberto agora e o caminho até a sua porta",
    f3: "Abre rápido em qualquer celular, em {langs}", f4: "O Google consegue ler seu endereço, horário e telefone",
    fPay: "O cliente vê seus dados de {pay}, com botão de copiar", fMenu: "Seu cardápio completo, com preços",
    need: "Para terminar, preciso de", nPrices: "Seus preços, ou uma foto da tabela de preços", nPhotos: "3 ou 4 fotos do lugar",
    nWa: "O número que tem WhatsApp", nHours: "Conferir o horário",
    cost: "Quanto custa", free: "Olhar é de graça. Nada vai para o ar no seu nome até você dizer sim.", by: "Feito por",
    hello: "Olá, {name}! Sou {by} e faço sites para comércios de {area}.",
    link: "Fiz uma prévia grátis de um site para vocês: {url}", noLink: "Fiz uma prévia grátis de um site para vocês e posso mostrar no meu celular.",
    body: "Ele mostra o horário, o caminho até vocês e um botão de WhatsApp para os clientes. Se gostarem, eu termino com os seus preços e fotos.",
    price: "Valor: {price}.", end: "Se não tiverem interesse, é só responder \"não\" que eu não mando mais mensagem.",
  },
  id: {
    title: "Situs web untuk {name}", lede: "Pratinjau ini saya buat dari data publik usaha Anda di peta. Buka di HP Anda: sudah langsung jalan.",
    scan: "Pindai untuk membuka", does: "Gunanya untuk Anda",
    f1: "Pelanggan bisa chat WhatsApp atau menelepon dengan sekali ketuk", f2: "Menunjukkan apakah sedang buka, dan jalan menuju tempat Anda",
    f3: "Cepat dibuka di HP apa pun, dalam {langs}", f4: "Google bisa membaca alamat, jam buka, dan nomor telepon Anda",
    fPay: "Pelanggan melihat detail {pay} Anda, dengan tombol salin", fMenu: "Menu lengkap dengan harga",
    need: "Untuk menyelesaikannya, saya perlu", nPrices: "Daftar harga, atau foto papan harga", nPhotos: "3 atau 4 foto tempat usaha",
    nWa: "Nomor yang ada WhatsApp-nya", nHours: "Cek jam buka",
    cost: "Biaya", free: "Gratis untuk dilihat. Tidak ada yang tayang atas nama Anda sebelum Anda setuju.", by: "Dibuat oleh",
    hello: "Halo {name}! Saya {by}, saya membuat situs web untuk usaha di {area}.",
    link: "Saya sudah membuatkan pratinjau situs web gratis untuk Anda: {url}", noLink: "Saya sudah membuatkan pratinjau situs web gratis untuk Anda, bisa saya tunjukkan di HP saya.",
    body: "Isinya jam buka, petunjuk jalan ke tempat Anda, dan tombol WhatsApp untuk pelanggan. Kalau suka, saya lengkapi dengan harga dan foto Anda.",
    price: "Biaya: {price}.", end: "Kalau tidak berminat, balas saja \"tidak\" dan saya tidak akan mengirim pesan lagi.",
  },
  sw: {
    title: "Tovuti ya {name}", lede: "Nimetengeneza tovuti hii ya majaribio kutoka kwa taarifa za biashara yako zilizo wazi kwenye ramani. Ifungue kwenye simu yako: tayari inafanya kazi.",
    scan: "Skani ili kuifungua", does: "Inakufanyia nini",
    f1: "Wateja wanakutumia ujumbe WhatsApp au wanakupigia kwa kugusa mara moja", f2: "Inaonyesha kama uko wazi sasa, na njia ya kufika kwako",
    f3: "Inafunguka haraka kwenye simu yoyote, kwa {langs}", f4: "Google inaweza kusoma anwani, saa na nambari yako ya simu",
    fPay: "Wateja wanaona maelezo yako ya {pay}, pamoja na kitufe cha kunakili", fMenu: "Orodha yako kamili ya bidhaa na bei",
    need: "Ili kuimaliza, nahitaji", nPrices: "Bei zako, au picha ya ubao wa bei", nPhotos: "Picha 3 au 4 za biashara",
    nWa: "Nambari yenye WhatsApp", nHours: "Kuhakikisha saa za kufungua",
    cost: "Gharama", free: "Kuitazama ni bure. Hakuna kitakachowekwa mtandaoni kwa jina lako hadi ukubali.", by: "Imetengenezwa na",
    hello: "Habari {name}! Mimi ni {by}, natengeneza tovuti za biashara za {area}.",
    link: "Nimekutengenezea tovuti ya majaribio bure: {url}", noLink: "Nimekutengenezea tovuti ya majaribio bure, naweza kukuonyesha kwenye simu yangu.",
    body: "Inaonyesha saa zako, njia ya kufika kwako na kitufe cha WhatsApp kwa wateja. Ukiipenda, nitaimaliza kwa bei na picha zako.",
    price: "Gharama: {price}.", end: "Kama hupendezwi, jibu tu \"hapana\" na sitakutumia ujumbe tena.",
  },
}
const PAY_NAMES = { upi: "UPI", pix: "Pix", qris: "QRIS", mpesa: "M-Pesa" }

const pitchLang = (site, lang) => (PITCH[lang] ? lang : PITCH[site.languages[0]] ? site.languages[0] : "en")

/** The WhatsApp message to the owner, in their language. */
export function pitchMessage(site, { lang, url, price, by } = {}) {
  const code = pitchLang(site, lang ?? site.languages[0])
  const P = PITCH[code]
  const name = t(site.name, code)
  return [
    fill(P.hello, { name, by: by ?? site.preview?.by, area: t(site.address.locality, code) }),
    url ? fill(P.link, { url }) : P.noLink,
    P.body + (price ? " " + fill(P.price, { price }) : ""),
    P.end,
  ].join("\n\n")
}

/** The one-page pitch sheet. `shot` is the phone screenshot's file name, beside the sheet. */
export function renderPitch(site, { lang, url, price, by, contact, shot } = {}) {
  const code = pitchLang(site, lang ?? site.languages[0])
  const P = PITCH[code], L = LANGS[code]
  const name = t(site.name, code)
  const pal = palette(site.brand?.color ?? "#8a3b12")
  const langs = new Intl.ListFormat(code, { type: "conjunction" }).format(site.languages.map((l) => LANGS[l]?.label ?? site.labels?.[l]?.label ?? l))
  const payName = Object.keys(site.pay ?? {}).map((k) => PAY_NAMES[k]).find(Boolean)
  const does = [P.f1, P.f2, fill(P.f3, { langs }), P.f4, ...(payName ? [fill(P.fPay, { pay: payName })] : []), ...(site.menu ? [P.fMenu] : [])]
  const needs = [...(site.offer || site.menu ? [] : [P.nPrices]), ...(site.photos?.length ? [] : [P.nPhotos]), ...(site.whatsapp ? [] : [P.nWa]), ...(site.hours ? [P.nHours] : [])]
  const maker = by ?? site.preview?.by
  const reach = contact ?? site.preview?.contact
  return `<!doctype html>
<html lang="${L.htmlLang}" data-script="${L.script}">
<head>
<meta charset="utf-8">
<title>${esc(fill(P.title, { name }))}</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="../dist/style.css">
<style>
  @page { size: A4; margin: 0; }
  html, body { margin: 0; background: #d9d2c5; }
  .pp-sheet { box-sizing: border-box; width: 210mm; min-height: 297mm; margin: 0 auto; background: var(--paper); color: var(--ink); font-family: "Placepage Text", system-ui, sans-serif; display: grid; grid-template-rows: auto 1fr auto; }
  .pp-top { display: block;  background: ${pal.board}; color: ${pal.boardInk}; padding: 16mm 16mm 12mm; }
  .pp-top h1 { font-family: "Placepage Display", system-ui, sans-serif; font-weight: 800; font-size: 30pt; line-height: 1.1; margin: 0; letter-spacing: -0.01em; text-wrap: balance; }
  .pp-top p { display: block; margin: 4mm 0 0; font-size: 12pt; line-height: 1.5; max-width: 140mm; opacity: .92; }
  .pp-body { display: grid; grid-template-columns: 70mm 1fr; gap: 12mm; padding: 12mm 16mm 6mm; align-items: start; }
  .pp-phone { width: 70mm; border-radius: 9mm; background: #111; padding: 2.6mm; box-shadow: 0 6mm 12mm -6mm rgb(0 0 0 / .45); }
  .pp-phone img { display: block; width: 100%; border-radius: 6.6mm; }
  .pp-scan { display: flex; align-items: center; gap: 5mm; margin-bottom: 7mm; }
  .pp-scan svg { width: 34mm; height: 34mm; flex: none; }
  .pp-scan p { margin: 0; font-weight: 600; font-size: 12pt; }
  .pp-scan small { display: block; font-weight: 400; color: var(--muted); font-size: 9pt; word-break: break-all; margin-top: 1mm; }
  .pp-sheet h2 { font-family: "Placepage Display", system-ui, sans-serif; font-weight: 800; font-size: 15pt; margin: 0 0 2.5mm; }
  .pp-sheet ul { margin: 0 0 7mm; padding: 0; list-style: none; }
  .pp-sheet li { position: relative; padding-left: 6mm; font-size: 11pt; line-height: 1.45; margin-bottom: 1.8mm; }
  .pp-sheet li::before { content: ""; position: absolute; left: 0; top: .55em; width: 2.4mm; height: 2.4mm; border-radius: 50%; background: ${pal.board}; }
  .pp-needs li::before { background: none; border: .5mm solid ${pal.board}; box-sizing: border-box; }
  .pp-foot { display: grid; grid-template-columns: 1fr auto; gap: 10mm; align-items: end; padding: 7mm 16mm 14mm; border-top: .4mm solid var(--rule); margin: 0 16mm; padding-left: 0; padding-right: 0; }
  .pp-cost { font-size: 11pt; }
  .pp-cost strong { display: block; font-family: "Placepage Display", system-ui, sans-serif; font-size: 18pt; font-weight: 800; }
  .pp-cost p { margin: 2mm 0 0; color: var(--muted); max-width: 100mm; }
  .pp-maker { text-align: right; font-size: 10pt; color: var(--muted); }
  .pp-maker b { display: block; color: var(--ink); font-size: 12pt; }
  @media screen { .pp-sheet { margin: 8mm auto; box-shadow: 0 2mm 8mm rgb(0 0 0 / .2); } }
  @media (prefers-color-scheme: dark) { .pp-sheet { --paper: #fbf7ef; --ink: #1d1a15; --muted: #5c5347; --rule: #ddd3c2; } }
</style>
</head>
<body>
<main class="pp-sheet">
  <header class="pp-top">
    <h1>${esc(fill(P.title, { name }))}</h1>
    <p>${esc(P.lede)}</p>
  </header>
  <div class="pp-body">
    ${shot ? `<div class="pp-phone"><img src="${esc(shot)}" alt=""></div>` : "<div></div>"}
    <div>
      ${url ? `<div class="pp-scan">${qrSvg(url, { dark: "#1d1a15", light: "#fbf7ef", label: P.scan })}<p>${esc(P.scan)}<small>${esc(url)}</small></p></div>` : ""}
      <h2>${esc(P.does)}</h2>
      <ul>${does.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
      ${needs.length ? `<h2>${esc(P.need)}</h2>
      <ul class="pp-needs">${needs.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
    </div>
  </div>
  <footer class="pp-foot">
    <div class="pp-cost">${price ? `${esc(P.cost)}<strong>${esc(price)}</strong>` : ""}<p>${esc(P.free)}</p></div>
    ${maker ? `<div class="pp-maker">${esc(P.by)}<b>${esc(maker)}</b>${reach ? esc(reach) : ""}</div>` : ""}
  </footer>
</main>
</body>
</html>
`
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml" }

/** The preview's first screen on a phone, with Playwright when it is installed. Returns false without it. */
async function phoneShot(dist, file, rel = "") {
  let chromium
  try { ({ chromium } = await import(process.env.PLACEPAGE_PLAYWRIGHT ? pathToFileURL(process.env.PLACEPAGE_PLAYWRIGHT).href : "playwright")) } catch { return false }
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname)
    if (p.endsWith("/")) p += "index.html"
    try { const body = await readFile(join(dist, p)); res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }); res.end(body) }
    catch { res.writeHead(404); res.end() }
  }).listen(0, "127.0.0.1")
  await new Promise((r) => server.once("listening", r))
  let browser
  for (const channel of [undefined, "chrome", "msedge"]) { try { browser = await chromium.launch(channel ? { channel } : {}); break } catch { /* next */ } }
  try {
    if (!browser) return false
    const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, colorScheme: "light" })
    await page.goto(`http://127.0.0.1:${server.address().port}/${rel}`, { waitUntil: "load" })
    await page.evaluate(() => document.fonts.ready.then(() => Promise.all(document.getAnimations().map((x) => x.finished))))
    await page.screenshot({ path: file })
    return true
  } finally {
    await browser?.close()
    server.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const flag = (name) => { const i = args.indexOf(`--${name}`); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v }
  const url = flag("url"), price = flag("price"), lang = flag("lang"), by = flag("by"), contact = flag("contact")
  const dir = args[0]
  try {
    if (!dir) throw new Error('usage: node scripts/pitch.mjs <folder> [--url https://...] [--price "₹4,000 once"] [--lang en] [--by "Your name"]')
    const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"))
    if (!existsSync(join(dir, "dist", "index.html"))) throw new Error(`build it first: node scripts/build.mjs ${dir}`)
    if (url && !/^https:\/\//.test(url)) throw new Error("--url is the preview's https:// address")
    if (!(by ?? site.preview?.by)) throw new Error('say who you are: "preview": { "by": "Your name" } in site.json, or --by')
    const out = join(dir, "pitch")
    await mkdir(out, { recursive: true })
    const shot = (await phoneShot(resolve(dir, "dist"), join(out, "phone.png"), pagesOf(site).find(([l, , k]) => l === (lang ?? site.languages[0]) && k === "home")?.[1] ?? "")) ? "phone.png" : null
    await writeFile(join(out, "pitch.html"), renderPitch(site, { lang, url, price, by, contact, shot }))
    const message = pitchMessage(site, { lang, url, price, by })
    await writeFile(join(out, "message.txt"), message + "\n")
    console.log(`Wrote ${join(out, "pitch.html")} (print it on A4, or show it on a tablet)${shot ? "" : "\n  No phone picture: install Playwright for it (npm i -D playwright)"}`)
    console.log(`Wrote ${join(out, "message.txt")}:\n\n${message.replace(/^/gm, "  ")}\n`)
    const to = site.whatsapp ?? site.phone
    if (to) console.log(`Open it in WhatsApp, read it, and send it yourself:\n  ${whatsappLink(to, message, site.country ?? "IN")}`)
    console.log("\nOne message per business, to its business number, and stop if they say no.")
    if (!url) console.log("No --url: put the preview online first (it is marked noindex) to send a link.")
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
