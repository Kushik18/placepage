# Handing a site to a client

What to settle with the owner before you quote a price, so the site still works in three years
and nobody is stuck when you stop working together. Read it once before your first client.

## Who owns what

| Thing | Put it in the name of | Why |
|---|---|---|
| The domain (`shopname.in`, `.com.br`, `.co.id`, `.ng`, `.co.ke`) | **The owner**, with their email and phone | Whoever holds the domain holds the business's address on the web. If it is yours and you move on, they lose it. |
| The hosting account | The owner's, or yours with a written note that it is theirs on request | `dist/` is plain files: moving it to any host takes minutes, so this matters less than the domain. |
| `site.json` and the photos | The owner | Send them a copy (zip the folder without `dist/`) when the site goes live and after big changes. Anyone with placepage can rebuild the site from it. |
| The placepage code | Nobody needs to | It is MIT licensed. |

Write these four lines into your quote or invoice. It costs nothing and it is the question owners
ask when they get burnt by the previous web person.

## Where to host the live site

- **Cloudflare Pages** (the default in `publish.mjs`): free, fast in all five countries, commercial
  sites allowed, custom domain with HTTPS included.
- **Netlify**: the same idea; drag `dist/` onto the dashboard.
- **GitHub Pages**: fine for previews (that is where `publish.mjs` puts them). For the owner's live
  site, note that GitHub's docs say Pages is not meant as free hosting to run an online business.
  A simple shop page is a grey area; Cloudflare avoids the question.

A site is about half a megabyte to a megabyte, so free plans cover it with room to spare. The owner pays only for the
domain, once a year.

## The domain

1. Search the name with the owner, on their phone, at a registrar they can pay in their currency.
   The country domain (`.in`, `.com.br`, `.co.id`, `.ng`, `.co.ke`) tells customers the shop is local.
2. They buy it and switch **auto-renew on**. A lapsed domain is the most common way a small
   business site dies.
3. Point it at the host (Cloudflare Pages: Custom domains > Set up a domain), put it in `site.json`
   as `domain`, then build and publish again so links, QR codes and share cards use it.
4. Put the address in the shop's Google Business Profile (Edit profile > Website).

## What a monthly plan includes

Owners rarely pay for "maintenance". They pay for "send me a WhatsApp and it is done". Spell out:

- changes by message (prices, hours, menu items, notices): `update.mjs`, then publish;
- holidays: you ask before each one (`festivals.mjs` writes the question), they answer, it goes up;
- a check of prices and hours with the owner every two months (`clients.mjs` reminds you);
- new photos when they send them.

Say what is extra: a new page type, a redesign, a second shop.

## Pricing

placepage does not suggest prices: they depend on your city, your skill and the shop, and any
number printed here would be wrong somewhere. Work it out from your side:

- **One-time:** the hours a site really takes you (first one: a day; after five: two or three
  hours), times your hourly rate, plus the time to visit and photograph the shop.
- **Monthly:** what ten minutes a week of messages is worth to you, rounded so it is less than the
  owner pays for one small ad.
- Ask two or three local web freelancers or agencies what they charge for a one-page site, and
  pitch below a custom build but above "free with a template".

## When you stop working together

Give the owner: the domain login (it was always theirs), the hosting account or a copy of `dist/`,
and the folder with `site.json` and photos. Tell them the next person can run placepage on it.
A clean exit is also the best advert for your next client in the same street.

## Checklist before you say "it is live"

- [ ] `check.mjs` passes; you opened the site on the owner's own phone
- [ ] every number read back to the owner (WhatsApp, phone, payment details)
- [ ] `preview` removed from `site.json`; `domain` set
- [ ] domain in the owner's name, auto-renew on
- [ ] website link added to the Google Business Profile
- [ ] the owner has a copy of the folder
