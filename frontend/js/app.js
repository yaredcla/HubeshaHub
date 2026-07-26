const api = {
  async get(path, options = {}) {
    const res = await fetch(path, options);
    if (!res.ok) throw new Error(formatApiError(await readApiError(res)));
    return res.json();
  },
  async post(path, body, options = {}) {
    const res = await fetch(path, {
      ...options,
      method: "POST",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(formatApiError(await readApiError(res)));
    return res.json();
  }
};

async function readApiError(res) {
  try {
    return await res.json();
  } catch (error) {
    return { message: "Request failed" };
  }
}

function formatApiError(data) {
  const errors = Array.isArray(data?.errors) ? data.errors : [];
  if (errors.length) return errors.map((error) => `${error.field}: ${error.message}`).join("\n");
  return data?.message || data?.error || "Request failed";
}

const money = (value) => `${Number(value || 0).toLocaleString()} ETB`;
const cartKey = "china-import-cart";
const LISTING_PAGE_SIZE = 8;
let siteState = { settings: {}, socialLinks: [] };
const runningActions = new Set();
const productPreviewStore = new Map();
const imagePreviewState = { images: [], index: 0, zoom: 1, title: "" };
const buyerAssistantState = { initialized: false, open: false, messages: [], currentListingId: null, selectedListingIds: [] };
const tutorialVideos = [
  {
    key: "how-to-order",
    settingKey: "how_to_order",
    title: "How to Order",
    description: "Learn how to browse products, select available options, add items to your cart, and place an order.",
    youtubeId: "",
    youtubeUrl: "",
    order: 1
  },
  {
    key: "how-to-sell",
    settingKey: "how_to_sell",
    title: "How to Sell on Habesha Hub",
    description: "Learn how to create a seller account, upload product photos, complete a listing, and submit it for review.",
    youtubeId: "",
    youtubeUrl: "",
    order: 2
  },
  {
    key: "contact-seller",
    settingKey: "contact_seller",
    title: "How to Contact a Seller",
    description: "Learn how to ask questions, discuss product details, and contact a seller safely.",
    youtubeId: "",
    youtubeUrl: "",
    order: 3
  },
  {
    key: "delivery",
    settingKey: "delivery",
    title: "How Delivery Works",
    description: "Learn how delivery arrangements, order confirmation, and product collection work on Habesha Hub.",
    youtubeId: "",
    youtubeUrl: "",
    order: 4
  }
];
let aiProductSearchStatusPromise = null;
let latestProductsSearchRequest = 0;

function truthySetting(value, fallback = true) {
  if (value === undefined || value === null || value === "") return fallback;
  return String(value).toLowerCase() === "true";
}

function settingNumber(value, fallback, min = 1, max = 48) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.round(parsed), min), max);
}

function dateValue(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function postedAt(item = {}, preferred = "created_at") {
  return item.posted_at || (preferred === "published_at" ? item.published_at : item.created_at) || item.published_at || item.created_at || "";
}

function formatPostedDate(value, { relative = true } = {}) {
  const date = dateValue(value);
  if (!date) return "";
  if (relative) {
    const diffDays = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (diffDays <= 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 30) return `${diffDays} days ago`;
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function postedDateHtml(item = {}, preferred = "created_at", label = "Posted") {
  const value = postedAt(item, preferred);
  const date = dateValue(value);
  if (!date) return "";
  return `<time class="posted-date" datetime="${date.toISOString()}" title="${date.toLocaleString()}">${label} ${formatPostedDate(value)}</time>`;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeSearchItems(payload) {
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.products)) return payload.products;
  return [];
}

function normalizeSearchPagination(payload = {}, page = 1, limit = 24) {
  payload = payload || {};
  const pagination = payload.pagination && typeof payload.pagination === "object" ? payload.pagination : {};
  const total = Number(payload.total ?? pagination.total ?? 0);
  const currentPage = Number(payload.page ?? pagination.page ?? page) || page;
  const pageSize = Number(payload.limit ?? pagination.limit ?? limit) || limit;
  const totalPages = Number(payload.totalPages ?? payload.total_pages ?? pagination.totalPages ?? pagination.total_pages) || Math.max(Math.ceil(total / pageSize), 1);
  return { page: currentPage, limit: pageSize, total, totalPages };
}

function paginationWindow(page = 1, totalPages = 1) {
  const safeTotal = Math.max(Number(totalPages) || 1, 1);
  const safePage = Math.min(Math.max(Number(page) || 1, 1), safeTotal);
  const start = Math.max(1, Math.min(safePage - 2, safeTotal - 4));
  const end = Math.min(safeTotal, start + 4);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function renderPaginationControls(container, pagination = {}, onPage) {
  if (!container) return;
  const totalPages = Math.max(Number(pagination.totalPages) || 1, 1);
  const page = Math.min(Math.max(Number(pagination.page) || 1, 1), totalPages);
  container.innerHTML = `
    <button class="btn secondary" ${page <= 1 ? "disabled" : ""} data-page="${page - 1}">Previous</button>
    ${paginationWindow(page, totalPages).map((item) => `<button class="btn secondary page-number ${item === page ? "active" : ""}" ${item === page ? 'aria-current="page"' : ""} data-page="${item}">${item}</button>`).join("")}
    <span class="muted page-summary">Page ${page} of ${totalPages}</span>
    <button class="btn secondary" ${page >= totalPages ? "disabled" : ""} data-page="${page + 1}">Next</button>`;
  container.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextPage = Number(button.dataset.page);
      if (Number.isFinite(nextPage) && nextPage >= 1 && nextPage <= totalPages && nextPage !== page) onPage(nextPage);
    });
  });
}

function normalizeAiSearchResult(payload = {}, page = 1, limit = 24) {
  const items = normalizeSearchItems(payload);
  return {
    items,
    ...normalizeSearchPagination(payload, page, limit),
    interpreted: payload?.interpreted || {},
    mode: payload?.mode || "",
    fallback: Boolean(payload?.fallback)
  };
}

function aiProductSearchStatus() {
  if (!aiProductSearchStatusPromise) {
    aiProductSearchStatusPromise = api.get("/api/marketplace/search/ai/status")
      .then((status) => ({ enabled: status?.enabled === true, available: status?.available === true }))
      .catch((error) => {
        console.warn("AI product search status unavailable", { status: error?.status || "request_failed" });
        return { enabled: false, available: false };
      });
  }
  return aiProductSearchStatusPromise;
}

function setAiNotice(node, message = "", type = "info") {
  if (!node) return;
  node.hidden = !message;
  node.textContent = message;
  node.dataset.noticeType = type;
}

function updateSearchUrl({ q = "", page = 1, category = "" } = {}) {
  const params = new URLSearchParams(location.search);
  if (q) params.set("q", q);
  else params.delete("q");
  if (category) params.set("category", category);
  else params.delete("category");
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  const next = `${location.pathname}${params.toString() ? `?${params}` : ""}`;
  history.replaceState(null, "", next);
}

function getProductPreviewKey(product) {
  return String(product?.id || product?.slug || product?.name || "");
}

function getProductImages(product) {
  return (Array.isArray(product?.images) ? product.images : [])
    .filter((image) => image?.url)
    .map((image, index) => ({
      url: image.url,
      alt: image.alt || product.name || `Product image ${index + 1}`
    }));
}

function registerProductPreview(product) {
  const key = getProductPreviewKey(product);
  const images = getProductImages(product);
  if (key && images.length) {
    productPreviewStore.set(key, { title: product.name || "Product image", images });
  }
  return { key, images };
}

function getCart() {
  return JSON.parse(localStorage.getItem(cartKey) || "[]");
}

function setCart(items) {
  localStorage.setItem(cartKey, JSON.stringify(items));
  updateCartBadge();
}

function toast(message, type = "success") {
  let box = document.querySelector(".toast");
  if (!box) {
    box = document.createElement("div");
    box.className = "toast";
    document.body.appendChild(box);
  }
  box.className = `toast ${type}`;
  box.textContent = message;
  box.classList.add("show");
  setTimeout(() => box.classList.remove("show"), 2600);
}

function pageLoader() {
  let loader = document.querySelector(".page-loader");
  if (!loader) {
    loader = document.createElement("div");
    loader.className = "page-loader";
    loader.innerHTML = `<div class="loader-card"><span class="spinner"></span><span data-loader-text>Loading...</span></div>`;
    document.body.appendChild(loader);
  }
  return loader;
}

function setPageLoading(isLoading, text = "Loading...") {
  const loader = pageLoader();
  loader.querySelector("[data-loader-text]").textContent = text;
  loader.classList.toggle("show", isLoading);
}

async function withPageLoading(text, task) {
  setPageLoading(true, text);
  try {
    return await task();
  } finally {
    setPageLoading(false);
  }
}

function setButtonLoading(button, isLoading, text = "Loading...") {
  if (!button) return;
  if (isLoading) {
    button.dataset.originalText = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="btn-spinner"></span><span>${text}</span>`;
  } else {
    button.disabled = false;
    if (button.dataset.originalText) button.innerHTML = button.dataset.originalText;
    delete button.dataset.originalText;
  }
}

async function withButtonLoading(button, text, task) {
  if (button?.disabled) return null;
  setButtonLoading(button, true, text);
  try {
    return await task();
  } finally {
    setButtonLoading(button, false);
  }
}

async function runOnce(key, task) {
  if (runningActions.has(key)) return null;
  runningActions.add(key);
  try {
    return await task();
  } finally {
    runningActions.delete(key);
  }
}

function inlineLoading(text = "Loading...") {
  return `<div class="inline-loading"><span class="spinner"></span><span>${text}</span></div>`;
}

function updateCartBadge() {
  const count = getCart().reduce((total, item) => total + Number(item.quantity || 0), 0);
  document.querySelectorAll("[data-cart-count]").forEach((node) => {
    node.textContent = count;
  });
}

async function loadSite() {
  siteState = await api.get("/api/site");
  const s = siteState.settings;
  setFavicon(s.favicon_url);
  document.querySelectorAll("[data-site-name]").forEach((node) => {
      node.textContent = s.website_name || "Habesha Hub";
  });
  document.querySelectorAll("[data-logo]").forEach((node) => {
    if (s.logo_url) {
      node.innerHTML = `<img src="${s.logo_url}" alt="Habesha Hub">`;
    }
  });
  document.querySelectorAll("[data-announcement]").forEach((node) => {
    const message = s.support_header_message || s.announcement_banner || "";
    node.textContent = message;
    node.hidden = !truthySetting(s.support_header_visible, true) || !message;
  });
  const phones = getPhoneNumbers();
  document.querySelectorAll("[data-ethio]").forEach((node) => { node.textContent = phones.find((phone) => phone.type === "ethio")?.phone_number || s.ethio_telecom || ""; });
  document.querySelectorAll("[data-safaricom]").forEach((node) => { node.textContent = phones.find((phone) => phone.type === "safaricom")?.phone_number || s.safaricom || ""; });
  document.querySelectorAll(".topbar").forEach((node) => {
    node.hidden = !truthySetting(s.support_header_visible, true);
  });
  document.querySelectorAll("[data-support-phones]").forEach((node) => {
    const ethio = phones.find((phone) => phone.type === "ethio")?.phone_number || s.ethio_telecom || "";
    const safaricom = phones.find((phone) => phone.type === "safaricom")?.phone_number || s.safaricom || "";
    const links = [
      ethio ? `<a href="tel:${escapeHtml(ethio)}" aria-label="Call Ethio Telecom support">Ethio: ${escapeHtml(ethio)}</a>` : "",
      safaricom ? `<a href="tel:${escapeHtml(safaricom)}" aria-label="Call Safaricom support">Safaricom: ${escapeHtml(safaricom)}</a>` : ""
    ].filter(Boolean).join(" <span aria-hidden=\"true\">|</span> ");
    node.innerHTML = links;
    node.hidden = !truthySetting(s.support_header_visible, true) || !links;
  });
  renderFooter();
  initBuyerAssistantWidget();
}

function setFavicon(url) {
  let link = document.querySelector("link[rel='icon']");
  if (!url) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  const separator = url.includes("?") ? "&" : "?";
  link.href = `${url}${separator}v=${Date.now()}`;
}

function getPhoneNumbers() {
  const phones = Array.isArray(siteState.phoneNumbers) ? siteState.phoneNumbers : [];
  if (phones.length) return phones;
  const s = siteState.settings || {};
  return [
    { label: "Ethio Telecom", phone_number: s.ethio_telecom, type: "ethio" },
    { label: "Safaricom", phone_number: s.safaricom, type: "safaricom" }
  ].filter((phone) => phone.phone_number);
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setMeta(selector, value) {
  const node = document.head.querySelector(selector);
  if (node && value) node.setAttribute("content", value);
}

function setCanonical(url) {
  const node = document.head.querySelector('link[rel="canonical"]');
  if (node && url) node.setAttribute("href", url);
}

function upsertJsonLd(id, data) {
  let node = document.getElementById(id);
  if (!node) {
    node = document.createElement("script");
    node.type = "application/ld+json";
    node.id = id;
    document.head.appendChild(node);
  }
  node.textContent = JSON.stringify(data);
}

function publicPageUrl(pathname = location.pathname) {
  return `${location.origin}${pathname}${location.search || ""}`;
}

function extractYouTubeVideoId(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
  try {
    const parsed = new URL(text);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") return parsed.pathname.split("/").filter(Boolean)[0] || "";
    if (!["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)) return "";
    if (parsed.searchParams.get("v")) return parsed.searchParams.get("v");
    const parts = parsed.pathname.split("/").filter(Boolean);
    const marker = parts.findIndex((part) => ["embed", "shorts", "live"].includes(part));
    return marker >= 0 ? parts[marker + 1] || "" : "";
  } catch {
    return "";
  }
}

function tutorialVideoSettings() {
  const s = siteState.settings || {};
  return tutorialVideos
    .map((video) => {
      const prefix = `tutorial_${video.settingKey}`;
      const title = s[`${prefix}_title`] || video.title;
      const description = s[`${prefix}_description`] || video.description;
      const youtubeUrl = s[`${prefix}_youtube_url`] || video.youtubeUrl;
      const configuredId = s[`${prefix}_youtube_id`] || video.youtubeId;
      const youtubeId = extractYouTubeVideoId(configuredId) || extractYouTubeVideoId(youtubeUrl);
      const visible = s[`${prefix}_visible`] !== "false";
      const order = Number(s[`${prefix}_order`] || video.order || 0);
      return { ...video, title, description, youtubeUrl, configuredId, youtubeId, visible, order };
    })
    .filter((video) => video.visible)
    .sort((a, b) => a.order - b.order);
}

function tutorialWatchUrl(video) {
  return video.youtubeUrl || (video.youtubeId ? `https://www.youtube.com/watch?v=${video.youtubeId}` : "");
}

function tutorialThumbnailUrl(video) {
  return video.youtubeId ? `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg` : "";
}

function renderTutorialVideos() {
  const section = document.querySelector("[data-tutorial-videos-section]");
  if (!section) return;
  const s = siteState.settings || {};
  const heading = s.tutorial_videos_heading || "Learn Habesha Hub in Minutes";
  const description = s.tutorial_videos_description || "Everything you need to know about buying, selling, contacting sellers, and delivery.";
  document.querySelector("[data-tutorial-videos-heading]").textContent = heading;
  document.querySelector("[data-tutorial-videos-description]").textContent = description;
  const grid = document.querySelector("[data-tutorial-video-grid]");
  const videos = tutorialVideoSettings().filter((video) => video.youtubeId);
  if (!grid) return;
  if (!videos.length) {
    grid.innerHTML = `<div class="empty-state tutorial-empty-state">Tutorials are being prepared. Please check back soon.</div>`;
    renderTutorialSupportCard();
    return;
  }
  grid.innerHTML = videos.map((video) => {
    const watchUrl = tutorialWatchUrl(video);
    const thumbnailUrl = tutorialThumbnailUrl(video);
    if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
      console.info("Tutorial video card", {
        key: video.key,
        configuredUrl: video.youtubeUrl,
        configuredId: video.configuredId,
        extractedVideoId: video.youtubeId
      });
    }
    return `
      <article class="tutorial-video-card">
        <a class="tutorial-video-frame" href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${escapeHtml(video.title)} tutorial">
          <img src="${escapeHtml(thumbnailUrl)}" alt="${escapeHtml(video.title)} tutorial thumbnail" loading="lazy">
          <span>Watch Tutorial</span>
        </a>
        <div class="tutorial-video-body">
          <h3>${escapeHtml(video.title)}</h3>
          <p class="muted">${escapeHtml(video.description)}</p>
          <a class="tutorial-watch-link" href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
        </div>
      </article>`;
  }).join("");
  renderTutorialSupportCard();
}

function renderTutorialSupportCard() {
  const card = document.querySelector("[data-tutorial-support-card]");
  if (!card) return;
  const s = siteState.settings || {};
  const phones = getPhoneNumbers();
  const links = [
    ...phones.map((phone) => ({ label: phone.label || "Phone", url: `tel:${phone.phone_number}` })),
    s.whatsapp_url ? { label: "WhatsApp", url: s.whatsapp_url } : null,
    s.telegram_url ? { label: "Telegram", url: s.telegram_url } : null,
    s.email ? { label: "Email", url: `mailto:${s.email}` } : null,
    { label: "Contact Support", url: "contact.html" }
  ].filter((link) => link?.url);
  card.innerHTML = `
    <div>
      <h3>Still have questions?</h3>
      <p class="muted">Contact the Habesha Hub support team and we will help you.</p>
    </div>
    <div class="tutorial-support-actions">
      ${links.map((link, index) => `<a class="btn ${index === 0 ? "" : "secondary"}" href="${escapeHtml(link.url)}"${link.url.startsWith("http") ? ' target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(link.label)}</a>`).join("")}
    </div>`;
}

function setupCallWidget(cartCode = "") {
  const widget = document.querySelector("[data-call-widget]");
  if (!widget) return;
  const panel = widget.querySelector("[data-call-panel]");
  const toggle = widget.querySelector("[data-call-toggle]");
  const phones = getPhoneNumbers();
  panel.innerHTML = `
    <p><strong>Call us after submitting your cart.</strong></p>
    <p class="muted">Provide your order reference${cartCode ? `: ${cartCode}` : " after submission"}.</p>
    ${phones.map((phone) => `<a href="tel:${phone.phone_number}">${phone.label}: ${phone.phone_number}</a>`).join("") || `<p class="muted">No phone numbers configured yet.</p>`}
  `;
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
  };
}

function renderFooter() {
  const footer = document.querySelector("[data-footer]");
  if (!footer) return;
  const s = siteState.settings;
  let links = [];
  try { links = JSON.parse(s.quick_links || "[]"); } catch { links = []; }
  footer.innerHTML = `
    <div class="container footer-grid">
      <div>
        <strong>${s.website_name || "Habesha Hub"}</strong>
        <p class="muted">${s.footer_text || ""}</p>
        <small>${s.copyright || ""}</small>
      </div>
      <div class="footer-links">
        ${links.map((link) => `<a href="${link.url}">${link.label}</a>`).join("")}
        ${siteState.socialLinks.filter((link) => link.url).map((link) => `<a href="${link.url}" target="_blank" rel="noreferrer">${link.label}</a>`).join("")}
      </div>
    </div>`;
}

function setupNav(active) {
  const nav = document.querySelector("[data-nav]");
  if (!nav) return;
  const menuId = `public-menu-${active || "page"}`;
  nav.innerHTML = `
    <a class="brand" href="index.html" aria-label="Habesha Hub homepage"><span data-logo></span><span data-site-name>Habesha Hub</span></a>
    <button class="btn secondary mobile-toggle" data-menu type="button" aria-controls="${menuId}" aria-expanded="false" aria-label="Open navigation menu">Menu</button>
    <div class="nav-links" id="${menuId}" data-nav-links>
      <a href="index.html" class="${active === "home" ? "active" : ""}">Home</a>
      <a href="products.html" class="${active === "products" ? "active" : ""}">Products</a>
      <a href="marketplace.html" class="${active === "marketplace" ? "active" : ""}">Marketplace</a>
      <a href="categories.html" class="${active === "categories" ? "active" : ""}">Categories</a>
      <a href="cart.html" class="${active === "cart" ? "active" : ""}">Cart (<span data-cart-count>0</span>)</a>
      <a href="contact.html" class="${active === "contact" ? "active" : ""}">Contact</a>
      <a href="learn.html" class="${active === "learn" ? "active" : ""}">Learn</a>
      <button class="btn secondary sell-nav-button" data-sell-button type="button">Sell</button>
    </div>`;
  const menuButton = nav.querySelector("[data-menu]");
  const navLinks = nav.querySelector("[data-nav-links]");
  const closeMenu = () => {
    navLinks?.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
    document.body.classList.remove("nav-open");
  };
  const toggleMenu = () => {
    const isOpen = !navLinks?.classList.contains("open");
    navLinks?.classList.toggle("open", isOpen);
    menuButton?.setAttribute("aria-expanded", String(isOpen));
    document.body.classList.toggle("nav-open", isOpen);
  };
  menuButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleMenu();
  });
  navLinks?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
  document.addEventListener("click", (event) => {
    if (!nav.contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
  nav.querySelector("[data-sell-button]")?.addEventListener("click", async () => {
    closeMenu();
    try {
      const status = await api.get("/api/marketplace/auth/status", { credentials: "include" });
      location.href = status.redirect_to || "/api/marketplace/auth/google";
    } catch {
      location.href = "/sell/login.html";
    }
  });
  updateCartBadge();
}

function productCard(product) {
  const { key, images } = registerProductPreview(product);
  const image = images[0]?.url || "";
  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
  const description = product.description || "";
  const showPostedDate = truthySetting(siteState.settings?.show_public_posted_dates, true);
  return `
    <article class="card">
      ${image
        ? `<button class="product-media-button" data-preview-product="${escapeHtml(key)}" type="button" aria-label="Preview ${escapeHtml(product.name)}">
            <img class="card-media" src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}" loading="lazy">
          </button>`
        : `<a class="product-media-link" href="product.html?id=${product.slug}">
            <div class="card-media image-placeholder">Image unavailable</div>
          </a>`}
      <div class="card-body">
        <span class="pill">${product.category_name || "General"}</span>
        <h3><a href="product.html?id=${product.slug}">${product.name}</a></h3>
        ${showPostedDate ? postedDateHtml(product, "created_at") : ""}
        <p class="muted">${description.slice(0, 92)}${description.length > 92 ? "..." : ""}</p>
        <p class="price">${money(product.price)}</p>
        ${hasVariants
          ? `<a class="btn" href="product.html?id=${product.slug}">Choose Options</a>`
          : `<button class="btn" data-add="${product.id}" type="button">Add to Cart</button>`}
      </div>
    </article>`;
}

function categoryCard(category) {
  return `
    <article class="card">
      <a href="products.html?category=${category.slug}">
        <img class="card-media" src="${category.image_url}" alt="${category.name}">
      </a>
      <div class="card-body">
        <h3><a href="products.html?category=${category.slug}">${category.name}</a></h3>
        <p class="muted">${category.description || ""}</p>
        <span class="pill">${category.product_count || 0} products</span>
      </div>
    </article>`;
}

function variantLabel(variant) {
  if (!variant) return "";
  return [variant.name, variant.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ");
}

function variantPrice(product, variant) {
  return Math.max(Number(product.price || 0) + Number(variant?.price_adjustment || 0), 0);
}

function addProductToCart(product, variant = null) {
  const cart = getCart();
  const existing = cart.find((item) => (item.source || "habesha_hub") === "habesha_hub" && item.productId === product.id && (item.variantId || "") === (variant?.id || ""));
  if (existing) existing.quantity += 1;
  else cart.push({
    source: "habesha_hub",
    key: `hub:${product.id}:${variant?.id || ""}`,
    productId: product.id,
    variantId: variant?.id || null,
    name: product.name,
    variantLabel: variantLabel(variant),
    price: variantPrice(product, variant),
    image: product.images?.[0]?.url || "",
    quantity: 1
  });
  setCart(cart);
  toast("Product added to cart.");
}

function marketplaceImages(listing) {
  const images = Array.isArray(listing.images) ? listing.images : [];
  const normalized = images.map((image) => ({ url: image.url || image.secure_url || image.image_url || "", alt: image.alt_text || listing.title })).filter((image) => image.url);
  if (!normalized.length && listing.main_image_url) normalized.push({ url: listing.main_image_url, alt: listing.title });
  return normalized;
}

function marketplacePrice(listing, variant = null) {
  return Math.max(Number(listing.price_etb || 0) + Number(variant?.price_adjustment_etb || 0), 0);
}

function marketplaceVariantLabel(variant) {
  if (!variant) return "";
  return [variant.label, variant.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ");
}

function addMarketplaceToCart(listing, variant = null) {
  const cart = getCart();
  const key = `marketplace:${listing.id}:${variant?.id || ""}`;
  const existing = cart.find((item) => item.key === key);
  if (existing) existing.quantity += 1;
  else {
    const images = marketplaceImages(listing);
    cart.push({
      source: "marketplace",
      key,
      listingId: listing.id,
      variantId: variant?.id || null,
      name: listing.title,
      variantLabel: marketplaceVariantLabel(variant),
      price: marketplacePrice(listing, variant),
      image: images[0]?.url || "",
      sellerName: listing.seller_name || listing.business_name || "Marketplace seller",
      sellerPhone: listing.seller_phone || listing.phone_number || "",
      quantity: 1
    });
  }
  setCart(cart);
  toast("Marketplace item added to cart.");
}

function marketplaceCard(listing) {
  const images = marketplaceImages(listing);
  const image = images[0]?.url || "";
  const hasVariants = Array.isArray(listing.variants) && listing.variants.length > 0;
  const inStock = Number(listing.stock_quantity || 0) > 0;
  const slug = listing.slug || listing.id;
  const showPostedDate = truthySetting(siteState.settings?.show_public_posted_dates, true);
  return `
    <article class="card">
      ${image
        ? `<button class="product-media-button" data-marketplace-preview="${escapeHtml(listing.id)}" type="button" aria-label="Preview ${escapeHtml(listing.title)}"><img class="card-media" src="${escapeHtml(image)}" alt="${escapeHtml(listing.title)}" loading="lazy"></button>`
        : `<a class="product-media-link" href="marketplace-listing.html?id=${escapeHtml(slug)}"><div class="card-media image-placeholder">Image unavailable</div></a>`}
      <div class="card-body">
        <span class="pill">${escapeHtml(listing.category_name || "Marketplace")}</span>
        <h3><a href="marketplace-listing.html?id=${escapeHtml(slug)}">${escapeHtml(listing.title)}</a></h3>
        ${showPostedDate ? postedDateHtml(listing, "published_at") : ""}
        <p class="muted">Sold by ${escapeHtml(listing.seller_name || listing.business_name || "seller")}</p>
        <p class="price">${money(listing.price_etb)}</p>
        ${!inStock
          ? `<button class="btn secondary" type="button" disabled>Out of Stock</button>`
          : hasVariants
          ? `<a class="btn" href="marketplace-listing.html?id=${escapeHtml(slug)}">Choose Options</a>`
          : `<button class="btn" data-add-marketplace="${escapeHtml(listing.id)}" type="button">Add to Cart</button>`}
        <button class="btn secondary ai-compare-button" data-ai-select-listing="${escapeHtml(listing.id)}" type="button">Compare</button>
      </div>
    </article>`;
}

function homeCategoryCard(category) {
  const image = category.icon_url || category.image_url || "";
  const count = Number(category.product_count || category.listing_count || 0);
  const showCount = truthySetting(siteState.settings?.home_show_category_counts, true);
  return `
    <article class="home-category-card">
      <a href="products.html?category=${escapeHtml(category.slug)}">
        <span class="home-category-image">${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(category.name)} category" loading="lazy" decoding="async">` : `<span>${escapeHtml((category.name || "?").slice(0, 2).toUpperCase())}</span>`}</span>
        <span class="home-category-detail"><strong>${escapeHtml(category.name)}</strong>${showCount && count > 0 ? `<small>${count.toLocaleString()} items</small>` : ""}</span>
      </a>
    </article>`;
}

function viewAllCategoriesCard() {
  return `
    <article class="home-category-card home-category-card-all">
      <a href="categories.html">
        <span class="home-category-image"><span>+</span></span>
        <span class="home-category-detail"><strong>View All Categories</strong><small>Explore every department</small></span>
      </a>
    </article>`;
}

function homeTrustItems(settings = {}) {
  const defaults = [
    ["01", "Trusted Sellers", "Approved marketplace sellers"],
    ["02", "Secure Shopping", "Clear cart and order references"],
    ["03", "Fast Support", "Phone and social support"]
  ];
  return defaults.map(([number, title, description], index) => {
    const key = index + 1;
    return {
      number: settings[`home_trust_${key}_number`] || number,
      title: settings[`home_trust_${key}_title`] || title,
      description: settings[`home_trust_${key}_description`] || description,
      visible: truthySetting(settings[`home_trust_${key}_visible`], true),
      order: settingNumber(settings[`home_trust_${key}_order`], key, 1, 9)
    };
  }).filter((item) => item.visible).sort((a, b) => a.order - b.order);
}

function renderHomeTrust(settings = {}) {
  const section = document.querySelector("[data-home-trust-items]")?.closest("section");
  if (section) section.hidden = !truthySetting(settings.home_trust_visible, true);
  const heading = document.querySelector("[data-home-trust-heading]");
  const subtitle = document.querySelector("[data-home-trust-subtitle]");
  if (heading) heading.textContent = settings.home_trust_heading || "Simple, trusted, supported.";
  if (subtitle) {
    subtitle.textContent = settings.home_trust_subtitle || "";
    subtitle.hidden = !subtitle.textContent;
  }
  const wrap = document.querySelector("[data-home-trust-items]");
  if (!wrap) return;
  wrap.innerHTML = homeTrustItems(settings).map((item) => `
    <article>
      <span>${escapeHtml(item.number)}</span>
      <h3>${escapeHtml(item.title)}</h3>
      <p>${escapeHtml(item.description)}</p>
    </article>`).join("");
}

function bindMarketplaceCards(listings) {
  document.querySelectorAll("[data-add-marketplace]").forEach((button) => {
    button.addEventListener("click", () => {
      const listing = listings.find((item) => item.id === button.dataset.addMarketplace);
      if (!listing) return;
      withButtonLoading(button, "Adding...", async () => addMarketplaceToCart(listing));
    });
  });
  document.querySelectorAll("[data-marketplace-preview]").forEach((button) => {
    button.addEventListener("click", () => {
      const listing = listings.find((item) => item.id === button.dataset.marketplacePreview);
      openImagePreview(marketplaceImages(listing), 0, listing?.title || "Marketplace image");
    });
  });
  document.querySelectorAll("[data-ai-select-listing]").forEach((button) => {
    button.addEventListener("click", () => {
      toggleAssistantListingSelection(button.dataset.aiSelectListing);
      button.textContent = buyerAssistantState.selectedListingIds.includes(button.dataset.aiSelectListing) ? "Selected" : "Compare";
      openBuyerAssistant();
    });
  });
}

function bindAddButtons(products) {
  document.querySelectorAll("[data-add]").forEach((button) => {
    button.addEventListener("click", () => {
      const product = products.find((item) => item.id === button.dataset.add);
      if (!product) return;
      withButtonLoading(button, "Adding...", async () => {
        addProductToCart(product);
      });
    });
  });
}

function parseAssistantPrompts(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    if (Array.isArray(parsed)) return parsed.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 6);
  } catch {
    // use defaults below
  }
  return [
    "Find phones under 50,000 ETB",
    "Show laptops suitable for programming",
    "Compare these products",
    "Find a gift for a child",
    "Show recently posted electronics"
  ];
}

function buyerAssistantAllowedOnPage() {
  const page = document.body.dataset.storefrontPage || "";
  const settings = siteState.settings || {};
  if (page === "initCart" || page === "initContact" || page === "initLearn") return false;
  if (page === "initHome") return truthySetting(settings.buyer_ai_assistant_show_home, true);
  if (page === "initMarketplaceDetail" || page === "initProductDetail") return truthySetting(settings.buyer_ai_assistant_show_listing_pages, true);
  if (["initMarketplace", "initProducts", "initCategories"].includes(page)) return truthySetting(settings.buyer_ai_assistant_show_search_pages, true);
  return false;
}

function assistantEvent(name, detail = {}) {
  const safeDetail = { ...detail };
  delete safeDetail.message;
  document.dispatchEvent(new CustomEvent("habesha:buyer-assistant", { detail: { name, ...safeDetail } }));
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
    console.info("Buyer assistant event", { name, ...safeDetail });
  }
}

function initBuyerAssistantWidget() {
  if (buyerAssistantState.initialized || !buyerAssistantAllowedOnPage()) return;
  const settings = siteState.settings || {};
  if (!truthySetting(settings.buyer_ai_assistant_enabled, true)) return;
  buyerAssistantState.initialized = true;
  const prompts = parseAssistantPrompts(settings.buyer_ai_assistant_prompts);
  const root = document.createElement("aside");
  root.className = "buyer-ai-assistant";
  root.setAttribute("data-buyer-ai-assistant", "");
  root.innerHTML = `
    <button class="buyer-ai-toggle" data-ai-toggle type="button" aria-expanded="false" aria-controls="buyer-ai-panel">AI Shopping Help</button>
    <section class="buyer-ai-panel" id="buyer-ai-panel" data-ai-panel hidden aria-label="${escapeHtml(settings.buyer_ai_assistant_name || "Habesha Hub AI Shopping Assistant")}">
      <div class="buyer-ai-head">
        <div>
          <strong>${escapeHtml(settings.buyer_ai_assistant_name || "Habesha Hub AI Shopping Assistant")}</strong>
          <small>${escapeHtml(settings.buyer_ai_assistant_welcome || "Tell me what you want to buy and I will search and let u know.")}</small>
        </div>
        <button type="button" data-ai-close aria-label="Close AI shopping assistant">Close</button>
      </div>
      <div class="buyer-ai-messages" data-ai-messages role="log" aria-live="polite"></div>
      <div class="buyer-ai-prompts" data-ai-prompts>${prompts.map((prompt) => `<button type="button" data-ai-prompt="${escapeHtml(prompt)}">${escapeHtml(prompt)}</button>`).join("")}</div>
      <form class="buyer-ai-form" data-ai-form>
        <label class="sr-only" for="buyer-ai-input">Ask the AI shopping assistant</label>
        <input id="buyer-ai-input" class="field" name="message" maxlength="500" autocomplete="off" placeholder="Ask for products, comparisons, or advice">
        <button class="btn" type="submit">Send</button>
      </form>
      <button class="buyer-ai-clear" type="button" data-ai-clear>Start New Conversation</button>
    </section>`;
  document.body.appendChild(root);
  renderBuyerAssistantMessages();
  root.querySelector("[data-ai-toggle]").addEventListener("click", openBuyerAssistant);
  root.querySelector("[data-ai-close]").addEventListener("click", closeBuyerAssistant);
  root.querySelector("[data-ai-clear]").addEventListener("click", () => {
    buyerAssistantState.messages = [];
    buyerAssistantState.selectedListingIds = [];
    renderBuyerAssistantMessages();
  });
  root.querySelectorAll("[data-ai-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      root.querySelector("[name='message']").value = button.dataset.aiPrompt;
      root.querySelector("[data-ai-form]").requestSubmit();
    });
  });
  root.querySelector("[data-ai-form]").addEventListener("submit", submitBuyerAssistantMessage);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeBuyerAssistant();
  });
}

function openBuyerAssistant() {
  const root = document.querySelector("[data-buyer-ai-assistant]");
  if (!root) return;
  const panel = root.querySelector("[data-ai-panel]");
  const toggle = root.querySelector("[data-ai-toggle]");
  panel.hidden = false;
  toggle.setAttribute("aria-expanded", "true");
  buyerAssistantState.open = true;
  assistantEvent("assistant_opened");
  setTimeout(() => root.querySelector("[name='message']")?.focus(), 0);
}

function closeBuyerAssistant() {
  const root = document.querySelector("[data-buyer-ai-assistant]");
  if (!root) return;
  root.querySelector("[data-ai-panel]").hidden = true;
  root.querySelector("[data-ai-toggle]").setAttribute("aria-expanded", "false");
  buyerAssistantState.open = false;
}

function toggleAssistantListingSelection(listingId) {
  if (!listingId) return;
  const exists = buyerAssistantState.selectedListingIds.includes(listingId);
  buyerAssistantState.selectedListingIds = exists
    ? buyerAssistantState.selectedListingIds.filter((id) => id !== listingId)
    : [...buyerAssistantState.selectedListingIds, listingId].slice(-4);
}

function renderBuyerAssistantMessages(loading = false) {
  const box = document.querySelector("[data-ai-messages]");
  if (!box) return;
  const messages = buyerAssistantState.messages.length
    ? buyerAssistantState.messages
    : [{ role: "assistant", content: siteState.settings?.buyer_ai_assistant_welcome || "Tell me what you want to buy and I will search and let u know." }];
  box.innerHTML = messages.map((message) => `
    <article class="buyer-ai-message ${message.role === "user" ? "user" : "assistant"}">
      <p>${escapeHtml(message.content)}</p>
      ${Array.isArray(message.listings) && message.listings.length ? `<div class="buyer-ai-results">${message.listings.map(assistantListingCard).join("")}</div>` : ""}
    </article>`).join("") + (loading ? `<div class="buyer-ai-loading"><span>Typing</span><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>` : "");
  box.scrollTop = box.scrollHeight;
  box.querySelectorAll("[data-ai-result-link]").forEach((link) => {
    link.addEventListener("click", () => assistantEvent("result_clicked", { listingId: link.dataset.aiResultLink }));
  });
}

function assistantListingCard(listing = {}) {
  return `
    <a class="buyer-ai-result-card" href="${escapeHtml(listing.url || "#")}" data-ai-result-link="${escapeHtml(listing.id || "")}">
      ${listing.image_url ? `<img src="${escapeHtml(listing.image_url)}" alt="${escapeHtml(listing.title || "Marketplace listing")}" loading="lazy">` : `<span class="image-placeholder">No image</span>`}
      <span><b class="source-badge">${escapeHtml(listing.source_label || (listing.source === "store" ? "Store" : "Marketplace"))}</b><strong>${escapeHtml(listing.title || "Marketplace listing")}</strong><small>${money(listing.price_etb)}${listing.seller_name ? ` | ${escapeHtml(listing.seller_name)}` : ""}${listing.condition ? ` | ${escapeHtml(listing.condition)}` : ""}</small>${listing.reason ? `<em>${escapeHtml(listing.reason)}</em>` : ""}</span>
    </a>`;
}

function productToAssistantItem(product = {}) {
  const image = Array.isArray(product.images) ? product.images[0]?.url : "";
  return {
    id: product.id,
    source: "store",
    source_label: "Store",
    title: product.name,
    price_etb: product.price,
    seller_name: "Habesha Hub",
    condition: "",
    image_url: image || "",
    url: `/product.html?id=${encodeURIComponent(product.slug || product.id)}`,
    reason: product.category_name ? `Matches ${product.category_name}.` : "Available in the Habesha Hub store."
  };
}

function marketplaceToAssistantItem(listing = {}) {
  const images = marketplaceImages(listing);
  return {
    id: listing.id,
    source: "marketplace",
    source_label: "Marketplace",
    title: listing.title,
    price_etb: listing.price_etb,
    seller_name: listing.seller_name || listing.business_name || "Marketplace seller",
    condition: listing.condition || "",
    image_url: images[0]?.url || "",
    url: `/marketplace-listing.html?id=${encodeURIComponent(listing.slug || listing.id)}`,
    reason: listing.category_name ? `Matches ${listing.category_name}.` : "Available from a seller."
  };
}

async function assistantCatalogFallback(message) {
  const normalized = String(message || "").toLowerCase();
  const fallbackQuery = /\bbeauty|skin ?care|skincare|soap|perfume|fragrance|cosmetic|makeup|cream|lotion\b/i.test(normalized)
    ? "beauty skin care soap perfume fragrance"
    : /\bphone|mobile|smartphone|ስልክ\b/i.test(normalized)
      ? "phone mobile smartphone"
      : /\bshoe|shoes|sneaker|footwear\b/i.test(normalized)
        ? "shoe shoes sneaker"
        : message;
  const query = encodeURIComponent(fallbackQuery);
  try {
    const [products, marketplace] = await Promise.all([
      api.get(`/api/products?page=1&limit=8&search=${query}`).catch(() => ({ items: [] })),
      api.get(`/api/marketplace/listings?page=1&limit=8&search=${query}`).catch(() => ({ items: [] }))
    ]);
    const items = [
      ...(products.items || []).map(productToAssistantItem),
      ...(marketplace.items || []).map(marketplaceToAssistantItem)
    ];
    return items.slice(0, 6);
  } catch {
    return [];
  }
}

async function submitBuyerAssistantMessage(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const input = form.elements.message;
  const message = String(input.value || "").trim();
  if (!message) return;
  const button = form.querySelector("button[type='submit']");
  input.value = "";
  buyerAssistantState.messages.push({ role: "user", content: message });
  renderBuyerAssistantMessages(true);
  assistantEvent("message_submitted");
  await withButtonLoading(button, "Sending...", async () => {
    try {
      const response = await api.post("/api/marketplace/buyer/ai-assistant", {
        message,
        conversation: buyerAssistantState.messages.slice(-8).map((item) => ({ role: item.role, content: item.content })),
        currentListingId: buyerAssistantState.currentListingId,
        selectedListingIds: buyerAssistantState.selectedListingIds
      });
      if (!response.ok && !response.listings?.length) assistantEvent("assistant_error", { reason: "disabled_or_empty" });
      if (response.comparison) assistantEvent("comparison_requested");
      let listings = response.listings || [];
      let content = response.answer || "AI shopping assistant is not available yet.";
      if (!listings.length) {
        const conversationQuery = buyerAssistantState.messages
          .filter((item) => item.role === "user")
          .slice(-4)
          .map((item) => item.content)
          .join(" ");
        listings = await assistantCatalogFallback(conversationQuery || message);
        if (listings.length) {
          content = "I found these available products in the Habesha Hub catalog. Please open a card to check the details.";
        } else {
          assistantEvent("no_results");
        }
      }
      buyerAssistantState.messages.push({
        role: "assistant",
        content,
        listings
      });
    } catch (error) {
      assistantEvent("assistant_error", { reason: "request_failed" });
      buyerAssistantState.messages.push({ role: "assistant", content: "AI shopping assistant is not available right now. Please use product search and try again later." });
    } finally {
      renderBuyerAssistantMessages(false);
    }
  });
}

async function initHome() {
  setupNav("home");
  await loadSite();
  const s = siteState.settings;
  const headingWrap = document.querySelector("[data-home-heading-wrap]");
  if (headingWrap) headingWrap.hidden = !truthySetting(s.home_heading_visible, true);
  document.querySelector("[data-home-heading]").textContent = s.home_heading || "Habesha Hub Marketplace";
  document.querySelector("[data-home-supporting]").textContent = s.home_supporting_sentence || "Browse products and marketplace listings from sellers across Ethiopia.";
  document.querySelector("[data-home-search] .field").placeholder = s.home_search_placeholder || "Search phones, shoes, beauty, home goods";
  document.querySelector("[data-home-search-button]").textContent = s.home_search_button_label || "Search";
  document.querySelector("[data-home-search]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get("q");
    const params = new URLSearchParams();
    if (String(query || "").trim()) params.set("q", String(query).trim());
    location.href = `products.html${params.toString() ? `?${params}` : ""}`;
  });

  document.querySelector("[data-home-categories-heading]").textContent = s.home_categories_heading || "Shop by category";
  document.querySelector("[data-home-products-heading]").textContent = s.home_products_heading || "Fresh picks for you";
  document.querySelector("[data-home-marketplace-heading]").textContent = s.home_marketplace_heading || "Latest seller listings";
  document.querySelector("[data-featured-categories]")?.closest("section")?.toggleAttribute("hidden", !truthySetting(s.home_categories_visible, true));
  document.querySelector("[data-featured-products]")?.closest("section")?.toggleAttribute("hidden", !truthySetting(s.home_products_visible, true));
  document.querySelector("[data-home-seller-section]")?.toggleAttribute("hidden", !truthySetting(s.home_seller_cta_visible, true));
  document.querySelector("[data-home-learn-section]")?.toggleAttribute("hidden", !truthySetting(s.home_learn_cta_visible, true));
  renderHomeTrust(s);

  const categoryLimit = settingNumber(s.home_category_limit, 11, 2, 24);
  const productLimit = settingNumber(s.home_products_limit, 8, 1, 24);
  const marketplaceLimit = settingNumber(s.home_marketplace_limit, 8, 1, 24);
  const [categories, featured, marketplace] = await Promise.all([
    api.get("/api/categories"),
    api.get(`/api/products?featured=true&limit=${productLimit}`),
    truthySetting(s.home_marketplace_visible, true) ? api.get(`/api/marketplace/listings?page=1&limit=${marketplaceLimit}`) : Promise.resolve({ items: [] })
  ]);
  const allCategories = Array.isArray(categories) ? categories : [];
  const visibleCategories = allCategories.slice(0, categoryLimit);
  document.querySelector("[data-featured-categories]").innerHTML = `${visibleCategories.map(homeCategoryCard).join("")}${allCategories.length > visibleCategories.length ? viewAllCategoriesCard() : ""}` || `<p class="muted">Categories are coming soon.</p>`;
  const featuredItems = Array.isArray(featured.items) ? featured.items : [];
  document.querySelector("[data-featured-products]").innerHTML = featuredItems.slice(0, productLimit).map(productCard).join("") || `<p class="muted">Featured products are coming soon.</p>`;
  const marketplaceItems = Array.isArray(marketplace.items) ? marketplace.items : [];
  const marketplaceSection = document.querySelector("[data-home-marketplace-section]");
  if (marketplaceSection) marketplaceSection.hidden = !truthySetting(s.home_marketplace_visible, true);
  document.querySelector("[data-home-marketplace-listings]").innerHTML = marketplaceItems.map(marketplaceCard).join("") || `<p class="muted">Marketplace listings are coming soon.</p>`;
  bindAddButtons(featuredItems);
  bindProductImagePreviews(featuredItems);
  bindMarketplaceCards(marketplaceItems);
}

function ensureImagePreviewModal() {
  let modal = document.querySelector("[data-image-preview-modal]");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.className = "image-preview-modal";
  modal.setAttribute("data-image-preview-modal", "");
  modal.hidden = true;
  modal.innerHTML = `
    <div class="image-preview-shell" role="dialog" aria-modal="true" aria-label="Product image preview">
      <button class="image-preview-close" data-image-preview-close type="button">Close</button>
      <button class="image-preview-nav prev" data-image-preview-prev type="button" aria-label="Previous image">Previous</button>
      <div class="image-preview-stage" data-image-preview-stage>
        <img data-image-preview-img alt="">
        <div class="image-preview-error" data-image-preview-error hidden>Image could not be loaded.</div>
      </div>
      <button class="image-preview-nav next" data-image-preview-next type="button" aria-label="Next image">Next</button>
      <div class="image-preview-toolbar">
        <button class="btn secondary" data-image-preview-zoom-out type="button">Zoom out</button>
        <span data-image-preview-counter></span>
        <button class="btn secondary" data-image-preview-zoom-in type="button">Zoom in</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeImagePreview();
  });
  modal.querySelector("[data-image-preview-close]").addEventListener("click", closeImagePreview);
  modal.querySelector("[data-image-preview-prev]").addEventListener("click", () => moveImagePreview(-1));
  modal.querySelector("[data-image-preview-next]").addEventListener("click", () => moveImagePreview(1));
  modal.querySelector("[data-image-preview-zoom-out]").addEventListener("click", () => setImagePreviewZoom(imagePreviewState.zoom - 0.25));
  modal.querySelector("[data-image-preview-zoom-in]").addEventListener("click", () => setImagePreviewZoom(imagePreviewState.zoom + 0.25));
  return modal;
}

function renderImagePreview() {
  const modal = ensureImagePreviewModal();
  const image = imagePreviewState.images[imagePreviewState.index];
  const img = modal.querySelector("[data-image-preview-img]");
  const error = modal.querySelector("[data-image-preview-error]");
  const counter = modal.querySelector("[data-image-preview-counter]");
  const prev = modal.querySelector("[data-image-preview-prev]");
  const next = modal.querySelector("[data-image-preview-next]");
  if (!image) return closeImagePreview();
  error.hidden = true;
  img.hidden = false;
  img.onload = () => {
    error.hidden = true;
    img.hidden = false;
  };
  img.onerror = () => {
    img.hidden = true;
    error.hidden = false;
  };
  img.src = image.url;
  img.alt = image.alt || imagePreviewState.title || "Product image";
  img.style.transform = `scale(${imagePreviewState.zoom})`;
  counter.textContent = `${imagePreviewState.index + 1} / ${imagePreviewState.images.length}`;
  prev.disabled = imagePreviewState.images.length <= 1;
  next.disabled = imagePreviewState.images.length <= 1;
}

function openImagePreview(images, index = 0, title = "Product image") {
  if (!images?.length) {
    toast("No product image is available.", "error");
    return;
  }
  imagePreviewState.images = images;
  imagePreviewState.index = Math.min(Math.max(index, 0), images.length - 1);
  imagePreviewState.zoom = 1;
  imagePreviewState.title = title;
  const modal = ensureImagePreviewModal();
  modal.hidden = false;
  document.body.classList.add("preview-open");
  renderImagePreview();
}

function closeImagePreview() {
  const modal = document.querySelector("[data-image-preview-modal]");
  if (modal) modal.hidden = true;
  document.body.classList.remove("preview-open");
}

function moveImagePreview(direction) {
  if (imagePreviewState.images.length <= 1) return;
  const next = imagePreviewState.index + direction;
  imagePreviewState.index = (next + imagePreviewState.images.length) % imagePreviewState.images.length;
  imagePreviewState.zoom = 1;
  renderImagePreview();
}

function setImagePreviewZoom(nextZoom) {
  imagePreviewState.zoom = Math.min(3, Math.max(0.75, nextZoom));
  renderImagePreview();
}

function bindProductImagePreviews(products = []) {
  products.forEach(registerProductPreview);
  document.querySelectorAll("[data-preview-product]").forEach((button) => {
    button.addEventListener("click", () => {
      const preview = productPreviewStore.get(button.dataset.previewProduct);
      if (!preview) {
        toast("No product image is available.", "error");
        return;
      }
      openImagePreview(preview.images, 0, preview.title);
    });
  });
}

async function initProducts() {
  setupNav("products");
  await loadSite();
  const params = new URLSearchParams(location.search);
  const category = params.get("category") || "";
  const initialQuery = params.get("q") || params.get("search") || "";
  let currentPage = Math.max(Number(params.get("page")) || 1, 1);
  const [categories] = await Promise.all([api.get("/api/categories")]);
  const categorySelect = document.querySelector("[data-category-filter]");
  const searchInput = document.querySelector("[data-search]");
  const searchButton = document.querySelector("[data-ai-search]");
  const notice = document.querySelector("[data-ai-search-meta]");
  categorySelect.innerHTML = `<option value="">All categories</option>${categories.map((c) => `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.name)}</option>`).join("")}`;
  categorySelect.value = category;
  searchInput.value = initialQuery;

  async function keywordSearch({ page = 1, search = searchInput.value.trim(), selectedCategory = categorySelect.value } = {}) {
    return api.get(`/api/products?page=${page}&limit=${LISTING_PAGE_SIZE}&search=${encodeURIComponent(search)}&category=${encodeURIComponent(selectedCategory)}`);
  }

  async function aiSearch({ page = 1, search, selectedCategory }) {
    const status = await aiProductSearchStatus();
    if (!status.enabled || !status.available) throw Object.assign(new Error("AI search unavailable"), { friendlyFallback: true });
    const payload = await api.post("/api/marketplace/search/ai", { query: search, page, limit: LISTING_PAGE_SIZE, category: selectedCategory });
    return normalizeAiSearchResult(payload, page, LISTING_PAGE_SIZE);
  }

  async function render(page = 1) {
    currentPage = page;
    const requestId = ++latestProductsSearchRequest;
    const list = document.querySelector("[data-products]");
    const search = searchInput.value.trim();
    const selectedCategory = categorySelect.value;
    const useAi = Boolean(search);
    list.innerHTML = inlineLoading(useAi ? "Understanding your search..." : "Loading products...");
    if (searchButton) {
      searchButton.disabled = true;
      searchButton.textContent = useAi ? "Understanding..." : "Search";
    }
    setAiNotice(notice, "");
    try {
      updateSearchUrl({ q: search, page, category: selectedCategory });
      let result;
      let mode = "keyword";
      let productItems = [];
      let marketplaceItems = [];
      if (useAi) {
        const keywordResult = await keywordSearch({ page, search, selectedCategory });
        productItems = normalizeSearchItems(keywordResult);
        let keywordPagination = normalizeSearchPagination(keywordResult, page, LISTING_PAGE_SIZE);
        try {
          const aiResult = await aiSearch({ page, search, selectedCategory });
          marketplaceItems = normalizeSearchItems(aiResult);
          const aiPagination = normalizeSearchPagination(aiResult, page, LISTING_PAGE_SIZE);
          result = {
            page,
            limit: LISTING_PAGE_SIZE,
            total: keywordPagination.total + aiPagination.total,
            totalPages: Math.max(keywordPagination.totalPages || 1, aiPagination.totalPages || 1),
            fallback: aiResult.fallback,
            mode: aiResult.mode
          };
          mode = "combined";
        } catch (error) {
          if (!error?.friendlyFallback) console.warn("AI product search failed; falling back to keyword search", { status: error?.status || "request_failed" });
          setAiNotice(notice, "AI search is temporarily unavailable. Showing standard search results.", "warning");
          result = keywordResult;
          mode = "keyword-fallback";
        }
      } else {
        result = await keywordSearch({ page, search, selectedCategory });
        productItems = normalizeSearchItems(result);
      }
      if (requestId !== latestProductsSearchRequest) return;
      if (!useAi) productItems = normalizeSearchItems(result);
      const items = [...productItems, ...marketplaceItems];
      const pagination = normalizeSearchPagination(result, page, LISTING_PAGE_SIZE);
      if (pagination.total > 0 && page > pagination.totalPages) {
        await render(pagination.totalPages);
        return;
      }
      const visibleItems = items.slice(0, LISTING_PAGE_SIZE);
      list.innerHTML = items.length
        ? visibleItems.map((item) => item.source === "marketplace" ? marketplaceCard(item) : productCard(item)).join("")
        : `<p class="muted">No products found.</p>`;
      if (mode === "combined") setAiNotice(notice, result.fallback ? "Showing product and regular marketplace search results." : "AI search added matching marketplace results.");
      renderPaginationControls(document.querySelector("[data-pagination]"), pagination, render);
      bindAddButtons(productItems);
      bindProductImagePreviews(productItems);
      bindMarketplaceCards(marketplaceItems);
    } catch (error) {
      list.innerHTML = `<p class="muted">Products could not be loaded.</p>`;
      toast(error.message, "error");
    } finally {
      if (searchButton && requestId === latestProductsSearchRequest) {
        searchButton.disabled = false;
        searchButton.textContent = "Search";
      }
    }
  }
  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => render(1), 450);
  });
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      render(1);
    }
  });
  searchButton?.addEventListener("click", () => render(1));
  categorySelect.addEventListener("change", () => render(1));
  await render(currentPage);
}

async function initMarketplace() {
  setupNav("marketplace");
  await loadSite();
  const params = new URLSearchParams(location.search);
  const category = params.get("category") || "";
  const initialQuery = params.get("q") || params.get("search") || "";
  const initialPage = Math.max(Number(params.get("page")) || 1, 1);
  const categories = await api.get("/api/marketplace/categories");
  const categorySelect = document.querySelector("[data-category-filter]");
  const searchInput = document.querySelector("[data-search]");
  const searchButton = document.querySelector("[data-ai-search]");
  const meta = document.querySelector("[data-ai-search-meta]");
  const chipWrap = document.querySelector("[data-ai-filter-chips]");
  const ignoredAiFilters = new Set();
  categorySelect.innerHTML = `<option value="">All marketplace categories</option>${categories.map((c) => {
    const children = c.children || [];
    const parentOption = `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.name)}</option>`;
    return children.length
      ? `${parentOption}${children.map((child) => `<option value="${escapeHtml(child.slug)}">&nbsp;&nbsp;${escapeHtml(child.name)}</option>`).join("")}`
      : parentOption;
  }).join("")}`;
  categorySelect.value = category;
  searchInput.value = initialQuery;

  function interpretedChips(interpreted = {}) {
    const chips = [];
    if (interpreted.category) chips.push({ key: "category", label: interpreted.category });
    if (interpreted.brand) chips.push({ key: "brand", label: interpreted.brand });
    if (interpreted.condition) chips.push({ key: "condition", label: interpreted.condition });
    if (interpreted.maxPrice !== null && interpreted.maxPrice !== undefined) chips.push({ key: "maxPrice", label: `Under ${Number(interpreted.maxPrice).toLocaleString()} ETB` });
    if (interpreted.minPrice !== null && interpreted.minPrice !== undefined) chips.push({ key: "minPrice", label: `From ${Number(interpreted.minPrice).toLocaleString()} ETB` });
    if (interpreted.color) chips.push({ key: "color", label: interpreted.color });
    if (interpreted.size) chips.push({ key: "size", label: `Size ${interpreted.size}` });
    if (interpreted.model) chips.push({ key: "model", label: interpreted.model });
    return chips.filter((chip) => !ignoredAiFilters.has(chip.key));
  }

  function renderAiMeta(result) {
    const chips = interpretedChips(result.interpreted || {});
    chipWrap.hidden = chips.length === 0;
    chipWrap.innerHTML = chips.map((chip) => `<button class="ai-filter-chip" data-remove-ai-filter="${escapeHtml(chip.key)}" type="button">${escapeHtml(chip.label)} <span aria-hidden="true">x</span></button>`).join("");
    chipWrap.querySelectorAll("[data-remove-ai-filter]").forEach((button) => button.addEventListener("click", () => {
      ignoredAiFilters.add(button.dataset.removeAiFilter);
      render(1);
    }));
    meta.hidden = !result.mode;
    meta.textContent = result.mode === "keyword-fallback" ? "Showing regular marketplace search results." : "AI search understood your request.";
  }

  async function render(page = 1) {
    const list = document.querySelector("[data-marketplace-listings]");
    const search = searchInput.value.trim();
    const selectedCategory = categorySelect.value;
    list.innerHTML = inlineLoading(search ? "Understanding your search..." : "Loading marketplace listings...");
    searchButton.disabled = true;
    searchButton.textContent = search ? "Searching..." : "Search";
    try {
      updateSearchUrl({ q: search, page, category: selectedCategory });
      const result = search
        ? await api.post("/api/marketplace/search/ai", { query: search, page, limit: LISTING_PAGE_SIZE, category: selectedCategory, ignoreFilters: [...ignoredAiFilters] })
        : await api.get(`/api/marketplace/listings?page=${page}&limit=${LISTING_PAGE_SIZE}&search=&category=${encodeURIComponent(selectedCategory)}`);
      const pagination = normalizeSearchPagination(result, page, LISTING_PAGE_SIZE);
      if (pagination.total > 0 && page > pagination.totalPages) {
        await render(pagination.totalPages);
        return;
      }
      const items = (Array.isArray(result.items) ? result.items : []).slice(0, LISTING_PAGE_SIZE);
      list.innerHTML = items.map(marketplaceCard).join("") || `<p class="muted">No marketplace listings found.</p>`;
      if (search) renderAiMeta(result);
      else {
        meta.hidden = true;
        chipWrap.hidden = true;
        chipWrap.innerHTML = "";
      }
      renderPaginationControls(document.querySelector("[data-pagination]"), pagination, render);
      bindMarketplaceCards(items);
    } catch (error) {
      list.innerHTML = `<p class="muted">Marketplace listings could not be loaded.</p>`;
      toast(error.message, "error");
    } finally {
      searchButton.disabled = false;
      searchButton.textContent = "Search";
    }
  }
  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    ignoredAiFilters.clear();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => render(1), 450);
  });
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      ignoredAiFilters.clear();
      render(1);
    }
  });
  searchButton.addEventListener("click", () => { ignoredAiFilters.clear(); render(1); });
  categorySelect.addEventListener("change", () => { ignoredAiFilters.clear(); render(1); });
  await render(initialPage);
}

async function initMarketplaceDetail() {
  setupNav("marketplace");
  await loadSite();
  const id = new URLSearchParams(location.search).get("id");
  const listing = await api.get(`/api/marketplace/listings/${encodeURIComponent(id)}`);
  buyerAssistantState.currentListingId = listing.id || id;
  const images = marketplaceImages(listing);
  const listingUrl = publicPageUrl();
  const listingDescription = listing.description || `Marketplace listing on Habesha Hub in Ethiopia.`;
  document.title = `${listing.title} | Habesha Hub Marketplace`;
  setCanonical(listingUrl);
  setMeta('meta[name="description"]', listingDescription.slice(0, 155));
  setMeta('meta[property="og:title"]', `${listing.title} | Habesha Hub Marketplace`);
  setMeta('meta[property="og:description"]', listingDescription.slice(0, 200));
  setMeta('meta[property="og:url"]', listingUrl);
  setMeta('meta[property="og:image"]', images[0]?.url || "https://hubeshahub.onrender.com/assets/habesha-hub-og.svg");
  setMeta('meta[property="og:image:alt"]', listing.title);
  setMeta('meta[name="twitter:title"]', `${listing.title} | Habesha Hub Marketplace`);
  setMeta('meta[name="twitter:description"]', listingDescription.slice(0, 200));
  setMeta('meta[name="twitter:image"]', images[0]?.url || "https://hubeshahub.onrender.com/assets/habesha-hub-og.svg");
  upsertJsonLd("listing-jsonld", {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": listing.title,
    "description": listingDescription,
    "image": images.map((image) => image.url),
    "url": listingUrl,
    "offers": {
      "@type": "Offer",
      "price": String(Number(listing.price_etb || 0)),
      "priceCurrency": "ETB",
      "availability": Number(listing.stock_quantity || 0) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      "url": listingUrl
    }
  });
  document.querySelector("[data-title]").textContent = listing.title;
  document.querySelector("[data-category]").textContent = listing.category_name || "Marketplace";
  document.querySelector("[data-category]").insertAdjacentHTML("afterend", postedDateHtml(listing, "published_at") || "");
  document.querySelector("[data-price]").textContent = money(listing.price_etb);
  document.querySelector("[data-description]").textContent = listing.description || "";
  document.querySelector("[data-stock]").textContent = `${Number(listing.stock_quantity || 0)} available`;
  document.querySelector("[data-seller]").textContent = listing.seller_name || listing.business_name || "Marketplace seller";
  const variantWrap = document.querySelector("[data-variant-wrap]");
  const variantSelect = document.querySelector("[data-variant]");
  if (listing.variants?.length) {
    variantWrap.hidden = false;
    variantSelect.innerHTML = `<option value="">Choose size, color, or model</option>${listing.variants.map((variant) => {
      const disabled = Number(variant.stock_quantity || 0) <= 0 ? "disabled" : "";
      const suffix = Number(variant.price_adjustment_etb) ? ` - ${money(marketplacePrice(listing, variant))}` : "";
      return `<option value="${variant.id}" ${disabled}>${escapeHtml(marketplaceVariantLabel(variant))}${suffix}${disabled ? " (out of stock)" : ""}</option>`;
    }).join("")}`;
    variantSelect.addEventListener("change", () => {
      const selected = listing.variants.find((variant) => variant.id === variantSelect.value);
      document.querySelector("[data-price]").textContent = money(marketplacePrice(listing, selected));
      document.querySelector("[data-stock]").textContent = selected ? `${Number(selected.stock_quantity || 0)} available` : `${Number(listing.stock_quantity || 0)} available`;
    });
  }
  const main = document.querySelector("[data-main-image]");
  const notice = document.createElement("div");
  notice.className = "gallery-notice";
  notice.hidden = true;
  main.after(notice);
  if (images.length) {
    main.src = images[0].url;
    main.alt = listing.title;
    main.classList.add("is-previewable");
    main.addEventListener("click", () => openImagePreview(images, Math.max(images.findIndex((image) => image.url === main.src), 0), listing.title));
    main.onerror = () => {
      notice.textContent = "Image could not be loaded.";
      notice.hidden = false;
    };
  } else {
    main.hidden = true;
    notice.textContent = "Image unavailable.";
    notice.hidden = false;
  }
  document.querySelector("[data-thumbs]").innerHTML = images.map((image, index) => `<img class="${index === 0 ? "active" : ""}" src="${escapeHtml(image.url)}" alt="${escapeHtml(image.alt || listing.title)}" data-src="${escapeHtml(image.url)}">`).join("");
  document.querySelectorAll("[data-src]").forEach((thumb) => thumb.addEventListener("click", () => {
    main.src = thumb.dataset.src;
    main.hidden = false;
    notice.hidden = true;
    document.querySelectorAll("[data-src]").forEach((node) => node.classList.remove("active"));
    thumb.classList.add("active");
  }));
  document.querySelector("[data-add-detail]").addEventListener("click", () => {
    if (Number(listing.stock_quantity || 0) <= 0) {
      toast("This listing is out of stock.", "error");
      return;
    }
    const selected = listing.variants?.length ? listing.variants.find((variant) => variant.id === variantSelect.value) : null;
    if (listing.variants?.length && !selected) {
      toast("Please choose a listing option.");
      return;
    }
    if (selected && Number(selected.stock_quantity || 0) <= 0) {
      toast("Selected listing option is out of stock.", "error");
      return;
    }
    withButtonLoading(document.querySelector("[data-add-detail]"), "Adding...", async () => addMarketplaceToCart(listing, selected));
  });
}

async function initCategories() {
  setupNav("categories");
  await loadSite();
  async function render() {
    const list = document.querySelector("[data-categories]");
    list.innerHTML = inlineLoading("Loading categories...");
    try {
      const search = document.querySelector("[data-search]").value;
      const categories = await api.get(`/api/categories?search=${encodeURIComponent(search)}`);
      list.innerHTML = categories.map(categoryCard).join("") || `<p class="muted">No categories found.</p>`;
    } catch (error) {
      list.innerHTML = `<p class="muted">Categories could not be loaded.</p>`;
      toast(error.message, "error");
    }
  }
  document.querySelector("[data-search]").addEventListener("input", render);
  await render();
}

async function initProductDetail() {
  setupNav("products");
  await loadSite();
  const id = new URLSearchParams(location.search).get("id");
  const product = await api.get(`/api/products/${id}`);
  buyerAssistantState.currentListingId = null;
  const images = getProductImages(product);
  const productUrl = publicPageUrl();
  const productDescription = product.description || `${product.name} available on Habesha Hub in Ethiopia.`;
  document.title = `${product.name} | Habesha Hub`;
  setCanonical(productUrl);
  setMeta('meta[name="description"]', productDescription.slice(0, 155));
  setMeta('meta[property="og:title"]', `${product.name} | Habesha Hub`);
  setMeta('meta[property="og:description"]', productDescription.slice(0, 200));
  setMeta('meta[property="og:url"]', productUrl);
  setMeta('meta[property="og:image"]', images[0]?.url || "https://hubeshahub.onrender.com/assets/habesha-hub-og.svg");
  setMeta('meta[property="og:image:alt"]', product.name);
  setMeta('meta[name="twitter:title"]', `${product.name} | Habesha Hub`);
  setMeta('meta[name="twitter:description"]', productDescription.slice(0, 200));
  setMeta('meta[name="twitter:image"]', images[0]?.url || "https://hubeshahub.onrender.com/assets/habesha-hub-og.svg");
  upsertJsonLd("product-jsonld", {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": product.name,
    "description": productDescription,
    "image": images.map((image) => image.url),
    "url": productUrl,
    "offers": {
      "@type": "Offer",
      "price": String(Number(product.price || 0)),
      "priceCurrency": "ETB",
      "availability": product.stock_status === "out_of_stock" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      "url": productUrl
    }
  });
  document.querySelector("[data-title]").textContent = product.name;
  document.querySelector("[data-category]").textContent = product.category_name || "General";
  document.querySelector("[data-category]").insertAdjacentHTML("afterend", postedDateHtml(product, "created_at") || "");
  document.querySelector("[data-price]").textContent = money(product.price);
  document.querySelector("[data-description]").textContent = product.description;
  document.querySelector("[data-stock]").textContent = product.stock_status.replaceAll("_", " ");
  const variantWrap = document.querySelector("[data-variant-wrap]");
  const variantSelect = document.querySelector("[data-variant]");
  if (product.variants?.length) {
    variantWrap.hidden = false;
    variantSelect.innerHTML = `<option value="">Choose size, color, or model</option>${product.variants.map((variant) => {
      const price = variantPrice(product, variant);
      const suffix = Number(variant.price_adjustment) ? ` - ${money(price)}` : "";
      const disabled = variant.stock_status === "out_of_stock" ? "disabled" : "";
      return `<option value="${variant.id}" ${disabled}>${variantLabel(variant)}${suffix}${disabled ? " (out of stock)" : ""}</option>`;
    }).join("")}`;
    variantSelect.addEventListener("change", () => {
      const selected = product.variants.find((variant) => variant.id === variantSelect.value);
      document.querySelector("[data-price]").textContent = money(variantPrice(product, selected));
      document.querySelector("[data-stock]").textContent = (selected?.stock_status || product.stock_status).replaceAll("_", " ");
    });
  }
  const main = document.querySelector("[data-main-image]");
  const galleryNotice = document.createElement("div");
  galleryNotice.className = "gallery-notice";
  galleryNotice.hidden = true;
  main.after(galleryNotice);
  if (images.length) {
    main.src = images[0].url;
    main.hidden = false;
    main.classList.add("is-previewable");
    main.addEventListener("click", () => {
      const currentIndex = Math.max(images.findIndex((image) => image.url === main.src), 0);
      openImagePreview(images, currentIndex, product.name || "Product image");
    });
    main.onerror = () => {
      galleryNotice.textContent = "Image could not be loaded.";
      galleryNotice.hidden = false;
    };
  } else {
    main.hidden = true;
    galleryNotice.textContent = "Image unavailable.";
    galleryNotice.hidden = false;
  }
  main.alt = product.name;
  document.querySelector("[data-thumbs]").innerHTML = images.map((image, index) => `<img class="${index === 0 ? "active" : ""}" src="${escapeHtml(image.url)}" alt="${escapeHtml(image.alt || product.name)}" data-src="${escapeHtml(image.url)}">`).join("");
  document.querySelectorAll("[data-src]").forEach((thumb) => {
    thumb.addEventListener("click", () => {
      main.src = thumb.dataset.src;
      main.hidden = false;
      galleryNotice.hidden = true;
      document.querySelectorAll("[data-src]").forEach((node) => node.classList.remove("active"));
      thumb.classList.add("active");
    });
  });
  document.querySelector("[data-add-detail]").addEventListener("click", () => {
    const selected = product.variants?.length ? product.variants.find((variant) => variant.id === variantSelect.value) : null;
    if (product.variants?.length && !selected) {
      toast("Please choose a product option.");
      return;
    }
    withButtonLoading(document.querySelector("[data-add-detail]"), "Adding...", async () => {
      addProductToCart(product, selected);
    });
  });
}

async function initCart() {
  setupNav("cart");
  await loadSite();
  const form = document.querySelector("[data-cart-form]");
  setupCallWidget();
  function render() {
    const cart = getCart();
    const total = cart.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
    document.querySelector("[data-cart-items]").innerHTML = cart.map((item, index) => `
      <div class="cart-row">
        ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">` : `<div class="cart-image-placeholder">No image</div>`}
        <div><strong>${escapeHtml(item.name)}</strong>${item.variantLabel ? `<br><span class="muted">${escapeHtml(item.variantLabel)}</span>` : ""}<br><span class="muted">${money(item.price)}</span>${item.source === "marketplace" ? `<br><span class="muted">Sold by ${escapeHtml(item.sellerName || "marketplace seller")}</span>` : ""}</div>
        <input class="field" type="number" min="1" value="${item.quantity}" data-qty="${index}">
        <strong>${money(Number(item.price) * Number(item.quantity))}</strong>
        <button class="btn danger remove" type="button" data-remove="${index}">X</button>
      </div>`).join("") || `<p class="muted">Your cart is empty.</p>`;
    document.querySelector("[data-total]").textContent = money(total);
    document.querySelectorAll("[data-qty]").forEach((input) => input.addEventListener("change", () => {
      const next = getCart();
      next[Number(input.dataset.qty)].quantity = Math.max(Number(input.value) || 1, 1);
      setCart(next);
      render();
    }));
    document.querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", () => {
      const next = getCart();
      next.splice(Number(button.dataset.remove), 1);
      setCart(next);
      render();
    }));
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await runOnce("submit-cart", async () => {
        const button = form.querySelector('button[type="submit"]');
        await withButtonLoading(button, "Submitting...", async () => {
          const cart = getCart();
          if (!cart.length) return toast("Add products before submitting.", "error");
          const data = new FormData(form);
          const result = await api.post("/api/checkout/cart-requests", {
            buyer_name: data.get("customerName"),
            buyer_phone: data.get("customerPhone"),
            buyer_note: data.get("note"),
            client_submission_id: globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
            items: cart.map((item) => (item.source === "marketplace" ? {
              source: "marketplace",
              listing_id: item.listingId,
              variant_id: item.variantId || null,
              quantity: item.quantity
            } : {
              source: "habesha_hub",
              product_id: item.productId,
              variant_id: item.variantId || null,
              quantity: item.quantity
            }))
          });
        setCart([]);
        render();
        form.reset();
        toast("Cart submitted successfully.");
        const orders = Array.isArray(result.orders) ? result.orders : [];
        const mainReference = result.order_reference || result.parent_public_reference || orders[0]?.parent_public_reference || "";
        document.querySelector("[data-result]").innerHTML = `<div class="notice"><strong>${escapeHtml(result.message || "Cart submitted successfully.")}</strong>${mainReference ? `<p><strong>Main order reference:</strong> ${escapeHtml(mainReference)}</p>` : ""}<p class="muted">Keep the main order reference for support. Products may be fulfilled by Habesha Hub and different sellers separately.</p>${orders.map((order) => {
          const reference = order.public_reference || order.cart_code;
          const sellerLabel = order.source === "marketplace" ? `Sold by ${order.seller_name || "Marketplace seller"}` : "Sold by Habesha Hub";
          return `
          <div class="cart-result-order">
            <p><strong>Reference:</strong> ${escapeHtml(reference)}<br><span class="muted">${escapeHtml(sellerLabel)}</span></p>
            ${Number(order.total_etb || 0) ? `<p class="muted">Subtotal: ${Number(order.total_etb || 0).toLocaleString()} ETB</p>` : ""}
            ${order.seller_phone ? `<p><a href="tel:${escapeHtml(order.seller_phone)}">Call ${escapeHtml(order.seller_phone)}</a></p>` : ""}
          </div>`;
        }).join("")}</div>`;
        setupCallWidget(mainReference || orders.map((order) => order.public_reference || order.cart_code).join(", "));
      });
      });
    } catch (error) {
      toast(error.message, "error");
    }
  });
  render();
}

async function initContact() {
  setupNav("contact");
  await loadSite();
  const s = siteState.settings;
  const socialItems = [
    ["Telegram", s.telegram_url],
    ["WhatsApp", s.whatsapp_url],
    ["Instagram", s.instagram_url],
    ["TikTok", s.tiktok_url]
  ].filter((item) => item[1]);
  const phoneRows = getPhoneNumbers().map((phone) => `<p><strong>${phone.label}:</strong> ${phone.phone_number}</p>`).join("");
  document.querySelector("[data-contact]").innerHTML = `
    ${phoneRows}
    <p><strong>Email:</strong> ${s.email || ""}</p>
    <p><strong>Address:</strong> ${s.physical_address || ""}</p>
    ${s.google_maps_link ? `<p><a class="btn ghost" href="${s.google_maps_link}" target="_blank" rel="noreferrer">Open Google Maps</a></p>` : ""}
    ${socialItems.length ? `<div class="actions">${socialItems.map(([label, url]) => `<a class="btn secondary" href="${url}" target="_blank" rel="noreferrer">${label}</a>`).join("")}</div>` : ""}`;
  document.querySelector("[data-about-title]").textContent = s.about_title || "";
  document.querySelector("[data-about-description]").textContent = s.about_description || "";
}

async function initLearn() {
  setupNav("learn");
  await loadSite();
  renderTutorialVideos();
  renderFooter();
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeImagePreview();
});

window.Storefront = { initHome, initProducts, initMarketplace, initMarketplaceDetail, initCategories, initProductDetail, initCart, initContact, initLearn };
