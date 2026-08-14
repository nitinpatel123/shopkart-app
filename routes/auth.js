const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const { Resend } = require('resend');

// Only construct the Resend client when a key is actually configured.
// Resend's constructor throws synchronously on a missing key, and this
// file is require()'d at server startup — so building it unconditionally
// used to crash the whole app for anyone who left RESEND_API_KEY blank
// (the documented/default "no email service configured" setup).
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// ============================================================
// Rate limiting — stops brute-force / credential-stuffing / spam abuse on
// the most commonly targeted auth endpoints. Limits are per-IP.
// ============================================================
function makeLimiter(max, message) {
  return rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: message },
  });
}
const registerLimiter = makeLimiter(8, 'Too many accounts created from this device. Please try again in 15 minutes.');
const loginLimiter = makeLimiter(10, 'Too many login attempts. Please try again in 15 minutes.');
const forgotPasswordLimiter = makeLimiter(5, 'Too many reset requests. Please try again in 15 minutes.');
const resetPasswordLimiter = makeLimiter(10, 'Too many attempts. Please try again in 15 minutes.');

// ============================================================
// Strong password policy
// ============================================================
function passwordPolicyError(password) {
  if (!password || password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  return null;
}

function signToken(user) {
  return jwt.sign(
    { id: user.id || user._id.toString(), email: user.email, name: user.name, isAdmin: !!user.isAdmin },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

router.post('/register', registerLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email and password are required.' });
    }
    const pwError = passwordPolicyError(password);
    if (pwError) return res.status(400).json({ error: pwError });

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const user = await User.create({ name, email: email.toLowerCase(), passwordHash });

    const token = signToken(user);
    res.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, isAdmin: user.isAdmin } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, isAdmin: user.isAdmin } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ============================================================
// Forgot / Reset password
// ============================================================
// If SMTP_HOST/SMTP_USER/SMTP_PASS are set in .env, the reset link is
// emailed via nodemailer. Otherwise (default, no email configured), the
// reset link is returned directly in the API response so it still works
// end-to-end in local/dev use — the frontend shows it on screen.
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required.' });

    const user = await User.findOne({ email: email.toLowerCase() });
    // Always respond the same way whether or not the account exists, to avoid leaking which emails are registered.
    if (!user) {
      return res.json({ sent: true, message: 'If that email has an account, a reset link has been generated.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    user.resetToken = crypto.createHash('sha256').update(token).digest('hex');
    user.resetTokenExpiry = Date.now() + 60 * 60 * 1000; // 1 hour
    await user.save();

    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:4000'}/reset-password.html?token=${token}&email=${encodeURIComponent(user.email)}`;
let emailed = false;

if (process.env.RESEND_API_KEY) {
  try {
    const { data, error } = await resend.emails.send({
      from: 'Shopkart <onboarding@resend.dev>',
      to: [user.email],
      subject: 'Reset your Shopkart password',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
          <div style="background:#180F2E;padding:20px;border-radius:12px 12px 0 0;text-align:center;">
            <span style="color:#fff;font-size:22px;font-weight:800;">
              Shop<span style="color:#FFA630;">kart</span>
            </span>
          </div>

          <div style="background:#F1ECFB;padding:28px 24px;border-radius:0 0 12px 12px;">
            <h2 style="margin:0 0 12px;color:#180F2E;">
              Reset your password
            </h2>

            <p style="color:#5B5478;font-size:14px;line-height:1.6;">
              We got a request to reset the password for your Shopkart account.
              This link expires in 1 hour.
            </p>

            <p style="text-align:center;margin:28px 0;">
              <a href="${resetUrl}"
                style="background:linear-gradient(90deg,#FF3D7F,#FFA630);
                color:#fff;text-decoration:none;padding:12px 28px;
                border-radius:8px;font-weight:700;font-size:14px;
                display:inline-block;">
                Reset Password
              </a>
            </p>

            <p style="color:#8377A6;font-size:12px;">
              If you didn't request this, you can safely ignore this email.
            </p>

            <p style="color:#8377A6;font-size:11px;word-break:break-all;">
              Or paste this link in your browser: ${resetUrl}
            </p>
          </div>
        </div>
      `
    });

    if (error) {
      console.error('Resend error:', error);
    } else {
      console.log('Email sent successfully:', data);
      emailed = true;
    }

  } catch (mailErr) {
    console.error('Email send failed:', mailErr);
  }
}

    res.json({
      sent: true,
      emailed,
      // Only included when email isn't configured, so the flow still works locally.
      resetUrl: emailed ? undefined : resetUrl,
      message: emailed
        ? 'A password reset link has been emailed to you.'
        : 'Email is not configured on this server, so here is your reset link directly.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not process reset request.' });
  }
});

router.post('/reset-password', resetPasswordLimiter, async (req, res) => {
  try {
    const { email, token, newPassword } = req.body;
    if (!email || !token || !newPassword) {
      return res.status(400).json({ error: 'Email, token and new password are required.' });
    }
    const pwError = passwordPolicyError(newPassword);
    if (pwError) return res.status(400).json({ error: pwError });

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      email: email.toLowerCase(),
      resetToken: hashedToken,
      resetTokenExpiry: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    }

    user.passwordHash = bcrypt.hashSync(newPassword, 10);
    user.resetToken = undefined;
    user.resetTokenExpiry = undefined;
    await user.save();

    res.json({ success: true, message: 'Password updated. You can now log in.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not reset password.' });
  }
});

module.exports = router;
