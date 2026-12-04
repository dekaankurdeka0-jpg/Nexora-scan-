# NEXORA SCAN — Indian Stock Market Swing Trading & Scanner Platform

NEXORA SCAN is a responsive, mobile-first Indian stock market (NSE/BSE) research and swing trading web application built with React 19, Vite, Tailwind CSS v4, Express (Node.js/TypeScript), and Firebase Authentication + Cloud Firestore.

---

## Included Features
- **Homepage Market Pulse & Breadth**: NIFTY 50, BANK NIFTY, NIFTY FINANCIAL SERVICES, SENSEX, MIDCAP 100, SMALLCAP 100, INDIA VIX with honest `LIVE` / `DELAYED` / `DISCONNECTED` / `DEMO` status tags.
- **Sector & Thematic Directory**: Expandable NSE/BSE industry & thematic heatmap with sector comparison charts and constituent filters.
- **12 Swing Trading Scanners**: VCP Pattern, Cup and Handle, Rocket Base, Pole and Flag, Double Breakout, 20/50 DMA Pullback, Darvas Box, NR7 & Inside Bar, Previous Day High Breakout, Volume Breakout, Bullish Consolidation Breakout, and Hourly Sideways After Bullish Candle Breakout.
- **Dedicated Full-Screen Stock Chart**: Candlestick + Volume canvas chart supporting `60m`, `1H`, `15m`, `5m`, `1D`, and `1W` timeframes, mobile pinch-to-zoom and drag-pan, Trendline, H-Line, Support/Resistance, and Long/Short Position R:R tools.
- **Private User Workspace (Firebase)**: Per-user isolated Watchlists, Price/Volume Alerts, Trading Journal, Profit Targets, Risk & Margin Calculator, and Backtesting Lab.
- **Angel One SmartAPI Adapter (`src/server/smartApiClient.ts`)**: Ready for private server-side broker credentials via environment variables.

---

## Security & Credentials Note
- **No secrets are included in this export.** Copy `.env.example` to `.env` locally, or configure Environment Variables directly in your hosting dashboard.
- Never commit `.env` or share `SMARTAPI_*`, `KITE_*`, or `GEMINI_API_KEY` values in client-side `VITE_*` variables or source files.
- `ENABLE_DEMO_FALLBACK` defaults to `"false"` so fake prices are never fabricated if market data is unavailable.

---

## Option 1: Deploy on Free Hosting — Vercel

1. **Create a GitHub repository** (or use Vercel CLI: `npm i -g vercel`) and push this project folder.
2. Go to **[vercel.com/new](https://vercel.com/new)** and import your repository.
3. Vercel automatically detects `vercel.json`:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **API Routes**: Handled by `api/index.ts` (`/api/*`)
4. Under **Project Settings → Environment Variables**, add:
   - `ENABLE_DEMO_FALLBACK` = `false`
   - `MARKET_FEED_MODE` = `delayed`
   - *(Optional later)* `SMARTAPI_API_KEY`, `SMARTAPI_CLIENT_CODE`, `SMARTAPI_PIN`, `SMARTAPI_TOTP_SECRET`, `SMARTAPI_REDIRECT_URL`
5. Click **Deploy**.
6. **Enable Google Sign-In on your Vercel URL (Required)**:
   - Open **[Firebase Console](https://console.firebase.google.com/)** → select project `gen-lang-client-0647177559`.
   - Go to **Authentication → Settings → Authorized domains → Add domain**.
   - Add your Vercel domain (for example `nexora-scan.vercel.app`, without `https://`).

> **Note on Vercel Free Serverless Limits:** Vercel runs `/api/*` as stateless serverless functions (great for delayed market quotes, charts, scanners, and backtests, with short-lived in-memory caching). If you later enable persistent live Angel One SmartStream WebSockets, use **Render** (`render.yaml` included) or **Railway** instead so a long-running Node process stays active.

---

## Option 2: Deploy Free Full-Stack Server — Render (`render.yaml`)

1. Push this project to GitHub.
2. In **[Render Dashboard](https://dashboard.render.com/)**, click **New + → Blueprint** and select your repository (`render.yaml` is already configured).
3. Add any optional broker secrets in Render's **Environment** tab.
4. Once live, add your `<app-name>.onrender.com` hostname to **Firebase Console → Authentication → Settings → Authorized domains**.

---

## Option 3: Run & Build Locally (Node.js >= 22.18.0)

```bash
# 1. Install dependencies
npm install

# 2. Create local environment file (optional, works with delayed feed out of the box)
cp .env.example .env

# 3. Start full-stack development server (http://localhost:3000)
npm run dev

# 4. Run automated tests
npm test

# 5. Type-check and build production bundle
npm run lint
npm run build

# 6. Run production server locally
NODE_ENV=production npm start
```

Check health anytime at `http://localhost:3000/api/health` or `/api/diagnostics`.

For full Angel One SmartAPI callback & domain setup instructions, also see `DEPLOYMENT.md`.
