const { Pool } = require('pg');
require('dotenv').config();

const isRemoteDb = Boolean(
  process.env.DATABASE_URL ||
  (process.env.DB_HOST && process.env.DB_HOST !== 'localhost' && process.env.DB_HOST !== '127.0.0.1')
);

// Clean DATABASE_URL if channel_binding is present (can cause handshake errors in node-pg)
let cleanDatabaseUrl = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : null;
if (cleanDatabaseUrl) {
  cleanDatabaseUrl = cleanDatabaseUrl.replace(/&channel_binding=require/g, '').replace(/\?channel_binding=require&?/g, '?');
  if (cleanDatabaseUrl.endsWith('?')) {
    cleanDatabaseUrl = cleanDatabaseUrl.slice(0, -1);
  }
}

const dbHost = process.env.DB_HOST ? process.env.DB_HOST.trim() : 'localhost';
const dbUser = process.env.DB_USER ? process.env.DB_USER.trim() : 'postgres';
const dbPassword = process.env.DB_PASSWORD ? process.env.DB_PASSWORD.trim() : undefined;
const dbName = process.env.DB_NAME ? process.env.DB_NAME.trim() : 'slide_solve_ads';
const dbPort = parseInt(process.env.DB_PORT ? process.env.DB_PORT.trim() : '5432', 10);

// Serverless (Vercel): each function instance gets its own pool, so keep it tiny
// to avoid exhausting the database's connection limit.
const isServerless = Boolean(process.env.VERCEL);
const poolLimits = {
  max: isServerless ? 2 : 10,
  idleTimeoutMillis: isServerless ? 5000 : 30000,
  connectionTimeoutMillis: 15000,
  allowExitOnIdle: isServerless
};

const poolConfig = cleanDatabaseUrl
  ? {
      connectionString: cleanDatabaseUrl,
      ssl: { rejectUnauthorized: false },
      ...poolLimits
    }
  : {
      host: dbHost,
      port: dbPort,
      user: dbUser,
      password: dbPassword,
      database: dbName,
      ssl: (isRemoteDb || process.env.NODE_ENV === 'production' || process.env.DB_SSL === 'true')
        ? { rejectUnauthorized: false }
        : false,
      ...poolLimits
    };

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('Unexpected error on idle PostgreSQL client:', err);
});

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect()
};
