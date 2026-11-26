const { pool } = require('./index');

/**
 * Idempotent migration adding multi-product support to the Google Ads tables.
 * Mirrors the "multi-product" sections of schema.sql so an existing database
 * (e.g. production on Vercel) is upgraded automatically on first use.
 */
const MULTI_PRODUCT_SQL = `
ALTER TABLE google_ads_config ADD COLUMN IF NOT EXISTS product_key VARCHAR(50);
UPDATE google_ads_config SET product_key = 'slide-solve' WHERE id = 1 AND product_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_google_ads_config_product ON google_ads_config(product_key);

SELECT setval(pg_get_serial_sequence('google_ads_config', 'id'), GREATEST((SELECT MAX(id) FROM google_ads_config), 1));

INSERT INTO google_ads_config (product_key, ads_enabled, test_mode)
VALUES ('arrow-go', FALSE, TRUE)
ON CONFLICT (product_key) DO NOTHING;

INSERT INTO google_ads_platform_config (config_id, platform)
SELECT id, p.platform FROM google_ads_config, (VALUES ('android'), ('ios')) AS p(platform)
WHERE product_key = 'arrow-go'
ON CONFLICT (config_id, platform) DO NOTHING;

INSERT INTO google_ads_settings (config_id)
SELECT id FROM google_ads_config WHERE product_key = 'arrow-go'
ON CONFLICT (config_id) DO NOTHING;
`;

let migrated = null;

function ensureMultiProductSchema() {
  if (!migrated) {
    migrated = pool.query(MULTI_PRODUCT_SQL).catch((err) => {
      migrated = null; // retry on next call
      throw err;
    });
  }
  return migrated;
}

module.exports = { ensureMultiProductSchema };
