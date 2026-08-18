// Promotes an existing user to admin so they can access /admin.html
// Usage: node make-admin.js someone@example.com
// To REVOKE admin access later: node make-admin.js someone@example.com --remove
require('dotenv').config();
const connectDB = require('./db');
const User = require('./models/User');

async function run() {
  const email = process.argv[2];
  const isRemove = process.argv.includes('--remove');
  if (!email) {
    console.log('Usage: node make-admin.js someone@example.com');
    console.log('       node make-admin.js someone@example.com --remove   (to revoke admin access)');
    process.exit(1);
  }

  await connectDB();
  const user = await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    { $set: { isAdmin: !isRemove } },
    { new: true }
  );

  if (!user) {
    console.log(`No account found for ${email}. Register on the site first, then run this again.`);
  } else if (isRemove) {
    console.log(`🚫 ${user.email} is no longer an admin. Log out and log back in on the site to apply this.`);
  } else {
    console.log(`✅ ${user.email} is now an admin. Log out and log back in on the site, then visit /admin.html`);
  }
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });