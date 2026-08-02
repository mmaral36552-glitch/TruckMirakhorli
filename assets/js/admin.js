(function () {
  "use strict";
  const config = window.CHI_SITE_CONFIG || {};
  const apiBase = String(config.API_BASE_URL || "").replace(/\/$/, "");
  const loginView = document.querySelector("[data-login-view]");
  const dashboard = document.querySelector("[data-dashboard]");
  const loginMessage = document.querySelector("[data-admin-message]");
  const dashboardMessage = document.querySelector("[data-dashboard-message]");
  let token = sessionStorage.getItem("chi_admin_token") || "";
  let data = { items: [], reviews: [], orders: [] };

  const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);

  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${apiBase}${path}`, { ...options, headers });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "REQUEST_FAILED");
    return payload;
  }

  async function uploadFile(bookId, field, file) {
    if (file.size > 50 * 1024 * 1024) throw new Error("FILE_TOO_LARGE");
    const response = await fetch(`${apiBase}/api/admin/uploads?bookId=${encodeURIComponent(bookId)}&field=${encodeURIComponent(field)}&filename=${encodeURIComponent(file.name)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": file.type || "application/octet-stream" },
      body: file
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "UPLOAD_FAILED");
    return payload;
  }

  function message(text, error = false, target = dashboardMessage) {
    if (!target) return;
    target.textContent = text;
    target.classList.toggle("error", error);
  }

  function showDashboard() {
    loginView.hidden = true;
    dashboard.hidden = false;
    loadDashboard();
  }

  async function loadDashboard() {
    try {
      data = await api("/api/admin/dashboard");
      renderLists();
      fillSettings();
      message("محتوا به‌روز است.");
    } catch (error) {
      if (String(error.message).includes("UNAUTHORIZED")) logout();
      else message("دریافت اطلاعات انجام نشد.", true);
    }
  }

  function renderLists() {
    ["book", "post", "section"].forEach((kind) => {
      const host = document.querySelector(`[data-list="${kind}"]`);
      if (!host) return;
      const items = data.items.filter((item) => item.kind === kind);
      host.innerHTML = items.length ? items.map((item) => {
        const title = item.data.title || item.data.eyebrow || "بدون عنوان";
        const extra = kind === "book" && item.data.translationStatus ? item.data.translationStatus : item.status === "published" ? "منتشرشده" : "پیش‌نویس";
        return `<article class="admin-list-item"><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(extra)}</small></div><div><a class="text-button" href="book.html?id=${encodeURIComponent(item.id)}" target="_blank">نمایش</a><button type="button" class="text-button" data-edit-item="${escapeHtml(item.id)}">ویرایش</button><button type="button" class="danger-button" data-delete-item="${escapeHtml(item.id)}">حذف</button></div></article>`;
      }).join("") : `<div class="empty-state">موردی ثبت نشده است.</div>`;
    });

    const reviews = document.querySelector("[data-reviews-list]");
    if (reviews) reviews.innerHTML = data.reviews.length ? data.reviews.map((review) => `<article class="admin-list-item review-item"><div><strong>${escapeHtml(review.name)}</strong><small>${escapeHtml(review.email)}</small><p>${escapeHtml(review.message)}</p><span class="badge">${review.status === "approved" ? "تأییدشده" : "در انتظار بررسی"}</span></div><div>${review.status !== "approved" ? `<button class="text-button" type="button" data-approve-review="${escapeHtml(review.id)}">تأیید</button>` : ""}<button class="danger-button" type="button" data-delete-review="${escapeHtml(review.id)}">حذف</button></div></article>`).join("") : `<div class="empty-state">هنوز نظری ثبت نشده است.</div>`;

    const orders = document.querySelector("[data-orders-list]");
    if (orders) orders.innerHTML = data.orders.length ? data.orders.map((order) => `<article class="admin-list-item order-item"><div><strong>${escapeHtml(order.book_title || order.book_id)}</strong><small>${escapeHtml(order.email)} • ${Number(order.amount || 0).toLocaleString("fa-IR")} تومان</small><p>${escapeHtml(order.created_at || "")}${order.ref_id ? ` • پیگیری: ${escapeHtml(order.ref_id)}` : ""}</p></div><span class="order-status ${escapeHtml(order.status)}">${order.status === "paid" ? "پرداخت‌شده" : order.status === "failed" ? "ناموفق" : "در انتظار"}</span></article>`).join("") : `<div class="empty-state">هنوز سفارشی ثبت نشده است.</div>`;
  }

  function updateFileStates(form, itemData = {}) {
    form.querySelectorAll("[data-file-state]").forEach((node) => {
      const key = node.dataset.fileState;
      node.textContent = itemData[key] ? "فایل فعلی ثبت شده است" : "فایلی ثبت نشده";
    });
  }

  function fillForm(item) {
    const form = document.querySelector(`[data-item-form="${item.kind}"]`);
    if (!form) return;
    form.reset();
    form.elements.id.value = item.id;
    Object.entries(item.data || {}).forEach(([key, value]) => { if (form.elements[key] && form.elements[key].type !== "file") form.elements[key].value = value ?? ""; });
    if (form.elements.publishStatus) form.elements.publishStatus.value = item.status;
    if (item.kind === "book") updateFileStates(form, item.data);
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function fillSettings() {
    const item = data.items.find((entry) => entry.kind === "settings");
    const form = document.querySelector('[data-item-form="settings"]');
    if (!item || !form) return;
    form.elements.id.value = item.id;
    Object.entries(item.data || {}).forEach(([key, value]) => { if (form.elements[key]) form.elements[key].value = value ?? ""; });
  }

  function formPayload(form) {
    const raw = {};
    for (const element of form.elements) {
      if (!element.name || element.type === "file" || element.type === "submit" || element.type === "reset") continue;
      raw[element.name] = element.value;
    }
    const id = raw.id;
    const status = raw.publishStatus || "published";
    delete raw.id;
    delete raw.publishStatus;
    return { id, kind: form.dataset.itemForm, status, data: raw };
  }

  document.querySelectorAll("[data-upload]").forEach((input) => input.addEventListener("change", () => {
    const stateNode = input.closest("form").querySelector(`[data-file-state="${input.dataset.upload}"]`);
    if (stateNode) stateNode.textContent = input.files[0] ? `${input.files[0].name} انتخاب شد` : "فایلی انتخاب نشده";
  }));

  document.querySelector("#admin-login")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!apiBase) return message("ابتدا نشانی سرویس مدیریت را در site-config.js وارد کنید.", true, loginMessage);
    try {
      const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      token = result.token;
      sessionStorage.setItem("chi_admin_token", token);
      event.currentTarget.reset();
      showDashboard();
    } catch (_) { message("نام کاربری یا رمز عبور درست نیست.", true, loginMessage); }
  });

  document.querySelectorAll("[data-item-form]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = formPayload(form);
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true;
    message("در حال ذخیره…");
    try {
      const saved = await api(payload.id ? `/api/admin/items/${encodeURIComponent(payload.id)}` : "/api/admin/items", { method: payload.id ? "PUT" : "POST", body: JSON.stringify(payload) });
      const itemId = saved.id || payload.id;
      const uploads = [...form.querySelectorAll("[data-upload]")].filter((input) => input.files?.length);
      for (let index = 0; index < uploads.length; index += 1) {
        const input = uploads[index];
        message(`در حال بارگذاری فایل ${index + 1} از ${uploads.length}…`);
        await uploadFile(itemId, input.dataset.upload, input.files[0]);
      }
      form.reset();
      if (form.elements.id && form.dataset.itemForm !== "settings") form.elements.id.value = "";
      updateFileStates(form);
      await loadDashboard();
      message("تغییرات و فایل‌ها ذخیره شدند.");
    } catch (error) {
      message(error.message === "FILE_TOO_LARGE" ? "حجم هر فایل باید کمتر از ۵۰ مگابایت باشد." : "ذخیره یا بارگذاری فایل انجام نشد.", true);
    } finally { submit.disabled = false; }
  }));

  document.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      document.querySelectorAll("[data-tab]").forEach((node) => node.classList.toggle("active", node === tab));
      document.querySelectorAll("[data-panel]").forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === tab.dataset.tab));
    }
    const edit = event.target.closest("[data-edit-item]");
    if (edit) { const item = data.items.find((entry) => entry.id === edit.dataset.editItem); if (item) fillForm(item); }
    const remove = event.target.closest("[data-delete-item]");
    if (remove && confirm("این محتوا و دسترسی‌های مربوط به آن حذف شود؟")) { await api(`/api/admin/items/${encodeURIComponent(remove.dataset.deleteItem)}`, { method: "DELETE" }); await loadDashboard(); }
    const approve = event.target.closest("[data-approve-review]");
    if (approve) { await api(`/api/admin/reviews/${encodeURIComponent(approve.dataset.approveReview)}`, { method: "PUT", body: JSON.stringify({ status: "approved" }) }); await loadDashboard(); }
    const deleteReview = event.target.closest("[data-delete-review]");
    if (deleteReview && confirm("این نظر حذف شود؟")) { await api(`/api/admin/reviews/${encodeURIComponent(deleteReview.dataset.deleteReview)}`, { method: "DELETE" }); await loadDashboard(); }
  });

  function logout() {
    token = "";
    sessionStorage.removeItem("chi_admin_token");
    dashboard.hidden = true;
    loginView.hidden = false;
  }
  document.querySelector("[data-logout]")?.addEventListener("click", logout);
  if (!apiBase) message("برای فعال‌سازی پنل، مراحل فایل ADMIN-SETUP-FA.md را انجام دهید.", true, loginMessage);
  else if (token) showDashboard();
})();
