# THEO AI

THEO is a responsive web interface with a Node.js API server. It can connect to OpenAI's Responses API or Anthropic's Messages API. It does not include its own foundation model, web search, or external agent tools yet.

## Deployment

- Set the project/root directory to the folder containing this `package.json`.
- Use Node.js 20 or newer.
- Install dependencies with `npm install` (or your host's equivalent).
- Start with `npm start`; this runs `node server/index.js`.
- The server serves the frontend from `public/` and exposes `/api/health` and `/api/chat`.

## Environment variables

Copy `.env.example` to `.env` locally, or enter values in your hosting provider's environment settings. Never commit `.env` or put API keys in browser code.

- `HOST`: defaults to `0.0.0.0` for hosting. Public binding requires `THEO_ACCESS_TOKEN`.
- `THEO_ACCESS_TOKEN`: create a long, unique secret and enter it in THEO Settings. The browser keeps it only in page memory, not local storage.
- `OPENAI_API_KEY` + `OPENAI_MODEL`: both required to enable OpenAI; choose a model ID available to your account.
- `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL`: both required to enable Claude; choose a model ID available to your account.
- `PORT`: usually supplied automatically by hosting platforms.
- `TRUST_PROXY`: set to `1` only behind one trusted reverse proxy.
- `CORS_ORIGIN`: optional, only needed if the frontend is on a separate origin.

## Local use

For local-only use, set `HOST=127.0.0.1`, configure one provider's API key and model ID, run `npm install`, then `npm start`. Open `http://localhost:3001`.

## Security

Keep API keys and `.env` on the server. Use HTTPS for public deployments. Do not share your access token. The built-in rate limiter is in-memory and resets when the server restarts; production or multi-instance deployments should use a managed rate limiter.
