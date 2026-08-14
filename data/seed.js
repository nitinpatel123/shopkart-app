const Product = require('../models/Product');
const seedData = require('./products.json');

async function seedIfEmpty() {
  const count = await Product.countDocuments();
  if (count === 0) {
    await Product.insertMany(seedData);
    console.log(`Seeded ${seedData.length} products into MongoDB.`);
  }
}

module.exports = seedIfEmpty;
