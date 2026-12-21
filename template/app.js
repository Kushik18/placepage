// placepage: "open now" in the shop's own time zone, today's row in the hours table, copy buttons.
(() => {
  const A = window.PLACEPAGE || {}
  const KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
  // Today's date where the shop is (en-CA writes it as 2026-12-24), and holiday closures.
  const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: A.tz || "Asia/Kolkata" }).format(new Date())
  const addDays = (iso, n) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
  // A closure is [from, until] (closed all day) or [from, until, spans] (open only those hours).
  const special = (iso) => (A.closures || []).find(([from, until]) => iso >= from && iso <= until)
  const spansOn = (iso, key) => { const c = special(iso); return c ? c[2] || [] : A.hours[key] || [] }

  // Closures already past leave the list.
  for (const li of document.querySelectorAll(".closures li")) if (li.dataset.until < TODAY) li.remove()
  for (const ul of document.querySelectorAll(".closures")) if (!ul.children.length) ul.remove()

  // Same rules as formatTime in scripts/i18n.mjs.
  const fmt = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number)
    const p2 = (n) => String(n).padStart(2, "0")
    const c = A.clock
    if (c && c.style === "h") return h + "h" + (m ? p2(m) : "")
    if (c && c.style === "dot") return p2(h) + "." + p2(m)
    if (c && c.style === "24") return p2(h) + ":" + p2(m)
    const h12 = h % 12 || 12
    const mm = m ? ":" + p2(m) : ""
    if (!c) return h12 + mm + " " + (h < 12 ? "am" : "pm")
    const period = c.periods.filter(([from]) => h >= from).pop()[1]
    return period + " " + h12 + mm + " " + c.unit
  }

  if (A.hours) {
    // Current weekday and minutes where the shop is, whatever the visitor's own clock says.
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
      timeZone: A.tz || "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date()).map((p) => [p.type, p.value]))
    const day = KEYS.indexOf(parts.weekday.toLowerCase().slice(0, 3))
    const now = Number(parts.hour) * 60 + Number(parts.minute)
    const mins = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m }

    const row = document.querySelector(`.hours tr[data-day="${day}"]`)
    if (row) row.setAttribute("aria-current", "date")

    const todaySpans = spansOn(TODAY, KEYS[day])
    const open = todaySpans.find(([o, c]) => now >= mins(o) && now < mins(c))
    let text = null
    if (open) {
      text = A.openNow + " · " + A.closesAt.replace("{t}", fmt(open[1]))
    } else {
      // Look up to two months ahead, so a long holiday still ends in "opens on 6 January".
      for (let i = 0; i < 62; i++) {
        const d = (day + i) % 7
        const date = addDays(TODAY, i)
        const next = spansOn(date, KEYS[d]).find(([o]) => i > 0 || mins(o) > now)
        if (next) {
          // Some languages say "opens today" differently from "opens on Monday" (es: "abre hoy", "abre el lunes").
          const tpl = i === 0 && A.opensTodayAt ? A.opensTodayAt : A.opensAt
          const when = i === 0 ? A.todayInline : i < 7 ? (A.daysInline || A.days)[d]
            : new Intl.DateTimeFormat(A.locale || document.documentElement.lang, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"))
          text = A.closedNow + " · " + tpl.replace("{day}", when).replace("{t}", fmt(next[0]))
          break
        }
      }
    }
    const el = document.querySelector("[data-status]")
    if (el && text) {
      el.textContent = text
      el.dataset.open = open ? "yes" : "no"
      el.hidden = false
    }
  }

  // Opened from a table or room QR code (?t=7): every WhatsApp button now says which table.
  // The table is kept for the visit, so going from the menu to the home page keeps it.
  if (A.tables) {
    let place = new URLSearchParams(location.search).get("t")
    try {
      if (place && A.tables.includes(place)) sessionStorage.setItem("placepage-table", place)
      else place = sessionStorage.getItem("placepage-table")
    } catch (e) { /* private mode: the table only lasts for this page */ }
    if (place && A.tables.includes(place)) {
      const label = /^\d+$/.test(place) ? A.placeLabel.replace("{n}", place) : place
      const text = encodeURIComponent(A.orderMessage.replace("{place}", label) + " ")
      for (const a of document.querySelectorAll('a[href^="https://wa.me/"]')) a.href = a.href.split("?")[0] + "?text=" + text
      const note = document.querySelector("[data-table]")
      if (note) {
        const strong = document.createElement("strong")
        strong.textContent = label
        note.append(strong, " " + A.orderHint.replace("{place}", label))
        note.hidden = false
      }
    }
  }

  // Booking request: no server. Dates start today where the shop is; the request is written out
  // line by line from the visible labels and opened in WhatsApp.
  const form = document.querySelector("[data-book]")
  if (form) {
    const p2 = (n) => String(n).padStart(2, "0")
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: A.tz || "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date()).map((p) => [p.type, p.value]))
    const today = parts.year + "-" + parts.month + "-" + parts.day
    const dates = [...form.querySelectorAll('input[type="date"]')]
    for (const d of dates) d.min = today
    const [checkIn, checkOut] = form.querySelector("#bk-in") ? dates : []
    const nextDay = (iso) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.getUTCFullYear() + "-" + p2(t.getUTCMonth() + 1) + "-" + p2(t.getUTCDate()) }
    if (checkIn) checkIn.addEventListener("change", () => {
      if (!checkIn.value) return
      checkOut.min = nextDay(checkIn.value)
      if (!checkOut.value || checkOut.value <= checkIn.value) checkOut.value = checkOut.min
    })
    const lang = A.locale || document.documentElement.lang
    const showDate = (iso) => {
      const t = new Date(iso + "T00:00:00Z")
      const opts = { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }
      if (t.getUTCFullYear() !== Number(parts.year)) opts.year = "numeric"
      return new Intl.DateTimeFormat(lang, opts).format(t)
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault()
      if (!form.reportValidity()) return
      const lines = [form.dataset.intro]
      for (const f of form.querySelectorAll(".field")) {
        const el = f.querySelector("input, select")
        let v = el.tagName === "SELECT" ? el.options[el.selectedIndex].text : el.value.trim()
        if (el.type === "date") v = showDate(v)
        if (v) lines.push((f.dataset.line || f.querySelector("label").textContent) + ": " + v)
      }
      location.href = "https://wa.me/" + form.dataset.to + "?text=" + encodeURIComponent(lines.join("\n"))
    })
  }

  for (const b of document.querySelectorAll("[data-copy]")) {
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy)
        const label = b.querySelector("span")
        const was = label.textContent
        label.textContent = b.dataset.done
        setTimeout(() => (label.textContent = was), 2000)
      } catch { /* clipboard blocked: the ID is still visible to copy by hand */ }
    })
  }
})()

// Listen: reads the name, whether it is open, the hours today and the way to the door aloud,
// in the page's language. Shown only when this phone has a voice for that language.
;(() => {
  const btn = document.querySelector("[data-listen]")
  if (!btn || !("speechSynthesis" in window)) return
  const lang = document.documentElement.lang
  const base = lang.split("-")[0]
  const pick = () => {
    const vs = speechSynthesis.getVoices()
    return vs.find((v) => v.lang.replace("_", "-") === lang) || vs.find((v) => v.lang.toLowerCase().startsWith(base))
  }
  const ready = () => { if (pick()) btn.hidden = false }
  ready()
  speechSynthesis.addEventListener("voiceschanged", ready)
  const label = btn.querySelector("span"), was = label.textContent
  const done = () => { btn.setAttribute("aria-pressed", "false"); label.textContent = was }
  btn.addEventListener("click", () => {
    if (speechSynthesis.speaking) { speechSynthesis.cancel(); return done() }
    const text = (sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, " ").trim()).filter(Boolean)
    const parts = [
      ...text("h1"), ...text("[data-status]:not([hidden])"), ...text(".hours tr[aria-current]"),
      ...text(".visit address"), ...text(".landmark"), ...text(".way li"), ...text(".closures li"),
    ]
    const u = new SpeechSynthesisUtterance(parts.join(". "))
    u.voice = pick(); u.lang = u.voice ? u.voice.lang : lang; u.rate = 0.92
    u.onend = u.onerror = done
    btn.setAttribute("aria-pressed", "true"); label.textContent = btn.dataset.stop
    speechSynthesis.speak(u)
  })
})()
