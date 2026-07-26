const Admin = (() => {
  const tokenKey = "china-import-admin-token";
  const adminKey = "china-import-admin";
  const token = () => localStorage.getItem(tokenKey);
  const currentAdmin = () => JSON.parse(localStorage.getItem(adminKey) || "null");
  const runningActions = new Set();
  let siteBrandingPromise = null;
  let notificationPoll = null;
  let notificationVisibilityHandler = null;
  let notificationKeydownHandler = null;
  let notificationOutsideClickHandler = null;
  let notificationsDisabled = false;
  let pendingSummaryShown = false;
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

  function refreshSiteBranding() {
    if (!siteBrandingPromise) {
      siteBrandingPromise = fetch("/api/site")
        .then((res) => res.ok ? res.json() : { settings: {} })
        .catch(() => ({ settings: {} }));
    }
    siteBrandingPromise.then((site) => setFavicon(site.settings?.favicon_url || "")).catch(() => {});
  }

  async function request(path, options = {}) {
    const skipAuthRedirect = options.skipAuthRedirect === true;
    const { skipAuthRedirect: _skipAuthRedirect, ...fetchOptions } = options;
    const res = await fetch(path, {
      ...fetchOptions,
      headers: {
        ...(fetchOptions.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
        ...(fetchOptions.headers || {})
      }
    });
    if (res.status === 401 && !skipAuthRedirect) {
      localStorage.removeItem(tokenKey);
      localStorage.removeItem(adminKey);
      location.href = "/admin/login.html";
      return;
    }
    if (!res.ok) {
      let message = "Request failed";
      try {
        message = (await res.json()).message || message;
      } catch {
        message = res.statusText || message;
      }
      throw new Error(message);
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
    if (!date) return `<span class="muted">Not posted yet</span>`;
    return `<time datetime="${date.toISOString()}" title="${date.toLocaleString()}">${label} ${date.toLocaleDateString()}</time>`;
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
          <p><strong>Status:</strong> <span class="status-pill">${esc(item.status || "pending")}</span></p>
          <p class="muted">Listing ID: ${esc(item.listing_id || "")}</p>
        </div>
      </article>`;
  }

  function marketplaceImageUrl(imageOrListing) {
    if (!imageOrListing) return "";
    return imageOrListing.url || imageOrListing.image_url || imageOrListing.secure_url || imageOrListing.main_image_url || "";
  }

  function marketplaceListingThumb(listing) {
    const image = marketplaceImageUrl(listing);
    return image
      ? `<img class="thumb" src="${esc(image)}" alt="${esc(listing.title || "Marketplace listing")}" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false;"><span class="thumb image-placeholder" hidden>No image</span>`
      : `<span class="thumb image-placeholder">No image</span>`;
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

  function marketplaceListingImageCard(image, listing, admin) {
    const imageUrl = marketplaceImageUrl(image);
    return `
      <div>
        ${imageUrl
          ? `<img src="${esc(imageUrl)}" class="thumb" alt="${esc(listing.title || "Marketplace listing image")}" loading="lazy" style="width:100%;height:auto;aspect-ratio:1;object-fit:cover" onerror="this.hidden=true;this.nextElementSibling.hidden=false;"><div class="image-placeholder" hidden>Image unavailable</div>`
          : `<div class="image-placeholder">Image unavailable</div>`}
        ${admin?.role === "super_admin" ? `<button class="btn danger" data-delete-listing-image="${esc(image.id)}">Delete Image</button>` : ""}
      </div>`;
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

  function protect() {
    if (!token()) location.href = "/admin/login.html";
    const name = document.querySelector("[data-admin-name]");
    if (name) name.textContent = currentAdmin()?.fullname || "Admin";
    document.querySelector("[data-logout]")?.addEventListener("click", () => {
      localStorage.removeItem(tokenKey);
      localStorage.removeItem(adminKey);
      location.href = "/admin/login.html";
    });
  }

  async function uploadImage(input) {
    if (!input.files?.[0]) return "";
    input.disabled = true;
    const form = new FormData();
    form.append("image", input.files[0]);
    try {
      const result = await request("/api/uploads/image", { method: "POST", body: form });
      toast("Image uploaded successfully.");
      return result.url;
    } finally {
      input.disabled = false;
    }
  }

  function values(form) {
    const data = new FormData(form);
    return Object.fromEntries([...data.entries()].map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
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

  function isTutorialYouTubeField(field) {
    return /^tutorial_(how_to_order|how_to_sell|contact_seller|delivery)_youtube_(url|id)$/.test(field);
  }

  function notificationHeaders(config) {
    return config.token ? { Authorization: `Bearer ${config.token}` } : {};
  }

  async function notificationRequest(config, path, options = {}) {
    const res = await fetch(`${config.baseUrl}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...notificationHeaders(config),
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

  function setupNotifications(config) {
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
          <div data-notification-list>${inlineLoading("Loading notifications...")}</div>
          <a class="notification-center-link" href="${config.centerUrl}">View all notifications</a>
        </div>
      </div>`;
    const panel = mount.querySelector("[data-notification-panel]");
    const toggle = mount.querySelector("[data-notification-toggle]");
    const countNode = mount.querySelector("[data-notification-count]");
    async function refreshCount() {
      if (document.hidden || notificationsDisabled) return;
      try {
        const result = await notificationRequest(config, "/unread-count");
        const count = Number(result.count || 0);
        countNode.hidden = count === 0;
        countNode.textContent = count > 99 ? "99+" : String(count);
      } catch {}
    }
    async function showPendingSummary() {
      if (pendingSummaryShown || document.hidden || notificationsDisabled) return;
      pendingSummaryShown = true;
      try {
        const summary = await notificationRequest(config, "/pending-summary");
        if (!Number(summary.totalPending || 0)) return;
        const parts = [];
        if (summary.pendingSellers) parts.push(`${summary.pendingSellers} seller approval${summary.pendingSellers === 1 ? "" : "s"}`);
        if (summary.pendingListings) parts.push(`${summary.pendingListings} listing review${summary.pendingListings === 1 ? "" : "s"}`);
        showPopup({
          title: "Pending review",
          message: parts.join(" and "),
          type: "warning",
          priority: "high",
          actions: [
            { label: "Sellers", href: "/admin/marketplace-sellers.html" },
            { label: "Listings", href: "/admin/marketplace-listings.html" }
          ]
        });
      } catch {}
    }
    async function refreshPopups() {
      if (document.hidden || notificationsDisabled) return;
      try {
        const result = await notificationRequest(config, "?status=unread&limit=6");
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
          notificationRequest(config, `/${item.id}/read`, { method: "PATCH" }).then(refreshCount).catch(() => {});
        }
      } catch {}
    }
    async function loadPanel() {
      const list = mount.querySelector("[data-notification-list]");
      list.innerHTML = inlineLoading("Loading notifications...");
      try {
        const result = await notificationRequest(config, "?limit=6");
        list.innerHTML = result.items?.length ? result.items.map(notificationItem).join("") : `<p class="muted">No notifications yet.</p>`;
        list.querySelectorAll("[data-open-notification]").forEach((button) => {
          button.addEventListener("click", async () => {
            const item = result.items.find((row) => row.id === button.dataset.openNotification);
            await notificationRequest(config, `/${button.dataset.openNotification}/read`, { method: "PATCH" });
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
      await notificationRequest(config, "/read-all", { method: "PATCH" });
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
        showPendingSummary();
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
    showPendingSummary();
  }

  function shell(active) {
    refreshSiteBranding();
    document.body.innerHTML = `
      <div class="layout">
        <aside class="sidebar">
          <h1>Import Admin</h1>
          <a class="${active === "dashboard" ? "active" : ""}" href="dashboard.html">Dashboard</a>
          <a class="${active === "products" ? "active" : ""}" href="products.html">Products</a>
          <a class="${active === "categories" ? "active" : ""}" href="categories.html">Categories</a>
          <a class="${active === "carts" ? "active" : ""}" href="carts.html">Carts</a>
          <a class="${active === "marketplaceSellers" ? "active" : ""}" href="marketplace-sellers.html">Marketplace Sellers</a>
          <a class="${active === "marketplaceListings" ? "active" : ""}" href="marketplace-listings.html">Marketplace Listings</a>
          <a class="${active === "marketplaceFeePlans" ? "active" : ""}" href="marketplace-fee-plans.html">Listing Fee</a>
          <a class="${active === "marketplacePayments" ? "active" : ""}" href="marketplace-payments.html">Marketplace Payments</a>
          <a class="${active === "marketplaceOrders" ? "active" : ""}" href="marketplace-orders.html">Marketplace Orders</a>
          <a class="${active === "notifications" ? "active" : ""}" href="notifications.html">Notifications</a>
          <a class="${active === "settings" ? "active" : ""}" href="settings.html">Settings</a>
          <a class="${active === "admins" ? "active" : ""}" href="admins.html">Admins</a>
        </aside>
        <main class="main">
          <div class="top">
            <div><strong data-admin-name>Admin</strong><br><span class="muted">Manage the live website content</span></div>
            <div class="top-actions"><div data-notification-bell></div><button class="btn secondary" data-logout type="button">Logout</button></div>
          </div>
          <div data-view></div>
        </main>
      </div>`;
    protect();
    setupNotifications({
      baseUrl: "/api/admin/notifications",
      centerUrl: "/admin/notifications.html",
      token: token()
    });
  }

  async function login() {
    refreshSiteBranding();
    const form = document.querySelector("[data-login]");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await runOnce("login", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, "Logging in...", async () => {
            const result = await request("/api/auth/login", {
              method: "POST",
              body: JSON.stringify(values(form)),
              skipAuthRedirect: true
            });
            localStorage.setItem(tokenKey, result.token);
            localStorage.setItem(adminKey, JSON.stringify(result.admin));
            toast("Logged in successfully.");
            location.href = "/admin/dashboard.html";
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }

  async function dashboard() {
    shell("dashboard");
    const view = document.querySelector("[data-view]");
    const stats = await request("/api/admin/overview");
    view.innerHTML = `
      <div class="stats">
        ${Object.entries(stats).map(([key, value]) => `<div class="stat"><strong>${value}</strong><span>${key.replace(/([A-Z])/g, " $1")}</span></div>`).join("")}
      </div>
      <div class="panel"><h2>Default Super Admin</h2><p class="muted">On first database run, the app creates username <b>superadmin</b> with password <b>ChangeMe123!</b>. Change it from the Admins page after login.</p></div>`;
  }

  async function categories() {
    shell("categories");
    const view = document.querySelector("[data-view]");
    const rows = await request("/api/admin/categories");
    const topLevel = rows.filter((row) => !row.parent_category_id);
    view.innerHTML = `
      <div class="panel">
        <h2>Category</h2>
        <form data-form>
          <input type="hidden" name="id">
          <div class="grid">
            <label>Name <input class="field" name="name" required></label>
            <label>Parent category <select class="field" name="parent_category_id"><option value="">Top-level category</option>${topLevel.map((category) => `<option value="${esc(category.id)}">${esc(category.name)}</option>`).join("")}</select></label>
            <label>Order <input class="field" name="display_order" type="number" value="0"></label>
            <label>Marketplace Order <input class="field" name="sort_order" type="number" value="0"></label>
            <label>Image URL <input class="field" name="image_url"></label>
            <label>Upload Image <input class="field" data-upload type="file" accept="image/*"></label>
            <label>Icon URL <input class="field" name="icon_url"></label>
            <label>Upload Icon <input class="field" data-icon-upload type="file" accept="image/*"></label>
            <label>Banner URL <input class="field" name="banner_url"></label>
            <label>Upload Banner <input class="field" data-banner-upload type="file" accept="image/*"></label>
          </div>
          <label style="margin-top:14px">Description <textarea class="field" name="description"></textarea></label>
          <div class="grid" style="margin-top:14px">
            <label>SEO title <input class="field" name="seo_title" maxlength="180"></label>
            <label>SEO description <textarea class="field" name="seo_description" maxlength="300"></textarea></label>
          </div>
          <label style="margin-top:14px"><span><input type="checkbox" name="is_featured" value="true"> Featured on homepage</span></label>
          <label style="margin-top:10px"><span><input type="checkbox" name="is_active" value="true" checked> Active</span></label>
          <p class="muted">Active categories are available for sellers when they create marketplace listings.</p>
          <div class="actions" style="margin-top:14px"><button class="btn" type="submit">Save Category</button><button class="btn secondary" data-clear type="button">Clear</button></div>
        </form>
      </div>
      <div class="panel" data-attribute-panel hidden>
        <h2>Category Attributes</h2>
        <p class="muted">Attributes help sellers enter category-specific details. Existing listings continue working if no attributes are configured.</p>
        <form data-attribute-form>
          <input type="hidden" name="id">
          <div class="grid">
            <label>Name <input class="field" name="name" placeholder="Brand" required></label>
            <label>Key <input class="field" name="key" placeholder="brand"></label>
            <label>Input type <select class="field" name="input_type"><option value="text">Text</option><option value="number">Number</option><option value="select">Select</option><option value="multi_select">Multi-select</option><option value="boolean">Yes/No</option></select></label>
            <label>Order <input class="field" name="display_order" type="number" value="0"></label>
          </div>
          <label style="margin-top:14px">Options <textarea class="field" name="options" placeholder="One option per line for select fields"></textarea></label>
          <div class="actions" style="margin-top:14px">
            <label><span><input type="checkbox" name="is_required" value="true"> Required before review</span></label>
            <label><span><input type="checkbox" name="is_filterable" value="true"> Filterable</span></label>
            <label><span><input type="checkbox" name="is_searchable" value="true" checked> Searchable</span></label>
            <label><span><input type="checkbox" name="is_active" value="true" checked> Active</span></label>
          </div>
          <div class="actions" style="margin-top:14px"><button class="btn" type="submit">Save Attribute</button><button class="btn secondary" data-clear-attribute type="button">Clear</button></div>
        </form>
        <div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>Name</th><th>Type</th><th>Options</th><th>Required</th><th>Filterable</th><th>Searchable</th><th>Order</th><th>Active</th><th></th></tr></thead><tbody data-attribute-rows></tbody></table></div>
      </div>
      <div class="panel table-wrap"><table><thead><tr><th>Image</th><th>Name</th><th>Parent</th><th>Order</th><th>Featured</th><th>Active</th><th>Children</th><th>Listings</th><th></th></tr></thead><tbody data-rows></tbody></table></div>`;
    renderCategoryRows(rows);
    bindCategoryForm(rows);
  }

  function renderCategoryRows(rows) {
    document.querySelector("[data-rows]").innerHTML = rows.map((row) => `
      <tr>
        <td><img class="thumb" src="${row.icon_url || row.image_url || ""}" alt=""></td>
        <td>${row.parent_category_id ? `<span class="muted">Subcategory</span><br>` : `<span class="muted">Top-level</span><br>`}${esc(row.name)}${row.description ? `<br><span class="muted">${esc(row.description)}</span>` : ""}</td>
        <td>${esc(row.parent_category_name || "")}</td><td>${Number(row.display_order || 0)}</td><td>${row.is_featured ? "Yes" : "No"}</td><td>${row.is_active ? "Yes" : "No"}</td><td>${Number(row.child_count || 0)}</td><td>${Number(row.listing_count || 0)}</td>
        <td class="actions"><button class="btn secondary" data-edit="${row.id}">Edit</button><button class="btn danger" data-delete="${row.id}">Delete</button></td>
      </tr>`).join("");
  }

  function bindCategoryForm(rows) {
    const form = document.querySelector("[data-form]");
    const attributePanel = document.querySelector("[data-attribute-panel]");
    let selectedCategoryId = "";

    function normalizeCategoryAttributes(payload) {
      const list = Array.isArray(payload) ? payload : Array.isArray(payload?.attributes) ? payload.attributes : [];
      return list.filter(Boolean).map((attribute) => {
        if (Array.isArray(attribute.options)) return attribute;
        if (Array.isArray(attribute.options_json)) return { ...attribute, options: attribute.options_json };
        if (typeof attribute.options_json === "string") {
          try {
            const parsed = JSON.parse(attribute.options_json);
            return { ...attribute, options: Array.isArray(parsed) ? parsed : [] };
          } catch {
            return { ...attribute, options: [] };
          }
        }
        return { ...attribute, options: [] };
      });
    }

    function renderAttributeRows(payload) {
      const body = document.querySelector("[data-attribute-rows]");
      if (!body) {
        toast("Category attributes could not be loaded. Please refresh and try again.", "error");
        return [];
      }
      const attributes = normalizeCategoryAttributes(payload);
      body.innerHTML = "";
      body.innerHTML = attributes.map((row) => {
        const options = Array.isArray(row.options) ? row.options : [];
        return `<tr><td>${esc(row.name)}<br><span class="muted">${esc(row.key)}</span></td><td>${esc(row.input_type)}</td><td>${esc(options.join(", "))}</td><td>${row.is_required ? "Yes" : "No"}</td><td>${row.is_filterable ? "Yes" : "No"}</td><td>${row.is_searchable ? "Yes" : "No"}</td><td>${Number(row.display_order || 0)}</td><td>${row.is_active ? "Yes" : "No"}</td><td class="actions"><button class="btn secondary" data-edit-attribute="${esc(row.id)}">Edit</button><button class="btn danger" data-delete-attribute="${esc(row.id)}">Disable</button></td></tr>`;
      }).join("") || `<tr><td colspan="9">No attributes configured.</td></tr>`;
      return attributes;
    }

    function bindAttributeForm(payload) {
      const attrForm = document.querySelector("[data-attribute-form]");
      if (!attrForm) {
        toast("Category attributes could not be loaded. Please refresh and try again.", "error");
        return;
      }
      const attributes = normalizeCategoryAttributes(payload);
      document.querySelector("[data-clear-attribute]").onclick = () => {
        attrForm.reset();
        attrForm.elements.id.value = "";
        attrForm.elements.is_searchable.checked = true;
        attrForm.elements.is_active.checked = true;
      };
      document.querySelectorAll("[data-edit-attribute]").forEach((button) => button.onclick = () => {
        const row = attributes.find((item) => String(item.id) === String(button.dataset.editAttribute));
        if (!row) return toast("Category attributes could not be loaded. Please refresh and try again.", "error");
        const options = Array.isArray(row.options) ? row.options : [];
        attrForm.elements.id.value = row.id;
        attrForm.elements.name.value = row.name || "";
        attrForm.elements.key.value = row.key || "";
        attrForm.elements.input_type.value = row.input_type || "text";
        attrForm.elements.display_order.value = row.display_order || 0;
        attrForm.elements.options.value = options.join("\n");
        attrForm.elements.is_required.checked = row.is_required;
        attrForm.elements.is_filterable.checked = row.is_filterable;
        attrForm.elements.is_searchable.checked = row.is_searchable;
        attrForm.elements.is_active.checked = row.is_active;
      });
      document.querySelectorAll("[data-delete-attribute]").forEach((button) => button.onclick = async () => {
        if (!confirm("Disable this category attribute? Existing listing values will be preserved.")) return;
        try {
          await withButtonLoading(button, "Disabling...", async () => {
            await request(`/api/admin/categories/${selectedCategoryId}/attributes/${button.dataset.deleteAttribute}`, { method: "DELETE" });
            toast("Attribute disabled.");
            await loadAttributes(selectedCategoryId);
          });
        } catch (error) {
          toast("Category attributes could not be loaded. Please refresh and try again.", "error");
        }
      });
      attrForm.onsubmit = async (event) => {
        event.preventDefault();
        if (!selectedCategoryId) return toast("Select a category first.", "error");
        const button = attrForm.querySelector('button[type="submit"]');
        try {
          await withButtonLoading(button, attrForm.elements.id.value ? "Updating..." : "Saving...", async () => {
            const body = values(attrForm);
            body.options = attrForm.elements.options.value;
            body.is_required = attrForm.elements.is_required.checked;
            body.is_filterable = attrForm.elements.is_filterable.checked;
            body.is_searchable = attrForm.elements.is_searchable.checked;
            body.is_active = attrForm.elements.is_active.checked;
            await request(`/api/admin/categories/${selectedCategoryId}/attributes${body.id ? `/${body.id}` : ""}`, {
              method: body.id ? "PUT" : "POST",
              body: JSON.stringify(body)
            });
            toast(`Attribute ${body.id ? "updated" : "created"} successfully.`);
            attrForm.reset();
            attrForm.elements.id.value = "";
            attrForm.elements.is_searchable.checked = true;
            attrForm.elements.is_active.checked = true;
            await loadAttributes(selectedCategoryId);
          });
        } catch (error) {
          toast("Category attributes could not be loaded. Please refresh and try again.", "error");
        }
      };
    }

    document.querySelector("[data-clear]").onclick = () => {
      form.reset();
      [...form.elements.parent_category_id.options].forEach((option) => {
        option.disabled = false;
      });
      form.elements.id.value = "";
      form.elements.is_active.checked = true;
      form.elements.is_featured.checked = false;
      selectedCategoryId = "";
      renderAttributeRows([]);
      attributePanel.hidden = true;
    };
    async function loadAttributes(categoryId) {
      selectedCategoryId = categoryId;
      attributePanel.hidden = !categoryId;
      if (!categoryId) {
        renderAttributeRows([]);
        bindAttributeForm([]);
        return;
      }
      try {
        const payload = await request(`/api/admin/categories/${categoryId}/attributes`);
        const normalized = renderAttributeRows(payload);
        bindAttributeForm(normalized);
      } catch (error) {
        renderAttributeRows([]);
        toast("Category attributes could not be loaded. Please refresh and try again.", "error");
      }
    }
    document.querySelectorAll("[data-edit]").forEach((button) => button.onclick = () => {
      const row = rows.find((item) => item.id === button.dataset.edit);
      [...form.elements.parent_category_id.options].forEach((option) => {
        option.disabled = option.value === row.id;
      });
      Object.entries(row).forEach(([key, value]) => {
        if (form.elements[key] && form.elements[key].type !== "checkbox") form.elements[key].value = value ?? "";
      });
      form.elements.id.value = row.id;
      form.elements.is_featured.checked = row.is_featured;
      form.elements.is_active.checked = row.is_active;
      loadAttributes(row.id).catch(() => toast("Category attributes could not be loaded. Please refresh and try again.", "error"));
    });
    document.querySelectorAll("[data-delete]").forEach((button) => button.onclick = async () => {
      if (!confirm("Delete this category? Used categories will be deactivated instead of removed.")) return;
      try {
        await runOnce(`delete-category-${button.dataset.delete}`, async () => {
          await withButtonLoading(button, "Deleting...", async () => {
            const result = await request(`/api/admin/categories/${button.dataset.delete}`, { method: "DELETE" });
            toast(result?.action === "deactivated" ? "Category is used, so it was deactivated." : "Category deleted successfully.");
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    });
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await runOnce("save-category", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, form.elements.id.value ? "Updating..." : "Saving...", async () => {
            const image = await uploadImage(document.querySelector("[data-upload]"));
            const icon = await uploadImage(document.querySelector("[data-icon-upload]"));
            const banner = await uploadImage(document.querySelector("[data-banner-upload]"));
            const body = values(form);
            body.is_featured = form.elements.is_featured.checked;
            body.is_active = form.elements.is_active.checked;
            if (image) body.image_url = image;
            if (icon) body.icon_url = icon;
            if (banner) body.banner_url = banner;
            await request(`/api/admin/categories${body.id ? `/${body.id}` : ""}`, {
              method: body.id ? "PUT" : "POST",
              body: JSON.stringify(body)
            });
            toast(`Category ${body.id ? "updated" : "created"} successfully.`);
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
  }

  async function products() {
    shell("products");
    const view = document.querySelector("[data-view]");
    const [products, categories] = await Promise.all([request("/api/admin/products"), request("/api/admin/categories")]);
    view.innerHTML = `
      <div class="panel">
        <h2>Product</h2>
        <form data-product-form>
          <input type="hidden" name="id">
          <div class="grid">
            <label>Name <input class="field" name="name" required></label>
            <label>Price ETB <input class="field" name="price" type="number" step="0.01" required></label>
            <label>Category <select class="field" name="category_id"><option value="">Uncategorized</option>${categories.map((c) => `<option value="${c.id}">${c.name}</option>`).join("")}</select></label>
            <label>Stock <select class="field" name="stock_status"><option value="in_stock">In stock</option><option value="low_stock">Low stock</option><option value="out_of_stock">Out of stock</option></select></label>
          </div>
          <label style="margin-top:14px">Description <textarea class="field" name="description"></textarea></label>
          <div class="grid" style="margin-top:14px">
            <label>Image URL 1 <input class="field" name="image1" required></label>
            <label>Image URL 2 <input class="field" name="image2" required></label>
            <label>Image URL 3 <input class="field" name="image3"></label>
            <label>Upload Image <input class="field" data-product-upload type="file" accept="image/*"></label>
          </div>
          <label style="margin-top:14px">Variants JSON
            <textarea class="field" name="variants_json" placeholder='[{"name":"Size 42 / Black","sku":"SHOE-42-BLK","size":"42","color":"Black","price_adjustment":0,"stock_status":"in_stock","display_order":1,"is_active":true}]'></textarea>
          </label>
          <div class="actions" style="margin-top:14px">
            <label><span><input type="checkbox" name="is_featured" value="true"> Featured</span></label>
            <label><span><input type="checkbox" name="is_new_arrival" value="true"> New arrival</span></label>
            <label><span><input type="checkbox" name="is_visible" value="true" checked> Visible</span></label>
          </div>
          <div class="actions" style="margin-top:14px"><button class="btn" type="submit">Save Product</button><button class="btn secondary" data-clear type="button">Clear</button></div>
        </form>
      </div>
      <div class="panel table-wrap"><table><thead><tr><th>Image</th><th>Name</th><th>Price</th><th>Category</th><th>Posted</th><th>Stock</th><th>Visible</th><th></th></tr></thead><tbody data-products></tbody></table></div>`;
    renderProductRows(products);
    bindProductForm(products);
  }

  function renderProductRows(rows) {
    document.querySelector("[data-products]").innerHTML = rows.map((row) => `
      <tr>
        <td><img class="thumb" src="${row.images?.[0]?.url || ""}" alt=""></td>
        <td>${esc(row.name)}<br><span class="muted">${row.variants?.length || 0} variants</span></td><td>${Number(row.price).toLocaleString()} ETB</td><td>${esc(row.category_name || "")}</td><td>${postedDateHtml(row, "created_at")}</td>
        <td><select class="field" data-product-stock="${row.id}" aria-label="Stock status for ${esc(row.name)}"><option value="in_stock" ${row.stock_status === "in_stock" ? "selected" : ""}>In stock</option><option value="low_stock" ${row.stock_status === "low_stock" ? "selected" : ""}>Low stock</option><option value="out_of_stock" ${row.stock_status === "out_of_stock" ? "selected" : ""}>Out of stock</option></select></td>
        <td><label><span><input type="checkbox" data-product-visible="${row.id}" ${row.is_visible ? "checked" : ""}> Visible</span></label></td>
        <td class="actions"><button class="btn secondary" data-save-product-status="${row.id}">Save Status</button><button class="btn secondary" data-edit="${row.id}">Edit</button><button class="btn danger" data-delete="${row.id}">Delete</button></td>
      </tr>`).join("");
  }

  function bindProductForm(rows) {
    const form = document.querySelector("[data-product-form]");
    document.querySelector("[data-clear]").onclick = () => form.reset();
    document.querySelector("[data-product-upload]").onchange = async (event) => {
      try {
        const url = await uploadImage(event.target);
        if (url) {
          const target = form.elements.image1.value ? form.elements.image2.value ? form.elements.image3 : form.elements.image2 : form.elements.image1;
          target.value = url;
        }
      } catch (error) {
        toast(error.message, "error");
      }
    };
    document.querySelectorAll("[data-edit]").forEach((button) => button.onclick = () => {
      const row = rows.find((item) => item.id === button.dataset.edit);
      ["id", "name", "description", "price", "category_id", "stock_status"].forEach((key) => { if (form.elements[key]) form.elements[key].value = row[key] ?? ""; });
      form.elements.image1.value = row.images?.[0]?.url || "";
      form.elements.image2.value = row.images?.[1]?.url || "";
      form.elements.image3.value = row.images?.[2]?.url || "";
      form.elements.variants_json.value = JSON.stringify((row.variants || []).map((variant) => ({
        name: variant.name,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        model: variant.model,
        price_adjustment: variant.price_adjustment,
        stock_status: variant.stock_status,
        display_order: variant.display_order,
        is_active: variant.is_active
      })), null, 2);
      form.elements.is_featured.checked = row.is_featured;
      form.elements.is_new_arrival.checked = row.is_new_arrival;
      form.elements.is_visible.checked = row.is_visible;
    });
    document.querySelectorAll("[data-delete]").forEach((button) => button.onclick = async () => {
      if (!confirm("Delete this product?")) return;
      try {
        await runOnce(`delete-product-${button.dataset.delete}`, async () => {
          await withButtonLoading(button, "Deleting...", async () => {
            await request(`/api/admin/products/${button.dataset.delete}`, { method: "DELETE" });
            toast("Product deleted successfully.");
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    });
    document.querySelectorAll("[data-save-product-status]").forEach((button) => button.onclick = async () => {
      try {
        await runOnce(`product-status-${button.dataset.saveProductStatus}`, async () => {
          await withButtonLoading(button, "Updating...", async () => {
            await request(`/api/admin/products/${button.dataset.saveProductStatus}/status`, {
              method: "PATCH",
              body: JSON.stringify({
                stock_status: document.querySelector(`[data-product-stock="${button.dataset.saveProductStatus}"]`)?.value,
                is_visible: document.querySelector(`[data-product-visible="${button.dataset.saveProductStatus}"]`)?.checked
              })
            });
            toast("Product status updated.");
            const freshRows = await request("/api/admin/products");
            rows.splice(0, rows.length, ...freshRows);
            renderProductRows(rows);
            bindProductForm(rows);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    });
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await runOnce("save-product", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, form.elements.id.value ? "Updating..." : "Saving...", async () => {
            const body = values(form);
            body.is_featured = form.elements.is_featured.checked;
            body.is_new_arrival = form.elements.is_new_arrival.checked;
            body.is_visible = form.elements.is_visible.checked;
            body.images = [body.image1, body.image2, body.image3].filter(Boolean).map((url) => ({ url, alt: body.name }));
            try {
              body.variants = body.variants_json ? JSON.parse(body.variants_json) : [];
            } catch (error) {
              toast("Variants must be valid JSON.", "error");
              return;
            }
            delete body.image1; delete body.image2; delete body.image3;
            delete body.variants_json;
            await request(`/api/admin/products${body.id ? `/${body.id}` : ""}`, {
              method: body.id ? "PUT" : "POST",
              body: JSON.stringify(body)
            });
            toast(`Product ${body.id ? "updated" : "created"} successfully.`);
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
  }

  async function carts() {
    shell("carts");
    const view = document.querySelector("[data-view]");
    const isSuperAdmin = currentAdmin()?.role === "super_admin";
    view.innerHTML = `<div class="panel"><input class="field" data-search placeholder="Search order reference, customer, or phone"></div><div class="panel table-wrap"><table><thead><tr><th>Order Reference</th><th>Status</th><th>Total</th><th>Customer</th><th>Date</th><th></th></tr></thead><tbody data-carts></tbody></table></div><div data-detail></div>`;
    async function render() {
      const tbody = document.querySelector("[data-carts]");
      tbody.innerHTML = `<tr><td colspan="6">${inlineLoading("Loading carts...")}</td></tr>`;
      try {
        const rows = await request(`/api/carts?search=${encodeURIComponent(document.querySelector("[data-search]").value)}`);
        tbody.innerHTML = rows.map((row) => `
          <tr><td>${esc(row.public_reference || row.cart_code)}</td><td>${row.status}</td><td>${Number(row.total).toLocaleString()} ETB</td><td>${row.customer_name || ""}<br>${row.customer_phone || ""}</td><td>${new Date(row.created_at).toLocaleString()}</td><td class="actions"><button class="btn secondary" data-view-cart="${row.cart_code}">View</button>${isSuperAdmin ? ` <button class="btn danger" data-delete-cart="${row.id}" data-cart-code="${row.public_reference || row.cart_code}">Delete</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="6">No carts found.</td></tr>`;
        document.querySelectorAll("[data-view-cart]").forEach((button) => button.onclick = () => showCart(button.dataset.viewCart, button));
        document.querySelectorAll("[data-delete-cart]").forEach((button) => {
          button.onclick = async () => {
            if (!confirm(`Delete cart ${button.dataset.cartCode}? This cannot be undone.`)) return;
            try {
              await runOnce(`delete-cart-${button.dataset.deleteCart}`, async () => {
                await withButtonLoading(button, "Deleting...", async () => {
                  await request(`/api/admin/carts/${button.dataset.deleteCart}`, { method: "DELETE" });
                  toast("Cart deleted successfully.");
                  document.querySelector("[data-detail]").innerHTML = "";
                  await render();
                });
              });
            } catch (error) {
              toast(error.message, "error");
            }
          };
        });
      } catch (error) {
        toast(error.message, "error");
      }
    }
    document.querySelector("[data-search]").oninput = render;
    await render();
  }

  async function showCart(id, triggerButton) {
    try {
      await runOnce(`view-cart-${id}`, async () => {
        await withButtonLoading(triggerButton, "Loading...", async () => {
          document.querySelector("[data-detail]").innerHTML = inlineLoading("Loading cart details...");
          const cart = await request(`/api/carts/${id}`);
          document.querySelector("[data-detail]").innerHTML = `
      <div class="panel">
        <h2>${esc(cart.public_reference || cart.cart_code)}</h2>
        <div class="actions">
          <select class="field" data-status style="max-width:220px"><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
          <button class="btn" data-save-status>Update Status</button>
        </div>
        <table><thead><tr><th>Product</th><th>Variant</th><th>Unit</th><th>Qty</th><th>Total</th></tr></thead><tbody>${cart.items.map((item) => `<tr><td><div class="product-cell">${item.product_image_url ? `<img class="thumb" src="${item.product_image_url}" alt="${item.product_name}">` : `<span class="thumb"></span>`}<div><strong>${item.product_name}</strong>${item.category_name ? `<br><span class="muted">${item.category_name}</span>` : ""}${item.product_description ? `<br><span class="muted">${item.product_description.slice(0, 90)}${item.product_description.length > 90 ? "..." : ""}</span>` : ""}</div></div></td><td>${item.variant_label || ""}</td><td>${Number(item.unit_price).toLocaleString()} ETB</td><td>${item.quantity}</td><td>${(Number(item.unit_price) * item.quantity).toLocaleString()} ETB</td></tr>`).join("")}</tbody></table>
      </div>`;
          document.querySelector("[data-status]").value = cart.status;
          document.querySelector("[data-save-status]").onclick = async () => {
            const button = document.querySelector("[data-save-status]");
            try {
              await runOnce(`status-${cart.id}`, async () => {
                await withButtonLoading(button, "Updating...", async () => {
                  await request(`/api/carts/${cart.id}/status`, { method: "PATCH", body: JSON.stringify({ status: document.querySelector("[data-status]").value }) });
                  toast("Cart status updated.");
                });
              });
            } catch (error) {
              toast(error.message, "error");
            }
          };
        });
      });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function settings() {
    shell("settings");
    const view = document.querySelector("[data-view]");
    const [s, phoneNumbers] = await Promise.all([
      request("/api/admin/settings"),
      request("/api/admin/phone-numbers")
    ]);
    const fields = [
      "website_name", "logo_url", "favicon_url", "mobile_app_logo_url", "mobile_splash_screen_url", "mobile_notification_icon_url", "browser_title", "meta_description", "seo_keywords",
      "announcement_banner", "about_title", "about_description", "about_images",
      "ethio_telecom", "safaricom", "email", "physical_address", "google_maps_link",
      "telegram_url", "whatsapp_url", "instagram_url", "tiktok_url",
      "footer_text", "copyright", "quick_links"
    ];
    const homepageFields = [
      "home_heading_visible", "home_heading", "home_supporting_sentence",
      "home_search_placeholder", "home_search_button_label",
      "home_categories_visible", "home_categories_heading", "home_category_limit", "home_show_category_counts",
      "home_products_visible", "home_products_heading", "home_products_limit",
      "home_marketplace_visible", "home_marketplace_heading", "home_marketplace_limit",
      "show_public_posted_dates",
      "home_trust_visible", "home_trust_heading", "home_trust_subtitle",
      "home_trust_1_number", "home_trust_1_title", "home_trust_1_description", "home_trust_1_visible", "home_trust_1_order",
      "home_trust_2_number", "home_trust_2_title", "home_trust_2_description", "home_trust_2_visible", "home_trust_2_order",
      "home_trust_3_number", "home_trust_3_title", "home_trust_3_description", "home_trust_3_visible", "home_trust_3_order",
      "support_header_visible", "support_header_message"
    ];
    const buyerAssistantFields = [
      "buyer_ai_assistant_enabled",
      "buyer_ai_assistant_name",
      "buyer_ai_assistant_welcome",
      "buyer_ai_assistant_prompts",
      "buyer_ai_assistant_max_products",
      "buyer_ai_assistant_search_products",
      "buyer_ai_assistant_search_marketplace",
      "buyer_ai_assistant_show_home",
      "buyer_ai_assistant_show_listing_pages",
      "buyer_ai_assistant_show_search_pages"
    ];
    const tutorialVideoGroups = [
      ["how_to_order", "How to Order"],
      ["how_to_sell", "How to Sell on Habesha Hub"],
      ["contact_seller", "How to Contact a Seller"],
      ["delivery", "How Delivery Works"]
    ];
    const tutorialVideoFields = [
      "tutorial_videos_heading", "tutorial_videos_description",
      ...tutorialVideoGroups.flatMap(([key]) => [
        `tutorial_${key}_title`,
        `tutorial_${key}_description`,
        `tutorial_${key}_youtube_url`,
        `tutorial_${key}_youtube_id`,
        `tutorial_${key}_visible`,
        `tutorial_${key}_order`
      ])
    ];
    const settingInput = (field) => `<label>${field.replaceAll("_", " ")} <${field.includes("description") || field.includes("quick_links") || field.includes("keywords") ? "textarea" : "input"} class="field" name="${field}">${field.includes("description") || field.includes("quick_links") || field.includes("keywords") ? esc(s[field] || "") + `</textarea>` : ""}</label>`;
    view.innerHTML = `
      <div class="panel">
        <h2>Website Settings</h2>
        <form data-settings>
          <div class="grid">${fields.map(settingInput).join("")}</div>
          <div class="panel" style="margin-top:14px">
            <h2>Homepage</h2>
            <p class="muted">Hero and promotional banner controls are deprecated. The homepage now starts with compact search, categories, products, and marketplace listings.</p>
            <div class="grid" style="margin-top:14px">${homepageFields.map(settingInput).join("")}</div>
          </div>
          <div class="panel" style="margin-top:14px">
            <h2>Buyer AI Shopping Assistant</h2>
            <p class="muted">Gemini may interpret and explain, but published marketplace listings remain the source of truth. Suggested prompts must be a JSON array of short strings.</p>
            <div class="grid" style="margin-top:14px">${buyerAssistantFields.map(settingInput).join("")}</div>
          </div>
          <div class="grid" style="margin-top:14px">
            <label>Upload Logo <input class="field" data-upload-target="logo_url" type="file" accept="image/*"></label>
            <label>Upload Favicon <input class="field" data-upload-target="favicon_url" type="file" accept="image/*"></label>
            <label>Upload Mobile App Logo <input class="field" data-upload-target="mobile_app_logo_url" type="file" accept="image/*"></label>
            <label>Upload Splash Screen <input class="field" data-upload-target="mobile_splash_screen_url" type="file" accept="image/*"></label>
            <label>Upload Notification Icon <input class="field" data-upload-target="mobile_notification_icon_url" type="file" accept="image/png"></label>
          </div>
          <div class="panel" style="margin-top:14px">
            <h2>Homepage Tutorial Videos</h2>
            <p class="muted">Use YouTube links or 11-character YouTube video IDs. Leave a video ID and URL empty to show the coming-soon placeholder.</p>
            <p class="muted">If a valid video still shows blocked playback, enable embedding in YouTube Studio or use another video.</p>
            <div class="grid" style="margin-top:14px">
              ${["tutorial_videos_heading", "tutorial_videos_description"].map(settingInput).join("")}
            </div>
            ${tutorialVideoGroups.map(([key, label]) => `
              <div class="panel" style="margin-top:14px">
                <h3>${label}</h3>
                <div class="grid">
                  ${[
                    `tutorial_${key}_title`,
                    `tutorial_${key}_description`,
                    `tutorial_${key}_youtube_url`,
                    `tutorial_${key}_youtube_id`,
                    `tutorial_${key}_visible`,
                    `tutorial_${key}_order`
                  ].map(settingInput).join("")}
                </div>
              </div>`).join("")}
          </div>
          <div class="actions" style="margin-top:14px">
            <button class="btn secondary" data-clear-setting="logo_url" type="button">Delete Logo</button>
            <button class="btn secondary" data-clear-setting="favicon_url" type="button">Delete Favicon</button>
            <button class="btn secondary" data-clear-setting="mobile_app_logo_url" type="button">Delete Mobile App Logo</button>
            <button class="btn secondary" data-clear-setting="mobile_splash_screen_url" type="button">Delete Splash Screen</button>
            <button class="btn secondary" data-clear-setting="mobile_notification_icon_url" type="button">Delete Notification Icon</button>
          </div>
          <button class="btn" style="margin-top:14px" type="submit">Save Settings</button>
        </form>
      </div>
      <div class="panel">
        <h2>Contact Phone Numbers</h2>
        <form data-phone-form>
          <input type="hidden" name="id">
          <div class="grid">
            <label>Label <input class="field" name="label" required placeholder="Ethio Telecom"></label>
            <label>Phone Number <input class="field" name="phone_number" required placeholder="Enter phone number"></label>
            <label>Type <select class="field" name="type"><option value="ethio">Ethio Telecom</option><option value="safaricom">Safaricom</option><option value="other">Other</option></select></label>
            <label>Order <input class="field" name="display_order" type="number" value="0"></label>
          </div>
          <label style="margin-top:14px"><span><input type="checkbox" name="is_active" value="true" checked> Visible</span></label>
          <div class="actions" style="margin-top:14px"><button class="btn" type="submit">Save Phone</button><button class="btn secondary" data-phone-clear type="button">Clear</button></div>
        </form>
        <div class="table-wrap" style="margin-top:14px">
          <table><thead><tr><th>Label</th><th>Number</th><th>Type</th><th>Visible</th><th></th></tr></thead><tbody data-phone-rows></tbody></table>
        </div>
      </div>`;
    [...fields, ...homepageFields, ...buyerAssistantFields, ...tutorialVideoFields].forEach((field) => {
      const element = document.querySelector(`[name="${field}"]`);
      if (element && element.tagName !== "TEXTAREA") element.value = s[field] || "";
    });
    document.querySelectorAll("[data-upload-target]").forEach((input) => {
      input.onchange = async () => {
        try {
          const url = await uploadImage(input);
          if (url) document.querySelector(`[name="${input.dataset.uploadTarget}"]`).value = url;
        } catch (error) {
          toast(error.message, "error");
        }
      };
    });
    document.querySelectorAll("[data-clear-setting]").forEach((button) => {
      button.onclick = () => {
        const field = document.querySelector(`[name="${button.dataset.clearSetting}"]`);
        if (field) field.value = "";
        const labels = {
          logo_url: "Logo",
          favicon_url: "Favicon",
          mobile_app_logo_url: "Mobile app logo",
          mobile_splash_screen_url: "Splash screen",
          mobile_notification_icon_url: "Notification icon"
        };
        toast(`${labels[button.dataset.clearSetting] || "Asset"} cleared. Save settings to apply.`);
      };
    });
    document.querySelector("[data-settings]").onsubmit = async (event) => {
      event.preventDefault();
      const form = event.target;
      try {
        await runOnce("save-settings", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, "Saving...", async () => {
            const payload = values(form);
            const invalidVideoField = Object.entries(payload).find(([field, value]) => isTutorialYouTubeField(field) && value && !extractYouTubeVideoId(value));
            if (invalidVideoField) {
              toast(`Please enter a valid YouTube URL or video ID for ${invalidVideoField[0].replaceAll("_", " ")}.`, "error");
              return;
            }
            await request("/api/admin/settings", { method: "PUT", body: JSON.stringify(payload) });
            toast("Settings saved successfully.");
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
    renderPhoneRows(phoneNumbers);
    bindPhoneForm(phoneNumbers);
  }

  async function marketplaceSellers() {
    shell("marketplaceSellers");
    const view = document.querySelector("[data-view]");
    const admin = currentAdmin();
    view.innerHTML = `
      <div class="panel">
        <h2>Marketplace Sellers</h2>
        <div class="grid">
          <input class="field" data-search placeholder="Search name, email, business, location">
          <select class="field" data-status>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>
      <div class="panel table-wrap">
        <table>
          <thead><tr><th>Seller</th><th>Phone</th><th>Business</th><th>Status</th><th>Onboarding</th><th>Last login</th><th></th></tr></thead>
          <tbody data-sellers></tbody>
        </table>
      </div>
      <div data-seller-detail></div>`;

    async function load() {
      const tbody = document.querySelector("[data-sellers]");
      tbody.innerHTML = `<tr><td colspan="7">${inlineLoading("Loading sellers...")}</td></tr>`;
      try {
        const search = encodeURIComponent(document.querySelector("[data-search]").value);
        const status = encodeURIComponent(document.querySelector("[data-status]").value);
        const rows = await request(`/api/admin/marketplace/sellers?search=${search}&status=${status}`);
        tbody.innerHTML = rows.map((seller) => `
          <tr>
            <td><strong>${seller.full_name || "Seller"}</strong><br><span class="muted">${seller.email}</span></td>
            <td>${seller.phone_number || ""}</td>
            <td>${seller.business_name || ""}<br><span class="muted">${seller.location || ""}</span></td>
            <td><span class="status-pill">${seller.seller_status}</span></td>
            <td>${seller.onboarding_complete ? "Complete" : "Incomplete"}</td>
            <td>${seller.last_login_at ? new Date(seller.last_login_at).toLocaleString() : ""}</td>
            <td class="actions">
              <button class="btn secondary" data-view-seller="${seller.id}">View</button>
              ${seller.seller_status === "pending" ? `<button class="btn" data-status-change="${seller.id}" data-next-status="active">Approve</button><button class="btn danger" data-status-change="${seller.id}" data-next-status="rejected">Reject</button>` : ""}
              ${seller.seller_status === "active" ? `<button class="btn danger" data-status-change="${seller.id}" data-next-status="suspended">Suspend</button>` : ""}
              ${admin?.role === "super_admin" && seller.seller_status === "suspended" ? `<button class="btn" data-status-change="${seller.id}" data-next-status="active">Reactivate</button>` : ""}
              ${admin?.role === "super_admin" && seller.seller_status === "rejected" ? `<button class="btn danger" data-delete-seller="${seller.id}">Delete</button>` : ""}
            </td>
          </tr>`).join("") || `<tr><td colspan="7">No marketplace sellers found.</td></tr>`;
        bindRows();
      } catch (error) {
        tbody.innerHTML = `<tr><td colspan="7">Sellers could not be loaded.</td></tr>`;
        toast(error.message, "error");
      }
    }

    function bindRows() {
      document.querySelectorAll("[data-view-seller]").forEach((button) => {
        button.onclick = async () => {
          const detail = document.querySelector("[data-seller-detail]");
          detail.innerHTML = `<div class="panel">${inlineLoading("Loading seller...")}</div>`;
          try {
            const seller = await request(`/api/admin/marketplace/sellers/${button.dataset.viewSeller}`);
            detail.innerHTML = `
              <div class="panel">
                <h2>${seller.full_name || "Seller"}</h2>
                <p><strong>Email:</strong> ${seller.email}</p>
                <p><strong>Phone:</strong> ${seller.phone_number || ""}</p>
                <p><strong>Telegram:</strong> ${seller.telegram_number || seller.whatsapp_number || ""}</p>
                <p><strong>Business:</strong> ${seller.business_name || ""}</p>
                <p><strong>Location:</strong> ${seller.location || ""}</p>
                <p><strong>Description:</strong> ${seller.business_description || ""}</p>
                <p><strong>Status:</strong> ${seller.seller_status}</p>
                <p><strong>Admin note:</strong> ${seller.status_admin_note || ""}</p>
              </div>`;
          } catch (error) {
            detail.innerHTML = "";
            toast(error.message, "error");
          }
        };
      });
      document.querySelectorAll("[data-status-change]").forEach((button) => {
        button.onclick = async () => {
          const status = button.dataset.nextStatus;
          const note = prompt(`Admin note for ${status}:`) || "";
          if (!confirm(`Change seller status to ${status}?`)) return;
          try {
            await withButtonLoading(button, "Updating...", async () => {
              await request(`/api/admin/marketplace/sellers/${button.dataset.statusChange}/status`, {
                method: "PATCH",
                body: JSON.stringify({ seller_status: status, admin_note: note })
              });
            });
            toast("Seller status updated.");
            await load();
          } catch (error) {
            toast(error.message, "error");
          }
        };
      });
      document.querySelectorAll("[data-delete-seller]").forEach((button) => {
        button.onclick = async () => {
          if (!confirm("Delete this rejected seller? Sellers with history will be disabled and preserved for records.")) return;
          try {
            await withButtonLoading(button, "Deleting...", async () => {
              const result = await request(`/api/admin/marketplace/sellers/${button.dataset.deleteSeller}`, { method: "DELETE" });
              toast(result.action === "hard_deleted" ? "Seller deleted." : "Seller disabled and history preserved.");
              await load();
            });
          } catch (error) {
            toast(error.message, "error");
          }
        };
      });
    }

    document.querySelector("[data-search]").addEventListener("input", () => load());
    document.querySelector("[data-status]").addEventListener("change", () => load());
    await load();
  }

  async function marketplaceListings() {
    shell("marketplaceListings");
    const view = document.querySelector("[data-view]");
    const admin = currentAdmin();
    const directListingId = new URLSearchParams(location.search).get("id");
    view.innerHTML = `
      <div class="panel"><h2>Marketplace Listings</h2><div class="grid"><input class="field" data-search placeholder="Search title, seller, category"><select class="field" data-status><option value="">All statuses</option><option value="draft">Draft</option><option value="pending_review">Pending Review</option><option value="approved_for_payment">Awaiting Payment</option><option value="published">Published</option><option value="rejected">Rejected</option></select></div></div>
      <div class="panel table-wrap"><table><thead><tr><th>Image</th><th>Listing</th><th>Seller</th><th>Status</th><th>Price</th><th>Date</th><th></th></tr></thead><tbody data-listings></tbody></table></div>
      <div data-detail></div>
      <div class="panel"><h2>Category Requests</h2><div data-category-requests>${inlineLoading("Loading requests...")}</div></div>`;
    async function loadListings() {
      const tbody = document.querySelector("[data-listings]");
      tbody.innerHTML = `<tr><td colspan="7">${inlineLoading("Loading listings...")}</td></tr>`;
      const search = encodeURIComponent(document.querySelector("[data-search]").value);
      const status = encodeURIComponent(document.querySelector("[data-status]").value);
      const rows = await request(`/api/admin/marketplace/listings?search=${search}&status=${status}`);
      tbody.innerHTML = rows.map((row) => `<tr><td>${marketplaceListingThumb(row)}</td><td><strong>${esc(row.title)}</strong><br><span class="muted">${esc(row.category_name || "")}</span></td><td>${esc(row.seller_name)}<br><span class="muted">${esc(row.seller_email || "")}</span></td><td><span class="status-pill ${listingStatusClass(row)}">${esc(listingStatusLabel(row))}</span></td><td>${Number(row.price_etb).toLocaleString()} ETB</td><td>${postedDateHtml(row, "published_at")}</td><td><button class="btn secondary" data-view-listing="${esc(row.id)}">View</button></td></tr>`).join("") || `<tr><td colspan="7">No listings found.</td></tr>`;
      document.querySelectorAll("[data-view-listing]").forEach((button) => button.onclick = () => viewListing(button.dataset.viewListing));
    }
    async function viewListing(id) {
      const detail = document.querySelector("[data-detail]");
      detail.innerHTML = `<div class="panel">${inlineLoading("Loading listing...")}</div>`;
      const [listing, categories] = await Promise.all([
        request(`/api/admin/marketplace/listings/${id}`),
        admin?.role === "super_admin" ? request("/api/admin/categories") : Promise.resolve([])
      ]);
      const marketplaceCategories = categories.filter((category) => category.is_active && category.allow_seller_listings);
      const lifecycleOptions = [
        ["draft", "Draft"],
        ["pending_review", "Pending Review"],
        ["approved_for_payment", "Awaiting Payment"],
        ["published", "Published"],
        ["paused", "Paused"],
        ["sold", "Sold"],
        ["rejected", "Rejected"],
        ["expired", "Expired"]
      ];
      detail.innerHTML = `<div class="panel"><h2>${listing.title}</h2><p><strong>Seller:</strong> ${listing.seller_name} (${listing.seller_email})</p><p><strong>Status:</strong> <span class="status-pill ${listingStatusClass(listing)}">${listingStatusLabel(listing)}</span></p><p><strong>Payment:</strong> ${listing.payment_status === "pending" ? "Payment Processing" : listing.payment_status || "unpaid"}</p><p><strong>Category:</strong> ${listing.category_name}</p><p><strong>Posted:</strong> ${postedDateHtml(listing, "published_at")}</p><p><strong>Condition:</strong> ${listing.condition}</p><p><strong>Price:</strong> ${Number(listing.price_etb).toLocaleString()} ETB</p><p><strong>Stock:</strong> ${listing.stock_quantity}</p><p><strong>Location:</strong> ${listing.location}</p><p>${listing.description}</p><div class="grid">${(listing.images || []).map((image) => marketplaceListingImageCard(image, listing, admin)).join("") || `<div class="image-placeholder">No listing images uploaded yet.</div>`}</div>${listing.status === "pending_review" ? `<div class="actions"><button class="btn" data-approve="${listing.id}">Approve for Payment</button><button class="btn danger" data-reject="${listing.id}">Reject</button></div>` : ""}${admin?.role === "super_admin" ? `<div class="actions" style="margin-top:14px"><select class="field" data-super-status aria-label="Marketplace listing lifecycle status">${lifecycleOptions.map(([value, label]) => `<option value="${value}" ${listing.status === value ? "selected" : ""}>${label}</option>`).join("")}</select><button class="btn secondary" data-super-status-save="${listing.id}">Update Status</button><button class="btn danger" data-delete-listing="${listing.id}">Delete Listing</button></div>` : ""}</div>
      ${admin?.role === "super_admin" ? `<form class="panel" data-admin-listing-edit><h3>Edit Listing</h3><div class="grid"><label>Title<input class="field" name="title" required value="${listing.title || ""}"></label><label>Category<select class="field" name="category_id" required>${marketplaceCategories.map((category) => `<option value="${category.id}" ${category.id === listing.category_id ? "selected" : ""}>${category.name}</option>`).join("")}</select></label><label>Condition<select class="field" name="condition"><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></select></label><label>Brand<input class="field" name="brand" value="${listing.brand || ""}"></label><label>Price ETB<input class="field" name="price_etb" type="number" step="0.01" required value="${listing.price_etb || ""}"></label><label>Stock<input class="field" name="stock_quantity" type="number" required value="${listing.stock_quantity ?? 0}"></label><label>Location<input class="field" name="location" required value="${listing.location || ""}"></label></div><label>Description<textarea class="field" name="description" required>${listing.description || ""}</textarea></label><button class="btn" type="submit">Save Listing</button></form>
      <div class="panel"><h3>Upload Listing Images</h3><input class="field" data-admin-listing-images type="file" accept="image/*" multiple><button class="btn secondary" data-admin-upload-listing-images type="button">Upload Images</button></div>` : ""}`;
      document.querySelector("[data-admin-listing-edit]")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        form.condition.value = form.condition.value || listing.condition || "new";
        const button = form.querySelector("button");
        await withButtonLoading(button, "Saving...", async () => {
          await request(`/api/admin/marketplace/listings/${id}`, { method: "PATCH", body: JSON.stringify(values(form)) });
        });
        toast("Listing updated.");
        await loadListings();
        await viewListing(id);
      });
      const editForm = document.querySelector("[data-admin-listing-edit]");
      if (editForm) editForm.condition.value = listing.condition || "new";
      document.querySelector("[data-admin-upload-listing-images]")?.addEventListener("click", async (event) => {
        const input = document.querySelector("[data-admin-listing-images]");
        if (!input.files?.length) return toast("Choose image files first.", "error");
        const data = new FormData();
        [...input.files].forEach((file) => data.append("images", file));
        await withButtonLoading(event.currentTarget, "Uploading...", async () => {
          const res = await fetch(`/api/admin/marketplace/listings/${id}/images`, { method: "POST", body: data, headers: token() ? { Authorization: `Bearer ${token()}` } : {} });
          if (!res.ok) throw new Error((await res.json()).message || "Upload failed.");
        });
        toast("Images uploaded.");
        await viewListing(id);
      });
      document.querySelectorAll("[data-delete-listing-image]").forEach((button) => button.onclick = async () => {
        if (!confirm("Delete this listing image?")) return;
        await withButtonLoading(button, "Deleting...", async () => {
          await request(`/api/admin/marketplace/listings/${id}/images/${button.dataset.deleteListingImage}`, { method: "DELETE" });
        });
        toast("Image deleted.");
        await viewListing(id);
      });
      document.querySelector("[data-approve]")?.addEventListener("click", async () => { await request(`/api/admin/marketplace/listings/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: "approved_for_payment" }) }); toast("Listing approved. Seller can now pay to publish."); await loadListings(); await viewListing(id); });
      document.querySelector("[data-reject]")?.addEventListener("click", async () => { const reason = prompt("Rejection reason:"); if (!reason) return; await request(`/api/admin/marketplace/listings/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: "rejected", rejection_reason: reason }) }); toast("Listing rejected."); await loadListings(); await viewListing(id); });
      document.querySelector("[data-super-status-save]")?.addEventListener("click", async (event) => {
        const status = document.querySelector("[data-super-status]").value;
        if (!status) return toast("Choose a status first.", "error");
        const rejection_reason = status === "rejected" ? prompt("Rejection reason:") || "Rejected by Super Admin" : "";
        await withButtonLoading(event.currentTarget, "Updating...", async () => {
          await request(`/api/admin/marketplace/listings/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, rejection_reason }) });
        });
        toast("Listing status updated.");
        await loadListings();
        await viewListing(id);
      });
      document.querySelector("[data-delete-listing]")?.addEventListener("click", async (event) => {
        if (!confirm("Delete this marketplace listing? It will be hidden while preserving history.")) return;
        await withButtonLoading(event.currentTarget, "Deleting...", async () => {
          await request(`/api/admin/marketplace/listings/${id}`, { method: "DELETE" });
        });
        toast("Listing deleted.");
        detail.innerHTML = "";
        await loadListings();
      });
    }
    async function loadRequests() {
      const [requests, categories] = await Promise.all([request("/api/admin/marketplace/category-requests"), request("/api/admin/categories")]);
      document.querySelector("[data-category-requests]").innerHTML = requests.map((row) => `<div class="panel"><strong>${row.requested_name}</strong> <span class="status-pill">${row.status}</span><p>${row.description || ""}</p><p class="muted">${row.seller_name || ""}</p>${row.status === "pending" ? `<select class="field" data-category-for="${row.id}">${categories.map((category) => `<option value="${category.id}">${category.name}</option>`).join("")}</select><div class="actions"><button class="btn" data-approve-request="${row.id}">Approve</button><button class="btn danger" data-reject-request="${row.id}">Reject</button>${admin?.role === "super_admin" ? `<button class="btn danger" data-delete-request="${row.id}">Delete</button>` : ""}</div>` : `<p class="muted">${row.admin_note || ""}</p>${admin?.role === "super_admin" ? `<button class="btn danger" data-delete-request="${row.id}">Delete</button>` : ""}`}</div>`).join("") || "No category requests.";
      document.querySelectorAll("[data-approve-request]").forEach((button) => button.onclick = async () => { const categoryId = document.querySelector(`[data-category-for="${button.dataset.approveRequest}"]`).value; await request(`/api/admin/marketplace/category-requests/${button.dataset.approveRequest}`, { method: "PATCH", body: JSON.stringify({ status: "approved", category_id: categoryId, admin_note: "Approved" }) }); toast("Category request approved."); await loadRequests(); });
      document.querySelectorAll("[data-reject-request]").forEach((button) => button.onclick = async () => { const note = prompt("Admin note:") || ""; await request(`/api/admin/marketplace/category-requests/${button.dataset.rejectRequest}`, { method: "PATCH", body: JSON.stringify({ status: "rejected", admin_note: note }) }); toast("Category request rejected."); await loadRequests(); });
      document.querySelectorAll("[data-delete-request]").forEach((button) => button.onclick = async () => { if (!confirm("Delete this category request?")) return; await request(`/api/admin/marketplace/category-requests/${button.dataset.deleteRequest}`, { method: "DELETE" }); toast("Category request deleted."); await loadRequests(); });
    }
    document.querySelector("[data-search]").addEventListener("input", loadListings);
    document.querySelector("[data-status]").addEventListener("change", loadListings);
    await loadListings();
    if (directListingId) await viewListing(directListingId);
    await loadRequests();
  }

  async function marketplaceFeePlans() {
    shell("marketplaceFeePlans");
    const view = document.querySelector("[data-view]");
    const admin = currentAdmin();
    view.innerHTML = `<div class="panel"><h2>Listing Fee</h2><p class="muted">Set the one-time amount sellers pay before a listing can be submitted for review.</p>${admin?.role === "super_admin" ? `<form data-plan><input type="hidden" name="id"><input type="hidden" name="duration_days" value="30"><input type="hidden" name="listing_limit" value="1"><div class="grid"><label>Name<input class="field" name="name" placeholder="Listing publishing fee" required></label><label>Price ETB<input class="field" name="price_etb" type="number" step="0.01" min="1" placeholder="Price ETB" required></label><label><span><input type="checkbox" name="is_featured_plan"> Featured</span></label><label><span><input type="checkbox" name="is_active" checked> Active</span></label><label>Description<input class="field" name="description" placeholder="Short admin note for this fee"></label></div><div class="actions"><button class="btn" data-save-plan>Save Fee</button></div></form>` : `<p class="muted">Only Super Admin can change the listing fee.</p>`}</div><div data-plans></div>`;
    const form = document.querySelector("[data-plan]");
    const resetPlanForm = () => {
      if (!form) return;
      form.elements.id.value = "";
      form.elements.name.value = "Listing publishing fee";
      form.elements.price_etb.value = "";
      form.elements.description.value = "";
      form.elements.duration_days.value = "30";
      form.elements.listing_limit.value = "1";
      form.elements.is_active.checked = true;
      form.elements.is_featured_plan.checked = false;
      form.querySelector("[data-save-plan]").textContent = "Save Fee";
    };
    const editPlan = (plan) => {
      if (!form) return;
      if (!plan) return;
      form.elements.id.value = plan.id;
      form.elements.name.value = plan.name || "";
      form.elements.price_etb.value = plan.price_etb || "";
      form.elements.duration_days.value = plan.duration_days || 30;
      form.elements.listing_limit.value = 1;
      form.elements.description.value = plan.description || "";
      form.elements.is_featured_plan.checked = Boolean(plan.is_featured_plan);
      form.elements.is_active.checked = Boolean(plan.is_active);
      form.querySelector("[data-save-plan]").textContent = "Update Fee";
    };
    async function load() {
      const rows = await request("/api/admin/marketplace/fee-plans");
      const current = rows.find((plan) => plan.is_active) || rows[0];
      if (current) editPlan(current);
      else resetPlanForm();
      document.querySelector("[data-plans]").innerHTML = current
        ? `<div class="panel"><h3>Current seller charge</h3><p><strong>${Number(current.price_etb || 0).toLocaleString()} ETB</strong> per listing</p><p class="muted">${esc(current.name || "Listing publishing fee")}${current.description ? ` | ${esc(current.description)}` : ""}</p><p><span class="status-pill">${current.is_active ? "Active" : "Inactive"}</span>${current.is_featured_plan ? ` <span class="status-pill">Featured</span>` : ""}</p></div>`
        : `<div class="panel"><h3>No listing fee set</h3><p class="muted">Save an amount to enable seller listing payments.</p></div>`;
    }
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const body = values(event.currentTarget);
      const id = body.id;
      delete body.id;
      body.duration_days = body.duration_days || "30";
      body.listing_limit = "1";
      body.is_featured_plan = event.currentTarget.elements.is_featured_plan.checked;
      body.is_active = event.currentTarget.elements.is_active.checked;
      const button = event.currentTarget.querySelector("[data-save-plan]");
      try {
        await withButtonLoading(button, id ? "Updating..." : "Saving...", async () => {
          await request(id ? `/api/admin/marketplace/fee-plans/${id}` : "/api/admin/marketplace/fee-plans", { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
          toast(id ? "Listing fee updated." : "Listing fee saved.");
          await load();
        });
      } catch (error) {
        toast(error.message, "error");
      }
    });
    await load();
  }

  async function marketplacePayments() {
    shell("marketplacePayments");
    const view = document.querySelector("[data-view]");
    view.innerHTML = `<div class="panel"><h2>Marketplace Payments</h2><div class="grid"><input class="field" data-search placeholder="Search reference, seller, listing"><select class="field" data-status><option value="">All</option><option value="pending">Pending</option><option value="successful">Successful</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></div></div><div data-payments></div>`;
    async function load() {
      const search = encodeURIComponent(document.querySelector("[data-search]").value);
      const status = encodeURIComponent(document.querySelector("[data-status]").value);
      const rows = await request(`/api/admin/marketplace/payments?search=${search}&status=${status}`);
      document.querySelector("[data-payments]").innerHTML = `<div class="panel table-wrap"><table><thead><tr><th>Reference</th><th>Seller</th><th>Listing</th><th>Listing Fee</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((row) => `<tr><td>${row.transaction_reference}</td><td>${row.seller_name}<br><span class="muted">${row.seller_email}</span></td><td>${row.listing_title}</td><td>${row.fee_plan_name}</td><td>${Number(row.amount_etb).toLocaleString()} ETB</td><td><span class="status-pill">${row.payment_status}</span></td><td>${row.payment_status === "pending" ? `<button class="btn secondary" data-verify-payment="${row.id}">Verify</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="7">No payments found.</td></tr>`}</tbody></table></div>`;
      document.querySelectorAll("[data-verify-payment]").forEach((button) => button.onclick = async () => { await request(`/api/admin/marketplace/payments/${button.dataset.verifyPayment}/verify`, { method: "POST", body: "{}" }); toast("Verification complete."); await load(); });
    }
    document.querySelector("[data-search]").addEventListener("input", load);
    document.querySelector("[data-status]").addEventListener("change", load);
    await load();
  }

  async function marketplaceOrders() {
    shell("marketplaceOrders");
    const view = document.querySelector("[data-view]");
    const admin = currentAdmin();
    const directOrderId = new URLSearchParams(location.search).get("id");
    view.innerHTML = `
      <div class="panel"><h2>Marketplace Orders</h2><div class="grid"><input class="field" data-search placeholder="Search order reference, seller, buyer phone"><select class="field" data-status><option value="">All statuses</option><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="preparing">Preparing</option><option value="ready">Ready</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div></div>
      <div data-orders></div>
      <div data-detail></div>`;
    let page = 1;
    async function load() {
      const search = encodeURIComponent(document.querySelector("[data-search]").value);
      const status = encodeURIComponent(document.querySelector("[data-status]").value);
      const result = await request(`/api/admin/marketplace/orders?page=${page}&limit=12&search=${search}&status=${status}`);
      const orders = Array.isArray(result) ? result : (result.items || []);
      document.querySelector("[data-orders]").innerHTML = `<div class="panel table-wrap"><table><thead><tr><th>Order Reference</th><th>Seller</th><th>Buyer</th><th>Status</th><th>Total</th><th></th></tr></thead><tbody>${orders.map((order) => {
        const reference = order.public_reference || order.cart_code;
        return `
        <tr>
          <td><strong>${esc(reference)}</strong>${order.parent_public_reference ? `<br><span class="muted">Main: ${esc(order.parent_public_reference)}</span>` : ""}<br><span class="muted">${new Date(order.created_at).toLocaleString()}</span></td>
          <td>${order.seller_name || ""}<br><span class="muted">${order.seller_email || order.seller_phone_snapshot || ""}</span></td>
          <td>${order.buyer_name || "Customer"}<br><span class="muted">${order.buyer_phone || ""}</span></td>
          <td><span class="status-pill">${order.status}</span></td>
          <td>${Number(order.total_etb || 0).toLocaleString()} ETB</td>
          <td class="actions"><button class="btn secondary" data-view-order="${order.id}">View</button>${admin?.role === "super_admin" ? `<button class="btn danger" data-delete-order="${order.id}">Delete</button>` : ""}</td>
        </tr>`;
      }).join("") || `<tr><td colspan="6">No marketplace orders found.</td></tr>`}</tbody></table></div>
        <div class="panel"><button class="btn secondary" data-prev ${page <= 1 ? "disabled" : ""}>Previous</button> Page ${result.page || page} of ${result.totalPages || 1} <button class="btn secondary" data-next ${page >= (result.totalPages || 1) ? "disabled" : ""}>Next</button></div>`;
      document.querySelector("[data-prev]")?.addEventListener("click", () => { page -= 1; load(); });
      document.querySelector("[data-next]")?.addEventListener("click", () => { page += 1; load(); });
      document.querySelectorAll("[data-view-order]").forEach((button) => button.onclick = () => viewOrder(button.dataset.viewOrder));
      document.querySelectorAll("[data-delete-order]").forEach((button) => button.onclick = async () => {
        if (!confirm("Delete this submitted marketplace cart?")) return;
        try {
          await runOnce(`delete-marketplace-order-${button.dataset.deleteOrder}`, async () => {
            await withButtonLoading(button, "Deleting...", async () => {
              await request(`/api/admin/marketplace/orders/${button.dataset.deleteOrder}`, { method: "DELETE" });
              toast("Marketplace order deleted.");
              document.querySelector("[data-detail]").innerHTML = "";
              await load();
            });
          });
        } catch (error) {
          toast(error.message, "error");
        }
      });
    }
    async function viewOrder(id) {
      const detail = document.querySelector("[data-detail]");
      detail.innerHTML = `<div class="panel">${inlineLoading("Loading order...")}</div>`;
      const order = await request(`/api/admin/marketplace/orders/${id}`);
      detail.innerHTML = `<div class="panel"><h2>${esc(order.public_reference || order.cart_code)}</h2>${order.parent_public_reference ? `<p><strong>Main order reference:</strong> ${esc(order.parent_public_reference)}</p>` : ""}<p><strong>Seller:</strong> ${esc(order.seller_name || order.sold_by_snapshot || "")} ${order.seller_phone_snapshot ? `| ${esc(order.seller_phone_snapshot)}` : ""}</p><p><strong>Buyer:</strong> ${esc(order.buyer_name || "Customer")} ${order.buyer_phone ? `| ${esc(order.buyer_phone)}` : ""}</p><p><strong>Status:</strong> <span class="status-pill">${esc(order.status)}</span></p><p><strong>Total:</strong> ${Number(order.total_etb || 0).toLocaleString()} ETB</p>${order.buyer_note ? `<p><strong>Note:</strong> ${esc(order.buyer_note)}</p>` : ""}</div>
      <div class="panel order-items-panel"><h3>Items</h3>${(order.items || []).map(orderItemCard).join("") || `<p class="muted">No items found.</p>`}</div>
      <div class="panel"><h3>Status History</h3>${(order.history || []).map((row) => `<p><strong>${esc(row.from_status || "new")} -> ${esc(row.to_status)}</strong><br><span class="muted">${new Date(row.created_at).toLocaleString()} ${esc(row.note || "")}</span></p>`).join("") || `<p class="muted">No history yet.</p>`}</div>`;
    }
    document.querySelector("[data-search]").addEventListener("input", () => { page = 1; load(); });
    document.querySelector("[data-status]").addEventListener("change", () => { page = 1; load(); });
    await load();
    if (directOrderId) await viewOrder(directOrderId);
  }

  async function notifications() {
    shell("notifications");
    const view = document.querySelector("[data-view]");
    const admin = currentAdmin();
    view.innerHTML = `
      <div class="panel">
        <h2>Notifications</h2>
        <div class="grid">
          <input class="field" data-search placeholder="Search notifications">
          <select class="field" data-status><option value="all">All</option><option value="unread">Unread</option><option value="read">Read</option></select>
          <select class="field" data-category><option value="">All categories</option><option value="high">High priority</option><option value="urgent">Urgent</option><option value="moderation_required">Moderation</option><option value="new_order">Orders</option><option value="system_announcement">Announcements</option></select>
        </div>
        <div class="actions" style="margin-top:14px"><button class="btn secondary" data-read-all type="button">Mark all as read</button><button class="btn danger" data-delete-read type="button">Delete read</button></div>
      </div>
      <div data-notification-results></div>
      <div class="panel">
        <h2>Send Announcement</h2>
        <form data-announcement-form>
          <div class="grid">
            <label>Recipient<select class="field" name="recipient_type"><option value="all_admins">All admins</option><option value="all_sellers">All sellers</option><option value="seller">Specific seller ID</option></select></label>
            <label>Specific recipient ID<input class="field" name="recipient_id" placeholder="Optional seller/admin ID"></label>
            <label>Priority<select class="field" name="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option>${admin?.role === "super_admin" ? `<option value="urgent">Urgent</option>` : ""}</select></label>
            <label>Optional link<input class="field" name="link_url" placeholder="/sell/dashboard.html"></label>
          </div>
          <label>Title<input class="field" name="title" required maxlength="160"></label>
          <label>Message<textarea class="field" name="message" required></textarea></label>
          <button class="btn" type="submit">Send Announcement</button>
        </form>
      </div>`;
    let page = 1;
    const config = { baseUrl: "/api/admin/notifications", centerUrl: "/admin/notifications.html", token: token() };
    async function load() {
      const target = document.querySelector("[data-notification-results]");
      target.innerHTML = `<div class="panel">${inlineLoading("Loading notifications...")}</div>`;
      const params = new URLSearchParams({
        page,
        limit: 12,
        search: document.querySelector("[data-search]").value,
        status: document.querySelector("[data-status]").value,
        category: document.querySelector("[data-category]").value
      });
      try {
        const result = await notificationRequest(config, `?${params}`);
        target.innerHTML = `
          <div class="notification-center-list">${result.items.map((item) => `
            <article class="notification-card ${item.is_read ? "" : "unread"}">
              <div><strong>${esc(item.title)}</strong><p>${esc(item.message || "")}</p><span class="muted">${relativeTime(item.created_at)} | ${esc(item.priority)}</span></div>
              <div class="actions">${item.link_url ? `<a class="btn secondary" href="${esc(item.link_url)}">Open</a>` : ""}<button class="btn secondary" data-read="${esc(item.id)}" type="button">Read</button><button class="btn danger" data-delete="${esc(item.id)}" type="button">Delete</button></div>
            </article>`).join("") || `<div class="panel">No notifications found.</div>`}</div>
          <div class="panel"><button class="btn secondary" data-prev ${page <= 1 ? "disabled" : ""}>Previous</button> Page ${result.page} of ${result.totalPages || 1} <button class="btn secondary" data-next ${page >= result.totalPages ? "disabled" : ""}>Next</button></div>`;
        target.querySelector("[data-prev]")?.addEventListener("click", () => { page -= 1; load(); });
        target.querySelector("[data-next]")?.addEventListener("click", () => { page += 1; load(); });
        target.querySelectorAll("[data-read]").forEach((button) => button.addEventListener("click", async () => { await notificationRequest(config, `/${button.dataset.read}/read`, { method: "PATCH" }); toast("Notification marked as read."); await load(); }));
        target.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", async () => { if (!confirm("Delete this notification?")) return; await notificationRequest(config, `/${button.dataset.delete}`, { method: "DELETE" }); toast("Notification deleted."); await load(); }));
      } catch (error) {
        target.innerHTML = `<div class="panel">${esc(error.message)}</div>`;
      }
    }
    document.querySelector("[data-search]").addEventListener("input", () => { page = 1; load(); });
    document.querySelector("[data-status]").addEventListener("change", () => { page = 1; load(); });
    document.querySelector("[data-category]").addEventListener("change", () => { page = 1; load(); });
    document.querySelector("[data-read-all]").addEventListener("click", async () => { await notificationRequest(config, "/read-all", { method: "PATCH" }); toast("Notifications marked as read."); await load(); });
    document.querySelector("[data-delete-read]").addEventListener("click", async () => { if (!confirm("Delete all read notifications?")) return; await notificationRequest(config, "/read", { method: "DELETE" }); toast("Read notifications deleted."); await load(); });
    document.querySelector("[data-announcement-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!confirm("Send this announcement?")) return;
      const form = event.currentTarget;
      await withButtonLoading(form.querySelector("button"), "Sending...", async () => {
        await notificationRequest(config, "/announcement", { method: "POST", body: JSON.stringify(values(form)) });
      });
      toast("Announcement sent.");
      form.reset();
      await load();
    });
    await load();
  }

  function renderPhoneRows(rows) {
    const body = document.querySelector("[data-phone-rows]");
    if (!body) return;
    body.innerHTML = rows.map((row) => `
      <tr>
        <td>${row.label}</td>
        <td>${row.phone_number}</td>
        <td>${row.type}</td>
        <td>${row.is_active ? "Yes" : "No"}</td>
        <td class="actions"><button class="btn secondary" data-phone-edit="${row.id}">Edit</button><button class="btn danger" data-phone-delete="${row.id}">Delete</button></td>
      </tr>`).join("") || `<tr><td colspan="5">No phone numbers configured.</td></tr>`;
  }

  function bindPhoneForm(rows) {
    const form = document.querySelector("[data-phone-form]");
    if (!form) return;
    document.querySelector("[data-phone-clear]").onclick = () => {
      form.reset();
      form.elements.id.value = "";
      form.elements.is_active.checked = true;
    };
    document.querySelectorAll("[data-phone-edit]").forEach((button) => {
      button.onclick = () => {
        const row = rows.find((item) => item.id === button.dataset.phoneEdit);
        if (!row) return;
        ["id", "label", "phone_number", "type", "display_order"].forEach((key) => { form.elements[key].value = row[key] ?? ""; });
        form.elements.is_active.checked = row.is_active;
      };
    });
    document.querySelectorAll("[data-phone-delete]").forEach((button) => {
      button.onclick = async () => {
        if (!confirm("Delete this phone number?")) return;
        try {
          await runOnce(`delete-phone-${button.dataset.phoneDelete}`, async () => {
            await withButtonLoading(button, "Deleting...", async () => {
              await request(`/api/admin/phone-numbers/${button.dataset.phoneDelete}`, { method: "DELETE" });
              toast("Phone number deleted successfully.");
              setTimeout(() => location.reload(), 450);
            });
          });
        } catch (error) {
          toast(error.message, "error");
        }
      };
    });
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await runOnce("save-phone", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, form.elements.id.value ? "Updating..." : "Saving...", async () => {
            const body = values(form);
            body.is_active = form.elements.is_active.checked;
            await request(`/api/admin/phone-numbers${body.id ? `/${body.id}` : ""}`, {
              method: body.id ? "PUT" : "POST",
              body: JSON.stringify(body)
            });
            toast(`Phone number ${body.id ? "updated" : "created"} successfully.`);
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
  }

  async function admins() {
    shell("admins");
    const view = document.querySelector("[data-view]");
    const rows = await request("/api/admin/admins");
    view.innerHTML = `
      <div class="panel">
        <h2>Administrator</h2>
        <form data-admin-form>
          <input type="hidden" name="id">
          <div class="grid">
            <label>Full name <input class="field" name="fullname" required></label>
            <label>Username <input class="field" name="username" required></label>
            <label>Email <input class="field" name="email" type="email" required></label>
            <label>Role <select class="field" name="role"><option value="admin">Admin</option><option value="super_admin">Super Admin</option></select></label>
            <label>Password <input class="field" name="password" type="password" placeholder="Required for new admins"></label>
          </div>
          <div class="actions" style="margin-top:14px"><button class="btn" type="submit">Save Admin</button><button class="btn secondary" data-clear type="button">Clear</button></div>
        </form>
      </div>
      <div class="panel table-wrap"><table><thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody data-admins></tbody></table></div>`;
    document.querySelector("[data-admins]").innerHTML = rows.map((row) => `<tr><td>${row.fullname}</td><td>${row.username}</td><td>${row.email}</td><td>${row.role}</td><td class="actions"><button class="btn secondary" data-edit="${row.id}">Edit</button><button class="btn danger" data-delete="${row.id}">Delete</button></td></tr>`).join("");
    const form = document.querySelector("[data-admin-form]");
    document.querySelector("[data-clear]").onclick = () => form.reset();
    document.querySelectorAll("[data-edit]").forEach((button) => button.onclick = () => {
      const row = rows.find((item) => item.id === button.dataset.edit);
      ["id", "fullname", "username", "email", "role"].forEach((key) => { form.elements[key].value = row[key]; });
    });
    document.querySelectorAll("[data-delete]").forEach((button) => button.onclick = async () => {
      if (!confirm("Delete this admin?")) return;
      try {
        await runOnce(`delete-admin-${button.dataset.delete}`, async () => {
          await withButtonLoading(button, "Deleting...", async () => {
            await request(`/api/admin/admins/${button.dataset.delete}`, { method: "DELETE" });
            toast("Admin deleted successfully.");
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    });
    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await runOnce("save-admin", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, form.elements.id.value ? "Updating..." : "Saving...", async () => {
            const body = values(form);
            await request(`/api/admin/admins${body.id ? `/${body.id}` : ""}`, { method: body.id ? "PUT" : "POST", body: JSON.stringify(body) });
            toast(`Admin ${body.id ? "updated" : "created"} successfully.`);
            setTimeout(() => location.reload(), 450);
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
  }

  return { login, dashboard, products, categories, carts, marketplaceSellers, marketplaceListings, marketplaceFeePlans, marketplacePayments, marketplaceOrders, notifications, settings, admins, withPageLoading };
})();
