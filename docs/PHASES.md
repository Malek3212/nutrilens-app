# Phase 2 and Phase 3

## Phase 2 design

The mobile app supports two actors. A user manages their profile and nutrition log. An administrator manages ordinary accounts through a separate screen.

The Expo presentation layer uses Zustand and calls the Express service through the REST API. Prisma connects the service to PostgreSQL. The original project ERD is shown below. The Prisma schema and migrations define the physical keys and database constraints.

![Original NutriLens ERD from IntrotoProject (1).pdf, page 32](erd.png)

| Actor | REST routes under `/api/v1` |
| --- | --- |
| Visitor | `POST /auth/register`, `POST /auth/login` |
| User | `GET/PUT /user/profile`, `GET/POST /meals`, `GET/PATCH/DELETE /meals/:id` |
| User | `GET /analytics/trends`, `POST /ai/analyze-meal`, `GET /ai/weekly-summary` |
| Administrator | `GET/POST /admin/users`, `GET/PATCH/DELETE /admin/users/:id`, `PATCH /admin/users/:id/status` |

## Phase 3 implementation

| Requirement | Implementation |
| --- | --- |
| Database and seeds | `database/prisma` defines Login, UserProfile, Meals, Streaks, Trophies, and Summaries. The seed creates local demo accounts and a meal. |
| REST and access | `server/src/app.ts` validates JWTs and role and ownership checks. The backend stores salted scrypt password hashes in Login. |
| Repository pattern | `MealRepository` in `server/src/meals.ts` owns Prisma meal queries and transactional streak and trophy updates. |
| Strategy pattern | `server/src/analysis.ts` selects text, photo, or audio processing. Each strategy returns the same editable draft structure. |
| Mobile integration | `mobile/` connects account, profile, logging, analytics, and administrator screens to the live API. |
| Tests | `server/test` covers calculations and the AI provider contract, plus an API integration suite against PostgreSQL. |
| Docker | `docker-compose.yml` runs the API and PostgreSQL and applies migrations on startup. |
| GitHub and Jira | Use a branch named after a real Jira issue, such as `feature/PROJ-11-ai-meal-analysis` for the Phase 2 AI API ticket. Open a pull request into `main`, request a teammate’s review, and update the Jira issue as work moves to Done. |
