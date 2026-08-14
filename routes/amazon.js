const express = require('express');
const https = require('https');
const router = express.Router();

// ============================================================
// RapidAPI — "Real-Time Amazon Data" (by OpenWeb Ninja)
// https://rapidapi.com/letscrape-6bRBa3QguO5/api/real-time-amazon-data
// ============================================================
// No Amazon Associates approval needed. Free tier available on RapidAPI.
// Fill these in your .env file:
//   RAPIDAPI_KEY, RAPIDAPI_HOST (defaults to real-time-amazon-data.p.rapidapi.com)
// ============================================================

const HOST = process.env.RAPIDAPI_HOST || 'real-time-amazon-data.p.rapidapi.com';
const COUNTRY = process.env.AMAZON_COUNTRY || 'IN'; // IN = amazon.in

function callRapidAPI(searchParams) {
  return new Promise((resolve, reject) => {
    const apiKey = process.env.RAPIDAPI_KEY;
    if (!apiKey) return reject(new Error('AMAZON_NOT_CONFIGURED'));

    const qs = new URLSearchParams(searchParams).toString();

    const req = https.request(
      {
        hostname: HOST,
        path: `/search?${qs}`,
        method: 'GET',
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': HOST,
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (res.statusCode >= 400) {
              return reject(Object.assign(new Error('AMAZON_API_ERROR'), { detail: parsed }));
            }
            resolve(parsed);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

// GET /api/amazon/search?q=wireless+earbuds
router.get('/search', async (req, res) => {
  const query = (req.query.q || '').trim();
  if (!query) return res.status(400).json({ error: 'Missing search query.' });

  try {
    const data = await callRapidAPI({
      query,
      country: COUNTRY,
      page: '1',
      sort_by: 'RELEVANCE',
    });

    const items = (data.data?.products || []).map((p) => ({
      asin: p.asin,
      title: p.product_title,
      image: p.product_photo,
      price: p.product_price || null,
      originalPrice: p.product_original_price || null,
      rating: p.product_star_rating ? Number(p.product_star_rating) : null,
      reviewCount: p.product_num_ratings || 0,
      isPrime: !!p.is_prime,
      url: p.product_url, // real Amazon product page — buying happens on Amazon
    }));

    res.json({ items, count: items.length });
  } catch (err) {
    if (err.message === 'AMAZON_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'Amazon search is not configured yet. Add RAPIDAPI_KEY to your .env file.',
      });
    }
    console.error('RapidAPI Amazon search error:', err.detail || err.message);
    res.status(502).json({ error: 'Could not fetch results from Amazon right now.' });
  }
});

module.exports = router;
