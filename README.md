# DIADEM Society and OneDIADEM

One small Node server (no dependencies) runs every DIADEM site and the OneDIADEM account system.

## Sites
| Site | Who can open it |
|---|---|
| main (home, sign in, sign up) | everyone |
| committees (list, next committee) | everyone |
| du, page `/about` (about BP debate) | everyone |
| training, sessions, munsoc, du, allotments, newsletter, forum, applications | OneDIADEM account holders |
| eb (dashboard, `/controls`) | EB members |
| adjudication (dashboard, `/controls`) | adjudicators |
| secretariat (dashboard) | secretariat, with per-person permissions |

Anything a visitor is not allowed to open returns a plain "Page not found". There are no links to it.

## Run locally
`SECRETARIAT_EMAILS=you@example.com node server.js`, open http://localhost:3000. Sites live in folders locally (`/sessions`, `/eb`, ...).
Sign up with that email first: it becomes secretariat with every permission.

## Deploy for free (Render + Upstash)
This is a dynamic site, so it runs as a Render **Web Service** on the free plan. Render's free plan has no permanent disk, so accounts are saved in a free Upstash Redis database instead.
1. Upstash: create a free account and a free Redis database. Copy its REST URL and REST token.
2. Push this folder to GitHub. In Render choose New, Blueprint (or New, Web Service), pick the repo, and keep the Free plan.
3. Set three environment variables: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `SECRETARIAT_EMAILS` (the secretariat emails, comma separated).
4. Open the site and sign up with those emails first. They become secretariat with every permission.

Good to know on the free plan:
- The service sleeps after about 15 minutes with no visitors, and the first visit afterwards takes up to a minute. A free uptime pinger on `/healthz` keeps it awake if you want that.
- The live displays reset when the service restarts. Accounts, documents, forum and everything else are saved.
- If the database cannot be reached at start-up the server stops instead of running empty, so it never overwrites your data.
- Sites are folders on your `onrender.com` address (`/sessions`, `/eb`, ...). Real subdomains need a domain you own, which is not free. If you get one later, add it and `*.yourdomain` on the service, then set `DOMAIN=yourdomain`.

## Roles
Secretariat permissions: members (see registrations), content (edit documents), committees (committees, next committee, portfolios, topics), allot, news, apps, forum, admin (change roles).
EB and adjudicator roles are granted by approving an application, or by an admin on the Registrations page.

## Content you still need to add
The RoPs, policies, constitutions, about pages and training lessons start empty. Sign in as secretariat, then Dashboard, Documents.
