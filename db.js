const dns = require('dns');

// MongoDB Atlas SRV DNS resolution ke liye public DNS
dns.setServers([
  '8.8.8.8',
  '1.1.1.1'
]);

const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      'MONGODB_URI is not set. Add it to your .env file (see .env.example for the format).'
    );
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri);

  console.log('✅ MongoDB connected');
}

module.exports = connectDB;