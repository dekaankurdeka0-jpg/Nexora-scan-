# NEXORA SCAN — Production Deployment & Angel One SmartAPI Guide

## 1. Architecture & Free / Low-Cost Hosting Options

Because NEXORA SCAN runs a React frontend + Express Node.js backend (`/api/*`) + candle cache + future Angel One SmartStream WebSocket client inside a single server:

| Component | Recommended Host | Free / Low-Cost Notes & Limitations |
| :--- | :--- | :--- |
| **Full-Stack App (Frontend + Express)** | **Option A: Google Cloud Run / AI Studio Share** *(built-in)*<br>**Option B: Render Web Service** (`render.yaml` ready)<br>**Option C: Railway** | **Render Free Tier** sleeps after 15 minutes of inactivity (~30–50s cold start, pauses WebSocket streams until woken). **Railway Hobby (~$5/mo)** or **Cloud Run** keeps persistent WebSockets running cleanly during NSE hours (09:15–15:30 IST). |
| **Database & Auth** | **Firebase Auth + Cloud Firestore** (`gen-lang-client-0647177559`) | Free Spark plan (50K reads / 20K writes per day) stores private per-user watchlists, alerts, journals, and targets. |
| **Why NOT Vercel/Netlify for Backend** | Serverless functions timeout | Serverless functions cannot keep long-lived Angel One WebSocket connections open. Deploy full-stack via `render.yaml`, Railway, or Cloud Run. |

---

## 2. Exact Build, Test & Production Commands

```bash
# 1. Install dependencies
npm install

# 2. Run automated tests (all 7 suites)
npm test

# 3. Type-check & build production frontend (outputs to dist/)
npm run lint
npm run build

# 4. Run production server (requires Node >= 22.18.0)
NODE_ENV=production npm start
```

- **Health Check URL**: `https://<YOUR-DEPLOYED-DOMAIN>/api/health`
- **Diagnostics URL**: `https://<YOUR-DEPLOYED-DOMAIN>/api/diagnostics`

---

## 3. Production Environment Variables (Secrets)

Configure these privately in your host's Environment Variables / Secrets panel (never commit `.env` to Git):

- `NODE_ENV=production`
- `PORT=3000` *(Render/Railway inject `PORT` automatically)*
- `APP_URL=https://<YOUR-DEPLOYED-DOMAIN>`
- `ENABLE_DEMO_FALLBACK=false` *(strictly disables synthetic fallback prices in production)*
- `MARKET_FEED_MODE=delayed`
- `MARKET_CACHE_DIR=.nexora-cache`
- **Angel One SmartAPI (Add privately after deployment):**
  - `SMARTAPI_API_KEY`
  - `SMARTAPI_CLIENT_CODE`
  - `SMARTAPI_PIN`
  - `SMARTAPI_TOTP_SECRET`
  - `SMARTAPI_REDIRECT_URL` *(set to `https://<YOUR-DEPLOYED-DOMAIN>/api/integrations/smartapi/callback` once your domain is live)*
  - `SMARTAPI_LOAD_SCRIP_MASTER=true`

---

## 4. Critical Post-Deploy Step: Firebase Authorized Domains (For Google Sign-In)

When you deploy to a new HTTPS domain (for example `https://nexora-scan.onrender.com`), Google Sign-In (`signInWithPopup`) will only work after adding that domain to Firebase:

1. Open **Firebase Console** → select project **`gen-lang-client-0647177559`**.
2. Go to **Authentication** → **Settings** → **Authorized domains** → **Add domain**.
3. Paste your deployed hostname (without `https://`, e.g., `nexora-scan.onrender.com`).

---

## 5. Step 8 — Angel One SmartAPI App Creation (After Real HTTPS Domain Is Live)

Do **not** use imaginary URLs in the Angel One portal. Once your deployment URL opens and `/api/health` returns `{"status":"ok"}`:

1. Log into **Angel One SmartAPI** (`https://smartapi.angelbroking.com/`) → **My Apps** → **Create App**.
2. **Redirect URL**: Enter `https://<YOUR-REAL-DEPLOYED-DOMAIN>/api/integrations/smartapi/callback`
3. **Postback URL**: **Not required** (leave blank — postback webhooks are only for automated order execution updates, and order placement is disabled).
4. **Static IP**: **Not required** for personal Market Data / Historical Candles / SmartStream WebSocket reading.
5. **Market Data & Redistribution Terms**: Angel One SmartAPI market data is for your personal research/trading account. Do not publicly redistribute live broker tick feeds to third-party users without exchange vendor licensing.
