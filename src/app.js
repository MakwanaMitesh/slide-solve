const express = require('express');
const path = require('path');
const session = require('express-session');
const helmet = require('helmet');
require('dotenv').config();

const { ensureCsrfToken, requireAdminPage, redirectIfLoggedIn } = require('./middleware/auth');
const adminAuthRoutes = require('./routes/adminAuth');
const adminAdsRoutes = require('./routes/adminAds');

const { pool } = require('./db');
const pgSession = require('connect-pg-simple')(session);

const app = express();

// Enable trust proxy so secure cookies work behind Vercel edge reverse-proxy
app.set('trust proxy', 1);

// Security HTTP headers (disable CSP restrictive directive to allow Bootstrap CDNs)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
);

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Ensure the session table exists. We do this with inline SQL instead of
// connect-pg-simple's `createTableIfMissing`, which reads `table.sql` from
// node_modules at runtime — a file Vercel does not bundle into the function.
let sessionTableReady = null;
function ensureSessionTable() {
  if (!sessionTableReady) {
    sessionTableReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS "session" (
           "sid" VARCHAR NOT NULL COLLATE "default",
           "sess" JSON NOT NULL,
           "expire" TIMESTAMP(6) NOT NULL,
           CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
         );
         CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");`
      )
      .catch((err) => {
        sessionTableReady = null; // retry on next request
        throw err;
      });
  }
  return sessionTableReady;
}

app.use((req, res, next) => {
  ensureSessionTable().then(() => next(), next);
});

// Express Session configuration with PostgreSQL persistent store for Serverless environments
const isProd = process.env.NODE_ENV === 'production';
app.use(
  session({
    store: new pgSession({
      pool: pool,
      tableName: 'session',
      createTableIfMissing: false,
      pruneSessionInterval: false // no background timers in serverless functions
    }),
    name: 'slide_solve_sid',
    secret: process.env.SESSION_SECRET || 'fallback_development_session_secret_32_chars',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
  })
);

// Ensure a CSRF token is tied to every active session
app.use(ensureCsrfToken);

// Serve static assets for Admin Panel
app.use('/admin/css', express.static(path.join(__dirname, '..', 'public', 'admin', 'css')));
app.use('/admin/js', express.static(path.join(__dirname, '..', 'public', 'admin', 'js')));

// ==============================================================================
// Admin HTML Pages (Protected & Public Views)
// ==============================================================================
app.get('/admin', (req, res) => {
  if (req.session && req.session.adminUser) {
    return res.redirect('/admin/dashboard');
  }
  return res.redirect('/admin/login');
});

app.get('/admin/login', redirectIfLoggedIn, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'admin', 'login.html'));
});

app.get('/admin/dashboard', requireAdminPage, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'admin', 'dashboard.html'));
});

app.get('/admin/google-ads', requireAdminPage, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'admin', 'google-ads.html'));
});

// ==============================================================================
// API Endpoints
// ==============================================================================
// 1. Admin Authentication: /api/v1/admin/login, /api/v1/admin/logout, /api/v1/admin/me
app.use('/api/v1/admin', adminAuthRoutes);

// 2. Admin Ads Config: GET /api/v1/admin/google-ads, PUT /api/v1/admin/google-ads
app.use('/api/v1/admin', adminAdsRoutes);

// ==============================================================================
// Existing Static Website & Game Assets
// ==============================================================================
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
app.use(express.static(path.join(__dirname, '..')));

// 404 handler for API routes
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    error: 'Not Found',
    message: `API endpoint '${req.originalUrl}' does not exist.`
  });
});

// JSON error handler for API routes (prevents HTML error pages breaking res.json() on the client)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (res.headersSent) return;
  const status = err.status || err.statusCode || 500;
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(status).json({
      success: false,
      error: status >= 500 ? 'Internal Server Error' : 'Request Error',
      message: status >= 500 ? 'An unexpected server error occurred. Please try again.' : err.message
    });
  }
  res.status(status).send(status >= 500 ? 'Internal Server Error' : err.message);
});

module.exports = app;
