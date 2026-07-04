const api = {
  async get(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error((await res.json()).message || "Request failed");
    return res.json();
  },
  async post(path, body) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error((await res.json()).message || "Request failed");
    return res.json();
  }
};

const money = (value) => `${Number(value || 0).toLocaleString()} ETB`;
const cartKey = "china-import-cart";
let siteState = { settings: {}, socialLinks: [] };
const runningActions = new Set();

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
  document.title = s.browser_title || s.website_name || "China Imports";
  setFavicon(s.favicon_url);
  document.querySelectorAll("[data-site-name]").forEach((node) => {
    node.textContent = s.website_name || "China Imports";
  });
  document.querySelectorAll("[data-logo]").forEach((node) => {
    if (s.logo_url) {
      node.innerHTML = `<img src="${s.logo_url}" alt="${s.website_name || "Logo"}">`;
    }
  });
  document.querySelectorAll("[data-announcement]").forEach((node) => {
    node.textContent = s.announcement_banner || "";
    node.hidden = !s.announcement_banner;
  });
  const phones = getPhoneNumbers();
  document.querySelectorAll("[data-ethio]").forEach((node) => { node.textContent = phones.find((phone) => phone.type === "ethio")?.phone_number || s.ethio_telecom || ""; });
  document.querySelectorAll("[data-safaricom]").forEach((node) => { node.textContent = phones.find((phone) => phone.type === "safaricom")?.phone_number || s.safaricom || ""; });
  renderFooter();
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

function extractYouTubeVideoId(url) {
  if (!url || typeof url !== "string") return "";
  try {
    const parsed = new URL(url.trim());
    const hostname = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId = "";

    if (hostname === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
    } else if (hostname === "youtube.com" || hostname.endsWith(".youtube.com")) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v") || "";
      } else if (parts[0] === "shorts" || parts[0] === "embed") {
        videoId = parts[1] || "";
      }
    }

    return /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : "";
  } catch {
    return "";
  }
}

function youtubeEmbedUrl(url) {
  const videoId = extractYouTubeVideoId(url);
  return videoId ? `https://www.youtube.com/embed/${videoId}` : "";
}

function isCloudinaryVideoUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.hostname.endsWith("cloudinary.com") && parsed.pathname.includes("/video/upload/");
  } catch {
    return false;
  }
}

function getTutorialVideoUrl(video) {
  const settingsUrl = siteState.settings?.tutorial_video_cloudinary_url || "";
  return [video?.video_url, video?.url, settingsUrl].find(isCloudinaryVideoUrl) || "";
}

function getTutorialYouTubeEmbedUrl(video) {
  return video?.embed_url || youtubeEmbedUrl(video?.youtube_url || video?.url || siteState.settings?.tutorial_video_url || "");
}

function getTutorialPosterUrl(videoUrl, video) {
  if (isCloudinaryVideoUrl(video?.poster_url)) return video.poster_url;
  try {
    const parsed = new URL(videoUrl);
    parsed.pathname = parsed.pathname.replace(/\.(mp4|webm|mov)$/i, ".jpg");
    if (!parsed.pathname.match(/\.jpg$/i)) parsed.pathname = `${parsed.pathname}.jpg`;
    return parsed.toString();
  } catch {
    return "";
  }
}

function videoMimeType(videoUrl) {
  if (videoUrl.match(/\.webm(\?|$)/i)) return "video/webm";
  if (videoUrl.match(/\.mov(\?|$)/i)) return "video/quicktime";
  return "video/mp4";
}

function isLocalDevelopment() {
  return ["localhost", "127.0.0.1"].includes(window.location.hostname);
}

function renderTutorial(targetSelector = null) {
  const video = siteState.tutorialVideo;
  if (!video?.is_visible) return;
  const videoUrl = getTutorialVideoUrl(video);
  const youtubeFallbackUrl = getTutorialYouTubeEmbedUrl(video);
  if (isLocalDevelopment()) {
    console.log("Tutorial video URL from /api/site:", videoUrl || "missing");
    console.log("Tutorial YouTube fallback URL from /api/site:", youtubeFallbackUrl || "missing");
  }
  const title = escapeHtml(video.title || "How to use Habesha Hub");
  const description = escapeHtml(video.description || "");
  const safeVideoUrl = escapeHtml(videoUrl);
  const safeYouTubeFallbackUrl = escapeHtml(youtubeFallbackUrl);
  const posterUrl = getTutorialPosterUrl(videoUrl, video);
  const safePosterUrl = escapeHtml(posterUrl);
  const sourceType = videoMimeType(videoUrl);
  if (targetSelector) {
    const target = document.querySelector(targetSelector);
    if (!target) return;
    const action = videoUrl
      ? `<a class="btn ghost" href="${safeVideoUrl}" target="_blank" rel="noreferrer">Watch Tutorial</a>`
      : youtubeFallbackUrl
        ? `<a class="btn ghost" href="${safeYouTubeFallbackUrl}" target="_blank" rel="noreferrer">Watch Tutorial</a>`
        : `<div class="notice">Tutorial video is not uploaded yet.</div>`;
    target.innerHTML = `
      <div class="panel">
        <span class="pill">Tutorial</span>
        <h2>${title}</h2>
        <p class="muted">${description}</p>
        ${action}
      </div>`;
    return;
  }
  const section = document.querySelector("[data-tutorial-section]");
  if (!section) return;
  section.hidden = false;
  document.querySelector("[data-tutorial-title]").textContent = video.title || "How to use Habesha Hub";
  document.querySelector("[data-tutorial-description]").textContent = video.description || "";
  const frame = document.querySelector("[data-tutorial-video]");
  let help = document.querySelector("[data-tutorial-help]");
  if (!help) {
    help = document.createElement("p");
    help.className = "muted video-help";
    help.dataset.tutorialHelp = "";
    frame.after(help);
  }
  function renderYouTubeFallback() {
    if (!youtubeFallbackUrl) return false;
    frame.innerHTML = `
      <iframe
        src="${escapeHtml(youtubeFallbackUrl)}"
        title="${title}"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
        loading="lazy"></iframe>`;
    help.textContent = "Showing the YouTube fallback because the uploaded tutorial video is not available.";
    return true;
  }
  if (!videoUrl) {
    if (renderYouTubeFallback()) return;
    frame.innerHTML = `<div class="notice">Tutorial video is not uploaded yet.</div>`;
    help.textContent = "";
    return;
  }
  frame.innerHTML = `
    <div class="video-loading" data-video-loading>Loading tutorial video...</div>
    <video controls playsinline preload="metadata" title="${title}" ${posterUrl ? `poster="${safePosterUrl}"` : ""}>
      <source src="${safeVideoUrl}" type="${sourceType}">
      Your browser does not support the tutorial video player.
    </video>`;
  help.textContent = "";
  const player = frame.querySelector("video");
  const loading = frame.querySelector("[data-video-loading]");
  player.addEventListener("loadstart", () => {
    if (loading) loading.hidden = false;
  });
  player.addEventListener("loadedmetadata", () => {
    if (loading) loading.hidden = true;
  });
  player.addEventListener("canplay", () => {
    if (loading) loading.hidden = true;
  });
  player.addEventListener("error", () => {
    if (renderYouTubeFallback()) return;
    frame.innerHTML = `<div class="notice">Video could not be loaded. Please try again later.</div>`;
  });
}

function setupCallWidget(cartCode = "") {
  const widget = document.querySelector("[data-call-widget]");
  if (!widget) return;
  const panel = widget.querySelector("[data-call-panel]");
  const toggle = widget.querySelector("[data-call-toggle]");
  const phones = getPhoneNumbers();
  panel.innerHTML = `
    <p><strong>Call us after submitting your cart.</strong></p>
    <p class="muted">Provide your Cart ID${cartCode ? `: ${cartCode}` : " after submission"}.</p>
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
        <strong>${s.website_name || "China Imports"}</strong>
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
  nav.innerHTML = `
    <a class="brand" href="index.html"><span data-logo></span><span data-site-name>China Imports</span></a>
    <button class="btn secondary mobile-toggle" data-menu type="button">Menu</button>
    <div class="nav-links">
      <a href="index.html" class="${active === "home" ? "active" : ""}">Home</a>
      <a href="products.html" class="${active === "products" ? "active" : ""}">Products</a>
      <a href="categories.html" class="${active === "categories" ? "active" : ""}">Categories</a>
      <a href="cart.html" class="${active === "cart" ? "active" : ""}">Cart (<span data-cart-count>0</span>)</a>
      <a href="contact.html" class="${active === "contact" ? "active" : ""}">Contact</a>
    </div>`;
  nav.querySelector("[data-menu]")?.addEventListener("click", () => {
    nav.querySelector(".nav-links").classList.toggle("open");
  });
  updateCartBadge();
}

function productCard(product) {
  const image = product.images?.[0]?.url || "";
  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
  return `
    <article class="card">
      <a href="product.html?id=${product.slug}">
        <img class="card-media" src="${image}" alt="${product.name}">
      </a>
      <div class="card-body">
        <span class="pill">${product.category_name || "General"}</span>
        <h3><a href="product.html?id=${product.slug}">${product.name}</a></h3>
        <p class="muted">${product.description.slice(0, 92)}${product.description.length > 92 ? "..." : ""}</p>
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
  const existing = cart.find((item) => item.productId === product.id && (item.variantId || "") === (variant?.id || ""));
  if (existing) existing.quantity += 1;
  else cart.push({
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

async function initHome() {
  setupNav("home");
  await loadSite();
  const s = siteState.settings;
  const hero = document.querySelector(".hero");
  hero?.style.setProperty("--hero-image", `url("${s.hero_background_image}")`);
  document.querySelector("[data-hero-title]").textContent = s.hero_title || "";
  document.querySelector("[data-hero-subtitle]").textContent = s.hero_subtitle || "";
  const heroButton = document.querySelector("[data-hero-button]");
  heroButton.textContent = s.hero_button_text || "Explore Products";
  heroButton.href = s.hero_button_link || "products.html";
  document.querySelector("[data-promo]").textContent = s.promotional_banner || "";

  const [categories, featured, newest] = await Promise.all([
    api.get("/api/categories"),
    api.get("/api/products?featured=true&limit=8"),
    api.get("/api/products?new=true&limit=8")
  ]);
  document.querySelector("[data-featured-categories]").innerHTML = categories.filter((c) => c.is_featured).slice(0, 6).map(categoryCard).join("");
  document.querySelector("[data-featured-products]").innerHTML = featured.items.map(productCard).join("");
  document.querySelector("[data-new-products]").innerHTML = newest.items.map(productCard).join("");
  bindAddButtons([...featured.items, ...newest.items]);
  renderTutorial();
}

async function initProducts() {
  setupNav("products");
  await loadSite();
  const params = new URLSearchParams(location.search);
  const category = params.get("category") || "";
  const [categories] = await Promise.all([api.get("/api/categories")]);
  const categorySelect = document.querySelector("[data-category-filter]");
  categorySelect.innerHTML = `<option value="">All categories</option>${categories.map((c) => `<option value="${c.slug}">${c.name}</option>`).join("")}`;
  categorySelect.value = category;

  async function render(page = 1) {
    const list = document.querySelector("[data-products]");
    list.innerHTML = inlineLoading("Loading products...");
    try {
      const search = document.querySelector("[data-search]").value;
      const selectedCategory = categorySelect.value;
      const result = await api.get(`/api/products?page=${page}&search=${encodeURIComponent(search)}&category=${encodeURIComponent(selectedCategory)}`);
      list.innerHTML = result.items.map(productCard).join("") || `<p class="muted">No products found.</p>`;
      document.querySelector("[data-pagination]").innerHTML = `
        <button class="btn secondary" ${page <= 1 ? "disabled" : ""} data-page="${page - 1}">Previous</button>
        <span class="muted">Page ${result.page} of ${result.totalPages || 1}</span>
        <button class="btn secondary" ${page >= result.totalPages ? "disabled" : ""} data-page="${page + 1}">Next</button>`;
      bindAddButtons(result.items);
      document.querySelectorAll("[data-page]").forEach((button) => button.addEventListener("click", () => render(Number(button.dataset.page))));
    } catch (error) {
      list.innerHTML = `<p class="muted">Products could not be loaded.</p>`;
      toast(error.message, "error");
    }
  }
  document.querySelector("[data-search]").addEventListener("input", () => render(1));
  categorySelect.addEventListener("change", () => render(1));
  await render(1);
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
  document.querySelector("[data-title]").textContent = product.name;
  document.querySelector("[data-category]").textContent = product.category_name || "General";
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
  main.src = product.images?.[0]?.url || "";
  main.alt = product.name;
  document.querySelector("[data-thumbs]").innerHTML = product.images.map((image, index) => `<img class="${index === 0 ? "active" : ""}" src="${image.url}" alt="${image.alt || product.name}" data-src="${image.url}">`).join("");
  document.querySelectorAll("[data-src]").forEach((thumb) => {
    thumb.addEventListener("click", () => {
      main.src = thumb.dataset.src;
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
        <img src="${item.image}" alt="${item.name}">
        <div><strong>${item.name}</strong>${item.variantLabel ? `<br><span class="muted">${item.variantLabel}</span>` : ""}<br><span class="muted">${money(item.price)}</span></div>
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
          const result = await api.post("/api/carts", {
            customerName: data.get("customerName"),
            customerPhone: data.get("customerPhone"),
            note: data.get("note"),
            items: cart.map((item) => ({
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: item.quantity
            }))
          });
        setCart([]);
        render();
        form.reset();
        toast("Cart submitted successfully.");
        document.querySelector("[data-result]").innerHTML = `<div class="notice"><strong>${result.cart.cart_code}</strong><p>${result.message}</p></div>`;
        setupCallWidget(result.cart.cart_code);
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
  renderTutorial("[data-tutorial-card]");
}

window.Storefront = { initHome, initProducts, initCategories, initProductDetail, initCart, initContact };
