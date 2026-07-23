const aiRepository = require("../repositories/aiRepository");
const categoryRepository = require("../repositories/categoryRepository");

const feature = "listing_assistant";
const provider = "openai";
const maxPromptLength = Number(process.env.AI_LISTING_MAX_PROMPT_CHARS || 2500);
const dailyLimit = Number(process.env.AI_DAILY_SELLER_LIMIT || 20);
const timeoutMs = Number(process.env.AI_REQUEST_TIMEOUT_MS || 20000);

function enabled() {
  return process.env.AI_LISTING_ASSISTANT_ENABLED === "true" && Boolean(process.env.OPENAI_API_KEY);
}

function modelName() {
  return process.env.OPENAI_MODEL || "gpt-5";
}

function cleanText(value, max = 500) {
  return String(value || "").trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanList(value) {
  if (Array.isArray(value)) return value.map((item) => cleanText(item, 120)).filter(Boolean).slice(0, 12);
  return String(value || "").split(",").map((item) => cleanText(item, 120)).filter(Boolean).slice(0, 12);
}

function summarizeInput(input) {
  return JSON.stringify({
    product_name: input.product_name,
    condition: input.condition,
    category: input.category,
    has_notes: Boolean(input.seller_notes),
    image_count: input.image_urls.length
  }).slice(0, 1000);
}

function validateRequest(body = {}) {
  const data = {
    product_name: cleanText(body.product_name || body.productName || body.title, 180),
    seller_notes: cleanText(body.seller_notes || body.sellerNotes || body.notes || body.description, 1600),
    condition: cleanText(body.condition || "Not provided", 40),
    category: cleanText(body.category || body.category_name || "", 120),
    image_urls: cleanList(body.image_urls || body.imageUrls),
    listing_id: cleanText(body.listing_id || body.listingId || "", 80)
  };
  const fields = {};
  if (!data.product_name && !data.seller_notes) fields.product_name = "Enter a product name or seller notes first.";
  if ((data.product_name.length + data.seller_notes.length) > maxPromptLength) fields.product_name = `AI input is too long. Keep it under ${maxPromptLength} characters.`;
  return { data, fields };
}

function compactSuggestion(value = {}) {
  const suggestion = {
    title: cleanText(value.title, 180),
    description: cleanText(value.description, 5000),
    suggested_category: cleanText(value.suggested_category, 120),
    keywords: cleanList(value.keywords),
    title_am: cleanText(value.title_am, 180),
    description_am: cleanText(value.description_am, 5000)
  };
  const fields = {};
  if (!suggestion.title) fields.title = "AI response did not include a title.";
  if (!suggestion.description) fields.description = "AI response did not include a description.";
  if (!suggestion.suggested_category) fields.suggested_category = "AI response did not include a suggested category.";
  if (Object.keys(fields).length) {
    const error = new Error("AI returned an incomplete suggestion.");
    error.status = 502;
    error.fields = fields;
    throw error;
  }
  return suggestion;
}

function parseOpenAiJson(response) {
  if (response.output_text) return JSON.parse(response.output_text);
  const text = (response.output || [])
    .flatMap((item) => item.content || [])
    .map((part) => part.text || "")
    .join("")
    .trim();
  if (!text) throw Object.assign(new Error("AI returned an empty response."), { status: 502 });
  return JSON.parse(text);
}

async function callOpenAi(input, categories) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: modelName(),
        input: [
          {
            role: "system",
            content: [
              {
                type: "input_text",
                text: "You help Ethiopian marketplace sellers write accurate listings. Return only JSON. Do not invent price, brand, model, size, warranty, specifications, or availability unless the seller supplied them."
              }
            ]
          },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: JSON.stringify({
                  task: "Create a seller-reviewed marketplace listing draft for Habesha Hub.",
                  allowed_categories: categories.map((category) => category.name),
                  seller_input: input,
                  required_output: ["title", "description", "suggested_category", "keywords", "title_am", "description_am"]
                })
              }
            ]
          }
        ],
        text: {
          format: {
            type: "json_schema",
            name: "habesha_listing_suggestion",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["title", "description", "suggested_category", "keywords", "title_am", "description_am"],
              properties: {
                title: { type: "string" },
                description: { type: "string" },
                suggested_category: { type: "string" },
                keywords: { type: "array", items: { type: "string" } },
                title_am: { type: "string" },
                description_am: { type: "string" }
              }
            }
          }
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload?.error?.message || payload?.message || "AI provider request failed.";
      throw Object.assign(new Error(message), { status: response.status >= 500 ? 502 : response.status, providerResponse: payload });
    }
    return compactSuggestion(parseOpenAiJson(payload));
  } catch (error) {
    if (error.name === "AbortError") throw Object.assign(new Error("AI request timed out. Please try again."), { status: 504 });
    if (error instanceof SyntaxError) throw Object.assign(new Error("AI returned invalid JSON."), { status: 502 });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function generateListingDraft(sellerId, body) {
  if (!enabled()) {
    throw Object.assign(new Error("AI Listing Assistant is not available yet."), { status: 503, code: "AI_DISABLED" });
  }
  const { data, fields } = validateRequest(body);
  if (Object.keys(fields).length) {
    const error = new Error("AI listing request validation failed.");
    error.status = 400;
    error.fields = fields;
    throw error;
  }
  const usedToday = await aiRepository.countSellerUsageToday(sellerId, feature);
  if (usedToday >= dailyLimit) {
    throw Object.assign(new Error("Daily AI listing limit reached. Please try again tomorrow."), { status: 429 });
  }

  const categories = await categoryRepository.listSellerCategories();
  try {
    const suggestion = await callOpenAi(data, categories);
    await aiRepository.createAiLog({
      sellerId,
      listingId: data.listing_id || null,
      feature,
      provider,
      model: modelName(),
      inputSummary: summarizeInput(data),
      outputSummary: JSON.stringify({ title: suggestion.title, suggested_category: suggestion.suggested_category, keyword_count: suggestion.keywords.length }).slice(0, 1000),
      status: "success"
    });
    return { suggestion, usage: { used_today: usedToday + 1, daily_limit: dailyLimit } };
  } catch (error) {
    await aiRepository.createAiLog({
      sellerId,
      listingId: data.listing_id || null,
      feature,
      provider,
      model: modelName(),
      inputSummary: summarizeInput(data),
      status: "failed",
      errorMessage: error.message
    }).catch(() => {});
    throw error;
  }
}

function status() {
  return {
    enabled: enabled(),
    configured: Boolean(process.env.OPENAI_API_KEY),
    model: enabled() ? modelName() : "",
    daily_limit: dailyLimit
  };
}

module.exports = { generateListingDraft, status };
