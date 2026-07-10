function cleanText(value, maxLength) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function validateSellerProfile(body = {}) {
  const data = {
    full_name: cleanText(body.full_name, 160),
    phone_number: cleanText(body.phone_number, 40),
    whatsapp_number: cleanText(body.whatsapp_number, 40),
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
  if (data.whatsapp_number && !/^[+0-9()\-\s]{7,40}$/.test(data.whatsapp_number)) return { error: "Please enter a valid WhatsApp number." };

  return { data };
}

module.exports = { validateSellerProfile };
