// Ways a customer can pay the shop, per country. The page only shows the shop's own details:
// no money passes through placepage, and no payment company account or API key is needed.
//
// site.json "pay" (any that apply):
//   upi:   { id: "name@bank", qr: "photos/upi.jpg" }                      India
//   pix:   { key: "CPF, CNPJ, e-mail, +55 phone or random key", name, city } Brazil
//   qris:  { qr: "photos/qris.jpg" }                                        Indonesia
//   mpesa: { till: "123456" } or { paybill: "400200", account: "SHOP1" }   Kenya
//   bank:  { bank: "Bank name", accountName, accountNumber }               Nigeria, anywhere
//   link:  "https://..."   a payment link the shop made itself (Paystack, Flutterwave, Mercado Pago, Midtrans...)
import { t } from "./i18n.mjs"

const UPI_ID = /^[\w.\-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,64}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[a-z]{2,}$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const METHODS = ["upi", "pix", "qris", "mpesa", "bank", "link"]

/** NPCI UPI deep link; opens the visitor's UPI app on a phone. */
export function upiLink(id, name) {
  const p = new URLSearchParams({ pa: id, pn: name, cu: "INR" })
  return `upi://pay?${p.toString().replace(/\+/g, "%20")}`
}

/** CRC16/CCITT-FALSE, as the EMV QR standard behind Pix requires. */
export function crc16(s) {
  let crc = 0xffff
  for (const b of Buffer.from(s, "utf8")) {
    crc ^= b << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/** Pix keys are stored as the Central Bank expects them: digits for CPF/CNPJ, +55... for phones. */
export function pixKey(key) {
  const k = String(key ?? "").trim()
  if (EMAIL.test(k) || UUID.test(k)) return k.toLowerCase()
  const d = k.replace(/\D/g, "")
  if (k.startsWith("+")) return d.startsWith("55") && [12, 13].includes(d.length) ? "+" + d : null
  if (d.length === 11 || d.length === 14) return d // CPF or CNPJ
  return null
}

/** The "Pix copia e cola" code (static BR Code): any banking app in Brazil pays it once pasted. */
export function pixPayload({ key, name, city }) {
  const f = (id, v) => id + String(v.length).padStart(2, "0") + v
  const ascii = (s, max) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "").trim().slice(0, max)
  const body = f("00", "01") + f("26", f("00", "br.gov.bcb.pix") + f("01", pixKey(key))) + f("52", "0000") + f("53", "986") +
    f("58", "BR") + f("59", ascii(name, 25)) + f("60", ascii(city, 15)) + f("62", f("05", "***")) + "6304"
  return body + crc16(body)
}

export function validatePay(site) {
  const errs = []
  const need = (cond, msg) => { if (!cond) errs.push(msg) }
  const pay = site.pay ?? {}
  for (const k of Object.keys(pay)) need(METHODS.includes(k), `pay.${k} is not a payment method placepage knows (${METHODS.join(", ")})`)
  if (pay.upi) need(UPI_ID.test(pay.upi.id ?? ""), `pay.upi.id "${pay.upi.id}" does not look like a UPI ID (name@bank)`)
  if (pay.pix) {
    need(pixKey(pay.pix.key), `pay.pix.key "${pay.pix.key}" is not a Pix key (CPF, CNPJ, e-mail, +55 phone or random key)`)
    need(pay.pix.name && pay.pix.city, "pay.pix needs name and city exactly as registered with the bank (they go into the Pix code)")
  }
  if (pay.qris) need(pay.qris.qr, "pay.qris needs qr: a photo of the shop's QRIS sticker")
  if (pay.mpesa) {
    const { till, paybill, account } = pay.mpesa
    need(till || paybill, "pay.mpesa needs a till number or a paybill number")
    if (till) need(/^\d{5,7}$/.test(String(till)), `pay.mpesa.till "${till}" should be 5 to 7 digits`)
    if (paybill) need(/^\d{5,7}$/.test(String(paybill)) && account, "pay.mpesa.paybill should be 5 to 7 digits, with the account the customer types")
  }
  if (pay.bank) {
    need(pay.bank.bank && pay.bank.accountName && pay.bank.accountNumber, "pay.bank needs bank, accountName and accountNumber")
    if (site.country === "NG" && pay.bank.accountNumber) need(/^\d{10}$/.test(String(pay.bank.accountNumber)), "pay.bank.accountNumber in Nigeria is the 10-digit NUBAN")
  }
  if (pay.link) need(/^https:\/\/\S+$/.test(pay.link), "pay.link must be an https:// payment link")
  return errs
}

/** Names for schema.org paymentAccepted. */
export function payNames(site) {
  const p = site.pay ?? {}
  return ["Cash", p.upi && "UPI", p.pix && "Pix", p.qris && "QRIS", p.mpesa && "M-Pesa", p.bank && "Bank transfer", p.link && "Online payment"].filter(Boolean)
}

/** The photos a payment method brings (QR images), so the build copies them. */
export const payPhotos = (site) => [site.pay?.upi?.qr, site.pay?.qris?.qr].filter(Boolean)

/** The "Ways to pay" section, or "" when the shop gave none. */
export function renderPay(site, lang, L, { esc, icon, photoSrc }) {
  const p = site.pay ?? {}
  if (!Object.keys(p).length) return ""
  const name = t(site.name, lang)
  const copy = (value, label = L.copy) =>
    `<button type="button" class="btn btn-quiet" data-copy="${esc(value)}" data-done="${esc(L.copied)}">${icon.copy}<span>${esc(label)}</span></button>`
  const row = (label, value, copyable = true) =>
    `<div class="pay-row"><dt>${esc(label)}</dt><dd><span class="pay-value">${esc(value)}</span>${copyable ? copy(value) : ""}</dd></div>`
  const qr = (src, alt) => `<img class="qr" src="${photoSrc(src)}" alt="${esc(alt)}" loading="lazy" width="240" height="240">`
  const blocks = []

  if (p.upi) blocks.push(`<div class="pay-method"><h3>UPI</h3><dl>${row(L.upiId, p.upi.id)}</dl>
      <p><a class="btn btn-board" href="${esc(upiLink(p.upi.id, t(site.name, "en")))}">${esc(L.payApp)}</a></p>
      ${p.upi.qr ? qr(p.upi.qr, `UPI QR, ${name}`) : ""}</div>`)
  if (p.pix) blocks.push(`<div class="pay-method"><h3>Pix</h3><dl>${row(L.pixKey, pixKey(p.pix.key))}</dl>
      <p>${copy(pixPayload(p.pix), L.pixCode)}</p></div>`)
  if (p.qris) blocks.push(`<div class="pay-method"><h3>QRIS</h3><p>${esc(L.scanQr)}</p>${qr(p.qris.qr, `QRIS, ${name}`)}</div>`)
  if (p.mpesa) blocks.push(`<div class="pay-method"><h3>M-Pesa</h3><dl>${p.mpesa.till
      ? row(L.till, String(p.mpesa.till))
      : row(L.paybill, String(p.mpesa.paybill)) + row(L.account, String(p.mpesa.account))}</dl></div>`)
  if (p.bank) blocks.push(`<div class="pay-method"><h3>${esc(L.bankTransfer)}</h3><dl>${row(L.bank, p.bank.bank, false)}${row(L.accountName, p.bank.accountName, false)}${row(L.accountNumber, String(p.bank.accountNumber))}</dl></div>`)
  if (p.link) blocks.push(`<div class="pay-method"><h3>${esc(L.payOnline)}</h3><p><a class="btn btn-board" href="${esc(p.link)}" rel="noopener">${esc(L.payOnline)}</a></p></div>`)

  return `
  <section class="pay side" aria-labelledby="pay-h">
    <div class="wrap">
      <h2 id="pay-h">${esc(L.pay)}</h2>
      <div class="pay-grid">${blocks.join("")}</div>
    </div>
  </section>`
}

