# Contributing

The most useful things you can send, in order:

1. **Language corrections.** Claude wrote the Kannada, Hindi, Portuguese, Indonesian and Swahili
   in [scripts/i18n.mjs](scripts/i18n.mjs), [scripts/pitch.mjs](scripts/pitch.mjs) and
   [scripts/festivals.mjs](scripts/festivals.mjs). If a shopkeeper would not say it that way, open
   a "Fix a translation" issue or a pull request.
2. **Festival dates** for the next year in `festivals.mjs`, from an announced calendar (link it).
3. **A country:** a row in [scripts/countries.mjs](scripts/countries.mjs) (phone format, time
   zones, post code), its payment method in [scripts/pay.mjs](scripts/pay.mjs) if it has one, and
   its holidays in `festivals.mjs`.
4. **A language in a new script** (Tamil, Arabic, Thai...): fonts in `template/fonts`, the labels,
   and a check that the page reads right at 390 px. Open an issue first.

## Ground rules

- **No dependencies.** Everything runs on Node 22 alone; Playwright is optional and only checks.
- **No Google content stored.** The skill uses official Maps links and the owner's own facts,
  never scraped listings, reviews or photos.
- **Nothing sent for the user.** Scripts write messages; people send them.
- **Made-up shops only** in examples, tests and docs. Phone numbers and payment details are zeros.

## Before a pull request

```bash
npm test
for d in examples/*/; do node scripts/build.mjs "$d" && node scripts/check.mjs "$d"; done
```

With Playwright installed (`npm i --no-save playwright`), the check also opens every page at
phone to desktop widths in light and dark. CI runs both.

Write in plain words: short sentences, the words a shopkeeper uses. `node scripts/copy.mjs <folder>`
lints a site's text the same way.
