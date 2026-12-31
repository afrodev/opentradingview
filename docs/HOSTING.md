# Hosting

Hosting is parked. The current app is a localhost server plus the chart UI. Use `npm run dev` or `npm start` on your machine.

The notes below are the older static-site path. A static host cannot keep the local bar store or run Vision downloads.

OpenTradingView v1 was a static site. Host the `dist/` folder. Do not use a paid server for this.

**Recommended path: GitHub Pages (free).** The repo already includes `.github/workflows/pages.yml`, which builds on every push to `main` and publishes `dist/`.

Live URL when Pages is on:

`https://afrodev.github.io/opentradingview/`

## GitHub Pages (quickest free option)

### If you are the repo owner

1. Open [https://github.com/afrodev/opentradingview/settings/pages](https://github.com/afrodev/opentradingview/settings/pages).
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main`, or open the **Actions** tab and run **Deploy GitHub Pages**.
4. Wait for the workflow to finish. The deployment URL appears on the workflow run and on the Pages settings page.
5. Visit `https://afrodev.github.io/opentradingview/` and confirm `BTCUSDT` candles load.

CLI, if you have admin rights on the repo:

```bash
gh api -X POST repos/afrodev/opentradingview/pages -f build_type=workflow
```

If Pages already exists:

```bash
gh api -X PUT repos/afrodev/opentradingview/pages -f build_type=workflow
```

### What this project already did

The Pages workflow is committed and the production build on `main` succeeded. Enabling Pages from this agent’s GitHub App token failed:

- `POST /repos/afrodev/opentradingview/pages` → **403** `Resource not accessible by integration`
- Deploy job → **404** `Ensure GitHub Pages has been enabled`

Turn Pages on with the steps above, then re-run **Deploy GitHub Pages**. Until that happens, there is no live URL. Enabling Pages is a **Human task**.

## Cloudflare Pages (also free)

Use this if you prefer Cloudflare over GitHub Pages. It needs the owner’s Cloudflare account.

1. Create a free Cloudflare account at [https://dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
2. Workers & Pages → **Create** → **Pages** → **Connect to Git**.
3. Select `afrodev/opentradingview`.
4. Build settings:
   - Framework preset: **Vite** (or None)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `/`
   - Node version: 20 or newer
5. Save and deploy. Cloudflare gives a `*.pages.dev` URL.

No environment variables are required for v1.

## Local / any static host

```bash
npm install
npm run build
```

Upload the contents of `dist/` to any static host (GitHub Pages, Cloudflare Pages, Netlify free tier, nginx). The Vite `base` is `./`, so a subdirectory works.

Preview the production build locally:

```bash
npm run preview
```

## What not to do

- Do not put API keys in the frontend. v1 does not need any.
- Do not proxy Binance through a shared public CORS proxy; call `https://data-api.binance.vision` from the browser.
- Do not deploy this to a paid VM or paid market-data plan for v1.
