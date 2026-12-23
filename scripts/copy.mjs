// Copy rules for a small-business page, checked against site.json before anything is built.
// A finding is { level: "fail" | "warn", field, rule, message }.
// fail: must change before the site goes live. warn: change it, or know why it stays.
import { t } from "./i18n.mjs"

// Phrases that could describe any shop on earth. They tell a customer nothing.
// One list per language; a language without a list is not checked for filler.
// Hindi and Kannada have no \b: JavaScript's word boundary only knows Latin letters.
const EMPTY = { en: [
  /one[- ]stop(?: shop| destination| solution)?/i, /your trusted (?:partner|destination|store|shop)/i,
  /world[- ]class/i, /second to none/i, /top[- ]notch/i, /unparall?ell?ed/i, /unmatched/i,
  /look no further/i, /we pride ourselves/i, /(?:committed|dedicated) to (?:excellence|quality)/i,
  /state[- ]of[- ]the[- ]art/i, /cutting[- ]edge/i, /\belevate\b/i, /\bseamless(?:ly)?\b/i,
  /experience the difference/i, /quality you can trust/i, /customer satisfaction is our/i,
  /\bnestled\b/i, /\bone and only\b/i, /\bpremium quality\b/i, /\bhighest quality\b/i,
  /\bbest[- ]in[- ]class\b/i, /\bsolutions?\b/i, /\bwide range of\b/i, /\bvast range of\b/i,
  /\band (?:much )?more\b/i, /\betc\.?$/i,
], pt: [
  /parceir[oa]s? (?:de|da sua) confiança/i, /tudo (?:o )?(?:que|de que) você precisa/i, /(?:tudo )?em um só lugar/i,
  /\bampla (?:variedade|gama)\b/i, /\bgrande variedade\b/i, /\bsolu(?:ção|ções)\b/i, /qualidade (?:em que você pode confiar|garantida|incomparável|superior)/i,
  /(?:compromisso|comprometidos?) com (?:a )?(?:qualidade|excelência)/i, /\bexcelência\b/i, /\bde primeira linha\b/i,
  /satisfação do cliente/i, /experiência (?:única|inesquecível|incomparável)/i, /\bincomparáve(?:l|is)\b/i, /\be muito mais\b/i, /\betc\.?$/i,
], id: [
  /(?:mitra|partner|toko|tempat) terpercaya/i, /\bsolusi\b/i, /\bberbagai (?:macam|jenis|pilihan)\b/i, /kualitas (?:terjamin|premium|tinggi|unggul)/i,
  /\bberkualitas(?: tinggi)?\b/i, /kepuasan (?:pelanggan|anda)/i, /pengalaman (?:tak terlupakan|terbaik|yang berbeda)/i,
  /\bkelas dunia\b/i, /(?:semua|segala) kebutuhan anda/i, /\bdan (?:masih )?(?:banyak )?lagi\b/i, /\bdan lain[- ]lain\b/i, /\b(?:dll|dsb)\.?$/i,
], sw: [
  /(?:mshirika|duka) (?:wako |lako )?(?:wa |la )?(?:kuaminika|unayemwamini|unaloliamini)/i, /\bsuluhisho\b/i, /\bubora wa (?:hali ya )?juu\b/i,
  /\bubora unao(?:u)?amini/i, /\baina mbalimbali\b/i, /mahitaji yako yote/i, /\bkiwango cha (?:juu|kimataifa)\b/i,
  /kuridhika kwa (?:wateja|mteja)/i, /\bna (?:mengi|mengine mengi|vingine vingi|zaidi)\b/i, /\bn\.?k\.?$/i,
], hi: [
  /भरोसेमंद (?:साथी|पार्टनर|दुकान|नाम)/, /विश्वसनीय (?:साथी|नाम)/, /समाधान/, /एक ही (?:जगह|छत के नीचे)/, /(?:उच्च|बेहतरीन|उत्तम|सर्वोत्तम) (?:गुणवत्ता|क्वालिटी)/,
  /विस्तृत (?:श्रृंखला|रेंज)/, /विश्व ?स्तरीय/, /ग्राहकों? की संतुष्टि/, /(?:सभी|हर) ज़?रूरत/, /और (?:भी )?बहुत कुछ/, /(?:इत्यादि|आदि)[।.]?$/,
], kn: [
  /(?:ವಿಶ್ವಾಸಾರ್ಹ|ನಂಬಿಕಸ್ತ|ನಂಬಿಕೆಯ) (?:ಪಾಲುದಾರ|ಅಂಗಡಿ|ಹೆಸರು|ಸಂಗಾತಿ)/, /ಪರಿಹಾರಗಳು/, /ಒಂದೇ (?:ಕಡೆ|ಸೂರಿನಡಿ|ಜಾಗದಲ್ಲಿ|ಸ್ಥಳದಲ್ಲಿ)/, /(?:ಉತ್ತಮ|ಉನ್ನತ|ಶ್ರೇಷ್ಠ) ಗುಣಮಟ್ಟ/,
  /ವಿಶ್ವ ?ದರ್ಜೆ/, /ಗ್ರಾಹಕರ (?:ತೃಪ್ತಿ|ಸಂತೃಪ್ತಿ)/, /(?:ಎಲ್ಲಾ|ಎಲ್ಲ) ಅಗತ್ಯ/, /ಇನ್ನೂ (?:ಹಲವು|ಹೆಚ್ಚು|ಅನೇಕ)/, /(?:ಇತ್ಯಾದಿ|ಮುಂತಾದವು)[.]?$/,
] }

// Claims a customer cannot check and a competitor can complain about.
const UNPROVEN = [
  /\bbest\b/i, /#\s?1\b/, /\bno\.?\s?1\b/i, /\bnumber one\b/i, /\bcheapest\b/i,
  /\blowest prices?\b/i, /\bguarantee(?:d)?\b/i, /\b100\s?%/,
  /\bmelhor(?:es)?\b/i, /\bterbaik\b/i, /\bnomor satu\b/i, /सबसे अच्छ/, /ಅತ್ಯುತ್ತಮ/,
]

// Medical advertising: claims that regulators in India, Brazil, Indonesia, Kenya and Nigeria act on.
const MEDICAL = [
  /\bcure[sd]?\b/i, /\bguarantee(?:d)?\b/i, /\bpermanent(?:ly)?\b/i, /\b100\s?%/, /\bpainless\b/i,
  /\bno side[- ]effects?\b/i, /\bmiracle\b/i, /\bbefore (?:and|&) after\b/i, /\bbest (?:doctor|clinic|hospital|dentist)\b/i,
  /\brisk[- ]free\b/i, /\binstant results?\b/i, /\bsafe(?:st)? treatment\b/i,
  /\bcura\b/i, /\bgarantid[oa]s?\b/i, /\bsem dor\b/i, /\bdijamin\b/i, /\bpasti sembuh\b/i,
  /गारंटी/, /इलाज पक्का/, /ಖಾತರಿ/, /ಖಚಿತ ಗುಣ/,
]

const PLACEHOLDER = [/lorem ipsum/i, /\btodo\b/i, /\btbd\b/i, /\bxxx+\b/i, /\[[^\]]*\]/, /\{[^}]*\}/, /your (?:shop|business|clinic) name/i, /\bexample\b/i]

// Upper-case words that are names of things, not shouting.
const ACRONYMS = new Set(["AC", "LED", "TV", "TVS", "UPI", "ATM", "GST", "LPG", "CCTV", "USB", "HD", "LCD", "OLED", "PVC", "MRP", "ENT", "MBBS", "BDS", "MD", "MS", "DNB", "DDS", "BAMS", "BHMS", "PIX", "QRIS", "SUV", "EMI", "COD", "WIFI", "Wi-Fi"])

/** Every text field of site.json as [field path, value, language]. */
function textFields(site) {
  const out = []
  const add = (field, v) => {
    if (v == null || v === "") return
    for (const lang of site.languages ?? ["en"]) {
      const s = t(v, lang)
      if (typeof s === "string" && s) out.push([field, s, lang, v])
    }
  }
  add("name", site.name)
  add("tagline", site.tagline)
  add("description", site.description)
  add("disclaimer", site.disclaimer)
  add("address.landmark", site.address?.landmark)
  ;(site.address?.way ?? []).forEach((s, i) => add(`address.way[${i}]`, s))
  add("whatsappMessage", site.whatsappMessage)
  add("offer.title", site.offer?.title)
  ;(site.offer?.items ?? []).forEach((it, i) => {
    add(`offer.items[${i}].name`, it.name)
    add(`offer.items[${i}].note`, it.note)
    add(`offer.items[${i}].price`, it.price)
  })
  ;(site.notice == null ? [] : [].concat(site.notice)).forEach((n) => add("notice.text", n?.text))
  ;(site.closures ?? []).forEach((x, i) => add(`closures[${i}].note`, x.note))
  add("menu.title", site.menu?.title)
  ;(site.menu?.groups ?? []).forEach((g, gi) => {
    add(`menu.groups[${gi}].name`, g.name)
    add(`menu.groups[${gi}].note`, g.note)
    ;(g.items ?? []).forEach((it, i) => {
      add(`menu.groups[${gi}].items[${i}].name`, it.name)
      add(`menu.groups[${gi}].items[${i}].note`, it.note)
      add(`menu.groups[${gi}].items[${i}].price`, it.price)
    })
  })

  ;(site.photos ?? []).forEach((p, i) => add(`photos[${i}].alt`, p.alt))
  for (const k of ["street", "locality", "city"]) add(`address.${k}`, site.address?.[k])
  return out
}

/** Lint the words of a site. Returns findings; an empty list means nothing to fix. */
export function lintCopy(site) {
  const found = []
  const hit = (level, field, rule, message) => {
    if (!found.some((f) => f.field === field && f.rule === rule)) found.push({ level, field, rule, message })
  }
  const clinic = site.trade === "clinic"
  const names = new Set(site.languages?.map((l) => t(site.name, l)) ?? [])

  const primary = site.languages?.[0] ?? "en"
  for (const [key, s, lang, raw] of textFields(site)) {
    const field = lang === primary ? key : `${key} [${lang}]`
    const isAlt = key.startsWith("photos[")
    const isName = key === "name"
    const isAddress = key.startsWith("address.")

    for (const re of PLACEHOLDER) if (re.test(s)) {
      hit("fail", field, "placeholder", `"${s}" looks like placeholder text. Use the owner's real words or leave the field out.`)
    }
    if (isName || isAddress) continue

    if (clinic) {
      const claims = MEDICAL.map((re) => s.match(re)?.[0]).filter(Boolean)
      if (claims.length) hit("fail", field, "medical-claim", `"${claims.join('", "')}": medical claims regulators act on. State what the clinic does and who does it, not results.`)
    }
    for (const re of UNPROVEN) {
      const m = s.match(re)
      if (m && !(clinic && MEDICAL.some((x) => x.test(m[0])))) {
        hit("warn", field, "unproven", `"${m[0]}" is a claim a customer can't check. Keep it only if the owner can prove it; a fact beats it ("since 1998", "3 branches").`)
      }
    }
    for (const re of EMPTY[lang.toLowerCase().split("-")[0]] ?? []) {
      const m = s.match(re)
      if (m) hit("warn", field, "empty-phrase", `"${m[0]}" could describe any shop. Name the thing instead (the brands, the dishes, the services).`)
    }
    if (/!/.test(s) && !isAlt) hit("warn", field, "exclamation", "Drop the exclamation mark; a shop sign that shouts reads as an advert.")
    if (/\p{Extended_Pictographic}/u.test(s)) hit("warn", field, "emoji", "No emoji in page text; they render differently on every phone.")
    const shouty = (s.match(/\b[A-Z]{4,}\b/g) ?? []).filter((w) => !ACRONYMS.has(w) && ![...names].some((n) => n.includes(w)))
    if (shouty.length) hit("warn", field, "caps", `"${shouty[0]}" is in capitals; write it in normal case.`)

    if (isAlt) {
      if (/^(?:an? )?(?:image|photo|picture|pic) of\b/i.test(s)) hit("warn", field, "alt-prefix", `Start the alt text with what is in the picture, not "${s.split(" of")[0]} of".`)
      if (/\.(?:jpe?g|png|webp|avif)$/i.test(s) || /^(?:img|dsc|photo)[-_ ]?\d+/i.test(s)) hit("fail", field, "alt-filename", `"${s}" is a file name, not a description of the picture.`)
      if (s.length > 140) hit("warn", field, "alt-length", "Keep alt text under 140 characters: what is in the picture, in one line.")
    }
    if (key.endsWith(".price") && /^\s*\d[\d,.\s]*$/.test(s)) {
      hit("warn", field, "price-currency", `"${s}" has no currency. Write it as customers see it: ₹1,450, R$ 89,90, Rp 25.000, KSh 500, ₦2,000.`)
    }
    if (key.endsWith(".name") && /items\[\d+\]\.name$/.test(key) && s.length > 60) hit("warn", field, "item-length", "Keep an offer item under 60 characters; put the detail in its note.")
    if (key === "notice.text" && s.length > 120) hit("warn", field, "notice-length", "Keep the notice under 120 characters: one line on a phone.")
    if (key.endsWith(".note") && s.length > 120) hit("warn", field, "note-length", "Keep a note under 120 characters.")
    if (lang !== (site.languages?.[0] ?? "en") && raw && typeof raw === "object" && !(lang in raw)) {
      hit("warn", field, "untranslated", `No ${lang} text, so the ${lang} page shows the ${site.languages[0]} words here.`)
    }
  }

  // The tagline is the sentence that sells the shop: what it sells, and where.
  for (const lang of site.languages ?? ["en"]) {
    const tag = t(site.tagline, lang)
    if (!tag) { hit("warn", "tagline", "tagline-missing", "Add a tagline: what the shop sells and where, in one line."); break }
    const len = [...tag].length
    if (len < 20) hit("warn", "tagline", "tagline-short", `"${tag}" is too short to tell a stranger what the shop sells.`)
    if (len > 95) hit("warn", "tagline", "tagline-long", `The tagline is ${len} characters; keep it under 95 so it fits the sign on a phone.`)
    const places = [site.address?.locality, site.address?.city].flatMap((v) => String(t(v, lang) ?? "").split(/[,/]/)).map((w) => w.trim().toLowerCase()).filter((w) => w.length > 2)
    const named = (p) => tag.toLowerCase().includes(p) || (p.split(/\s+/)[0].length > 3 && tag.toLowerCase().includes(p.split(/\s+/)[0]))
    if (places.length && !places.some(named)) {
      hit("warn", "tagline", "tagline-place", `Say where in the tagline (${places.slice(0, 2).join(" or ")}): people search for a shop near them.`)
    }
    if (tag.trim().toLowerCase() === String(t(site.name, lang)).trim().toLowerCase()) hit("warn", "tagline", "tagline-name", "The tagline repeats the name; say what the shop sells instead.")
  }
  if (clinic && !site.disclaimer) hit("fail", "disclaimer", "clinic-disclaimer", "Clinics need a short disclaimer: results vary, and the page is not medical advice.")
  return found
}

/** Languages no native speaker has read yet. Only a person can check a translation, so "proofread" records that one did. */
export function unread(site) {
  if (site.preview) return [] // a draft: the owner reads it before it becomes their site
  return (site.languages ?? []).filter((l) => !/^en\b/i.test(l) && !(site.proofread ?? []).includes(l))
    .map((l) => ({ level: "warn", field: `language ${l}`, rule: "not-proofread", message: `No native speaker has read the "${l}" page. Have the owner read it on their phone, fix what they say, then add "${l}" to "proofread" in site.json.` }))
}
