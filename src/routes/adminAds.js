const express = require('express');
const router = express.Router();
const cors = require('cors');
const { requireAdminApi, verifyCsrfToken } = require('../middleware/auth');
const { validateGoogleAdsConfig } = require('../utils/validation');
const { getFullGoogleAdsConfig, updateGoogleAdsConfig } = require('../services/adsService');
const { PRODUCTS, DEFAULT_PRODUCT, getProduct } = require('../config/products');

// Enable CORS for clients consuming the ads configuration
const corsOptions = {
  origin: '*',
  methods: ['GET', 'HEAD', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
};

/**
 * Resolves the product from the URL (/:product/google-ads) or falls back to
 * Slide & Solve for the original endpoint (/google-ads).
 */
function resolveProduct(req, res, next) {
  const product = getProduct(req.params.product || DEFAULT_PRODUCT);
  if (!product) {
    return res.status(404).json({
      success: false,
      error: 'Not Found',
      message: `Unknown product '${req.params.product}'. Available products: ${Object.keys(PRODUCTS).join(', ')}.`
    });
  }
  req.product = product;
  next();
}

async function getConfigHandler(req, res) {
  try {
    const config = await getFullGoogleAdsConfig(req.product.key);
    return res.status(200).json({
      success: true,
      message: `${req.product.name} Google Ads configuration fetched successfully`,
      product: req.product.key,
      data: config
    });
  } catch (error) {
    console.error(`Error fetching Google Ads configuration (${req.product.key}):`, error);
    return res.status(500).json({
      success: false,
      error: 'Internal Server Error',
      message: 'Failed to retrieve Google Ads settings.'
    });
  }
}

async function updateConfigHandler(req, res) {
  try {
    const validation = validateGoogleAdsConfig(req.body);

    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        message: validation.errors[0] || 'Invalid configuration data.',
        errors: validation.errors
      });
    }

    const updatedConfig = await updateGoogleAdsConfig(req.body, req.product.key);

    return res.status(200).json({
      success: true,
      message: `${req.product.name} Google Ads configuration updated successfully`,
      product: req.product.key,
      data: updatedConfig
    });
  } catch (error) {
    console.error(`Error updating Google Ads configuration (${req.product.key}):`, error);
    return res.status(500).json({
      success: false,
      error: 'Internal Server Error',
      message: 'Failed to update Google Ads settings. Changes were rolled back.'
    });
  }
}

/**
 * GET /api/v1/admin/products
 * Lists the products managed by this admin panel.
 */
router.get('/products', cors(corsOptions), (req, res) => {
  return res.status(200).json({
    success: true,
    data: Object.values(PRODUCTS)
  });
});

/**
 * GET  /api/v1/admin/google-ads             -> Slide & Solve (original endpoint, unchanged)
 * GET  /api/v1/admin/:product/google-ads    -> e.g. /api/v1/admin/arrow-go/google-ads
 * Public, no authentication required.
 */
router.options(['/google-ads', '/:product/google-ads'], cors(corsOptions));
router.get(['/google-ads', '/:product/google-ads'], cors(corsOptions), resolveProduct, getConfigHandler);

/**
 * PUT  /api/v1/admin/google-ads             -> Slide & Solve
 * PUT  /api/v1/admin/:product/google-ads    -> e.g. /api/v1/admin/arrow-go/google-ads
 * Admin session + CSRF token required.
 */
router.put(['/google-ads', '/:product/google-ads'], requireAdminApi, verifyCsrfToken, resolveProduct, updateConfigHandler);

module.exports = router;
