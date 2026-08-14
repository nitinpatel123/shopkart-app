require('dotenv').config();
const connectDB = require('./db');
const seedIfEmpty = require('./data/seed');

connectDB()
  .then(seedIfEmpty)
  .then(() => {
    console.log('Done.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Seeding failed:', err);
    process.exit(1);
  });
