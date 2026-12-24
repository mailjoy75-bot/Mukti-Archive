# Mukti Archive

**A painted, animated and written history of Bangladesh's road to freedom, 1947–1971.**

Mukti Archive (*mukti* means freedom or liberation) presents 60 historical events. Each event has one History page with three parts:

1. **A written history** in Bengali, Arabic, Chinese, English, French, Russian and Spanish.
2. **17 original paintings** of the event.
3. **An animated video** that tells the story of the event in scenes, with captions in all seven languages.

Live site: `https://mailjoy75-bot.github.io/Mukti-Archive/`

## Goals and objectives

- **Remember** the movement and the war that created Bangladesh.
- **Teach** the history date by date, so a visitor understands the sequence of events.
- **Reach the world** by offering everything in Bengali and the six UN languages.
- **Reach international standards** in accuracy, translation, accessibility and design through continued research and development.

## What is free and what is optional

| | |
|---|---|
| See the paintings | Free |
| Watch the videos | Free |
| Read the histories | Free |
| Download paintings (SVG, PNG), history text (TXT) and videos (MP4) | Open to everyone with the code shown on the site |
| Contribute money | **Optional.** Suggested: BDT 100 in Bangladesh, USD 1 elsewhere, per download |

Contributions fund research and development of Mukti Archive, focused on the Liberation War of Bangladesh: checking facts against sources, adding events, improving translations and paintings, and keeping the archive free to view. The site does not check payments. Anyone who enters the code can download.

## Scope

| | |
|---|---|
| Period | 1947 – 1971 |
| Chapters | 12 |
| Events (History pages) | 60 |
| Paintings | 1,020 (17 per event) |
| Animated videos | 60 |
| Languages | Bengali, Arabic, Chinese, English, French, Russian, Spanish |

**Chapters:** Partition (1947) · Language Movement (1948–1952) · United Front victory (1954) · Martial law (1958) · Six Points (1966) · Mass uprising (1969) · 1970 election · 7 March 1971 · 25–26 March 1971 · Mujibnagar government · Mukti Bahini · 16 December 1971.

Every painting and video scene shows its date. The paintings and videos are original illustrations, not photographs, and the figures are not portraits of real people.

## Accuracy

The histories and dates were written from widely documented events and checked against public sources, but they are summaries and may contain errors. Where the exact day was uncertain, only the month or year is shown. Disputed figures, such as the war's death toll, are not stated. The translations have not had professional review.

## Contributing to the content

Welcome:
- Corrections to a date, name or fact, **with a reliable source** (book, archive, museum or reputable publication).
- Translation fixes, ideally from a native speaker. Say which language and event.
- Accessibility and usability improvements.
- Suggestions for new events, with dated sources.

Not accepted: copyrighted photographs or texts without permission; hateful content or denial or glorification of atrocities; unsourced claims; tracking or advertising.

To contribute, open an **Issue** with the event, the language and your source. For code or text changes, open a **Pull Request** linked to that Issue.

## Privacy

No analytics, advertising or accounts. The browser stores only whether the download code has been entered, on the visitor's own device. The page loads fonts from Google Fonts.

## Repository layout

```
index.html    the whole site
videos/       60 animated videos, theme00.mp4 … theme59.mp4
README.md
.gitignore
```

Keep the `videos` folder next to `index.html`. The site loads each video as `videos/themeNN.mp4`. Each MP4 also carries all seven caption tracks for players that support subtitles.

## License

*To be chosen by the owner.* Suggested: CC BY-NC 4.0 for the paintings, videos and text, and MIT for the code. Add a `LICENSE` file before accepting outside contributions.

## Contact

Maintainer: *Md. Anisur Rahman* · *add email or WhatsApp here*

## Cloudflare free-tier security integration

The repository includes an opt-in Cloudflare Worker implementation that keeps unlock verification and private media behind server-side controls. The existing GitHub Pages gallery remains fully functional when `API_BASE` is empty.

### Repository components

- `worker/src/index.js` - Worker API for health checks, unlock validation, entitlement cookies and R2 downloads.
- `migrations/0001_init.sql` - D1 tables for hashed codes, entitlements, rate limits and checkout idempotency.
- `wrangler.toml` - Worker, D1 and R2 bindings. Placeholder IDs must be replaced locally and privately.
- `test/` - Security and HTTP behavior tests.

### Owner-side requirements

Create and configure these resources in the Cloudflare account:

1. A D1 database named `mukti_archive`.
2. An R2 bucket named `mukti-archive-private`.
3. A Worker service from this directory.
4. These Worker secrets:
   - `UNLOCK_PEPPER`: random long secret used only for HMAC-hashed download codes.
   - `CAPABILITY_SECRET`: random long secret used for short-lived download capabilities.
   - `ADMIN_TOKEN`: random bearer token used to create codes; never place this in the repository or in `index.html`.
5. Optional: set `PUBLIC_SITE_ORIGIN` to the exact GitHub Pages origin.
6. Set `<meta name="mukti-api-base" content="https://your-worker.example">` in `index.html` only after the Worker and D1 are verified.

Do not commit database IDs, bearer tokens, payment secrets or generated download codes.

### D1 setup

```bash
npm install
npx wrangler d1 create mukti_archive
npx wrangler r2 bucket create mukti-archive-private
```

Update `wrangler.toml` with the D1 database ID returned by `d1 create`. Keep the real value out of source control if it is organization-sensitive; use a local `wrangler.local.toml` pattern or deployment-time environment configuration. With that configured, apply the migration:

```bash
npx wrangler d1 migrations apply mukti_archive
```

Set secrets from an authorized shell:

```bash
npx wrangler secret put UNLOCK_PEPPER
npx wrangler secret put CAPABILITY_SECRET
npx wrangler secret put ADMIN_TOKEN
```

### R2 media layout

Upload private source files using these key names:

```text
paintings/mukti-archive-0001.svg
paintings/mukti-archive-0001.png
histories/theme00.txt
videos/theme00.mp4
```

Numbers `0001` through `1020` identify paintings. The 60 history and video objects use theme numbers `00` through `59`.

### Create a download code

```bash
curl -X POST "https://your-worker.example/api/admin/codes" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"art":1,"code":"ABCDEF123456"}'
```

The Worker stores only an HMAC hash of the code. Return the code to the purchaser out of band through an owner-approved channel.

### Local test and development

```bash
npm test
npm run d1:migrate:local
npm run worker:dev
```

The default GitHub Pages workflow remains a static deployment. No Cloudflare deployment or production secret is configured or triggered by this repository update.
