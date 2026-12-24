# Mukti Archive Cloudflare Security Audit

## Status

Implementation is complete for local review. It has not been deployed to Cloudflare or pushed to `main`.

## Findings summary

| # | Severity | Status | Area |
|---|----------|--------|------|
| 1 | High | Resolved | Private R2 downloads now fail closed and do not fall back to local generated downloads when `API_BASE` is configured |
| 2 | Medium | Resolved | D1 rate limiting is now a conditional atomic upsert |
| 3 | Medium | Resolved | Unlock and admin JSON handlers reject null and non-object bodies |
| 4 | Medium | Resolved | Payment routes fail closed with `503 payment_not_configured` until an owner-approved provider is configured |
| 5 | High | Resolved | Cross-origin mode uses `SameSite=None; Secure` in production |
| 6 | Medium | Resolved | Entitlements use a random HttpOnly browser subject cookie instead of a changeable IP address |

## Controls

- Download codes are stored only as HMAC-SHA256 hashes with `UNLOCK_PEPPER`.
- Admin code creation requires `ADMIN_TOKEN`.
- Entitlements and 15-minute capability cookies are checked before R2 access.
- D1 parameter binding prevents SQL injection.
- Cross-origin mutations require an exact `PUBLIC_SITE_ORIGIN`.
- Private R2 objects are not exposed as public bucket URLs.
- The existing static gallery and browser-generated SVG/PNG downloads remain unchanged when `API_BASE` is empty.

## Local validation

- 14 automated tests pass.
- A fresh temporary D1 database applied `0001_init.sql` successfully.
- Live local endpoints passed health, CORS, malformed JSON, unauthorized admin, wrong-code, private R2, and rate-limit checks.
- Existing `index.html` JavaScript syntax passes validation.

## Remaining owner work

1. Create the D1 database and R2 bucket.
2. Replace `database_id` in `wrangler.toml`.
3. Set `UNLOCK_PEPPER`, `CAPABILITY_SECRET`, and `ADMIN_TOKEN`.
4. Set the exact public GitHub Pages origin.
5. Upload private R2 objects.
6. Configure `<meta name="mukti-api-base" content="">` with the deployed Worker origin only after approval.
7. Obtain an owner-approved payment provider and implement it separately if payments are required.
