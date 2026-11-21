# DIADEM site (Render / Vercel)

One site, one account system, four staff roles. Public visitors see only the Society page; everything else is behind sign-in.

## Roles (no delegate accounts)
| Role | Opens |
|---|---|
| **EB** Executive Board | Training, Sessions, Notices (read), DIADEM.ai |
| **Adj** Adjudication | Training, Notices (read), DIADEM.ai |
| **USG** | all of the above + Placards, Registrations, post notices |
| **SG** Secretary-General | everything, including **Admin** (accounts + site editor) |

Change who can open what in one place: `ACCESS` / `WRITERS` in `lib/core.js`.

## Signing in
There is no sign-in button. Open the page with
`/?login=True&type=<eb|adj|usg|sg>&dragon=ok`
(`type` must match the account's role). Accounts are created only by an SG in **Admin > Accounts**.
First run creates two SG accounts, `@diadem-sec-01` (Anmol Kabra) and `@diadem-sec-02` (Khushagra Singh), with the default password you gave me. Both must change it at first sign-in.

Passwords are stored only as salted scrypt hashes. Five wrong tries lock an account for 15 minutes. Sessions are signed HttpOnly cookies.

## Environment variables
- `DATABASE_URL` (Render) or `POSTGRES_URL` / `POSTGRES_PRISMA_URL` (Vercel): PostgreSQL connection string. A database is required for accounts, sessions, notices, uploads and registrations.
- `SESSION_SECRET`: optional on Vercel; DIADEM derives a stable signing key from the server-side database connection string when omitted. Render generates a dedicated secret automatically.
- `GEMINI_API_KEYS`: optional, comma-separated Google AI API keys. DIADEM.ai stays unavailable until supplied; the rest of the site and account system work without it. Keys remain server-side.
- optional `GEMINI_MODELS`: comma-separated model list, tried in order (default `gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite`)

## Deploy
- **Render (recommended, one Blueprint):** push this folder to a GitHub repository, then in Render choose **New > Blueprint** and select the repository. `render.yaml` provisions the web service, PostgreSQL database and session secret. No Gemini key is required for deployment.
- **Vercel:** import this folder as a project (framework: Other). Connect a PostgreSQL provider such as Neon from the Vercel Marketplace and ensure its connection string is exposed as `POSTGRES_URL` (or `POSTGRES_PRISMA_URL`). No separate `SESSION_SECRET` is required, although setting one is recommended. Vercel cannot provision an external database from this ZIP alone, so the database integration requires one-time account-owner approval.

The API handlers are compatible with Vercel Node functions and the Express server entry point is used by Render. Both platforms serve the same `public/` and `private/` site assets..

## What the SG can edit in Admin
Accounts, committees and agenda topics, debate motions, documents, Training modules. New committees, motions and documents appear on the public Society page at once. The five built-in committees and four built-in documents are part of the page itself and are not editable from Admin.

## Notes
- Fonts (only these four): Anthropic Serif Display Extrabold, Anthropic Serif Text Regular, SF Pro, New York, served from `/assets/fonts`. SF Pro is trimmed to Latin and symbols. Devanagari (Hindi) is in none of them, so Hindi text uses the device font.
- Notices, uploads and registrations are stored in Postgres. Vercel caps a single response at 4.5 MB, so very large attachments download best through Render.
- SF Pro and New York are Apple fonts; check their licence allows public web hosting.
