#!/usr/bin/env node
/**
 * Festivals and public holidays coming up where the shop is, and a WhatsApp question for the
 * owner in their language: closed, open shorter, or open as usual? Their answer goes on the site
 * with update.mjs (closed / special).
 *
 *   node scripts/festivals.mjs <folder> [--days 45]
 *
 * Dates: fixed ones and Easter's are worked out; Islamic ones from the Umm al-Qura calendar,
 * "around" that day because the local moon sighting can move them a day; the Chinese New Year
 * from the Chinese calendar. Hindu and Balinese festivals follow local almanacs and are listed
 * by year below: add next year's when they are announced.
 */

import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { t, fill } from "./i18n.mjs"
import { shopToday } from "./update.mjs"

const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
const addDays = (d, n) => iso(Date.parse(d + "T00:00:00Z") + n * 864e5)

/** Easter Sunday (Gregorian), by the anonymous Gregorian algorithm. */
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** Every day in Gregorian year `y` that is month/day in another calendar (an Islamic date can come twice). */
export function inCalendar(calendar, month, day, y) {
  const f = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { month: "numeric", day: "numeric", timeZone: "UTC" })
  const out = []
  for (let ms = Date.UTC(y, 0, 1); ms < Date.UTC(y + 1, 0, 1); ms += 864e5) {
    const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
    if (Number(p.month) === month && Number(p.day) === day) out.push(iso(ms))
  }
  return out
}

// Kinds of date: [m, d] fixed; { easter: n } days after Easter; { islamic: [m, d] }; { chinese: [m, d] }; { dates: {...} } by year.
const ISLAMIC = { fitr: { islamic: [10, 1] }, adha: { islamic: [12, 10] }, hijri: { islamic: [1, 1] }, mawlid: { islamic: [3, 12] }, isra: { islamic: [7, 27] } }
const F = {
  IN: [
    { when: { dates: { 2027: "2027-01-15", 2028: "2028-01-15" } }, name: { en: "Makar Sankranti", kn: "ಮಕರ ಸಂಕ್ರಾಂತಿ", hi: "मकर संक्रांति" } },
    { when: [1, 26], name: { en: "Republic Day", kn: "ಗಣರಾಜ್ಯೋತ್ಸವ", hi: "गणतंत्र दिवस" } },
    { when: { dates: { 2027: "2027-03-22", 2028: "2028-03-11" } }, name: { en: "Holi", kn: "ಹೋಳಿ", hi: "होली" } },
    { when: { dates: { 2027: "2027-04-07", 2028: "2028-03-27" } }, name: { en: "Ugadi / Gudi Padwa", kn: "ಯುಗಾದಿ", hi: "गुड़ी पड़वा / उगादि" } },
    { when: ISLAMIC.fitr, name: { en: "Eid al-Fitr", kn: "ರಂಜಾನ್", hi: "ईद-उल-फ़ित्र" } },
    { when: ISLAMIC.adha, name: { en: "Bakrid (Eid al-Adha)", kn: "ಬಕ್ರೀದ್", hi: "बकरीद" } },
    { when: [8, 15], name: { en: "Independence Day", kn: "ಸ್ವಾತಂತ್ರ್ಯ ದಿನಾಚರಣೆ", hi: "स्वतंत्रता दिवस" } },
    { when: { dates: { 2027: "2027-09-04", 2028: "2028-08-23" } }, name: { en: "Ganesh Chaturthi", kn: "ಗಣೇಶ ಚತುರ್ಥಿ", hi: "गणेश चतुर्थी" } },
    { when: [10, 2], name: { en: "Gandhi Jayanti", kn: "ಗಾಂಧಿ ಜಯಂತಿ", hi: "गांधी जयंती" } },
    { when: { dates: { 2027: "2027-10-09", 2028: "2028-09-27" } }, name: { en: "Dussehra", kn: "ದಸರಾ", hi: "दशहरा" } },
    { when: { dates: { 2027: "2027-10-29", 2028: "2028-10-17" } }, name: { en: "Diwali", kn: "ದೀಪಾವಳಿ", hi: "दिवाली" } },
    { when: [12, 25], name: { en: "Christmas", kn: "ಕ್ರಿಸ್‌ಮಸ್", hi: "क्रिसमस" } },
  ],
  BR: [
    { when: [1, 1], name: { pt: "Ano Novo", en: "New Year's Day" } },
    { when: { easter: -48 }, name: { pt: "Carnaval (segunda)", en: "Carnival Monday" } },
    { when: { easter: -47 }, name: { pt: "Carnaval (terça)", en: "Carnival Tuesday" } },
    { when: { easter: -46 }, name: { pt: "Quarta-feira de Cinzas", en: "Ash Wednesday" } },
    { when: { easter: -2 }, name: { pt: "Sexta-feira Santa", en: "Good Friday" } },
    { when: [4, 21], name: { pt: "Tiradentes", en: "Tiradentes Day" } },
    { when: [5, 1], name: { pt: "Dia do Trabalho", en: "Labour Day" } },
    { when: { easter: 60 }, name: { pt: "Corpus Christi", en: "Corpus Christi" } },
    { when: [9, 7], name: { pt: "Independência", en: "Independence Day" } },
    { when: [10, 12], name: { pt: "Nossa Senhora Aparecida", en: "Our Lady of Aparecida" } },
    { when: [11, 2], name: { pt: "Finados", en: "All Souls' Day" } },
    { when: [11, 15], name: { pt: "Proclamação da República", en: "Republic Day" } },
    { when: [11, 20], name: { pt: "Dia da Consciência Negra", en: "Black Consciousness Day" } },
    { when: [12, 24], name: { pt: "Véspera de Natal", en: "Christmas Eve" } },
    { when: [12, 25], name: { pt: "Natal", en: "Christmas" } },
    { when: [12, 31], name: { pt: "Véspera de Ano Novo", en: "New Year's Eve" } },
  ],
  ID: [
    { when: [1, 1], name: { id: "Tahun Baru", en: "New Year's Day" } },
    { when: ISLAMIC.isra, name: { id: "Isra Mikraj", en: "Isra and Mi'raj" } },
    { when: { chinese: [1, 1] }, name: { id: "Imlek", en: "Chinese New Year" } },
    { when: { dates: { 2027: "2027-03-08" } }, name: { id: "Nyepi", en: "Nyepi" } },
    { when: { ...ISLAMIC.fitr, dates: { 2027: "2027-03-10" } }, name: { id: "Idul Fitri", en: "Eid al-Fitr" } },
    { when: { easter: -2 }, name: { id: "Wafat Isa Almasih", en: "Good Friday" } },
    { when: [5, 1], name: { id: "Hari Buruh", en: "Labour Day" } },
    { when: { easter: 39 }, name: { id: "Kenaikan Isa Almasih", en: "Ascension Day" } },
    { when: { ...ISLAMIC.adha, dates: { 2027: "2027-05-17" } }, name: { id: "Idul Adha", en: "Eid al-Adha" } },
    { when: [6, 1], name: { id: "Hari Lahir Pancasila", en: "Pancasila Day" } },
    { when: ISLAMIC.hijri, name: { id: "Tahun Baru Islam", en: "Islamic New Year" } },
    { when: [8, 17], name: { id: "Hari Kemerdekaan", en: "Independence Day" } },
    { when: ISLAMIC.mawlid, name: { id: "Maulid Nabi", en: "Prophet's Birthday" } },
    { when: [12, 25], name: { id: "Natal", en: "Christmas" } },
  ],
  KE: [
    { when: [1, 1], name: { en: "New Year's Day", sw: "Mwaka Mpya" } },
    { when: { easter: -2 }, name: { en: "Good Friday", sw: "Ijumaa Kuu" } },
    { when: { easter: 1 }, name: { en: "Easter Monday", sw: "Jumatatu ya Pasaka" } },
    { when: ISLAMIC.fitr, name: { en: "Eid al-Fitr", sw: "Idd ul-Fitr" } },
    { when: [5, 1], name: { en: "Labour Day", sw: "Sikukuu ya Wafanyakazi" } },
    { when: [6, 1], name: { en: "Madaraka Day", sw: "Madaraka Dei" } },
    { when: [10, 10], name: { en: "Mazingira Day", sw: "Siku ya Mazingira" } },
    { when: [10, 20], name: { en: "Mashujaa Day", sw: "Siku ya Mashujaa" } },
    { when: [12, 12], name: { en: "Jamhuri Day", sw: "Jamhuri Dei" } },
    { when: [12, 25], name: { en: "Christmas", sw: "Krismasi" } },
    { when: [12, 26], name: { en: "Boxing Day", sw: "Siku ya Zawadi" } },
  ],
  NG: [
    { when: [1, 1], name: { en: "New Year's Day" } },
    { when: { easter: -2 }, name: { en: "Good Friday" } },
    { when: { easter: 1 }, name: { en: "Easter Monday" } },
    { when: ISLAMIC.fitr, name: { en: "Eid al-Fitr (Sallah)" } },
    { when: [5, 1], name: { en: "Workers' Day" } },
    { when: ISLAMIC.adha, name: { en: "Eid al-Adha (Sallah)" } },
    { when: [6, 12], name: { en: "Democracy Day" } },
    { when: ISLAMIC.mawlid, name: { en: "Id el-Maulud" } },
    { when: [10, 1], name: { en: "Independence Day" } },
    { when: [12, 25], name: { en: "Christmas" } },
    { when: [12, 26], name: { en: "Boxing Day" } },
  ],
}

/** The festivals of a country in a year: [{ date, name, around }]. */
export function festivalsIn(country, y) {
  const out = []
  for (const f of F[country] ?? []) {
    const w = f.when
    let dates = [], around = false
    if (Array.isArray(w)) dates = [`${y}-${String(w[0]).padStart(2, "0")}-${String(w[1]).padStart(2, "0")}`]
    else if (w.dates?.[y]) dates = [w.dates[y]]
    else if (w.easter != null) dates = [addDays(easter(y), w.easter)]
    else if (w.islamic) { dates = inCalendar("islamic-umalqura", w.islamic[0], w.islamic[1], y); around = true }
    else if (w.chinese) dates = inCalendar("chinese", w.chinese[0], w.chinese[1], y)
    for (const date of dates) out.push({ date, name: f.name, around })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/** The ones in the next `days` days that the site does not already have a closure or short day for. */
export function upcoming(site, { today = shopToday(site), days = 45 } = {}) {
  const end = addDays(today, days)
  const y = Number(today.slice(0, 4))
  const covered = (d) => (site.closures ?? []).some((c) => c.from <= d && d <= (c.until ?? c.from))
  return [...festivalsIn(site.country ?? "IN", y), ...festivalsIn(site.country ?? "IN", y + 1)]
    .filter((f) => f.date >= today && f.date <= end && !covered(f.date))
}

const ASK = {
  en: { hi: "Hello! Holidays are coming up. Will {name} be closed or open shorter hours on any of these?", tail: "Reply with the days and hours, and I'll put them on the website so customers know.", around: "around" },
  kn: { hi: "ನಮಸ್ಕಾರ! ಹಬ್ಬಗಳು ಬರುತ್ತಿವೆ. ಇವುಗಳಲ್ಲಿ ಯಾವ ದಿನ {name} ಮುಚ್ಚಿರುತ್ತದೆ ಅಥವಾ ಕಡಿಮೆ ಸಮಯ ತೆರೆದಿರುತ್ತದೆ?", tail: "ದಿನ ಮತ್ತು ಸಮಯ ತಿಳಿಸಿ, ಗ್ರಾಹಕರಿಗೆ ಗೊತ್ತಾಗುವಂತೆ ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲಿ ಹಾಕುತ್ತೇನೆ.", around: "ಸುಮಾರು" },
  hi: { hi: "नमस्ते! त्योहार आ रहे हैं। इनमें से किस दिन {name} बंद रहेगा या कम समय के लिए खुलेगा?", tail: "दिन और समय बता दीजिए, ग्राहकों को पता चले इसलिए वेबसाइट पर डाल दिया जाएगा।", around: "लगभग" },
  pt: { hi: "Olá! Vêm aí feriados. {name} vai fechar ou abrir em horário reduzido em algum destes dias?", tail: "Me mande os dias e horários que eu coloco no site para os clientes saberem.", around: "por volta de" },
  id: { hi: "Halo! Sebentar lagi ada hari libur. Apakah {name} tutup atau buka lebih singkat di salah satu hari ini?", tail: "Kabari hari dan jamnya, nanti saya pasang di situs supaya pelanggan tahu.", around: "sekitar" },
  sw: { hi: "Habari! Sikukuu zinakuja. Je, {name} itafungwa au kufunguliwa kwa muda mfupi katika siku yoyote kati ya hizi?", tail: "Nijulishe siku na saa, nitaziweka kwenye tovuti ili wateja wajue.", around: "karibu" },
}

/** The question to the owner, in the site's first language. */
export function askOwner(site, list, lang = site.languages[0]) {
  const code = ASK[lang] ? lang : "en"
  const A = ASK[code]
  const fmt = new Intl.DateTimeFormat(`${code}-${site.country ?? "IN"}`, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
  const lines = list.map((f) => `• ${t(f.name, code)}: ${f.around ? A.around + " " : ""}${fmt.format(new Date(f.date + "T00:00:00Z"))}`)
  return [fill(A.hi, { name: t(site.name, code) }), lines.join("\n"), A.tail].join("\n\n")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const i = args.indexOf("--days")
  const days = i >= 0 ? Number(args.splice(i, 2)[1]) : 45
  try {
    if (!args[0]) throw new Error("usage: node scripts/festivals.mjs <folder> [--days 45]")
    const site = JSON.parse(await readFile(join(args[0], "site.json"), "utf8"))
    if (!F[site.country ?? "IN"]) throw new Error(`no festival list for ${site.country} yet: ask the owner about holidays directly`)
    const list = upcoming(site, { days })
    if (!list.length) { console.log(`Nothing in the next ${days} days that the site does not already cover.`); process.exit(0) }
    console.log(`Coming up in the next ${days} days (not on the site yet):`)
    for (const f of list) console.log(`  ${f.date}  ${t(f.name, "en")}${f.around ? "  (around: the moon sighting can move it a day)" : ""}`)
    console.log(`\nAsk the owner (send it yourself):\n\n${askOwner(site, list).replace(/^/gm, "  ")}`)
    console.log(`\nThen put the answer on the site: node scripts/update.mjs ${args[0]} '[{ "op": "closed", ... }]'`)
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
