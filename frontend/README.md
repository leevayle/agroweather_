# AgroWeather frontend

React + Vite. No UI library and no chart library, so the bundle stays small.

## Run it locally
```
npm install
npm run dev
```
It talks to `http://localhost:8000` (see `.env.development`). Start the backend from the project root with
`uvicorn server.main:app --reload`.

## Deploy on Cloudflare Pages
1. Push the project to GitHub.
2. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git.
3. Build settings:
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Build output directory: `dist`
4. Environment variables:
   - `VITE_API_URL` = your Render address, no trailing slash, e.g. `https://agroweather-api.onrender.com`
   - `NODE_VERSION` = `20`
5. Deploy, then put your `*.pages.dev` address in the `CORS_ORIGINS` variable on Render.

`public/_redirects` makes page refreshes and shared links work.
