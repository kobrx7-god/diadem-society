# DIADEM Society site

A public DIADEM Society site and staff workspace for Render or Vercel, using one shared PostgreSQL database for sign-ins, applications and editable content.

## Included

- **Site navigation:** the dark pill-and-circuit links sit in the site header in normal page flow. The active link is red; Training and Notices are included by default. SGs can edit navigation and announcements.
- **50 preset accounts for each role:** 50 EB, 50 Adjudicator and 50 USG profiles, plus the two Secretary-General accounts. Unique first-time passwords are in the separate `DIADEM-staff-logins.csv` file; the site includes only salted password hashes, never the plaintext passwords. Every person is prompted to choose a new password at first sign-in.
- **Applications:** anyone can apply for USG, EB or Adjudicator. Applicants receive a reference for status checks. SGs have a private inbox for search, filters, notes, ratings and decisions; accepting an applicant assigns an unused preset login and generates a one-time password.
- **Training and Notices:** both public pages are linked from the top bar. Notices can be read publicly and are shown as formatted Markdown; USG and SG accounts can publish or edit them and attach files. Training falls back to bundled content if the database is temporarily unreachable.
- **Committees page:** committees live in their own subdirectory, `/committees/` (the list) and `/committees/<slug>/` (one page each). The homepage only shows a "See committees" button. The Secretariat edits them in **Admin → Committees**.
- **Editable site content:** SGs can edit committees, debate topics, documents and custom pages, hide built-in pages or homepage sections, and use the visual block editor, phone/desktop previews and version restore. Unpublished custom pages are removed from navigation, search and the sitemap.
- **Search and operations:** search and the sitemap reflect hidden pages; `/health` reports whether the database is connected; and the SG Activity view logs important changes.
- **DIADEM.ai:** a small public-site chat launcher answers questions using public site information. It is rate-limited by visitor IP and requires `GEMINI_API_KEYS`; without that setting, the chat explains that it is not configured.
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
- `GEMINI_API_KEYS` — optional server-side Google AI keys.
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
