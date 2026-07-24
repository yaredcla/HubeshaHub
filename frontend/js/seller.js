const SellerPortal = (() => {
  let siteBranding = { settings: {} };
  let siteBrandingPromise = null;
  let notificationPoll = null;
  let notificationVisibilityHandler = null;
  let notificationKeydownHandler = null;
  let notificationOutsideClickHandler = null;
  let notificationsDisabled = false;
  const shownNotificationIds = new Set();

  function setFavicon(url) {
    let link = document.querySelector("link[rel='icon']");
    if (!url) return;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    const separator = url.includes("?") ? "&" : "?";
    link.href = `${url}${separator}v=${Date.now()}`;
  }

  async function loadSiteBranding() {
    if (!siteBrandingPromise) {
      siteBrandingPromise = fetch("/api/site")
        .then((res) => res.ok ? res.json() : { settings: {} })
        .catch(() => ({ settings: {} }));
    }
    siteBranding = await siteBrandingPromise;
    return siteBranding;
  }

  function applySiteBranding() {
    const settings = siteBranding.settings || {};
    const siteName = settings.website_name || "Habesha Hub";
    setFavicon(settings.favicon_url);
    document.querySelectorAll("[data-seller-site-name]").forEach((node) => {
      node.textContent = siteName;
    });
    document.querySelectorAll("[data-seller-logo]").forEach((node) => {
      node.innerHTML = settings.logo_url
        ? `<img src="${esc(settings.logo_url)}" alt="${esc(siteName)}">`
        : "";
    });
  }

  function refreshSiteBranding() {
    loadSiteBranding().then(applySiteBranding).catch(() => {});
  }

  function getErrorMessage(payload, fallback = "Request failed") {
    if (!payload) return fallback;
    if (typeof payload === "string") return payload;
    if (typeof payload.message === "string") return payload.message;
    if (typeof payload.error === "string") return payload.error;
    if (payload.error && typeof payload.error.message === "string") return payload.error.message;
    if (Array.isArray(payload.errors)) {
      const first = payload.errors.find((error) => error?.message);
      if (first) return first.message;
    }
    if (payload.errors && typeof payload.errors === "object") {
      const first = Object.values(payload.errors).find(Boolean);
      if (typeof first === "string") return first;
    }
    if (payload.fields && typeof payload.fields === "object") {
      const first = Object.values(payload.fields).find(Boolean);
      if (typeof first === "string") return first;
    }
    return fallback;
  }

  async function request(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      credentials: "include",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      let payload = null;
      const raw = await res.text().catch(() => "");
      try { payload = raw ? JSON.parse(raw) : null; } catch { payload = raw; }
      const message = getErrorMessage(payload, "Request failed");
      if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
        console.error("Seller API request failed", { path, status: res.status, payload });
      }
      const error = new Error(message);
      error.status = res.status;
      error.payload = payload;
      error.retryAfterSeconds = Number(payload?.retry_after_seconds || res.headers.get("Retry-After") || 0);
      throw error;
    }
    return res.status === 204 ? null : res.json();
  }

  function showPopup({ title = "Habesha Hub", message = "", type = "info", priority = "normal", actions = [], onDismiss = null } = {}) {
    let box = document.querySelector(".toast-stack");
    if (!box) {
      box = document.createElement("div");
      box.className = "toast-stack";
      box.setAttribute("aria-live", "polite");
      box.setAttribute("aria-atomic", "false");
      document.body.appendChild(box);
    }
    const key = `${title}:${message}`;
    const duplicate = [...box.querySelectorAll(".toast")].find((node) => node.dataset.message === key);
    if (duplicate) return;
    const item = document.createElement("div");
    item.className = `toast ${type}`;
    item.dataset.message = key;
    item.tabIndex = 0;
    item.innerHTML = `
      <div class="toast-content">
        <strong class="toast-title">${esc(title)}</strong>
        ${message ? `<span class="toast-message">${esc(message)}</span>` : ""}
        ${actions.length ? `<div class="toast-actions">${actions.map((action, index) => `<button type="button" data-popup-action="${index}">${esc(action.label)}</button>`).join("")}</div>` : ""}
      </div>
      <button class="toast-close" type="button" aria-label="Dismiss notification">x</button>`;
    const remove = () => {
      item.remove();
      if (typeof onDismiss === "function") onDismiss();
    };
    const sticky = ["high", "urgent"].includes(priority) || type === "error";
    let timer = sticky ? null : setTimeout(remove, 6200);
    item.addEventListener("mouseenter", () => clearTimeout(timer));
    item.addEventListener("focusin", () => clearTimeout(timer));
    item.addEventListener("mouseleave", () => { if (!sticky) timer = setTimeout(remove, 2200); });
    item.querySelector(".toast-close").addEventListener("click", remove);
    item.querySelectorAll("[data-popup-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const action = actions[Number(button.dataset.popupAction)];
        if (typeof action?.onClick === "function") action.onClick();
        else if (action?.href) location.href = action.href;
        remove();
      });
    });
    box.appendChild(item);
  }

  function toast(message, type = "success") {
    const titles = { success: "Success", error: "Error", warning: "Warning", info: "Habesha Hub" };
    showPopup({ title: titles[type] || "Habesha Hub", message, type });
  }

  function values(form) {
    return Object.fromEntries([...new FormData(form).entries()].map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
  }

  function esc(value = "") {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function dateValue(value) {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  function postedDateHtml(row = {}, preferred = "created_at", label = "Posted") {
    const value = row.posted_at || (preferred === "published_at" ? row.published_at : row.created_at) || row.published_at || row.created_at || "";
    const date = dateValue(value);
    if (!date) return "";
    return `<time class="posted-date" datetime="${date.toISOString()}" title="${date.toLocaleString()}">${label} ${date.toLocaleDateString()}</time>`;
  }

  function setButtonLoading(button, isLoading, loadingText = "Loading...") {
    if (!button) return;
    if (isLoading) {
      button.dataset.originalText = button.textContent;
      button.disabled = true;
      button.innerHTML = `<span class="button-spinner"></span>${esc(loadingText)}`;
    } else {
      button.disabled = false;
      button.textContent = button.dataset.originalText || button.textContent;
      delete button.dataset.originalText;
    }
  }

  function clearFieldErrors(scope = document) {
    scope.querySelectorAll(".field.invalid").forEach((field) => field.classList.remove("invalid"));
    scope.querySelectorAll(".field-error").forEach((node) => node.remove());
    scope.querySelector("[data-form-errors]")?.remove();
  }

  function getPayloadErrors(error) {
    const payload = error?.payload || {};
    if (Array.isArray(payload.errors)) return payload.errors;
    if (payload.fields && typeof payload.fields === "object") return Object.entries(payload.fields).map(([field, message]) => ({ field, message }));
    return [];
  }

  function cssEscape(value) {
    return globalThis.CSS?.escape ? CSS.escape(value) : String(value).replace(/["\\]/g, "\\$&");
  }

  function showFieldErrors(form, error) {
    clearFieldErrors(document);
    const errors = getPayloadErrors(error);
    if (!errors.length) return false;
    const summary = document.createElement("div");
    summary.className = "form-error-summary";
    summary.setAttribute("data-form-errors", "");
    summary.innerHTML = `<strong>Please fix these details:</strong><ul>${errors.map((item) => `<li>${esc(item.message)}</li>`).join("")}</ul>`;
    form.prepend(summary);
    let firstTarget = null;
    errors.forEach(({ field, message }) => {
      const target = form.querySelector(`[name="${cssEscape(field)}"]`) || document.querySelector(`[data-field-group="${cssEscape(field)}"]`);
      if (!target) return;
      target.classList?.add("invalid");
      const note = document.createElement("div");
      note.className = "field-error";
      note.textContent = message;
      target.insertAdjacentElement ? target.insertAdjacentElement("afterend", note) : target.appendChild(note);
      if (!firstTarget) firstTarget = target;
    });
    if (firstTarget) {
      firstTarget.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof firstTarget.focus === "function" && !firstTarget.hasAttribute("data-field-group")) firstTarget.focus({ preventScroll: true });
    }
    return true;
  }

  function orderItemImage(item) {
    const title = item.listing_title || item.listing_title_snapshot || "Marketplace item";
    return item.listing_image_url
      ? `<img src="${esc(item.listing_image_url)}" alt="${esc(title)}" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false;">`
      : "";
  }

  function orderItemCard(item) {
    const title = item.listing_title || item.listing_title_snapshot || "Marketplace item";
    const variant = item.variant_label || item.variant_label_snapshot || "";
    const unitPrice = item.unit_price ?? item.unit_price_etb;
    const lineTotal = item.line_total ?? item.subtotal_etb;
    return `
      <article class="order-item-card">
        <div class="order-item-media">
          ${orderItemImage(item)}
          <div class="order-item-placeholder" ${item.listing_image_url ? "hidden" : ""}>No image</div>
        </div>
        <div class="order-item-info">
          <h3>${esc(title)}</h3>
          ${variant ? `<p><strong>Historical option:</strong> ${esc(variant)}</p>` : ""}
          <p><strong>Quantity:</strong> ${Number(item.quantity || 0)}</p>
          <p><strong>Unit price:</strong> ${Number(unitPrice || 0).toLocaleString()} ETB</p>
          <p><strong>Subtotal:</strong> ${Number(lineTotal || 0).toLocaleString()} ETB</p>
          <p><strong>Status:</strong> <span class="status">${esc(item.status || "pending")}</span></p>
          <p class="muted">Listing ID: ${esc(item.listing_id || "")}</p>
        </div>
      </article>`;
  }

  function startCountdown(button, seconds) {
    let remaining = Math.max(Number(seconds) || 0, 1);
    button.disabled = true;
    button.textContent = `Try again in ${remaining}s`;
    const timer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(timer);
        button.disabled = false;
        button.textContent = "Pay with Chapa";
      } else {
        button.textContent = `Try again in ${remaining}s`;
      }
    }, 1000);
  }

  function paymentErrorMessage(error) {
    if (error.status === 429) {
      const seconds = error.retryAfterSeconds || 60;
      return `Too many payment attempts. Please try again in ${seconds} seconds.`;
    }
    return error.message || "Payment could not be initialized. Please try again.";
  }

  function listingStatusLabel(listing = {}) {
    if (listing.payment_status === "pending") return "Payment Processing";
    const labels = {
      draft: "Draft",
      pending_review: "Pending Review",
      approved_for_payment: "Awaiting Payment",
      published: "Published",
      rejected: "Rejected",
      expired: "Expired",
      paused: "Paused",
      sold: "Sold"
    };
    return labels[listing.status] || String(listing.status || "Draft").replaceAll("_", " ");
  }

  function listingStatusClass(listing = {}) {
    if (listing.payment_status === "pending") return "status-processing";
    const classes = {
      draft: "status-draft",
      pending_review: "status-review",
      approved_for_payment: "status-awaiting",
      published: "status-published",
      rejected: "status-rejected",
      expired: "status-expired",
      paused: "status-draft",
      sold: "status-published"
    };
    return classes[listing.status] || "status-draft";
  }

  function listingProgress(listing = {}) {
    const active = listing.status === "published" || listing.payment_status === "paid"
      ? 4
      : listing.payment_status === "pending" || listing.status === "approved_for_payment"
        ? 3
        : listing.status === "pending_review"
          ? 2
          : 1;
    return `<div class="listing-progress" aria-label="Listing progress">${["Draft", "Review", "Payment", "Published"].map((label, index) => `<span class="${index + 1 <= active ? "active" : ""}">${esc(label)}</span>`).join("")}</div>`;
  }

  function matchCategoryId(categories, suggestedCategory) {
    const wanted = String(suggestedCategory || "").trim().toLowerCase();
    if (!wanted) return "";
    const flat = flattenCategories(categories);
    const exact = flat.find((category) => category.name.toLowerCase() === wanted);
    if (exact) return exact.id;
    const partial = flat.find((category) => wanted.includes(category.name.toLowerCase()) || category.name.toLowerCase().includes(wanted));
    return partial?.id || "";
  }

  function flattenCategories(categories = []) {
    return normalizeCategoryList(categories).flatMap((category) => [category, ...categoryChildren(category)]);
  }

  function categoryOptions(categories = [], selectedId = "") {
    return normalizeCategoryList(categories).map((category) => `<option value="${esc(category.id)}" ${String(category.id) === String(selectedId) ? "selected" : ""}>${esc(category.name)}</option>`).join("");
  }

  function normalizeCategoryList(payload) {
    if (Array.isArray(payload)) return payload.filter(Boolean);
    if (Array.isArray(payload?.categories)) return payload.categories.filter(Boolean);
    if (Array.isArray(payload?.items)) return payload.items.filter(Boolean);
    return [];
  }

  function categoryChildren(category) {
    if (!category) return [];
    if (Array.isArray(category.children)) return category.children.filter(Boolean);
    if (Array.isArray(category.subcategories)) return category.subcategories.filter(Boolean);
    if (Array.isArray(category.categories)) return category.categories.filter(Boolean);
    return [];
  }

  function getCategoryById(categories, id) {
    if (!id) return null;
    return flattenCategories(categories).find((category) => String(category.id) === String(id)) || null;
  }

  function normalizeAttributes(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.attributes)) return payload.attributes;
    return [];
  }

  function finalCategoryId(form) {
    const subcategory = form.elements.subcategory_id;
    if (subcategory && !subcategory.disabled) return subcategory.value || "";
    return form.elements.parent_category_id?.value || form.elements.category_id?.value || "";
  }

  function collectListingPayload(form) {
    const body = values(form);
    body.category_id = finalCategoryId(form);
    delete body.parent_category_id;
    delete body.subcategory_id;
    body.attributes = {};
    form.querySelectorAll("[data-category-attribute]").forEach((field) => {
      if (field.type === "checkbox") body.attributes[field.dataset.categoryAttribute] = field.checked;
      else if (field.multiple) body.attributes[field.dataset.categoryAttribute] = [...field.selectedOptions].map((option) => option.value);
      else body.attributes[field.dataset.categoryAttribute] = field.value;
    });
    return body;
  }

  function attributeField(attribute, currentValues = {}) {
    const value = currentValues[attribute.key] ?? "";
    const required = attribute.is_required ? "required" : "";
    const name = `attributes.${attribute.key}`;
    if (attribute.input_type === "boolean") {
      return `<label class="attribute-toggle"><span><input type="checkbox" name="${esc(name)}" data-category-attribute="${esc(attribute.key)}" ${value === true || value === "true" ? "checked" : ""}> ${esc(attribute.name)}</span></label>`;
    }
    if (attribute.input_type === "select") {
      return `<label>${esc(attribute.name)}<select class="field" name="${esc(name)}" data-category-attribute="${esc(attribute.key)}" ${required}><option value="">Choose ${esc(attribute.name)}</option>${(attribute.options || []).map((option) => `<option value="${esc(option)}" ${option === value ? "selected" : ""}>${esc(option)}</option>`).join("")}</select></label>`;
    }
    if (attribute.input_type === "multi_select") {
      return `<label>${esc(attribute.name)}<select class="field" name="${esc(name)}" data-category-attribute="${esc(attribute.key)}" multiple ${required}>${(attribute.options || []).map((option) => `<option value="${esc(option)}" ${Array.isArray(value) && value.includes(option) ? "selected" : ""}>${esc(option)}</option>`).join("")}</select><span class="muted">Hold Ctrl or Cmd to choose more than one.</span></label>`;
    }
    return `<label>${esc(attribute.name)}<input class="field" name="${esc(name)}" data-category-attribute="${esc(attribute.key)}" type="${attribute.input_type === "number" ? "number" : "text"}" value="${esc(value)}" ${required}></label>`;
  }

  function listingAttributeValues(listing = {}) {
    const result = {};
    if (!listing || !Array.isArray(listing.attributes)) return result;
    for (const item of listing.attributes || []) {
      result[item.key] = item.value_json ?? item.value_text ?? item.value_number ?? item.value_boolean ?? "";
    }
    return result;
  }

  async function notificationRequest(path, options = {}) {
    const res = await fetch(`/api/marketplace/seller/notifications${path}`, {
      ...options,
      credentials: "include",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      let message = "Notifications could not be loaded.";
      try { message = (await res.json()).message || message; } catch {}
      if (res.status === 401 || res.status === 403) {
        notificationsDisabled = true;
        clearInterval(notificationPoll);
      }
      throw new Error(message);
    }
    return res.status === 204 ? null : res.json();
  }

  function relativeTime(value) {
    const diff = Date.now() - new Date(value).getTime();
    const minutes = Math.max(Math.floor(diff / 60000), 0);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  }

  function notificationItem(notification) {
    return `
      <button class="notification-item ${notification.is_read ? "" : "unread"}" data-open-notification="${esc(notification.id)}" type="button">
        <span class="notification-dot"></span>
        <span><strong>${esc(notification.title)}</strong><small>${esc(notification.message || "")}</small><em>${relativeTime(notification.created_at)}</em></span>
      </button>`;
  }

  function setupNotifications() {
    const mount = document.querySelector("[data-notification-bell]");
    if (!mount) return;
    notificationsDisabled = false;
    clearInterval(notificationPoll);
    if (notificationVisibilityHandler) document.removeEventListener("visibilitychange", notificationVisibilityHandler);
    if (notificationKeydownHandler) document.removeEventListener("keydown", notificationKeydownHandler);
    if (notificationOutsideClickHandler) document.removeEventListener("click", notificationOutsideClickHandler);
    mount.innerHTML = `
      <div class="notification-widget">
        <button class="notification-bell" data-notification-toggle type="button" aria-label="Notifications" aria-expanded="false">Bell <span data-notification-count hidden></span></button>
        <div class="notification-panel" data-notification-panel hidden>
          <div class="notification-panel-head"><strong>Notifications</strong><button type="button" data-mark-all-read>Mark all as read</button></div>
          <div data-notification-list><div class="muted">Loading notifications...</div></div>
          <a class="notification-center-link" href="/sell/notifications.html">View all notifications</a>
        </div>
      </div>`;
    const panel = mount.querySelector("[data-notification-panel]");
    const toggle = mount.querySelector("[data-notification-toggle]");
    const countNode = mount.querySelector("[data-notification-count]");
    async function refreshCount() {
      if (document.hidden || notificationsDisabled) return;
      try {
        const result = await notificationRequest("/unread-count");
        const count = Number(result.count || 0);
        countNode.hidden = count === 0;
        countNode.textContent = count > 99 ? "99+" : String(count);
      } catch {}
    }
    async function refreshPopups() {
      if (document.hidden || notificationsDisabled) return;
      try {
        const result = await notificationRequest("?status=unread&limit=6");
        for (const item of result.items || []) {
          if (shownNotificationIds.has(item.id)) continue;
          shownNotificationIds.add(item.id);
          showPopup({
            title: item.title,
            message: item.message || "",
            type: item.priority === "urgent" ? "warning" : "info",
            priority: item.priority || "normal",
            actions: item.link_url ? [{ label: "Open", href: item.link_url }] : [],
            onDismiss: () => refreshCount()
          });
          notificationRequest(`/${item.id}/read`, { method: "PATCH" }).then(refreshCount).catch(() => {});
        }
      } catch {}
    }
    async function loadPanel() {
      const list = mount.querySelector("[data-notification-list]");
      list.innerHTML = `<div class="muted">Loading notifications...</div>`;
      try {
        const result = await notificationRequest("?limit=6");
        list.innerHTML = result.items?.length ? result.items.map(notificationItem).join("") : `<p class="muted">No notifications yet.</p>`;
        list.querySelectorAll("[data-open-notification]").forEach((button) => {
          button.addEventListener("click", async () => {
            const item = result.items.find((row) => row.id === button.dataset.openNotification);
            await notificationRequest(`/${button.dataset.openNotification}/read`, { method: "PATCH" });
            refreshCount();
            if (item?.link_url) location.href = item.link_url;
          });
        });
      } catch (error) {
        list.innerHTML = `<p class="muted">${esc(error.message)}</p>`;
      }
    }
    toggle.addEventListener("click", async () => {
      const open = panel.hidden;
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      if (open) await loadPanel();
    });
    mount.querySelector("[data-mark-all-read]").addEventListener("click", async () => {
      await notificationRequest("/read-all", { method: "PATCH" });
      toast("Notifications marked as read.");
      await loadPanel();
      await refreshCount();
    });
    notificationOutsideClickHandler = (event) => {
      if (!mount.contains(event.target)) {
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
      }
    };
    notificationKeydownHandler = (event) => {
      if (event.key === "Escape") {
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    };
    notificationVisibilityHandler = () => {
      if (!document.hidden) {
        refreshCount();
        refreshPopups();
      }
    };
    document.addEventListener("click", notificationOutsideClickHandler);
    document.addEventListener("keydown", notificationKeydownHandler);
    document.addEventListener("visibilitychange", notificationVisibilityHandler);
    notificationPoll = setInterval(() => {
      refreshCount();
      refreshPopups();
    }, 45000);
    refreshCount();
    refreshPopups();
  }

  function shell(active, seller, content) {
    document.body.innerHTML = `
      <div class="topbar"><div class="container"><span>Habesha Hub Seller Center</span><span>Marketplace tools for Ethiopian sellers</span></div></div>
      <header class="site-header">
        <nav class="container nav">
          <a class="brand" href="/index.html"><span data-seller-logo></span><span data-seller-site-name>Habesha Hub</span></a>
          <div class="nav-links">
            <a href="/index.html">Home</a>
            <a href="/marketplace.html">Marketplace</a>
            <a href="/products.html">Products</a>
            <a href="/cart.html">Cart</a>
            <a class="active" href="/sell/dashboard.html">Seller</a>
          </div>
        </nav>
      </header>
      <div class="seller-layout">
        <aside class="seller-sidebar">
          <h1>Habesha Hub Seller</h1>
          <a class="${active === "dashboard" ? "active" : ""}" href="dashboard.html">Dashboard</a>
          <a class="${active === "listings" ? "active" : ""}" href="listings.html">My Listings</a>
          <a class="${active === "createListing" ? "active" : ""}" href="create-listing.html">Create Listing</a>
          <a class="${active === "orders" ? "active" : ""}" href="orders.html">Orders</a>
          <a class="${active === "categoryRequests" ? "active" : ""}" href="category-requests.html">Category Requests</a>
          <a class="${active === "payments" ? "active" : ""}" href="payments.html">Payments</a>
          <a class="${active === "notifications" ? "active" : ""}" href="notifications.html">Notifications</a>
          <a class="${active === "profile" ? "active" : ""}" href="profile.html">Profile</a>
          <button data-logout type="button">Logout</button>
        </aside>
        <main class="seller-main">
          <div class="seller-top">
            <div><strong>${esc(seller?.business_name || seller?.full_name || "Seller")}</strong><br><span class="muted">${esc(seller?.email || "")}</span></div>
            <div class="top-actions"><div data-notification-bell></div><span class="status">${esc(seller?.seller_status || "pending")}</span></div>
          </div>
          ${content}
        </main>
      </div>
      <footer class="site-footer">
        <div class="container footer-grid">
          <div><strong data-seller-site-name>Habesha Hub</strong><p class="muted">A trusted marketplace for sellers and customers in Ethiopia.</p></div>
          <div class="footer-links"><a href="/marketplace.html">Marketplace</a><a href="/contact.html">Contact</a><a href="/sell/dashboard.html">Seller Center</a></div>
        </div>
      </footer>`;
    document.querySelector("[data-logout]")?.addEventListener("click", logout);
    refreshSiteBranding();
    setupNotifications();
  }

  async function requireSeller() {
    const result = await request("/api/marketplace/auth/me");
    if (!result.authenticated) {
      location.href = "/sell/login.html";
      return null;
    }
    return result.seller;
  }

  async function login() {
    refreshSiteBranding();
    const errorCode = new URLSearchParams(location.search).get("error");
    const errorBox = document.querySelector("[data-login-error]");
    if (errorBox && errorCode) {
      const messages = {
        google_config: "Google login is not configured correctly yet. Please contact the site owner.",
        google: "Google login could not be completed. Please try again."
      };
      errorBox.textContent = messages[errorCode] || "Login could not be completed. Please try again.";
      errorBox.hidden = false;
    }
    const status = await request("/api/marketplace/auth/status");
    if (status.authenticated) {
      location.href = status.redirect_to;
      return;
    }
    document.querySelector("[data-google-login]").addEventListener("click", () => {
      location.href = "/api/marketplace/auth/google";
    });
  }

  async function onboarding() {
    const seller = await requireSeller();
    if (!seller) return;
    const form = document.querySelector("[data-onboarding]");
    form.full_name.value = seller.full_name || "";
    form.phone_number.value = seller.phone_number || "";
    form.telegram_number.value = seller.telegram_number || seller.whatsapp_number || "";
    form.business_name.value = seller.business_name || "";
    form.business_description.value = seller.business_description || "";
    form.location.value = seller.location || "";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector("button");
      button.disabled = true;
      button.textContent = "Saving...";
      try {
        const body = { ...values(form), terms_accepted: form.terms_accepted.checked };
        await request("/api/marketplace/seller/profile", { method: "PATCH", body: JSON.stringify(body) });
        toast("Onboarding saved.");
        location.href = "pending-approval.html";
      } catch (error) {
        toast(error.message, "error");
      } finally {
        button.disabled = false;
        button.textContent = "Submit for review";
      }
    });
  }

  async function dashboard() {
    const seller = await requireSeller();
    if (!seller) return;
    const summary = await request("/api/marketplace/seller/dashboard-summary");
    shell("dashboard", seller, `
      <div class="panel"><h2>Seller Dashboard</h2><p>${summary.next_step_message}</p></div>
      <div class="stats">
        <div class="stat"><strong>${summary.listing_count}</strong><span>Listings</span></div>
        <div class="stat"><strong>${summary.pending_listings_count}</strong><span>Pending listings</span></div>
        <div class="stat"><strong>${summary.published_listings_count}</strong><span>Published listings</span></div>
        <div class="stat"><strong>${summary.incoming_order_count}</strong><span>Orders</span></div>
      </div>`);
  }

  async function listings() {
    const seller = await requireSeller();
    if (!seller) return;
    shell("listings", seller, `
      <div class="panel">
        <h2>My Listings</h2>
        <div class="grid">
          <input class="field" data-search placeholder="Search listings">
          <select class="field" data-status>
            <option value="">All statuses</option><option value="draft">Draft</option><option value="pending_review">Pending Review</option><option value="approved_for_payment">Awaiting Payment</option><option value="rejected">Rejected</option><option value="published">Published</option><option value="paused">Paused</option><option value="sold">Sold</option><option value="expired">Expired</option>
          </select>
        </div>
      </div><div data-listings></div>`);
    let page = 1;
    async function load() {
      const box = document.querySelector("[data-listings]");
      box.innerHTML = `<div class="panel">Loading...</div>`;
      const search = encodeURIComponent(document.querySelector("[data-search]").value);
      const status = encodeURIComponent(document.querySelector("[data-status]").value);
      const result = await request(`/api/marketplace/seller/listings?page=${page}&limit=8&search=${search}&status=${status}`);
      box.innerHTML = `
        <div class="grid">${result.items.map((item) => `
          <article class="panel">
            ${item.main_image_url ? `<img src="${esc(item.main_image_url)}" alt="" style="width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px">` : `<div class="muted">No image</div>`}
            <h3>${esc(item.title)}</h3>
            <p class="muted">${esc(item.category_name || "")}</p>
            ${postedDateHtml(item, "published_at")}
            <p><strong>${Number(item.price_etb).toLocaleString()} ETB</strong> | Stock ${item.stock_quantity}</p>
            <p><span class="status ${listingStatusClass(item)}">${esc(listingStatusLabel(item))}</span></p>
            ${listingProgress(item)}
            <p class="muted">Payment: ${esc(item.payment_status === "pending" ? "Payment Processing" : item.payment_status || "unpaid")}</p>
            ${item.rejection_reason ? `<p class="muted">${esc(item.rejection_reason)}</p>` : ""}
            <a class="btn secondary" href="edit-listing.html?id=${item.id}">Edit</a>
            ${["draft", "rejected"].includes(item.status) ? `<button class="btn" data-submit-listing="${item.id}" type="button">Submit Review</button>` : ""}
            ${item.payment_status !== "paid" && item.status === "approved_for_payment" ? `<a class="btn" href="listing-payment.html?id=${item.id}">${item.payment_status === "pending" ? "Check Payment" : "Pay Listing Fee"}</a>` : ""}
          </article>`).join("") || `<div class="panel">No listings found.</div>`}</div>
        <div class="panel"><button class="btn secondary" data-prev ${page <= 1 ? "disabled" : ""}>Previous</button> Page ${result.page} of ${result.totalPages || 1} <button class="btn secondary" data-next ${page >= result.totalPages ? "disabled" : ""}>Next</button></div>`;
      document.querySelector("[data-prev]")?.addEventListener("click", () => { page -= 1; load(); });
      document.querySelector("[data-next]")?.addEventListener("click", () => { page += 1; load(); });
      document.querySelectorAll("[data-submit-listing]").forEach((button) => button.addEventListener("click", async () => {
        try {
          await withButtonLoading(button, "Submitting...", async () => {
            await request(`/api/marketplace/seller/listings/${button.dataset.submitListing}/submit-review`, { method: "POST", body: "{}" });
            toast("Listing submitted for review.");
            await load();
          });
        } catch (error) {
          toast(error.message, "error");
        }
      }));
    }
    document.querySelector("[data-search]").addEventListener("input", () => { page = 1; load(); });
    document.querySelector("[data-status]").addEventListener("change", () => { page = 1; load(); });
    await load();
  }

  async function listingForm() {
    const seller = await requireSeller();
    if (!seller) return;
    const id = new URLSearchParams(location.search).get("id");
    const [categoryPayload, listing] = await Promise.all([
      request("/api/marketplace/seller/categories"),
      id ? request(`/api/marketplace/seller/listings/${id}`) : Promise.resolve(null)
    ]);
    const categories = normalizeCategoryList(categoryPayload);
    const flatCategories = flattenCategories(categories);
    const currentCategory = getCategoryById(categories, listing?.category_id);
    const currentParentId = currentCategory?.parent_category_id || currentCategory?.id || "";
    const currentSubcategoryId = currentCategory?.parent_category_id ? currentCategory.id : "";
    const currentAttributeValues = listingAttributeValues(listing);
    const aiStatus = await request("/api/marketplace/seller/ai/status").catch(() => ({ enabled: false }));
    if (!categories.length) {
      shell(id ? "listings" : "createListing", seller, `
        <div class="panel">
          <h2>No active categories yet</h2>
          <p class="muted">An admin needs to create or activate categories before sellers can create marketplace listings.</p>
          <a class="btn secondary" href="listings.html">Back to listings</a>
        </div>`);
      return;
    }
    shell(id ? "listings" : "createListing", seller, `
      <form class="panel" data-listing-form>
        <h2>${id ? "Edit Listing" : "Create Listing"}</h2>
        <div class="ai-assistant-box">
          <div>
            <strong>AI Listing Assistant</strong>
            <p class="muted">Generate a draft from your current title, notes, category, condition, and uploaded image links. Review everything before saving.</p>
          </div>
          ${aiStatus.enabled ? `<button class="btn secondary" data-ai-generate type="button">Generate with AI</button>` : `<span class="muted">AI assistant is not available yet.</span>`}
        </div>
        <div class="ai-result" data-ai-result hidden></div>
        <div class="grid">
          <label>Title<input class="field" name="title" required value="${esc(listing?.title || "")}"></label>
          <input type="hidden" name="category_id" value="${esc(listing?.category_id || currentParentId)}">
          <label>Category<select class="field" name="parent_category_id" required><option value="">Choose category</option>${categoryOptions(categories, currentParentId)}</select></label>
          <label data-subcategory-wrap hidden>Subcategory<select class="field" name="subcategory_id" disabled></select></label>
          <label>Condition<select class="field" name="condition"><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></select></label>
          <label>Brand<input class="field" name="brand" value="${esc(listing?.brand || "")}"></label>
          <label>Price ETB<input class="field" name="price_etb" type="number" step="0.01" required value="${listing?.price_etb || ""}"></label>
          <label>Stock<input class="field" name="stock_quantity" type="number" required value="${listing?.stock_quantity ?? 0}"></label>
          <label>Location<input class="field" name="location" required value="${esc(listing?.location || seller.location || "")}"></label>
        </div>
        <div class="grid category-attributes" data-category-attributes></div>
        <label>Description<textarea class="field" name="description" required>${esc(listing?.description || "")}</textarea></label>
        <button class="btn" type="submit">Save Draft</button>
        ${id && ["draft", "rejected"].includes(listing?.status) ? `<button class="btn secondary" data-submit-review type="button">Submit for Review</button>` : ""}
      </form>
      ${id ? `<div class="panel" data-field-group="images" tabindex="-1"><h3>Images</h3><input class="field" data-images type="file" accept="image/*" multiple><button class="btn secondary" data-upload-images type="button">Upload Images</button><div class="grid">${(listing.images || []).map((image) => `<div><img src="${esc(image.url)}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px"><button class="btn danger" data-delete-image="${image.id}">Remove</button></div>`).join("")}</div></div>
      <div class="panel"><h3>Listing fee</h3><p class="muted">Submit your listing for admin review first. After admin approval, pay the listing fee to publish automatically.</p><p><strong>Status:</strong> ${esc(listing.payment_status === "pending" ? "Payment Processing" : listing.payment_status || "unpaid")}</p>${listing.payment_transaction_reference ? `<p class="muted">Reference: ${esc(listing.payment_transaction_reference)}</p>` : ""}${listing.payment_status === "paid" ? `<p class="success-text">Payment confirmed. This listing is published.</p>` : listing.status === "approved_for_payment" ? `<a class="btn secondary" href="listing-payment.html?id=${esc(id)}">${listing.payment_status === "pending" ? "Check payment status" : "Pay listing fee"}</a>` : `<p class="muted">Payment opens after admin approval.</p>`}</div>` : ""}`);
    const form = document.querySelector("[data-listing-form]");
    form.condition.value = listing?.condition || "new";
    async function loadCategoryAttributes(categoryId) {
      const wrap = document.querySelector("[data-category-attributes]");
      if (!categoryId) {
        wrap.innerHTML = "";
        return;
      }
      wrap.innerHTML = `<div class="muted">Loading category details...</div>`;
      try {
        const response = await request(`/api/marketplace/seller/categories/${categoryId}/attributes`);
        const attributes = normalizeAttributes(response);
        wrap.innerHTML = attributes.length
          ? attributes.map((attribute) => attributeField(attribute, currentAttributeValues)).join("")
          : "";
      } catch (error) {
        wrap.innerHTML = `<p class="muted">Category options could not be loaded. Please refresh and try again.</p>`;
      }
    }
    function renderSubcategories() {
      const parent = getCategoryById(categories, form.elements.parent_category_id.value);
      const children = categoryChildren(parent);
      const subWrap = document.querySelector("[data-subcategory-wrap]");
      const subSelect = form.elements.subcategory_id;
      const attrWrap = document.querySelector("[data-category-attributes]");
      if (!parent) {
        subWrap.hidden = true;
        subSelect.disabled = true;
        subSelect.innerHTML = "";
        form.elements.category_id.value = "";
        attrWrap.innerHTML = "";
        return;
      }
      subWrap.hidden = children.length === 0;
      subSelect.disabled = children.length === 0;
      subSelect.innerHTML = `<option value="">Choose subcategory</option>${categoryOptions(children, currentSubcategoryId)}`;
      const selected = children.length ? subSelect.value : parent.id;
      form.elements.category_id.value = selected;
      if (selected) loadCategoryAttributes(selected);
      else attrWrap.innerHTML = "";
    }
    form.elements.parent_category_id.addEventListener("change", () => {
      form.elements.subcategory_id.value = "";
      renderSubcategories();
    });
    form.elements.subcategory_id.addEventListener("change", () => {
      form.elements.category_id.value = finalCategoryId(form);
      loadCategoryAttributes(form.elements.category_id.value);
    });
    renderSubcategories();
    document.querySelector("[data-ai-generate]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const formData = values(form);
      clearFieldErrors(document);
      setButtonLoading(button, true, "Generating...");
      try {
        const selectedCategory = getCategoryById(categories, finalCategoryId(form));
        const result = await request("/api/marketplace/seller/ai/generate-listing", {
          method: "POST",
          body: JSON.stringify({
            product_name: formData.title || formData.brand,
            seller_notes: formData.description,
            condition: formData.condition,
            category: selectedCategory?.name || "",
            image_urls: (listing?.images || []).map((image) => image.url).filter(Boolean),
            listing_id: id || ""
          })
        });
        const suggestion = result.suggestion || {};
        if (suggestion.title) form.elements.title.value = suggestion.title;
        if (suggestion.description) form.elements.description.value = suggestion.description;
        const categoryId = matchCategoryId(categories, suggestion.suggested_category);
        if (categoryId) {
          const matched = getCategoryById(categories, categoryId);
          form.elements.parent_category_id.value = matched?.parent_category_id || matched?.id || "";
          renderSubcategories();
          if (matched?.parent_category_id) form.elements.subcategory_id.value = matched.id;
          form.elements.category_id.value = categoryId;
          loadCategoryAttributes(categoryId);
        }
        const aiResult = document.querySelector("[data-ai-result]");
        aiResult.hidden = false;
        aiResult.innerHTML = `
          <strong>AI suggestion added. Review before saving.</strong>
          ${suggestion.suggested_category ? `<p class="muted">Suggested category: ${esc(suggestion.suggested_category)}</p>` : ""}
          ${suggestion.keywords?.length ? `<p class="muted">Keywords: ${suggestion.keywords.map(esc).join(", ")}</p>` : ""}
          ${suggestion.title_am || suggestion.description_am ? `<details><summary>Amharic draft</summary>${suggestion.title_am ? `<p><strong>${esc(suggestion.title_am)}</strong></p>` : ""}${suggestion.description_am ? `<p>${esc(suggestion.description_am)}</p>` : ""}</details>` : ""}`;
        toast("AI draft generated. Please review it before saving.");
      } catch (error) {
        if (!showFieldErrors(form, error)) toast(error.message, "error");
      } finally {
        setButtonLoading(button, false);
      }
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      clearFieldErrors(document);
      setButtonLoading(button, true, "Saving...");
      try {
        const saved = await request(id ? `/api/marketplace/seller/listings/${id}` : "/api/marketplace/seller/listings", { method: id ? "PATCH" : "POST", body: JSON.stringify(collectListingPayload(form)) });
        toast("Listing saved.");
        if (!id) location.href = `edit-listing.html?id=${saved.id}`;
      } catch (error) {
        if (!showFieldErrors(form, error)) toast(error.message, "error");
      } finally {
        setButtonLoading(button, false);
      }
    });
    document.querySelector("[data-upload-images]")?.addEventListener("click", async () => {
      const input = document.querySelector("[data-images]");
      const button = document.querySelector("[data-upload-images]");
      const data = new FormData();
      [...input.files].forEach((file) => data.append("images", file));
      setButtonLoading(button, true, "Uploading...");
      try {
        const res = await fetch(`/api/marketplace/seller/listings/${id}/images`, { method: "POST", body: data, credentials: "include" });
        if (!res.ok) return toast((await res.json()).message || "Upload failed", "error");
        toast("Images uploaded.");
        location.reload();
      } catch (error) {
        toast(error.message || "Upload failed", "error");
      } finally {
        setButtonLoading(button, false);
      }
    });
    document.querySelector("[data-submit-review]")?.addEventListener("click", async (event) => {
      clearFieldErrors(document);
      setButtonLoading(event.currentTarget, true, "Submitting...");
      try {
        await request(`/api/marketplace/seller/listings/${id}/submit-review`, { method: "POST", body: "{}" });
        toast("Submitted for review.");
        location.href = "listings.html";
      } catch (error) {
        if (!showFieldErrors(form, error)) toast(error.message, "error");
      } finally {
        setButtonLoading(event.currentTarget, false);
      }
    });
    document.querySelectorAll("[data-delete-image]").forEach((button) => button.addEventListener("click", async () => {
      if (!confirm("Remove this listing image?")) return;
      const original = button.textContent;
      button.disabled = true;
      button.textContent = "Deleting...";
      try {
        await request(`/api/marketplace/seller/listings/${id}/images/${button.dataset.deleteImage}`, { method: "DELETE" });
        toast("Image removed.");
        button.closest("div")?.remove();
      } catch (error) {
        toast(error.message, "error");
        button.disabled = false;
        button.textContent = original;
      }
    }));
  }

  async function categoryRequests() {
    const seller = await requireSeller();
    if (!seller) return;
    shell("categoryRequests", seller, `
      <form class="panel" data-category-request><h2>Request Category</h2><input class="field" name="requested_name" placeholder="Category name" required><textarea class="field" name="description" placeholder="Reason" required></textarea><button class="btn">Submit request</button></form><div data-requests></div>`);
    async function load() {
      const rows = await request("/api/marketplace/seller/category-requests");
      document.querySelector("[data-requests]").innerHTML = `<div class="panel">${rows.map((row) => `<p><strong>${esc(row.requested_name)}</strong> - ${esc(row.status)}<br><span class="muted">${esc(row.admin_note || row.description || "")}</span></p>`).join("") || "No requests yet."}</div>`;
    }
    document.querySelector("[data-category-request]").addEventListener("submit", async (event) => {
      event.preventDefault(); try { await request("/api/marketplace/seller/category-requests", { method: "POST", body: JSON.stringify(values(event.currentTarget)) }); toast("Request sent."); event.currentTarget.reset(); await load(); } catch (error) { toast(error.message, "error"); }
    });
    await load();
  }

  async function listingPayment() {
    const seller = await requireSeller();
    if (!seller) return;
    const id = new URLSearchParams(location.search).get("id");
    const [listingsResult, fees] = await Promise.all([
      request(`/api/marketplace/seller/listings?page=1&limit=100`),
      request("/api/marketplace/seller/fee-plans")
    ]);
    const fee = fees[0];
    const listings = (listingsResult.items || []).filter((listing) => listing.payment_status !== "paid" && listing.status === "approved_for_payment");
    shell("payments", seller, `
      <div class="panel"><h2>Pay Listing Fee</h2><p class="muted">Pay only after Habesha Hub approves your listing. Once payment is verified, the listing publishes automatically.</p></div>
      <div class="panel">
        <h3>Listings needing payment</h3>
        ${listings.map((listing) => `<label class="seller-check-row"><input type="radio" name="pay_listing" data-pay-listing value="${listing.id}" ${listing.id === id ? "checked" : ""}> <span><strong>${esc(listing.title)}</strong><br><span class="muted">${esc(listing.category_name || "")} | ${Number(listing.price_etb).toLocaleString()} ETB | ${esc(listingStatusLabel(listing))}</span></span></label>`).join("") || `<p class="muted">No approved listings need payment.</p>`}
      </div>
      ${fee ? `<div class="panel"><h3>Listing Fee</h3><p>${esc(fee.description || "One-time payment required for this listing.")}</p><p><strong>${Number(fee.price_etb).toLocaleString()} ETB per listing</strong></p><p class="muted" data-total-fee>Select one listing to continue.</p><button class="btn" data-pay>Pay with Chapa</button></div>` : `<div class="panel">No active listing fee is available.</div>`}`);
    function selectedIds() {
      return [...document.querySelectorAll("[data-pay-listing]:checked")].map((input) => input.value);
    }
    function updateTotals() {
      const count = selectedIds().length;
      const node = document.querySelector("[data-total-fee]");
      if (node && fee) node.textContent = count ? `Selected: ${count} | Total: ${(Number(fee.price_etb) * count).toLocaleString()} ETB` : "Select one listing to calculate total.";
    }
    document.querySelectorAll("[data-pay-listing]").forEach((input) => input.addEventListener("change", updateTotals));
    updateTotals();
    const runningPayments = new Set();
    document.querySelector("[data-pay]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const listingIds = selectedIds();
      if (!listingIds.length) return toast("Select at least one unpaid listing.", "error");
      const key = `listing-fee:${listingIds.slice().sort().join(",")}`;
      if (runningPayments.has(key)) return;
      runningPayments.add(key);
      button.disabled = true; button.textContent = "Preparing secure payment...";
      try {
        const result = await request("/api/marketplace/seller/payments/batches/initialize", { method: "POST", body: JSON.stringify({ listing_ids: listingIds }) });
        if (!/^https:\/\/.+/i.test(result.checkout_url || "")) throw new Error("Payment could not be initialized. Please try again.");
        location.href = result.checkout_url;
      } catch (error) {
        toast(paymentErrorMessage(error), "error");
        if (error.status === 429) startCountdown(button, error.retryAfterSeconds);
        else { button.disabled = false; button.textContent = "Pay with Chapa"; }
      } finally {
        runningPayments.delete(key);
      }
    });
  }

  async function payments() {
    const seller = await requireSeller();
    if (!seller) return;
    shell("payments", seller, `<div class="panel"><h2>Payments</h2><select class="field" data-status><option value="">All</option><option value="pending">Pending</option><option value="successful">Successful</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></div><div data-payments></div>`);
    async function load() {
      const status = encodeURIComponent(document.querySelector("[data-status]").value);
      const result = await request(`/api/marketplace/seller/payments?status=${status}`);
      document.querySelector("[data-payments]").innerHTML = `<div class="panel">${result.items.map((item) => `<p><strong>${esc(item.listing_title)}</strong><br>${esc(item.fee_plan_name)} | ${Number(item.amount_etb).toLocaleString()} ETB | ${esc(item.payment_status)}<br><span class="muted">${esc(item.transaction_reference)}</span></p>`).join("") || "No payments found."}</div>`;
    }
    document.querySelector("[data-status]").addEventListener("change", load);
    await load();
  }

  async function orders() {
    const seller = await requireSeller();
    if (!seller) return;
    shell("orders", seller, `
      <div class="panel">
        <h2>Orders</h2>
        <div class="grid">
          <input class="field" data-search placeholder="Search order reference or buyer phone">
          <select class="field" data-status>
            <option value="">All statuses</option><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="preparing">Preparing</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>
      <div data-orders></div>`);
    let page = 1;
    async function load() {
      const box = document.querySelector("[data-orders]");
      box.innerHTML = `<div class="panel">Loading orders...</div>`;
      const search = encodeURIComponent(document.querySelector("[data-search]").value);
      const status = encodeURIComponent(document.querySelector("[data-status]").value);
      const result = await request(`/api/marketplace/seller/orders?page=${page}&limit=10&search=${search}&status=${status}`);
      box.innerHTML = `<div class="panel table-wrap"><table><thead><tr><th>Order Reference</th><th>Buyer</th><th>Status</th><th>Total</th><th>Items</th><th></th></tr></thead><tbody>${result.items.map((order) => {
        const reference = order.public_reference || order.cart_code;
        return `
        <tr>
          <td><strong>${esc(reference)}</strong>${order.parent_public_reference ? `<br><span class="muted">Main: ${esc(order.parent_public_reference)}</span>` : ""}<br><span class="muted">${new Date(order.created_at).toLocaleString()}</span></td>
          <td>${esc(order.buyer_name || "Customer")}<br><span class="muted">${esc(order.buyer_phone || "")}</span></td>
          <td><span class="status">${esc(order.status)}</span></td>
          <td>${Number(order.total_etb || 0).toLocaleString()} ETB</td>
          <td>${order.item_count || 0}</td>
          <td><a class="btn secondary" href="order-details.html?id=${order.id}">View</a></td>
        </tr>`;
      }).join("") || `<tr><td colspan="6">No orders found.</td></tr>`}</tbody></table></div>
        <div class="panel"><button class="btn secondary" data-prev ${page <= 1 ? "disabled" : ""}>Previous</button> Page ${result.page} of ${result.totalPages || 1} <button class="btn secondary" data-next ${page >= (result.totalPages || 1) ? "disabled" : ""}>Next</button></div>`;
      document.querySelector("[data-prev]")?.addEventListener("click", () => { page -= 1; load(); });
      document.querySelector("[data-next]")?.addEventListener("click", () => { page += 1; load(); });
    }
    document.querySelector("[data-search]").addEventListener("input", () => { page = 1; load(); });
    document.querySelector("[data-status]").addEventListener("change", () => { page = 1; load(); });
    await load();
  }

  async function orderDetails() {
    const seller = await requireSeller();
    if (!seller) return;
    const id = new URLSearchParams(location.search).get("id");
    const order = await request(`/api/marketplace/seller/orders/${id}`);
    shell("orders", seller, `
      <div class="panel">
        <h2>${esc(order.public_reference || order.cart_code)}</h2>
        ${order.parent_public_reference ? `<p><strong>Main order reference:</strong> ${esc(order.parent_public_reference)}</p>` : ""}
        <p><strong>Buyer:</strong> ${esc(order.buyer_name || "Customer")} ${order.buyer_phone ? `| ${esc(order.buyer_phone)}` : ""}</p>
        <p><strong>Status:</strong> <span class="status">${esc(order.status)}</span></p>
        <p><strong>Total:</strong> ${Number(order.total_etb || 0).toLocaleString()} ETB</p>
        ${order.buyer_note ? `<p><strong>Note:</strong> ${esc(order.buyer_note)}</p>` : ""}
      </div>
      <div class="panel order-items-panel"><h3>Items</h3>${(order.items || []).map(orderItemCard).join("") || `<p class="muted">No items found.</p>`}</div>
      <form class="panel" data-status-form>
        <h3>Update status</h3>
        <select class="field" name="status" required><option value="">Choose next status</option><option value="confirmed">Confirmed</option><option value="preparing">Preparing</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
        <textarea class="field" name="note" placeholder="Optional note"></textarea>
        <button class="btn" type="submit">Update Order</button>
      </form>
      <div class="panel"><h3>Status History</h3>${(order.history || []).map((row) => `<p><strong>${esc(row.from_status || "new")} -> ${esc(row.to_status)}</strong><br><span class="muted">${new Date(row.created_at).toLocaleString()} ${esc(row.note || "")}</span></p>`).join("") || `<p class="muted">No history yet.</p>`}</div>`);
    document.querySelector("[data-status-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector("button");
      button.disabled = true;
      button.textContent = "Updating...";
      try {
        await request(`/api/marketplace/seller/orders/${id}/status`, { method: "PATCH", body: JSON.stringify(values(event.currentTarget)) });
        toast("Order status updated.");
        location.reload();
      } catch (error) {
        toast(error.message, "error");
        button.disabled = false;
        button.textContent = "Update Order";
      }
    });
  }

  async function paymentResult() {
    const seller = await requireSeller();
    if (!seller) return;
    const reference = new URLSearchParams(location.search).get("tx_ref") || new URLSearchParams(location.search).get("trx_ref") || "";
    shell("payments", seller, `<div class="panel"><h2>Verifying payment...</h2><p data-result>Checking Chapa payment status.</p><button class="btn secondary" data-retry>Retry Verification</button></div>`);
    async function verify() {
      const resultNode = document.querySelector("[data-result]");
      const button = document.querySelector("[data-retry]");
      button.disabled = true;
      button.textContent = "Verifying...";
      try {
        const result = await request(`/api/marketplace/seller/payments/${encodeURIComponent(reference)}/verify`, { method: "POST", body: "{}" });
        if (result.payment_status === "successful") resultNode.textContent = `Payment successful - ${result.listing_count || 1} listing(s) published.`;
        else if (result.payment_status === "pending") resultNode.textContent = "Payment pending - check again later.";
        else resultNode.textContent = `Payment ${result.payment_status}. ${result.failure_reason || ""}`;
      } catch (error) { resultNode.textContent = `Payment verification unavailable: ${error.message}`; }
      finally {
        button.disabled = false;
        button.textContent = "Retry Verification";
      }
    }
    document.querySelector("[data-retry]").addEventListener("click", verify);
    await verify();
  }

  async function profile() {
    const seller = await requireSeller();
    if (!seller) return;
    shell("profile", seller, `
      <div class="panel">
        <h2>Profile Photo</h2>
        ${seller.profile_image_url ? `<img src="${esc(seller.profile_image_url)}" alt="" style="width:120px;height:120px;object-fit:cover;border-radius:999px;margin-bottom:12px">` : `<p class="muted">No profile photo uploaded.</p>`}
        <input class="field" data-profile-image type="file" accept="image/*">
        <div class="actions" style="margin-top:12px">
          <button class="btn secondary" data-upload-profile-image type="button">${seller.profile_image_url ? "Replace photo" : "Upload photo"}</button>
          ${seller.profile_image_url ? `<button class="btn danger" data-delete-profile-image type="button">Delete photo</button>` : ""}
        </div>
      </div>
      <form class="panel" data-profile>
        <h2>Profile</h2>
        <div class="grid">
          <label>Full name<input class="field" name="full_name" required value="${esc(seller.full_name || "")}"></label>
          <label>Phone number<input class="field" name="phone_number" required value="${esc(seller.phone_number || "")}"></label>
          <label>Telegram username or phone number<input class="field" name="telegram_number" value="${esc(seller.telegram_number || seller.whatsapp_number || "")}"></label>
          <label>Business name<input class="field" name="business_name" value="${esc(seller.business_name || "")}"></label>
          <label>Location<input class="field" name="location" required value="${esc(seller.location || "")}"></label>
        </div>
        <label>Business description<textarea class="field" name="business_description">${esc(seller.business_description || "")}</textarea></label>
        <label><span><input type="checkbox" name="terms_accepted" checked> I accept the seller terms</span></label>
        <button class="btn" type="submit">Update profile</button>
      </form>`);
    document.querySelector("[data-profile]").addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const form = event.currentTarget;
        await request("/api/marketplace/seller/profile", { method: "PATCH", body: JSON.stringify({ ...values(form), terms_accepted: form.terms_accepted.checked }) });
        toast("Profile updated.");
      } catch (error) {
        toast(error.message, "error");
      }
    });
    document.querySelector("[data-upload-profile-image]")?.addEventListener("click", async (event) => {
      const input = document.querySelector("[data-profile-image]");
      if (!input.files?.[0]) return toast("Choose a profile image first.", "error");
      const button = event.currentTarget;
      const original = button.textContent;
      button.disabled = true;
      button.textContent = "Uploading...";
      try {
        const formData = new FormData();
        formData.append("image", input.files[0]);
        const res = await fetch("/api/marketplace/seller/profile/image", { method: "POST", body: formData, credentials: "include" });
        if (!res.ok) throw new Error((await res.json()).message || "Upload failed.");
        toast("Profile photo saved.");
        location.reload();
      } catch (error) {
        toast(error.message, "error");
        button.disabled = false;
        button.textContent = original;
      }
    });
    document.querySelector("[data-delete-profile-image]")?.addEventListener("click", async (event) => {
      if (!confirm("Delete your profile photo?")) return;
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "Deleting...";
      try {
        await request("/api/marketplace/seller/profile/image", { method: "DELETE" });
        toast("Profile photo deleted.");
        location.reload();
      } catch (error) {
        toast(error.message, "error");
        button.disabled = false;
        button.textContent = "Delete photo";
      }
    });
  }

  async function statusPage(kind) {
    const seller = await requireSeller();
    if (!seller) return;
    const messages = {
      pending: "Your seller account is pending admin review.",
      suspended: "Your seller account is suspended. Contact Habesha Hub support.",
      rejected: esc(seller.status_admin_note || "Your seller application was rejected.")
    };
    shell("dashboard", seller, `<div class="panel"><h2>${kind.replace("-", " ")}</h2><p>${messages[kind]}</p><a class="btn secondary" href="profile.html">View profile</a></div>`);
  }

  async function notifications() {
    const seller = await requireSeller();
    if (!seller) return;
    shell("notifications", seller, `
      <div class="panel">
        <h2>Notifications</h2>
        <div class="grid">
          <input class="field" data-search placeholder="Search notifications">
          <select class="field" data-status><option value="all">All</option><option value="unread">Unread</option><option value="read">Read</option></select>
          <select class="field" data-category><option value="">All categories</option><option value="high">High priority</option><option value="new_order">Orders</option><option value="listing_approved">Listings</option><option value="system_announcement">Announcements</option></select>
        </div>
        <div class="actions" style="margin-top:14px"><button class="btn secondary" data-read-all type="button">Mark all as read</button><button class="btn danger" data-delete-read type="button">Delete read</button></div>
      </div>
      <div data-notification-results></div>`);
    let page = 1;
    async function load() {
      const target = document.querySelector("[data-notification-results]");
      target.innerHTML = `<div class="panel">Loading notifications...</div>`;
      const params = new URLSearchParams({
        page,
        limit: 12,
        search: document.querySelector("[data-search]").value,
        status: document.querySelector("[data-status]").value,
        category: document.querySelector("[data-category]").value
      });
      try {
        const result = await notificationRequest(`?${params}`);
        target.innerHTML = `
          <div class="notification-center-list">${result.items.map((item) => `
            <article class="notification-card ${item.is_read ? "" : "unread"}">
              <div><strong>${esc(item.title)}</strong><p>${esc(item.message || "")}</p><span class="muted">${relativeTime(item.created_at)} | ${esc(item.priority)}</span></div>
              <div class="actions">${item.link_url ? `<a class="btn secondary" href="${esc(item.link_url)}">Open</a>` : ""}<button class="btn secondary" data-read="${esc(item.id)}" type="button">Read</button><button class="btn danger" data-delete="${esc(item.id)}" type="button">Delete</button></div>
            </article>`).join("") || `<div class="panel">No notifications found.</div>`}</div>
          <div class="panel"><button class="btn secondary" data-prev ${page <= 1 ? "disabled" : ""}>Previous</button> Page ${result.page} of ${result.totalPages || 1} <button class="btn secondary" data-next ${page >= result.totalPages ? "disabled" : ""}>Next</button></div>`;
        target.querySelector("[data-prev]")?.addEventListener("click", () => { page -= 1; load(); });
        target.querySelector("[data-next]")?.addEventListener("click", () => { page += 1; load(); });
        target.querySelectorAll("[data-read]").forEach((button) => button.addEventListener("click", async () => { await notificationRequest(`/${button.dataset.read}/read`, { method: "PATCH" }); toast("Notification marked as read."); await load(); }));
        target.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", async () => { if (!confirm("Delete this notification?")) return; await notificationRequest(`/${button.dataset.delete}`, { method: "DELETE" }); toast("Notification deleted."); await load(); }));
      } catch (error) {
        target.innerHTML = `<div class="panel">${esc(error.message)}</div>`;
      }
    }
    document.querySelector("[data-search]").addEventListener("input", () => { page = 1; load(); });
    document.querySelector("[data-status]").addEventListener("change", () => { page = 1; load(); });
    document.querySelector("[data-category]").addEventListener("change", () => { page = 1; load(); });
    document.querySelector("[data-read-all]").addEventListener("click", async () => { await notificationRequest("/read-all", { method: "PATCH" }); toast("Notifications marked as read."); await load(); });
    document.querySelector("[data-delete-read]").addEventListener("click", async () => { if (!confirm("Delete all read notifications?")) return; await notificationRequest("/read", { method: "DELETE" }); toast("Read notifications deleted."); await load(); });
    await load();
  }

  async function logout() {
    try {
      await request("/api/marketplace/auth/logout", { method: "POST", body: "{}" });
    } finally {
      location.href = "/sell/login.html";
    }
  }

  return { login, onboarding, dashboard, profile, listings, listingForm, categoryRequests, listingPayment, payments, paymentResult, orders, orderDetails, notifications, pending: () => statusPage("pending"), suspended: () => statusPage("suspended"), rejected: () => statusPage("rejected") };
})();

const sellerPage = document.body.dataset.sellerPage;
if (sellerPage && SellerPortal[sellerPage]) {
  SellerPortal[sellerPage]().catch((error) => {
    console.error("Seller page failed to initialize", error);
    document.body.innerHTML = `<main class="container" style="padding:32px 0"><div class="panel"><h2>Seller page could not be loaded</h2><p class="muted">Category options could not be loaded. Please refresh and try again.</p><a class="btn secondary" href="/sell/dashboard.html">Back to dashboard</a></div></main>`;
  });
}
