# MUSE LITE — Railway deployment

## Import and deploy
1. Create a new **empty GitHub repository** and upload the contents of this folder directly to its root (so `package.json`, `server.js`, `railway.json` and `public/` are at repository root).
2. In Railway, create a project → Deploy from GitHub Repo → select that repository. Leave Root Directory as `/`.
3. Railway detects Node.js and installs dependencies from `package.json`. Start command is `npm start`; health check is `/health` (configured in `railway.json`).
4. Before relying on the service, add a Railway Volume to this service mounted at `/app/data`. The app writes SQLite data to `./data`; Railway's app directory is `/app`.

## Required Railway Variables
- `NODE_ENV=production`
- `SESSION_SECRET` = a unique random secret of at least 32 characters
- `OPENAI_API_KEY` = an OpenAI API key with billing/access enabled
- `OPENAI_MODEL=gpt-4o-mini` (change only to a model available to the API account)

Generate a secret locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Never commit `.env` or share secrets in chat. Railway automatically supplies `PORT`.

## After deployment
1. In Railway service Settings → Networking, generate a Railway domain (`*.up.railway.app`).
2. Open `/health` and confirm it returns `{"ok":true,"service":"muse-lite"}`.
3. Create a test account, sign out/in, add a task and goal, then restart/redeploy and confirm data persists.
4. Test AI chat and inspect Railway logs for errors.

## Important
This is an MVP, not a fully audited production service. Before public promotion or paid users, add robust distributed rate limiting, CSRF protection, email verification, password reset, database backup/restore tests, monitoring, privacy policy and terms. The in-memory login limiter is a basic single-instance safeguard, not a substitute for a managed rate limiter.
