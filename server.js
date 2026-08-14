const dns = require("dns");

// MongoDB Atlas DNS resolution
dns.setServers([
  "8.8.8.8",
  "1.1.1.1"
]);

dns.setDefaultResultOrder("ipv4first");

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const connectDB = require("./db");
const seedIfEmpty = require("./data/seed");

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/products");
const cartRoutes = require("./routes/cart");
const orderRoutes = require("./routes/orders");
const chatRoutes = require("./routes/chat");
const amazonRoutes = require("./routes/amazon");
const wishlistRoutes = require("./routes/wishlist");
const reviewRoutes = require("./routes/reviews");
const addressRoutes = require("./routes/addresses");
const couponRoutes = require("./routes/coupons");
const adminRoutes = require("./routes/admin");

async function start() {
  await connectDB();
  await seedIfEmpty();

  const app = express();

  // Security headers
  // Content-Security-Policy is disabled because the frontend
  // uses inline scripts, styles and onclick handlers.
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  // Render runs behind a proxy
  app.set("trust proxy", 1);

  // =========================================================
  // CORS
  // Frontend and backend are deployed on the same Render URL.
  // =========================================================

  const allowedOrigins = [
  "http://localhost:4000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "https://shopkart-app-q6g5.onrender.com",
];

  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests without Origin header
        // (same-origin requests, curl, server-side requests, etc.)
        if (!origin) {
          return callback(null, true);
        }

        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }

        console.log("Blocked CORS origin:", origin);
        return callback(new Error("Not allowed by CORS"));
      },
      credentials: true,
    })
  );

  // Body parser
  app.use(express.json());

  // Serve frontend
  app.use(express.static(path.join(__dirname, "public")));

  // =========================================================
  // API ROUTES
  // =========================================================

  app.use("/api/auth", authRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/cart", cartRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/chat", chatRoutes);
  app.use("/api/amazon", amazonRoutes);
  app.use("/api/wishlist", wishlistRoutes);
  app.use("/api/reviews", reviewRoutes);
  app.use("/api/addresses", addressRoutes);
  app.use("/api/coupons", couponRoutes);
  app.use("/api/admin", adminRoutes);

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ ok: true });
  });

  // =========================================================
  // FRONTEND FALLBACK
  // =========================================================

  app.get("*", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
  });

  // =========================================================
  // ERROR HANDLER
  // =========================================================

  app.use((err, req, res, next) => {
    console.error("Unhandled route error:", err);

    if (res.headersSent) {
      return next(err);
    }

    res.status(500).json({
      error: "Something went wrong on the server.",
    });
  });

  // =========================================================
  // START SERVER
  // =========================================================

  const PORT = process.env.PORT || 4000;

  app.listen(PORT, () => {
    console.log(
      `\n🛍️ Shopkart server running at http://localhost:${PORT}\n`
    );

    if (
      !process.env.RAZORPAY_KEY_ID ||
      process.env.RAZORPAY_KEY_ID.includes("xxxx")
    ) {
      console.log(
        "⚠️ Razorpay keys not set yet — add them to .env to enable checkout."
      );
    }
  });
}

// Start application
start().catch((err) => {
  console.error("❌ Failed to start server:", err.message);
  process.exit(1);
});

// Last-resort safety net
process.on("unhandledRejection", (err) => {
  console.error(
    "⚠️ Unhandled rejection (server stayed up):",
    err
  );
});