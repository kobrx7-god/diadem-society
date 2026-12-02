# DIADEM Society site

A public DIADEM Society site and staff workspace, deployed on Render (the Vercel files are kept for reference only and are not updated), using one shared PostgreSQL database for sign-ins, applications and editable content.

## Included

- **Site navigation:** the dark pill-and-circuit links sit in the site header in normal page flow. The active link is red; Training and Notices are included by default. SGs can edit navigation and announcements.
- **50 preset accounts for each role:** 50 EB, 50 Adjudicator and 50 USG profiles, plus the two Secretary-General accounts. Unique first-time passwords are in the separate `DIADEM-staff-logins.csv` file; the site includes only salted password hashes, never the plaintext passwords. Every person is prompted to choose a new password at first sign-in.
- **Applications:** anyone can apply for USG, EB or Adjudicator. Applicants receive a reference for status checks. SGs have a private inbox for search, filters, notes, ratings and decisions; accepting an applicant assigns an unused preset login and generates a one-time password.
- **Training and Notices:** both public pages are linked from the top bar. Notices can be read publicly and are shown as formatted Markdown; USG and SG accounts can publish or edit them and attach files. Training falls back to bundled content if the database is temporarily unreachable.
- **Committees page:** committees live in their own subdirectory, `/committees/` (the list) and `/committees/<slug>/` (one page each). The homepage only shows a "See committees" button. The Secretariat edits them in **Admin → Committees**.
- **Editable site content:** SGs can edit committees, debate topics, documents and custom pages, hide built-in pages or homepage sections, and use the visual block editor, phone/desktop previews and version restore. Unpublished custom pages are removed from navigation, search and the sitemap.
- **Search and operations:** search and the sitemap reflect hidden pages; `/health` reports whether the database is connected; and the SG Activity view logs important changes.
- **DIADEM.ai:** a small public-site chat launcher answers questions using public site information. It is rate-limited by visitor IP and needs at least one key. Paste Gemini and/or OpenRouter keys into `lib/ai-keys.json` (or set `GEMINI_API_KEYS` / `OPENROUTER_API_KEYS`); providers are tried in the order set under `order`, falling back to the next key, model and provider on errors. Visitors are rate-limited per IP (`limits` in the same file: per minute, hour and day, plus a global daily cap). Open `/api/ai` in a browser to see what the server loaded (it never shows the keys).
- **Graceful public fallback:** homepage content, training and seeded custom pages continue to render from bundled content if the database is unavailable. Sign-in, applications and saving edits do require the database.

## Staff accounts and passwords

The handles for the preset profiles are `eb-01` through `eb-50`, `adj-01` through `adj-50`, and `usg-01` through `usg-50`. The two SG handles are `diadem-sec-01` and `diadem-sec-02`.

Keep `DIADEM-staff-logins.csv` private and outside the public website or source-control repository. Distribute each login privately to the intended person, and have them change its password at first sign-in. If the two SG accounts already exist in your database, their current passwords are generally preserved; the CSV notes that the SG passwords only apply to a new database or an account still requiring its first password change. You can securely reset any account from **Admin → Accounts**.

Passwords are not embedded in public HTML. Putting reusable credentials in HTML would let anyone inspect the page source and take over the accounts. The bundled profiles give you the no-manual-account-creation workflow without exposing the passwords to every visitor.

## Publish on Render and Vercel

1. Put the project in one repository connected to both hosts.
2. Create one PostgreSQL database that both hosts can reach. Set its connection string as `DATABASE_URL` in Render and Vercel. Use the same database on both; separate databases do not share edits or applications.
3. Deploy the project to Render using the included Blueprint, and import the same repository into Vercel. Account profiles and initial passwords seed automatically the first time a host reaches a fresh database. No staff-password or session-secret environment variables are required; the shared database keeps the session signing key.
4. Add `GEMINI_API_KEYS` on both hosts only if you want DIADEM.ai enabled for public visitors.
5. Keep `DIADEM-staff-logins.csv` offline/private. Sign in with an SG account, change its password, and test the public training and Notices pages, a sample application, a custom page and an Admin save.

The database must be externally reachable from both providers. A private Render-only database address will not work from Vercel. If the database goes down, the public pages have fallback content; staff sign-in and new applications will pause until the database returns.

## Applications

The public form is at `/apply/` while applications are visible; SGs can hide it, Notices, Training, or homepage sections from **Admin → Pages & look**. Candidates can check application status using their reference and email. SGs review applications at `/applications/`, where they can open or close each role, set a closing date, search and filter the inbox, record private notes, and issue a staff login on acceptance. New submissions appear in the SG inbox and the staff menu shows a new-application count.

Before opening applications, confirm that the consent text and your retention/deletion process meet the school's privacy requirements. The form collects contact details and application responses; do not request sensitive personal information.

## SG visual editor

Open `/admin/` and use **Pages & look** to create or publish pages, reorder sections, preview phone/desktop layouts, and update the nav labels, destinations, announcement, and visibility of built-in pages and homepage sections. Other tabs edit committees, debate topics, training, documents and staff accounts. Uploaded files for public pages are public and limited to 4 MB.

The Schedule, Executive Board and Resources pages are editable starter pages. Add confirmed dates, appointments and school-approved registration/privacy information before public promotion; no real dates or appointments have been invented.

## Committees (`/committees/`)

Committees are no longer part of the homepage. The homepage section is a heading and one **See committees** button; everything else is at `/committees/` and `/committees/<slug>/`.

- **Who edits it:** Secretaries-General, in **Admin → Committees** (`/admin/#committees`). When an SG is signed in, the public Committees pages show **Edit committees**, **Add a committee** and **Edit this committee** buttons that open the right place in Admin. Visitors never see those buttons.
- **What they can change:** abbreviation, page path (the `<slug>` in the URL), name, subtitle, type, introduction, card summary, level, About, what it does, how it runs, what to prepare, agenda topics, quick facts, extra notes, French and Hindi card text, display order and a **Hide from public list** switch. Changes appear straight away; there is nothing to redeploy. Every save keeps the previous version, which can be restored from the same screen.
- **Adding a committee:** **Add a committee** creates the card on the list and its page at `/committees/<slug>/`. Sections left empty are simply not shown. A blank card summary falls back to the start of the introduction.
- **Hidden committees:** hidden ones disappear for visitors (and are left out of search and the sitemap), but SGs can still open them to preview, marked **Hidden**.
- **Hiding the whole thing:** in **Admin → Pages & look**, hiding *Committees* removes the `/committees/` pages, the nav item and the homepage section together.
- **Old links:** shared links such as `/#committee-unsc` redirect to `/committees/unsc/`, and a saved menu item that pointed at the old homepage section is updated to `/committees/` automatically.
- **Without a database:** `/committees/` falls back to the bundled starter committees in `lib/seed-committees.json`, like the other public pages.
- **Files:** `lib/committees-page.js` (renders the pages), `public/assets/committees.css` (styles), and a `/committees` route in `server.js` and `vercel.json` (Render and Vercel both serve it).

## Configuration

- `DATABASE_URL` — the single required connection setting for persistent accounts, applications and shared edits.
- `DATABASE_URL` — Postgres connection string (Supabase, Neon, Render…). `SUPABASE_DB_URL`, `POSTGRES_URL` and a few other names are also recognised, or put the URL in `lib/database.json`. For Supabase on Render use the Session pooler string. Open `/health` to see whether the database is connected.
- `GEMINI_API_KEYS` — optional server-side Google AI keys (comma-separated), merged with `lib/ai-keys.json`. `OPENROUTER_API_KEYS` / `OPENROUTER_MODELS` work the same way.
- `GEMINI_MODELS` — optional model preference list.

Registration information includes personal details. Publish the privacy information and consent text required by your school before accepting sign-ups.

## Cursors

The whole site uses one cursor pack (from `tools/cursors/cur.zip`), on every page, in every state.

- `public/assets/cursors.css` (generated) embeds every cursor image and defines a variable for every CSS cursor keyword (`--cur-pointer`, `--cur-grab`, `--cur-not-allowed`, ...), and sets the pack's arrow on `<html>`. `public/assets/cursors.js` plays the animated Busy/Working cursors from one sprite sheet, `public/assets/cursor-anim.png`. The site must stay under 100 files, so cursors are embedded rather than stored one file each.
- **Never write a raw cursor keyword.** Use `cursor: var(--cur-pointer, pointer);`. Every page and every page template must load `/assets/cursors.css`.
- `npm run check:cursors` fails if either rule is broken. To block bad deploys, make it part of the build (e.g. Render `buildCommand: npm install && npm run check:cursors`).
- To change or re-export the pack, replace `tools/cursors/cur.zip` and run `python3 tools/cursors/build-cursors.py` (needs Pillow).

## Notes

- Render runs `node server.js`. Vercel uses the included function routes and rewrites. Both must point at the same database to share content.
- I could not test a live sign-in or database save without your hosted database. `/health` shows whether each deployment can reach it.
- The font files include Apple SF Pro and New York. Verify the rights to host them publicly before launch.


## Sessions (public display, staff controls)

- `/sessions/` is open to everyone: the home page and the **Committee Display** (MUN) and **Debate Display** (BP). It follows the controls live (it polls `/api/sessions` every couple of seconds).
- **Controls** are per house. MUN controls: Secretary-General and Executive Board. BP controls: Secretary-General and Adjudicators. Under-Secretaries-General and everyone else get the display only. The API enforces this, not just the page.
- Staff sign in with their normal site account (handle and password). The old shared Secretariat password and the hard-coded accounts are gone.
- Visitors only see the MUN committee and BP rounds that are on air, running or finished. Upcoming rounds stay private, and judges' marks stay hidden until the committee is closed (MUN) or every judge has sealed (BP).
- Data lives in the `session_docs` table, created automatically on first start. Nothing is migrated from the old browser-only version of the page.

## Committee cards

`/committees/` shows two-sided cards. In **Admin, Committees** upload a **Card front picture** and, optionally, a **Card back picture** (PNG, JPG, WebP or AVIF under 4 MB each, portrait about 3:4 works best). Cards flip on hover, on keyboard focus, and on the first tap on phones. With no back picture the back shows the abbreviation, name, summary and a link; with no front picture the front is a plain card with the abbreviation.

## Staff controls in the top bar

Signed-in SG, EB and Adjudicator accounts get a **Controls** pill in the site's top bar (next to Sessions). On the controls page the house switch (only the houses the account may run), a Display shortcut, Settings and the connection status sit in that same bar, so there is no second header. The bar is `public/assets/onediadem.js`; a page can add its own items with `window.ODBar.set([...])`.


## Editing the site in place (Secretariat)

Secretaries-General see an **Edit site** button in the top bar. Switching it on keeps the site exactly as visitors see it and adds controls where you hover (or tap on a phone):

- **Custom pages:** Edit, Add below, Duplicate, move up/down and Delete on every block, plus + Add block and Page settings (title, path, description, published, show in menu, delete page).
- **Committees:** Edit, Hide/show, Duplicate, move and Delete on each card or committee page, and + Add committee.
- **Documents** on the Society page, **Training modules** and the **wording** of the Society page (hover any text and choose Edit text; Back to original undoes it).
- **+ New page** creates a page at any path. A path with a slash such as `guides/chairs` becomes `/guides/chairs/`.
- **Menu** edits the top navigation.

Notices already have their own Edit / New notice buttons for USG and SG. Everything saves through `/api/admin`, so only an SG account can change things even if someone loads `edit.js` by hand. The editor is `public/assets/edit.js`; it loads only when Edit site is switched on. Pages mark what is editable with `data-oe` attributes, which only the Secretariat is sent. Admin still works for everything else, such as accounts, applications and history.

### Edit everything, copy / cut / paste, and page paths

With **Edit site** on, every public page (Society page, committees, Training, Notices, Allotments, Apply and custom pages) is editable, not just the parts marked up for the editor:

- **Any text, link, button or picture.** Hover it and choose Edit (or double-click text). **Clicking a link or button edits it instead of following it**; hold Ctrl, Cmd or Shift to follow it, and the menu pills still navigate. Change the wording, the destination path or address (with a "choose a page on this site" picker), a picture and its description, a box's hint text, or make a plain button open an address. Choose *This page only* or *Every page*, and *Only this one* when identical text appears several times. **Back to original** removes the change. Select parent steps up from text to its block or card.
- Text and links inside a **page block** are written into the block itself, exactly as if you had used the block's Edit form. Everything else is saved as an **override** (stored in the settings, edited through `/api/admin?e=override`, applied in every visitor's browser by `onediadem.js`). Overrides match the original value, so they survive the page re-rendering. Wording on the Society page that has a translation key still uses the language-aware editor.
- **Copy, Cut and Paste** on blocks, committees, documents and training modules, via the toolbar or **Ctrl/Cmd + C, X, V** while hovering. The clipboard lives in the browser (and is also written to the system clipboard as JSON, so it can be pasted on another device). Paste adds after the hovered item, fixes duplicate committee slugs and abbreviations automatically, and a copied block can be pasted onto any custom page. Cut keeps the item on the clipboard so Paste puts it back.
- **Paths** (dock button) moves a built-in page, for example Notices to `/bulletin/`. The old address redirects, and the menu, header buttons, search index and sitemap follow. Names must be one word of lowercase letters, numbers and dashes, and cannot clash with a custom page or another built-in.
- The staff tools (Admin, Placards, Registrations, Applications, Sessions) are never altered by overrides.

## Allotments (`/allotments/`)

Members enter their **member ID** (the `DIA-0007` number on their card) and see their **MUN** and **Debate Union** allotment for the week. Nothing else about the member is returned, and unknown IDs look identical to members with nothing allotted, so the form cannot be used to find out who is registered (lookups are also rate-limited per address).

Secretaries-General get a **Manage** tab on the same page: pick a week (Monday to Sunday, measured in `SOCIETY_TZ`, default `Asia/Kolkata`), fill in MUN committee/portfolio and DU position (OG/OO/CG/CO)/round/room per member, plus More for when, venue, partner, motion and a note. **Import CSV** (header row with `Member ID`, `House`, then any fields; Check shows problems before importing), **Export CSV**, **Copy from another week**, **Clear week**, and a note shown above the week. A week is invisible to members until you press **Publish**. If this week is not published, members see the next published week. Data lives in `allotments` and `allotment_weeks`; the API is `api/allotments.js`, rules and CSV parsing are in `lib/allot.js`. Allotments are removed automatically when a member is deleted.

## Member registry checks

`lib/registry.js` is the single definition of a valid registration. The form submission is validated on the server (name characters and length, email shape, phone digits, grade list, section, experience, counts, consent), control and hidden characters are stripped, and the same name with the same email cannot be registered twice (a retry of the same submission still returns the same ID). The duplicate message never reveals the existing ID. Staff get **Validate registry** on the Registrations page: missing or invalid emails, people registered twice, shared emails and phones, odd grades, stray spacing and capitals, and allotments left behind by deleted members. Secretaries-General can apply the safe mechanical fixes in one click, edit a member, and every CSV export neutralises spreadsheet formulas.

## Secretaries-General creating Secretaries-General

Accounts > **+ Secretary-General** creates another SG account with the next free `diadem-sec-NN` handle (or one you choose) and a generated one-time password that must be changed at first sign-in. The acting SG must type their **own password** to confirm, and the same confirmation is required to promote an existing account to SG. Both are written to the Activity log. An SG can also delete another SG account; the last SG account can never be removed.


## reCAPTCHA v3 and `/restricted/`

- **Keys:** `lib/recaptcha.json` holds the site key (public), the secret key (server only; keep the repo private), `minScore` and the editable `notice` line. `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_MIN_SCORE` and `RECAPTCHA_NOTICE` env vars override the file.
- **Entry check only:** the check runs once when a visit starts (`public/assets/recaptcha.js` posts to `/api/gate`). A pass sets a signed 12-hour `od_human` cookie. Sign-in, registration and applications require that cookie (otherwise they answer "still verifying, try again"); they no longer run a check of their own.
- **Bots:** a failed entry check sets a one-year `od_restricted` cookie, is logged in SG Activity, and from then on every page sends that browser to `/restricted/`.
- **Badge and notice:** the floating badge is hidden by CSS (also in the site stylesheets). Google requires a notice instead, shown under the sign-in, registration and application forms. Edit it in `notice` (`{privacy}` and `{terms}` become Google's links; missing ones are added automatically).
- **Banned accounts (staff and members):** in **Admin > Accounts** tick **Banned**. After a correct password the person is sent to `/restricted/`, and every page they open redirects there until an SG unticks it. SGs cannot ban themselves or the last active SG.
- **`/restricted/`:** reachable only by banned accounts and flagged bots. Secretaries-General can open it to preview (`?r=bot` for the bot version); everyone else is bounced to `/`. `/restriced/` redirects to it. **Appeal this decision** is a `mailto:` link to secretariat.diadem.society@gmail.com with a prefilled subject and body.

## Accounts

- **Defaults:** only the two Secretaries-General ship with the code. The old 150 preset EB/Adjudicator/USG logins are removed on the next start (any that were already handed out are kept). Create accounts in **Admin > Accounts**, or accept an application, which creates one.
- **Wings:** Executive Board accounts belong to MUNSoc and Adjudicators to the Debate Union. In Sessions, EB can only run and see MUN panels, Adjudicators only BP (Debate Union), and each is kept off the other's panels. The SG sees everything.
- **Members:** registering creates a `DIA-XXXXXX` member account (handle `dia-000007`, shown once with a one-time password on the success screen). **Admin > Accounts > Create member accounts** does the same for people who registered earlier and downloads a CSV of their one-time passwords. Members can sign in from the top bar, change their handle and password, and download their card again. Members have no staff pages. They can be banned and unbanned like anyone else.
- **Handles are customisable:** by the person (account menu) and by an SG (Admin). 3-31 characters, lowercase letters, numbers and dashes; names that look like member IDs are reserved. Session panel assignments survive a rename.
- **Member card:** portrait card (54 x 85.6 mm PDF) built in `public/index.html`: a frame of the homepage live background, the DIADEM logo in the centre, the mirrored "member" word, `Name: Full Name (8C)`, `Member ID: DIA-XXXXXX`, a QR of the ID and "DIADEM Society" at the bottom.

## Graphics modes (`?graphics=simple`)

Heavy visuals (the WebGL live background, click sparks, the rotating globe, count-up and typing animations, hover tilt, blur) can be switched off with a URL parameter. The logic is the block at the top of `public/assets/onediadem.js`, which loads first on every page.

- `?graphics=simple`: static gradient background, no canvases, no animations, no blur.
- `?graphics=full`: always full graphics, even on a weak device (the choice is remembered).
- `?graphics=auto`: forget any saved choice and detect again.
- **Automatic switch:** with no parameter, a device with data saver on, 2 GB of memory or less, or two CPU cores or fewer starts in simple mode, and the address becomes `?graphics=simple`. On the homepage, a device with no WebGL, a software renderer, or a poor measured frame rate (median frame over about 45 ms during the first seconds) is redirected once to `?graphics=simple`. The mode is saved in the browser so other pages stay simple.
- Simple mode reuses the site's existing reduced-motion behaviour, so private pages calm down too. The member card still renders the live-background frame when it is downloaded.

## DIADEM.ai providers

`api/ai.js` tries providers in the order given by `order` in `lib/ai-keys.json` (default `groq`, `gemini`, `openrouter`). A provider with no real key is skipped. Within a provider it tries each model, then each key, and moves on when one is rate-limited, revoked, decommissioned or slow.

- **Groq:** put a key from console.groq.com/keys (starts with `gsk_`) under `"groq"`, or set `GROQ_API_KEYS`. Default models: `llama-3.3-70b-versatile`, `openai/gpt-oss-120b`, `llama-3.1-8b-instant`; override with `{"keys": [...], "models": [...]}` or `GROQ_MODELS`. Groq publishes its current model list at console.groq.com/docs/models.
- Open `/api/ai` to see which providers loaded and how many keys each has (never the keys). The Render logs print an `ai:` line for each failed attempt.

## Publications, Awards & Recognition, Knowledge Library

Three public sections, added to the main navigation and the sitemap. They use the existing accounts, database, file store (`/api/files`, public files up to 4 MB), nav and styling. All writes need an SG account (checked on the server); visitors only ever see published content. SGs manage everything in **Editorial studio** (`/editorial/`, also in the staff menu).

- **Publications** (`/publications/`): an editorial journal with eight editable categories, a lead story and side columns, signed articles with cover, subtitle, author, date, markdown body, a photo gallery with captions, credits and a lightbox (shown first for Photojournalism), and drafts that only SGs can preview.
- **Awards & Recognition** (`/awards/`): a roll of honour grouped by year, with search and category, event and year filters, optional certificates (image or PDF), editable categories, and a tool to rename an event or recipient across all records.
- **Knowledge Library** (`/library/`, books at `/library/<slug>/`): bookcases with spines, shelf plates and a shelf view of covers, a reading interface with chapters, references, related books and progress, and **the Librarian**. Departments, categories (each starts with Shelf 01), shelves, books and tags are all managed in the studio.
- **The Librarian** (`lib/librarian.js`) is a plain algorithm, no AI service: it drops filler words, stems the rest, expands shortcuts (BP, RoP, IHL, POI...), scores each published book by where the words appear (title, tags, section names, chapter titles, description, text) with phrase and typo bonuses, and answers with `Department → Category → Shelf NN`. Locations are read from the database on every search, so moving a book or renumbering a shelf changes the answer at once, and new or edited books are searchable immediately. "Show on shelf" walks the visitor to the book's spine.
- **Starter content:** the first start adds 4 departments, 20 books and the category lists, plus one introductory article, only into an empty library (`lib/editorial-seed.js`). SGs can edit or delete all of it. No awards are pre-filled.
- Data lives in `ed_*` and `lib_*` tables, created automatically.
