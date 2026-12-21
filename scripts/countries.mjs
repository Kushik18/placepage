// What changes from one country to the next: phone numbers, the clock, money, the post code.
// Add a country here, add its payment method in pay.mjs, and its language in i18n.mjs if needed.

export const COUNTRIES = {
  IN: {
    name: "India", dial: "91", national: [10], tz: ["Asia/Kolkata"], currency: "INR",
    postcode: /^\d{6}$/, postcodeHint: "6 digits, like 570016", sample: "+91 98765 43210",
  },
  BR: {
    name: "Brazil", dial: "55", national: [10, 11], tz: ["America/Sao_Paulo", "America/Manaus", "America/Fortaleza", "America/Recife", "America/Bahia", "America/Belem", "America/Cuiaba", "America/Campo_Grande", "America/Porto_Velho", "America/Boa_Vista", "America/Rio_Branco", "America/Araguaina", "America/Maceio", "America/Noronha", "America/Santarem", "America/Eirunepe"],
    currency: "BRL", postcode: /^\d{5}-?\d{3}$/, postcodeHint: "CEP, like 05422-000", sample: "+55 11 91234-5678",
  },
  ID: {
    name: "Indonesia", dial: "62", national: [8, 9, 10, 11, 12], tz: ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Pontianak"],
    currency: "IDR", postcode: /^\d{5}$/, postcodeHint: "5 digits, like 12190", sample: "+62 812 3456 7890",
  },
  NG: {
    name: "Nigeria", dial: "234", national: [10], tz: ["Africa/Lagos"], currency: "NGN",
    postcode: /^\d{6}$/, postcodeHint: "6 digits, like 100001", sample: "+234 803 123 4567",
  },
  KE: {
    name: "Kenya", dial: "254", national: [9], tz: ["Africa/Nairobi"], currency: "KES",
    postcode: /^\d{5}$/, postcodeHint: "5 digits, like 00100", sample: "+254 712 345 678",
  },
}

/** "AE" -> "United Arab Emirates"; null when the code is not a country. */
export function regionName(code) {
  if (!/^[A-Z]{2}$/.test(code ?? "")) return null
  const name = new Intl.DisplayNames(["en"], { type: "region" }).of(code)
  return name && name !== code ? name : null
}

/**
 * The country of a site: one of COUNTRIES with its local rules, or any other country, which
 * gives its own timezone and currency and writes numbers with the country code.
 */
export function countryOf(site) {
  const code = site.country ?? "IN"
  if (COUNTRIES[code]) return COUNTRIES[code]
  const name = regionName(code)
  if (!name) return null
  return { name, generic: true, dial: null, national: [], tz: site.timezone ? [site.timezone] : [], currency: site.currency, postcode: null, sample: "+971 50 123 4567" }
}

export const isTimeZone = (tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true } catch { return false } }
export const isCurrency = (cur) => typeof cur === "string" && Intl.supportedValuesOf("currency").includes(cur)

/** The time zone the shop's hours are in: site.timezone when the country has several, else the country's. */
export const timeZoneOf = (site) => site.timezone ?? countryOf(site)?.tz[0]

/**
 * A phone number as the owner wrote it -> international digits (no +), or null when it cannot be
 * a number in that country. "0712 345 678" in Kenya -> "254712345678".
 *   +<digits> or 00<digits>   already international: trusted if 8 to 15 digits
 *   <dial code><national>     the country code without a plus
 *   0<national>               the national form with the trunk 0
 *   <national>                the bare national number
 */
export function normalizePhone(raw, countryCode = "IN") {
  const c = COUNTRIES[countryCode]
  const s = String(raw ?? "").trim()
  let d = s.replace(/\D/g, "")
  if (!d) return null
  // Any other country: only the international form, which cannot be misread.
  if (!c) return (s.startsWith("+") || d.startsWith("00")) && (d = d.replace(/^00/, "")).length >= 8 && d.length <= 15 ? d : null
  if (s.startsWith("+") || d.startsWith("00")) {
    d = d.replace(/^00/, "")
    if (d.startsWith(c.dial)) return c.national.includes(d.length - c.dial.length) ? d : null
    return d.length >= 8 && d.length <= 15 ? d : null
  }
  if (d.startsWith(c.dial) && c.national.includes(d.length - c.dial.length)) return d
  if (d.startsWith("0") && c.national.includes(d.length - 1)) return c.dial + d.slice(1)
  if (c.national.includes(d.length) && !d.startsWith("0")) return c.dial + d
  return null
}
