const Admin = (() => {
  const tokenKey = "china-import-admin-token";
  const adminKey = "china-import-admin";
  const token = () => localStorage.getItem(tokenKey);
  const currentAdmin = () => JSON.parse(localStorage.getItem(adminKey) || "null");
  const runningActions = new Set();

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
      location.href = "login.html";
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

  function protect() {
    if (!token()) location.href = "login.html";
    const name = document.querySelector("[data-admin-name]");
    if (name) name.textContent = currentAdmin()?.fullname || "Admin";
    document.querySelector("[data-logout]")?.addEventListener("click", () => {
      localStorage.removeItem(tokenKey);
      localStorage.removeItem(adminKey);
      location.href = "login.html";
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

  async function uploadTutorialVideo(input) {
    const file = input.files?.[0];
    if (!file) return null;
    const allowedTypes = new Set(["video/mp4", "video/quicktime", "video/webm"]);
    const allowedExtensions = /\.(mp4|mov|webm)$/i;
    const maxSize = 100 * 1024 * 1024;
    if (!allowedTypes.has(file.type) && !allowedExtensions.test(file.name || "")) {
      throw new Error("Please upload an MP4, MOV, or WebM video.");
    }
    if (file.size > maxSize) {
      throw new Error("Tutorial video must be 100 MB or smaller.");
    }
    input.disabled = true;
    const form = new FormData();
    form.append("video", file);
    try {
      const result = await request("/api/uploads/tutorial-video", { method: "POST", body: form });
      toast("Tutorial video uploaded successfully.");
      return result;
    } finally {
      input.disabled = false;
      input.value = "";
    }
  }

  function values(form) {
    const data = new FormData(form);
    return Object.fromEntries([...data.entries()].map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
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

  function shell(active) {
    document.body.innerHTML = `
      <div class="layout">
        <aside class="sidebar">
          <h1>Import Admin</h1>
          <a class="${active === "dashboard" ? "active" : ""}" href="dashboard.html">Dashboard</a>
          <a class="${active === "products" ? "active" : ""}" href="products.html">Products</a>
          <a class="${active === "categories" ? "active" : ""}" href="categories.html">Categories</a>
          <a class="${active === "carts" ? "active" : ""}" href="carts.html">Carts</a>
          <a class="${active === "settings" ? "active" : ""}" href="settings.html">Settings</a>
          <a class="${active === "admins" ? "active" : ""}" href="admins.html">Admins</a>
        </aside>
        <main class="main">
          <div class="top">
            <div><strong data-admin-name>Admin</strong><br><span class="muted">Manage the live website content</span></div>
            <button class="btn secondary" data-logout type="button">Logout</button>
          </div>
          <div data-view></div>
        </main>
      </div>`;
    protect();
  }

  async function login() {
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
            location.href = "dashboard.html";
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
    view.innerHTML = `
      <div class="panel">
        <h2>Category</h2>
        <form data-form>
          <input type="hidden" name="id">
          <div class="grid">
            <label>Name <input class="field" name="name" required></label>
            <label>Order <input class="field" name="display_order" type="number" value="0"></label>
            <label>Image URL <input class="field" name="image_url"></label>
            <label>Upload Image <input class="field" data-upload type="file" accept="image/*"></label>
          </div>
          <label style="margin-top:14px">Description <textarea class="field" name="description"></textarea></label>
          <label style="margin-top:14px"><span><input type="checkbox" name="is_featured" value="true"> Featured on homepage</span></label>
          <div class="actions" style="margin-top:14px"><button class="btn" type="submit">Save Category</button><button class="btn secondary" data-clear type="button">Clear</button></div>
        </form>
      </div>
      <div class="panel table-wrap"><table><thead><tr><th>Image</th><th>Name</th><th>Description</th><th>Featured</th><th></th></tr></thead><tbody data-rows></tbody></table></div>`;
    renderCategoryRows(rows);
    bindCategoryForm(rows);
  }

  function renderCategoryRows(rows) {
    document.querySelector("[data-rows]").innerHTML = rows.map((row) => `
      <tr>
        <td><img class="thumb" src="${row.image_url || ""}" alt=""></td>
        <td>${row.name}</td><td>${row.description}</td><td>${row.is_featured ? "Yes" : "No"}</td>
        <td class="actions"><button class="btn secondary" data-edit="${row.id}">Edit</button><button class="btn danger" data-delete="${row.id}">Delete</button></td>
      </tr>`).join("");
  }

  function bindCategoryForm(rows) {
    const form = document.querySelector("[data-form]");
    document.querySelector("[data-clear]").onclick = () => form.reset();
    document.querySelectorAll("[data-edit]").forEach((button) => button.onclick = () => {
      const row = rows.find((item) => item.id === button.dataset.edit);
      Object.entries(row).forEach(([key, value]) => {
        if (form.elements[key] && form.elements[key].type !== "checkbox") form.elements[key].value = value ?? "";
      });
      form.elements.id.value = row.id;
      form.elements.is_featured.checked = row.is_featured;
    });
    document.querySelectorAll("[data-delete]").forEach((button) => button.onclick = async () => {
      if (!confirm("Delete this category? Products will remain without a category.")) return;
      try {
        await runOnce(`delete-category-${button.dataset.delete}`, async () => {
          await withButtonLoading(button, "Deleting...", async () => {
            await request(`/api/admin/categories/${button.dataset.delete}`, { method: "DELETE" });
            toast("Category deleted successfully.");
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
            const body = values(form);
            body.is_featured = form.elements.is_featured.checked;
            if (image) body.image_url = image;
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
      <div class="panel table-wrap"><table><thead><tr><th>Image</th><th>Name</th><th>Price</th><th>Category</th><th>Visible</th><th></th></tr></thead><tbody data-products></tbody></table></div>`;
    renderProductRows(products);
    bindProductForm(products);
  }

  function renderProductRows(rows) {
    document.querySelector("[data-products]").innerHTML = rows.map((row) => `
      <tr>
        <td><img class="thumb" src="${row.images?.[0]?.url || ""}" alt=""></td>
        <td>${row.name}<br><span class="muted">${row.variants?.length || 0} variants</span></td><td>${Number(row.price).toLocaleString()} ETB</td><td>${row.category_name || ""}</td><td>${row.is_visible ? "Yes" : "No"}</td>
        <td class="actions"><button class="btn secondary" data-edit="${row.id}">Edit</button><button class="btn danger" data-delete="${row.id}">Delete</button></td>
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
    view.innerHTML = `<div class="panel"><input class="field" data-search placeholder="Search cart ID, customer, or phone"></div><div class="panel table-wrap"><table><thead><tr><th>Cart ID</th><th>Status</th><th>Total</th><th>Customer</th><th>Date</th><th></th></tr></thead><tbody data-carts></tbody></table></div><div data-detail></div>`;
    async function render() {
      const tbody = document.querySelector("[data-carts]");
      tbody.innerHTML = `<tr><td colspan="6">${inlineLoading("Loading carts...")}</td></tr>`;
      try {
        const rows = await request(`/api/carts?search=${encodeURIComponent(document.querySelector("[data-search]").value)}`);
        tbody.innerHTML = rows.map((row) => `
          <tr><td>${row.cart_code}</td><td>${row.status}</td><td>${Number(row.total).toLocaleString()} ETB</td><td>${row.customer_name || ""}<br>${row.customer_phone || ""}</td><td>${new Date(row.created_at).toLocaleString()}</td><td class="actions"><button class="btn secondary" data-view-cart="${row.cart_code}">View</button>${isSuperAdmin ? ` <button class="btn danger" data-delete-cart="${row.id}" data-cart-code="${row.cart_code}">Delete</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="6">No carts found.</td></tr>`;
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
        <h2>${cart.cart_code}</h2>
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
      "hero_title", "hero_subtitle", "hero_button_text", "hero_button_link", "hero_background_image",
      "promotional_banner", "announcement_banner", "about_title", "about_description", "about_images",
      "ethio_telecom", "safaricom", "email", "physical_address", "google_maps_link",
      "telegram_url", "whatsapp_url", "instagram_url", "tiktok_url",
      "tutorial_video_title", "tutorial_video_description", "tutorial_video_url", "tutorial_video_enabled",
      "footer_text", "copyright", "quick_links"
    ];
    const tutorialVideoUrl = s.tutorial_video_cloudinary_url || "";
    const tutorialVideoMeta = [
      s.tutorial_video_format ? `Format: ${s.tutorial_video_format}` : "",
      s.tutorial_video_duration ? `Duration: ${Math.round(Number(s.tutorial_video_duration))}s` : ""
    ].filter(Boolean).join(" | ");
    view.innerHTML = `
      <div class="panel">
        <h2>Website Settings</h2>
        <form data-settings>
          <div class="grid">${fields.map((field) => `<label>${field.replaceAll("_", " ")} <${field.includes("description") || field.includes("quick_links") || field.includes("keywords") ? "textarea" : "input"} class="field" name="${field}">${field.includes("description") || field.includes("quick_links") || field.includes("keywords") ? (s[field] || "") + `</textarea>` : ""}</label>`).join("")}</div>
          <div class="grid" style="margin-top:14px">
            <label>Upload Logo <input class="field" data-upload-target="logo_url" type="file" accept="image/*"></label>
            <label>Upload Favicon <input class="field" data-upload-target="favicon_url" type="file" accept="image/*"></label>
            <label>Upload Mobile App Logo <input class="field" data-upload-target="mobile_app_logo_url" type="file" accept="image/*"></label>
            <label>Upload Splash Screen <input class="field" data-upload-target="mobile_splash_screen_url" type="file" accept="image/*"></label>
            <label>Upload Notification Icon <input class="field" data-upload-target="mobile_notification_icon_url" type="file" accept="image/png"></label>
            <label>Upload Hero Background <input class="field" data-upload-target="hero_background_image" type="file" accept="image/*"></label>
          </div>
          <div class="panel" style="margin-top:14px">
            <h2>Tutorial Video</h2>
            <p class="muted">Upload an MP4, MOV, or WebM tutorial video. Maximum size: 100 MB.</p>
            <p class="muted">Optional: add a YouTube fallback URL in the tutorial video url field above. It will be used if no Cloudinary video is uploaded or if the uploaded video fails to load.</p>
            <div data-tutorial-preview>${tutorialVideoUrl ? `<video class="admin-video-preview" src="${tutorialVideoUrl}" controls playsinline preload="metadata"></video><p class="muted">${tutorialVideoMeta}</p>` : `<div class="notice">No tutorial video uploaded yet.</div>`}</div>
            <div class="actions" style="margin-top:14px">
              <label class="btn secondary">Upload / Replace Video <input data-tutorial-video-upload type="file" accept="video/mp4,video/quicktime,video/webm" hidden></label>
              <button class="btn secondary" data-delete-tutorial-video type="button" ${tutorialVideoUrl ? "" : "disabled"}>Delete Tutorial Video</button>
            </div>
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
    fields.forEach((field) => {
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
    const tutorialPreview = document.querySelector("[data-tutorial-preview]");
    const tutorialUpload = document.querySelector("[data-tutorial-video-upload]");
    const deleteTutorialButton = document.querySelector("[data-delete-tutorial-video]");
    tutorialUpload.onchange = async () => {
      try {
        await runOnce("upload-tutorial-video", async () => {
          const label = tutorialUpload.closest("label");
          const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
          const originalText = textNode?.textContent || "Upload / Replace Video ";
          label.classList.add("disabled");
          if (textNode) textNode.textContent = "Uploading... ";
          try {
            const result = await uploadTutorialVideo(tutorialUpload);
            if (!result) return;
            tutorialPreview.innerHTML = `<video class="admin-video-preview" src="${result.url}" controls playsinline preload="metadata"></video><p class="muted">${[result.format ? `Format: ${result.format}` : "", result.duration ? `Duration: ${Math.round(Number(result.duration))}s` : ""].filter(Boolean).join(" | ")}</p>`;
            deleteTutorialButton.disabled = false;
          } finally {
            label.classList.remove("disabled");
            if (textNode) textNode.textContent = originalText;
          }
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
    deleteTutorialButton.onclick = async () => {
      if (!confirm("Delete the uploaded tutorial video? This will also remove it from Cloudinary.")) return;
      try {
        await runOnce("delete-tutorial-video", async () => {
          await withButtonLoading(deleteTutorialButton, "Deleting...", async () => {
            await request("/api/uploads/tutorial-video", { method: "DELETE" });
            tutorialPreview.innerHTML = `<div class="notice">No tutorial video uploaded yet.</div>`;
            deleteTutorialButton.disabled = true;
            toast("Tutorial video deleted successfully.");
          });
        });
      } catch (error) {
        toast(error.message, "error");
      }
    };
    document.querySelector("[data-settings]").onsubmit = async (event) => {
      event.preventDefault();
      const form = event.target;
      try {
        await runOnce("save-settings", async () => {
          const button = form.querySelector('button[type="submit"]');
          await withButtonLoading(button, "Saving...", async () => {
            const payload = values(form);
            if (payload.tutorial_video_url && !extractYouTubeVideoId(payload.tutorial_video_url)) {
              toast("Please enter a valid YouTube watch, short, youtu.be, or embed URL for the fallback tutorial video.", "error");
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

  return { login, dashboard, products, categories, carts, settings, admins, withPageLoading };
})();
