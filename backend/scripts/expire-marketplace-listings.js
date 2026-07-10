require("dotenv").config();

const { pool } = require("../config/db");
const { expirePublishedListings } = require("../marketplace/services/expiryService");

expirePublishedListings()
  .then((count) => {
    console.log(`Expired marketplace listings: ${count}`);
  })
  .catch((error) => {
    console.error("Failed to expire marketplace listings:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
