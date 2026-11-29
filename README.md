# MUSE LITE

A modern personal AI workspace inspired by the *personal-agent* concept: chat, tasks, goals and an activity feed. This is an independent starter project; it does not use Meta's private systems, branding assets or code.

## Included and working
- Responsive dashboard for mobile and desktop
- Email/password signup and login (bcrypt password hashing)
- Server-side sessions stored in SQLite
- AI chat through the OpenAI API (the API key stays on the server)
- Persistent tasks and goals
- Task completion and activity history
- Six prompt-based AI helpers

## Requirements
- Node.js 18 or newer
- An OpenAI API key with API billing/access enabled

## Run locally
1. Extract the ZIP.
2. Open a terminal in the `muse-lite` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Put your API key in `OPENAI_API_KEY` and choose a model available to your account in `OPENAI_MODEL`.
6. Change `SESSION_SECRET` to a long random secret.
7. Run `npm start`.
8. Open `http://localhost:3000`.

## Deployment
Deploy to a Node.js host that supports persistent disk storage (SQLite files are written to `data/`). Set the environment variables from `.env.example` in the host dashboard. Use HTTPS in production and set `NODE_ENV=production`.

## Important before public launch
This is a functional MVP starter, not a finished production agent. Before accepting public users, add rate limiting, email verification, password reset, CSRF protection, stronger session/cookie configuration, database backups, privacy policy/terms, monitoring and abuse controls. Configure a managed database if your hosting platform has ephemeral storage.

## Current limitations
- The assistant can reason and draft plans, but does not yet browse websites, send emails, book services, purchase items, or run background jobs.
- External actions and app connectors must be implemented individually with OAuth, scoped permissions, audit logs and explicit user approval.
- Image generation and document export need a provider integration and are not enabled in this starter.
- Payment/subscription UI is not connected to a payment processor.

## API routes
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/me`
- `GET /api/dashboard`
- `POST /api/chat`
- `POST /api/tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id`
- `POST /api/goals`, `PATCH /api/goals/:id`
