# NutriLens

NutriLens is a React Native and Expo app for logging meals and tracking calories, macros, and progress. The TypeScript REST API connects the app to PostgreSQL through Prisma. The workspace includes a mobile user interface, an administrator interface, migrations, demo data, tests, and local Docker services.

## Run locally

Install Node.js 22.13 or newer and Docker with Compose. In the project folder, run:

```powershell
npm ci
npm run setup
docker compose up --build -d
npm run web
```

Open the Expo URL printed in the terminal. The API health check is at [localhost:4000](http://localhost:4000/api/v1/health). Check startup logs with `docker compose logs -f backend`.

| Local demo account | Email | Password |
| --- | --- | --- |
| User | `user@nutrilens.test` | `NutriLensUser123!` |
| Administrator | `admin@nutrilens.test` | `NutriLensAdmin123!` |

Public registration creates ordinary users. The seeded administrator can create, view, edit, suspend, reactivate, and delete ordinary accounts. Demo seeding is for a local development database.

### Phone or emulator

Run `npm run mobile` and use an Expo Go build compatible with Expo SDK 55 or an SDK 55 development build. On a physical phone on the same network, set `EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_LAN_IP:4000/api/v1` in `mobile/.env` before starting Expo. Follow the comments in `mobile/.env.example`. A recent iOS App Store version of Expo Go may require a compatible development build. [Expo Go compatibility](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/).

### AI configuration

Set `OPENAI_API_KEY` in the root `.env`, then run `docker compose up -d --force-recreate backend`. The backend uses the configured provider for text, photo, and audio analysis. The app shows an editable draft before it saves the meal. Manual logging remains available without a provider key. Weekly summaries use the latest completed Friday-to-Friday period and require meals on at least three days. Set `ENABLE_FRIDAY_JOB=1` to generate English summaries automatically while the backend is running on Fridays. Arabic summaries are available on request.

## Verify

```powershell
npm run db:generate
npm run typecheck
npm test
```

Run the API integration suite against a disposable PostgreSQL schema. With Compose running, these PowerShell commands use the local password from the root `.env`:

```powershell
$localPassword = ((Get-Content .env | Select-String '^POSTGRES_PASSWORD=').Line -split '=', 2)[1]
$env:DATABASE_URL = "postgresql://nutrilens:${localPassword}@127.0.0.1:5433/nutrilens?schema=nutrilens_test"
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm run db:migrate
npm run test:integration
Remove-Item Env:DATABASE_URL, Env:TEST_DATABASE_URL
```

The integration suite exercises JWT login, user and admin permissions, profile calculations, meal CRUD, and database cascade deletion. AI unit tests use simulated provider responses.

## Project layout

| Directory | Contents |
| --- | --- |
| `mobile/` | Expo screens, bilingual interface, API client, Zustand state |
| `server/` | REST API, JWT, Repository and Strategy implementations, tests |
| `database/` | Prisma schema, migrations, demo seed |
| `docs/` | Phase 2 and Phase 3 implementation map and original ERD |

The local API issues its own JWTs. To use hosted PostgreSQL, including Supabase Postgres, point `DATABASE_URL` at a backend database role with access to the private `nutrilens` schema. Apply migrations before starting the API and keep the schema outside the Supabase Data API. On a hosted API, use an HTTPS URL and set `CORS_ORIGINS` to the deployed web app origin if applicable.

### Cloudflare Workers AI

For the web demo, set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the Render web service environment. Use a token limited to Workers AI on this account. Never set these as EXPO_PUBLIC variables. Restart the service after saving.

When configured, Gemma 4 processes text, images and weekly totals. Whisper transcribes audio before meal analysis. Only use sample data in the demo. The free quota is shared by everyone using this site. To return to the original provider, remove both Cloudflare variables. Manual entry works without either provider.
