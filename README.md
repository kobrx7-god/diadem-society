# DIADEM — Render deployment

This project is configured for Render using a Blueprint. The Blueprint provisions the Node web service, a PostgreSQL database, and a generated session secret.

## Deploy as a Render Blueprint

1. Put this `diadem-site` folder at the root of a GitHub repository and push it.
2. In Render, choose **New → Blueprint** and connect that repository.
3. Render reads `render.yaml`. Review the resources and approve creation.
4. Wait for both `diadem-db` and `diadem` to finish provisioning/deploying.
5. Open the `diadem` web service → **Environment**. Confirm `DATABASE_URL` is present and sourced from `diadem-db`, and `SESSION_SECRET` is generated. Do not paste either secret into chat or expose it in frontend code.
6. Open the deployed DIADEM URL and sign in at `/?login=True&type=sg&dragon=ok`.

## If the web service already exists

Deploying a ZIP over an existing service does **not** automatically create a database or attach it. Either create this project as a Blueprint, or create a PostgreSQL database in Render and add its **Internal Database URL** to the existing web service as `DATABASE_URL`. Also ensure `SESSION_SECRET` exists. Save and redeploy.

## Services and environment

`render.yaml` declares:
- Node web service `diadem` (`npm install`, then `node server.js`)
- PostgreSQL database `diadem-db`
- `DATABASE_URL` sourced from the database connection string
- generated `SESSION_SECRET`
- `NODE_ENV=production`

`GEMINI_API_KEYS` is optional; it is not required for authentication or the core website.

## SG accounts

The seeded SG handles are `diadem-sec-01` and `diadem-sec-02`. Their passwords are stored as individual salted scrypt hashes. On a fresh database, the first-run seeding creates the accounts. The included one-time migration updates those two accounts on an already-initialised database.

## Important

A Blueprint file can describe infrastructure, but only Render can provision resources inside your Render account. Someone with access to that account must approve the Blueprint or attach a database to an existing service.
