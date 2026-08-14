# Shopkart — Production-Ready E-Commerce Starter
## 🚀 Live Demo

[https://shopkart-app-c750.onrender.com](https://shopkart-app-q6g5.onrender.com/)

Full-stack e-commerce app: Node.js + Express backend, **MongoDB** database
(Mongoose), JWT authentication, Razorpay payments, and a rule-based/AI
chatbot — served with a responsive vanilla-JS frontend.

## What's real here

- ✅ Real user accounts (signup/login, passwords hashed with bcrypt, JWT sessions)
- ✅ Real cloud database (MongoDB — works with MongoDB Atlas free tier, so
  your data survives deploys/restarts on any hosting platform, including
  serverless ones)
- ✅ Cart persisted per-user in the database
- ✅ Real Razorpay checkout (test mode) with server-side signature verification
- ✅ Cash on Delivery flow
- ✅ Order history
- ✅ Chatbot — works out of the box with a rule-based bot, or upgrades
  automatically to a real AI (Llama 3.3 via Groq) if you add a Groq API key

## What you need to provide

1. A **MongoDB database** — easiest is a free cluster on
   [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register):
   - Create a free (M0) cluster
   - Database Access → add a user with a password
   - Network Access → allow access from anywhere (`0.0.0.0/0`) for simplicity,
     or your specific server's IP for tighter security
   - Database → Connect → Drivers → copy the connection string
2. A **Razorpay account** (free) → https://dashboard.razorpay.com/signup
   - Go to Settings → API Keys → Generate Test Key
   - Copy the **Key ID** and **Key Secret**
3. *(Optional)* A **Groq API key** (free tier) → https://console.groq.com/keys
   - Only needed if you want the chatbot to use real AI instead of the
     built-in rule-based responses. The app works fully without it.

## Setup (one time)

```bash
# 1. Install dependencies
npm install

# 2. Create your .env file
cp .env.example .env

# 3. Open .env and fill in:
#    - JWT_SECRET (any long random string)
#    - MONGODB_URI (your Atlas connection string)
#    - RAZORPAY_KEY_ID
#    - RAZORPAY_KEY_SECRET
#    - GROQ_API_KEY (optional)
```

## Run it

```bash
npm start
```

Then open **http://localhost:4000** in your browser.

On first run, the app connects to your MongoDB database and automatically
seeds it with 20 sample products across 6 categories (only if the
`products` collection is empty). You can replace `data/products.json`
with your own catalog before the first run, or re-seed manually anytime
with `npm run seed`.

## Testing payments

Razorpay test mode uses fake cards — no real money moves. Common test card:

```
Card number: 4111 1111 1111 1111
Expiry: any future date
CVV: any 3 digits
```

For UPI in test mode, use: `success@razorpay`

## Going to real production

Before taking real payments from real customers:

1. Switch Razorpay from **Test Mode** to **Live Mode** in their dashboard
   (requires KYC/business verification) and swap in your live keys.
2. In MongoDB Atlas, restrict Network Access to just your server's IP
   instead of `0.0.0.0/0`, and consider upgrading off the free M0 tier if
   you expect real traffic.
3. Host the app somewhere with HTTPS — Railway, Render, Fly.io, or a VPS
   with Nginx + Let's Encrypt. Since data now lives in MongoDB Atlas (not
   on local disk), you can deploy on any of these, including
   auto-scaling/serverless-style platforms, without worrying about a
   persistent disk.
4. Set `NODE_ENV=production` and use a process manager like `pm2` if
   you're on a VPS.
5. Add a Razorpay **webhook** (Settings → Webhooks) pointing at a new
   `/api/orders/webhook` route as a backup confirmation path, in case a
   user closes the browser right after paying but before the `verify`
   call completes.
6. Put real product photos, descriptions and stock counts in the database
   instead of the sample catalog.

## Project structure

```
shopkart-app/
├── server.js               # Express app entry point
├── db.js                   # MongoDB connection (Mongoose)
├── seed-cli.js              # `npm run seed` — manually (re)seed products
├── data/
│   ├── products.json         # Sample product catalog
│   └── seed.js                # Auto-seeds DB on first run if empty
├── models/
│   ├── User.js                # user + embedded cart
│   ├── Product.js
│   └── Order.js
├── middleware/auth.js       # JWT auth guard
├── routes/
│   ├── auth.js                # register / login / me
│   ├── products.js             # search, filter, sort, detail
│   ├── cart.js                  # per-user cart, DB-backed
│   ├── orders.js                 # Razorpay checkout, verify, COD, history
│   └── chat.js                    # chatbot (rule-based or Claude)
└── public/
    ├── index.html
    ├── css/style.css
    └── js/app.js                # talks to the API, no hardcoded data
```

## Notes

- **Security hardening built in**:
  - **CORS**: only the origin in `FRONTEND_URL` (set this in production) can call the API. In local dev, common `localhost` origins are allowed automatically.
  - **Rate limiting**: `/api/auth/register`, `/login`, `/forgot-password`, and `/reset-password` are limited per-IP (a handful of attempts per 15 minutes) to block brute-force and spam.
  - **Helmet**: adds standard secure HTTP headers (X-Content-Type-Options, HSTS, etc.) to every response. Its default Content-Security-Policy is disabled because this frontend relies on inline `onclick=""` handlers and inline `<style>`/`<script>` blocks — a strict CSP would break those. If you refactor to external scripts only, you can safely turn CSP back on.
  - **Password policy**: passwords must be at least 8 characters with an uppercase letter, a lowercase letter, and a number — enforced server-side on both registration and password reset.

- Product data lives in `data/products.json` at first run — replace it
  with your real inventory (or write an admin panel / import script) for
  actual production use.
- **Amazon search**: `routes/amazon.js` adds a "Search on Amazon" fallback
  (shown when a search finds nothing in your own catalog). It uses the
  RapidAPI "Real-Time Amazon Data" API and always sends users to
  **Amazon's own checkout** — Amazon's terms don't allow selling their
  catalog through your own cart. No Amazon Associates approval needed —
  get a free key at https://rapidapi.com/letscrape-6bRBa3QguO5/api/real-time-amazon-data
  and put it in `.env` as `RAPIDAPI_KEY`; without it the feature just
  stays hidden/disabled.
- **Admin dashboard**: visit `/admin.html` after making yourself an admin
  with `npm run make-admin your@email.com` (run once, after you've
  registered a normal account). Manage products, order tracking status,
  and coupons from there.
- **Wishlist, reviews, saved addresses, coupons, order tracking**: all
  built in — see the relevant `routes/*.js` files. Nothing extra to set up.
- **Forgot password**: works out of the box. If you set `RESEND_API_KEY`
  in `.env` (free tier at https://resend.com), the reset link is emailed
  via Resend; otherwise it's returned directly in the UI so the flow
  still works without any email service configured.
- **Not included** (need bigger structural changes or paid third-party
  services, so left out of this pass): guest checkout (cart is tied to a
  logged-in account by design) and SMS/WhatsApp order notifications
  (needs a paid provider like Twilio/Gupshup).
