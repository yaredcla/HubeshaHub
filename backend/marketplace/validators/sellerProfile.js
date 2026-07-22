function cleanText(value, maxLength) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function validateSellerProfile(body = {}) {
  const telegramNumber = cleanText(body.telegram_number ?? body.whatsapp_number, 80);
  const data = {
    full_name: cleanText(body.full_name, 160),
    phone_number: cleanText(body.phone_number, 40),
    telegram_number: telegramNumber,
    business_name: cleanText(body.business_name, 180),
    business_description: cleanText(body.business_description, 1000),
    location: cleanText(body.location, 180),
    terms_accepted: body.terms_accepted === true || body.terms_accepted === "true" || body.terms_accepted === "on"
  };

  if (!data.full_name) return { error: "Full name is required." };
  if (!data.phone_number) return { error: "Phone number is required." };
  if (!data.location) return { error: "Location is required." };
  if (!data.terms_accepted) return { error: "You must accept the seller terms." };
  if (!/^[+0-9()\-\s]{7,40}$/.test(data.phone_number)) return { error: "Please enter a valid phone number." };
  if (data.telegram_number && !/^(@[A-Za-z0-9_]{5,32}|[+0-9()\-\s]{7,40})$/.test(data.telegram_number)) {
    return { error: "Please enter a valid Telegram username or phone number." };
  }

  return { data };
}

module.exports = { validateSellerProfile };
