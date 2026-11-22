# DIADEM Society site

A trilingual public Society site and staff workspace, designed to run on Render or Vercel. The public Society page, open training library, registration form, staff tools and visual page editor are part of the same project.

## What changed in this version

- **Training is open to everyone.** `/training/` and its modules can be read without signing in.
- **Secretary-Generals can edit every committee**, including the five committees that used to be fixed in the home page. Committee descriptions, agenda topics, procedure, preparation notes, facts, public visibility, order and French/Hindi card labels are editable.
- **British Parliamentary motion bank is editable.** Each entry can include a format, category, info slide, order and visibility. Updates appear in the public practice room and on Resources pages without a code change.
- **Visual page editor:** create a page, drag its sections into order, edit text and images in forms, preview desktop or phone size, and publish. Add nested paths such as `/conference/teams/`. The public Schedule, Executive Board and Resources pages are included as editable starts. They intentionally do not invent event dates or staff appointments.
- **Screenshot-inspired top bar:** a single-row, horizontally scrollable set of dark pill links with a fine gold circuit pattern and a pink active link. SGs can change its labels, links, order and visibility, plus an announcement banner and Register button.
- **Edit history:** earlier saves are kept so SGs can restore a previous version.
- **Shared data:** the Render and Vercel copies read and write the same PostgreSQL database when configured with the same `DATABASE_URL`. Admin changes then appear on both sites immediately. Push code changes to the same GitHub repository connected to both hosts to publish the same version on both.

## Existing Secretary-General accounts

The first database setup creates these two SG accounts (the original project already seeds them):

| Handle | Name | Role |
| --- | --- | --- |
| `diadem-sec-01` | Anmol Kabra | Secretary-General |
| `diadem-sec-02` | Khushagra Singh | Secretary-General |

Both accounts require a password change at first sign-in. For a **new database**, set two different, strong values of at least 16 characters for `SG_INITIAL_PASSWORD_1` and `SG_INITIAL_PASSWORD_2` before the first database request. They are hashed before storage and are not kept in the source files. Keep them in your approved password manager and change them at first sign-in. If these accounts already exist in your database, their passwords are not overwritten by this update; reset any legacy initial passwords before sharing the site. New and changed passwords must be at least 16 characters.

A visible **Staff sign in** button is on the public top bar. The role choice is checked against the account; it is not an access grant. The Admin editor remains SG-only.

## Publishing on both hosts with shared updates

1. Push this project to one private GitHub repository.
2. Create one PostgreSQL database reachable from both Render and Vercel (for example, an external Neon or Supabase database). Copy its connection string.
3. Before the first request to a new database, set two unique 16+ character values for `SG_INITIAL_PASSWORD_1` and `SG_INITIAL_PASSWORD_2` in Render's environment settings. Connect the same repository to Render and deploy the Blueprint. Set `DATABASE_URL` to the shared database URL. Render generates `SESSION_SECRET` for the first deployment; copy its exact value into Vercel as well.
4. Import the same repository into Vercel. Set the **same** `DATABASE_URL`, `SESSION_SECRET`, `SG_INITIAL_PASSWORD_1` and `SG_INITIAL_PASSWORD_2` values there. Add `GEMINI_API_KEYS` if DIADEM.ai should be enabled.
5. Push code changes to GitHub so both deployments update. Content saved through Admin is shared through PostgreSQL and normally appears on the other host as soon as the page is refreshed.
6. In each host's environment settings, add `GEMINI_API_KEYS` if the server-side DIADEM.ai assistant is needed. It is optional; the rest of the site works without it.
7. Visit each public URL, complete the password change for both SG accounts, test training, a registration, a custom page and the Admin save flow.

`DATABASE_URL` must be externally reachable from both hosts. A Render-only managed database using its private/internal URL will not be reachable from Vercel, and separate Render/Vercel databases will **not** share updates. Do not paste credentials into source files or commit `.env` files.

## SG visual editor

Open `/admin/` and choose **Pages & look**:

- **Create a page** and pick a starter layout. Use a URL path such as `resources`, `schedule`, or `conference/teams`.
- Add headings, formatted text, images, links, cards, people, schedules, callouts, FAQs, countdowns, video, statistics, live committee lists, live BP motion lists, or dividers.
- Drag blocks to reorder them or use the up/down buttons. The preview can switch between desktop and phone widths.
- Click **Save changes**. Only published pages are public. Existing pages are available under the link list and can also be added to the top bar.
- Upload a PNG, JPG, WebP or AVIF picture, or a PDF / Office document up to 4 MB. Uploaded files are public. You can also provide an HTTPS image address.
- **Site navigation & announcement** controls the public top bar, announcement and Register link. Use relative links such as `/#register` for the public home page, or `/schedule/` for an editor page.

Committee and debate topic edits are in their own tabs. Training modules can be edited in **Training** and are public. The Documents tab manages additional public documents; the original five long-form documents remain part of the Society page.

## Staff roles

| Role | Main access |
| --- | --- |
| EB | Training, Sessions, Notices (read), DIADEM.ai |
| Adj | Training, Notices (read), DIADEM.ai |
| USG | Staff pages, Placards, Registrations, publish notices and upload notice attachments |
| SG | Everything, including accounts and all public site editing |

## Configuration

- `DATABASE_URL` — shared PostgreSQL connection string.
- `SESSION_SECRET` — long random session-signing secret; use the same value on both hosts.
- `SG_INITIAL_PASSWORD_1` and `SG_INITIAL_PASSWORD_2` — unique 16+ character passwords for the first creation of the two SG accounts. Required only before seeding a new database; never store them in code.
- `GEMINI_API_KEYS` — optional comma-separated Google AI keys, server-side only.
- `GEMINI_MODELS` — optional comma-separated model preference list.

Registration information includes personal details. Publish a privacy notice with the retention/contact details your school requires, and confirm the registration consent text is approved before opening sign-ups.

## Notes

- Render runs `node server.js`; Vercel routes dynamic pages through `api/page.js` and serves the same static assets.
- Fonts currently include Apple SF Pro and New York font files. Verify your rights to publicly host those fonts before production.
- Uploaded notice attachments are stored in Postgres. Large attachment downloads are more suitable on Render because of Vercel response-size limits.
- The page editor only embeds HTTPS video from YouTube, Vimeo or Google Drive. External image/video providers may apply their own privacy policies.
