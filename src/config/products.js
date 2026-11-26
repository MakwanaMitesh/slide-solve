/**
 * Products whose Google Ads configuration is managed by this admin panel.
 * The key is used in API URLs: /api/v1/admin/<key>/google-ads
 */
const PRODUCTS = {
  'slide-solve': { key: 'slide-solve', name: 'Slide & Solve' },
  'arrow-go': { key: 'arrow-go', name: 'Arrow Go' }
};

// Product used by the original (un-prefixed) endpoint /api/v1/admin/google-ads
const DEFAULT_PRODUCT = 'slide-solve';

function getProduct(key) {
  if (!key) return null;
  return PRODUCTS[String(key).toLowerCase()] || null;
}

module.exports = { PRODUCTS, DEFAULT_PRODUCT, getProduct };
