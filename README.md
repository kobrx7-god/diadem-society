# DIADEM site (Render / Vercel)

One site, one staff account system, four staff roles. Members register for membership but do not receive portal accounts. Public visitors see the Society page; staff portals are behind sign-in.

## Roles (no delegate accounts)
| Role | Opens |
|---|---|
| **EB** Executive Board | Training, Sessions, Notices (read), DIADEM.ai |
| **Adj** Adjudication | Training, Sessions (including BP Debate), Notices (read), DIADEM.ai |
| **USG** | all of the above + Placards, Registrations, post notices |
| **SG** Secretary-General | everything, including **Admin** (accounts + site editor) |

Change who can open what in one place: `ACCESS` / `WRITERS` in `lib/core.js`.

## Signing in
Staff accounts use the DIADEM account bar and Dashboard. Open the page with
`/?login=True&type=<eb|adj|usg|sg>&dragon=ok`
(`type` must match the account's role). Accounts are created only by an SG in **Admin > Accounts**.
First run seeds exactly two Secretary-General accounts, `@diadem-sec-01` (Anmol Kabra) and `@diadem-sec-02` (Khushagra Singh), with the default password you gave me. Both must change it at first sign-in. Members do not have staff accounts. Every staff account can change its password in Dashboard.

Passwords are stored only as salted scrypt hashes. Five wrong tries lock an account for 15 minutes. Sessions are signed HttpOnly cookies.

## Environment variables
- `DATABASE_URL`: any Postgres (Render Blueprint creates one; on Vercel add Neon from the Marketplace)
- `SESSION_SECRET`: long random string (Render generates it)
- `GEMINI_API_KEYS`: your free-tier Google API keys, comma-separated. Server-side only; never sent to the browser.
- optional `GEMINI_MODELS`: comma-separated model list, tried in order (default `gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite`)

## Deploy
- **Render:** push to GitHub, New > Blueprint, pick the repo, paste `GEMINI_API_KEYS`.
- **Vercel:** import the repo (framework: Other), add the three variables, deploy.

## What the SG can edit in Admin and the graphical site editor
Accounts (all staff roles), committees and agenda topics, debate motions, documents, Training modules, plus graphical text/style editing on site pages. New committees, motions and documents appear on the public Society page at once. The five built-in committees and four built-in documents are part of the page itself and are not editable from Admin.

## Notes
- Fonts (only these four): Anthropic Serif Display Extrabold, Anthropic Serif Text Regular, SF Pro, New York, served from `/assets/fonts`. SF Pro is trimmed to Latin and symbols. Devanagari (Hindi) is in none of them, so Hindi text uses the device font.
- Notices, uploads and registrations are stored in Postgres. Vercel caps a single response at 4.5 MB, so very large attachments download best through Render.
- SF Pro and New York are Apple fonts; check their licence allows public web hosting.
