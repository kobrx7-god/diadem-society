# OneDIADEM site

Five DIADEM pages in one project, linked together, with one shared account (sign in once, works on every page).

    public/index.html            Society (home)         public/sessions/   Sessions
    public/training/             Training               public/placards/   Placards
    public/notices/              Notices                public/assets/onediadem.js   account widget + page switcher
    api/account.js               sign up / sign in / sign out / session (Postgres)
    server.js + render.yaml      Render                 vercel.json        Vercel

## Environment variables (both hosts)
- `DATABASE_URL`: any Postgres (Render Blueprint creates one; on Vercel add Neon from the Marketplace)
- `SESSION_SECRET`: long random string (Render generates it; on Vercel set it yourself)
- `SECRETARIAT_KEY`: the existing Secretariat password. Anyone who enters it when creating an account becomes Secretariat, and Secretariat sessions open the Placards, Sessions and Notices gates automatically.

## Deploy
- **Render:** push to GitHub, New > Blueprint, pick the repo, fill in `SECRETARIAT_KEY`.
- **Vercel:** import the repo (framework: Other), add the three variables, deploy.

## Still needed
- `public/training/`: add `style.css`, `app.js` and `fonts.css` (the Google Fonts stylesheet). They were not in the upload, so Training shows only its saved home screen, unstyled.
- Notices: the page calls `/api/notices` and `/api/files`, which lived on Netlify Database. Those two endpoints need porting; until then the board can't load or save notices.
