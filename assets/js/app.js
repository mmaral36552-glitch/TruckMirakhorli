(function () {
  "use strict";

  const config = window.CHI_SITE_CONFIG || {};
  const apiBase = String(config.API_BASE_URL || "").replace(/\/$/, "");
  const state = { books: [], posts: [], sections: [], testimonials: [], settings: {} };
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[char]);

  function safeUrl(value = "") {
    if (!String(value).trim()) return "";
    try {
      const url = new URL(value, window.location.href);
      return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? url.href : "";
    } catch (_) { return ""; }
  }

  function assetUrl(key = "") {
    if (!key) return "";
    const direct = safeUrl(key);
    if (direct) return direct;
    return apiBase ? `${apiBase}/api/files/${encodeURIComponent(key)}` : "";
  }

  async function fetchJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "REQUEST_FAILED");
    return payload;
  }

  async function loadContent() {
    let local = {};
    try { local = await fetchJson("assets/data/content.json"); } catch (_) {}
    Object.assign(state, local);
    if (apiBase) {
      try {
        const remote = await fetchJson(`${apiBase}/api/content`);
        for (const key of ["books", "posts", "sections", "testimonials"]) {
          if (Array.isArray(remote[key])) state[key] = remote[key];
        }
        if (remote.settings && typeof remote.settings === "object") state.settings = remote.settings;
      } catch (_) {
        showToast("نسخهٔ محلی محتوا نمایش داده شد؛ ارتباط با مدیریت محتوا برقرار نیست.");
      }
    }
    renderAll();
  }

  function bookCard(book) {
    const price = book.price ? `<strong class="price">${Number(book.price).toLocaleString("fa-IR")} تومان</strong>` : `<span class="muted">قیمت هنوز ثبت نشده</span>`;
    const cover = assetUrl(book.coverKey || book.coverUrl);
    const coverMarkup = cover
      ? `<img class="book-cover-image" src="${escapeHtml(cover)}" alt="جلد ${escapeHtml(book.title)}" loading="lazy">`
      : `<span class="cover-symbol">氣</span><span class="cover-caption">CHI TRANSLATING</span>`;
    return `<article class="card book-card reveal" data-book-id="${escapeHtml(book.id)}">
      <a class="book-cover ${escapeHtml(book.cover || "olive")}" href="book.html?id=${encodeURIComponent(book.id)}" aria-label="مشاهدهٔ معرفی ${escapeHtml(book.title)}">${coverMarkup}</a>
      <div class="card-body">
        <span class="badge">${escapeHtml(book.category || "کتاب")}</span>
        <h3 dir="ltr"><a href="book.html?id=${encodeURIComponent(book.id)}">${escapeHtml(book.title)}</a></h3>
        <div class="card-meta">${book.author ? `<span>${escapeHtml(book.author)}</span>` : ""}<span>${escapeHtml(book.translationStatus || book.status || "")}</span></div>
        <p>${escapeHtml(book.shortDescription || book.description || "")}</p>
        <div class="card-footer">${price}<a class="text-button" href="book.html?id=${encodeURIComponent(book.id)}">معرفی و پیش‌نمایش</a></div>
      </div>
    </article>`;
  }

  function renderBooks() {
    const preview = $("[data-books-preview]");
    if (preview) preview.innerHTML = state.books.slice(0, 3).map(bookCard).join("") || emptyState("هنوز کتابی ثبت نشده است.");
    const grid = $("[data-books-grid]");
    if (!grid) return;
    const search = $("[data-book-search]");
    const category = $("[data-book-category]");
    const count = $("[data-books-count]");
    const categories = [...new Set(state.books.map((book) => book.category).filter(Boolean))];
    if (category) category.innerHTML = `<option value="">همهٔ موضوعات</option>${categories.map((item) => `<option>${escapeHtml(item)}</option>`).join("")}`;
    const paint = () => {
      const query = String(search?.value || "").trim().toLowerCase();
      const selected = category?.value || "";
      const books = state.books.filter((book) => {
        const haystack = `${book.title || ""} ${book.author || ""} ${book.category || ""}`.toLowerCase();
        return (!query || haystack.includes(query)) && (!selected || book.category === selected);
      });
      grid.innerHTML = books.map(bookCard).join("") || emptyState("عنوانی با این جست‌وجو پیدا نشد.");
      if (count) count.textContent = `${books.length.toLocaleString("fa-IR")} عنوان`;
      observeReveals();
    };
    search?.addEventListener("input", paint);
    category?.addEventListener("change", paint);
    paint();
  }

  function postCard(post) {
    const url = safeUrl(post.url || "");
    return `<article class="feature-card reveal"><span class="badge">${escapeHtml(post.category || "آموزش")}</span><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.excerpt || post.content || "")}</p>${url ? `<a class="text-button" href="${escapeHtml(url)}">ادامهٔ مطلب</a>` : ""}</article>`;
  }

  function renderPosts() {
    const preview = $("[data-posts-preview]");
    if (preview) preview.innerHTML = state.posts.slice(0, 3).map(postCard).join("") || emptyState("هنوز مطلب آموزشی منتشر نشده است.");
    const grid = $("[data-posts-grid]");
    if (grid) grid.innerHTML = state.posts.map(postCard).join("") || emptyState("هنوز مطلب آموزشی منتشر نشده است.");
  }

  function renderSections() {
    const host = $("[data-dynamic-sections]");
    if (!host) return;
    host.innerHTML = state.sections.map((section) => {
      const href = safeUrl(section.ctaUrl || "");
      return `<section class="section dynamic-section"><div class="container narrow reveal">${section.eyebrow ? `<span class="eyebrow">${escapeHtml(section.eyebrow)}</span>` : ""}<h2>${escapeHtml(section.title || "")}</h2><p>${escapeHtml(section.body || "")}</p>${href && section.ctaLabel ? `<a class="btn btn--secondary" href="${escapeHtml(href)}">${escapeHtml(section.ctaLabel)}</a>` : ""}</div></section>`;
    }).join("");
  }

  function renderTestimonials() {
    const section = $("[data-testimonials-section]");
    const host = $("[data-testimonials]");
    if (!section || !host) return;
    if (!state.testimonials.length) { section.hidden = true; return; }
    section.hidden = false;
    host.innerHTML = state.testimonials.map((item) => `<article class="quote-card reveal"><span class="quote-mark">”</span><blockquote>${escapeHtml(item.quote || item.message || "")}</blockquote><div class="quote-person"><span class="avatar">${escapeHtml((item.name || "م").slice(0, 1))}</span><strong>${escapeHtml(item.name || "مخاطب سایت")}</strong></div></article>`).join("");
  }

  function applySettings() {
    $$('[data-setting]').forEach((node) => {
      const value = state.settings[node.dataset.setting];
      if (typeof value === "string" && value.trim()) node.textContent = value;
    });
  }

  function listValues(value) {
    if (Array.isArray(value)) return value.filter(Boolean);
    return String(value || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  }

  function renderBookDetail() {
    const host = $("[data-book-detail]");
    if (!host) return;
    const id = new URLSearchParams(location.search).get("id") || "";
    const book = state.books.find((item) => item.id === id);
    if (!book) {
      host.innerHTML = `<section class="section"><div class="container narrow">${emptyState("کتاب موردنظر پیدا نشد.")}<p class="center"><a class="btn btn--primary" href="resources.html">بازگشت به کتابخانه</a></p></div></section>`;
      return;
    }
    document.title = `${book.title} | Chi Translating`;
    const cover = assetUrl(book.coverKey || book.coverUrl);
    const source = assetUrl(book.sourceFileKey || book.sourceUrl);
    const sample = assetUrl(book.sampleFileKey || book.sampleUrl);
    const toc = listValues(book.tableOfContents);
    const relatedIds = listValues(book.relatedPostIds);
    const related = state.posts.filter((post) => relatedIds.includes(post.id) || (!relatedIds.length && post.category && post.category === book.category));
    const canBuy = Boolean(apiBase && book.price && book.translationFileKey);
    const price = book.price ? `${Number(book.price).toLocaleString("fa-IR")} تومان` : "هنوز تعیین نشده";
    host.innerHTML = `<section class="book-detail-hero"><div class="container book-detail-grid">
      <div class="detail-cover ${escapeHtml(book.cover || "olive")}">${cover ? `<img src="${escapeHtml(cover)}" alt="جلد ${escapeHtml(book.title)}">` : `<span class="cover-symbol">氣</span>`}</div>
      <div class="book-detail-copy"><div class="breadcrumbs"><a href="index.html">خانه</a><span>/</span><a href="resources.html">کتاب‌ها</a><span>/</span><span>معرفی کتاب</span></div><span class="badge">${escapeHtml(book.category || "کتاب")}</span><h1 dir="ltr">${escapeHtml(book.title)}</h1><p class="book-lead">${escapeHtml(book.shortDescription || book.description || "اطلاعات معرفی این کتاب از پنل مدیریت تکمیل می‌شود.")}</p>
        <dl class="book-facts"><div><dt>نویسنده</dt><dd>${escapeHtml(book.author || "در انتظار تکمیل")}</dd></div><div><dt>مترجم</dt><dd>${escapeHtml(book.translator || "در انتظار تکمیل")}</dd></div><div><dt>تعداد صفحات ترجمه</dt><dd>${escapeHtml(book.pageCount || "در انتظار تکمیل")}</dd></div><div><dt>وضعیت ترجمه</dt><dd>${escapeHtml(book.translationStatus || book.status || "در انتظار تکمیل")}</dd></div></dl>
        <div class="translation-price"><span>قیمت ترجمهٔ کتاب</span><strong>${price}</strong></div>
        <div class="detail-actions">${source ? `<a class="btn btn--secondary" href="${escapeHtml(source)}" target="_blank" rel="noopener">دسترسی به کتاب اصلی</a>` : ""}${sample ? `<a class="btn btn--secondary" href="${escapeHtml(sample)}" target="_blank" rel="noopener">مشاهدهٔ نمونهٔ ترجمه</a>` : ""}<button class="btn btn--primary" type="button" data-buy-translation ${canBuy ? "" : "disabled"}>خرید ترجمهٔ کتاب</button></div>
        ${!canBuy ? `<p class="availability-note">پس از ثبت قیمت و فایل نهایی ترجمه در پنل مدیریت، خرید خودکار فعال می‌شود.</p>` : ""}
      </div>
    </div></section>
    <section class="section"><div class="container content-columns"><article class="prose-card"><span class="eyebrow">معرفی</span><h2>دربارهٔ این کتاب</h2><p>${escapeHtml(book.fullDescription || book.description || "معرفی کامل هنوز ثبت نشده است.")}</p></article><article class="prose-card"><span class="eyebrow">فهرست مطالب</span><h2>داخل ترجمه چه می‌خوانید؟</h2>${toc.length ? `<ol class="toc-list">${toc.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>` : `<p>فهرست مطالب هنوز ثبت نشده است.</p>`}</article></div></section>
    <section class="section section--soft"><div class="container"><div class="section-heading"><div><span class="eyebrow">مطالب مرتبط</span><h2>آموزش‌های مرتبط با این کتاب</h2></div></div><div class="feature-grid">${related.length ? related.map(postCard).join("") : emptyState("هنوز مطلب مرتبطی منتشر نشده است.")}</div></div></section>
    <dialog class="modal" id="checkout-modal"><form class="modal-content checkout-form" id="checkout-form"><span class="eyebrow">خرید ترجمهٔ کتاب</span><h2>${escapeHtml(book.title)}</h2><p>پس از پرداخت موفق، لینک دانلود فایل ترجمه به‌صورت خودکار در اختیار شما قرار می‌گیرد.</p><div class="field"><label for="buyer-email">ایمیل</label><input id="buyer-email" name="email" type="email" required></div><div class="field"><label for="buyer-mobile">شماره موبایل</label><input id="buyer-mobile" name="mobile" inputmode="tel" required></div><label class="checkbox"><input type="checkbox" required><span>اطلاعات کتاب و مبلغ ${price} را بررسی کرده‌ام.</span></label><div class="modal-actions"><button class="btn btn--primary" type="submit">رفتن به درگاه پرداخت</button><button class="btn btn--ghost" type="button" data-close-checkout>انصراف</button></div></form></dialog>`;
    setupCheckout(book);
    observeReveals();
  }

  function setupCheckout(book) {
    const dialog = $("#checkout-modal");
    $("[data-buy-translation]")?.addEventListener("click", () => dialog?.showModal());
    $("[data-close-checkout]")?.addEventListener("click", () => dialog?.close());
    $("#checkout-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector("button[type=submit]");
      button.disabled = true;
      button.textContent = "در حال اتصال…";
      try {
        const buyer = Object.fromEntries(new FormData(event.currentTarget));
        const result = await fetchJson(`${apiBase}/api/payments/create`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId: book.id, ...buyer }) });
        location.href = result.paymentUrl;
      } catch (_) {
        button.disabled = false;
        button.textContent = "رفتن به درگاه پرداخت";
        showToast("اتصال به درگاه انجام نشد؛ دوباره تلاش کنید.");
      }
    });
  }

  async function renderPaymentResult() {
    const host = $("[data-payment-result]");
    if (!host) return;
    if (!apiBase) { host.innerHTML = resultCard(false, "سرویس پرداخت هنوز فعال نشده است."); return; }
    const params = new URLSearchParams(location.search);
    const order = params.get("order");
    const authority = params.get("Authority") || params.get("authority");
    const status = params.get("Status") || params.get("status");
    if (!order || !authority || !status) { host.innerHTML = resultCard(false, "اطلاعات بازگشت از درگاه کامل نیست."); return; }
    try {
      const result = await fetchJson(`${apiBase}/api/payments/verify?order=${encodeURIComponent(order)}&Authority=${encodeURIComponent(authority)}&Status=${encodeURIComponent(status)}`);
      host.innerHTML = resultCard(true, `پرداخت ترجمهٔ «${escapeHtml(result.title)}» با موفقیت تأیید شد.`, result.downloadUrl, result.refId);
    } catch (_) { host.innerHTML = resultCard(false, "پرداخت تأیید نشد یا توسط کاربر لغو شده است."); }
  }

  function resultCard(ok, message, downloadUrl = "", refId = "") {
    return `<div class="payment-card ${ok ? "success" : "failed"}"><span class="result-icon">${ok ? "✓" : "!"}</span><h1>${ok ? "پرداخت موفق" : "پرداخت ناموفق"}</h1><p>${message}</p>${refId ? `<small>شماره پیگیری: ${escapeHtml(refId)}</small>` : ""}<div class="hero-actions">${downloadUrl ? `<a class="btn btn--primary" href="${escapeHtml(downloadUrl)}">دانلود ترجمهٔ کتاب</a>` : ""}<a class="btn btn--secondary" href="resources.html">بازگشت به کتابخانه</a></div></div>`;
  }

  function renderAll() {
    applySettings();
    renderBooks();
    renderPosts();
    renderSections();
    renderTestimonials();
    renderBookDetail();
    renderPaymentResult();
    observeReveals();
  }

  function emptyState(message) { return `<div class="empty-state"><strong>${escapeHtml(message)}</strong></div>`; }

  function setupReviewForm() {
    const form = $("#review-form");
    if (!form) return;
    const note = $("[data-review-note]");
    if (!apiBase) { form.querySelector("button").disabled = true; if (note) note.textContent = "فرم نظر پس از اتصال پنل مدیریت فعال می‌شود."; return; }
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await fetchJson(`${apiBase}/api/reviews`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        form.reset(); showToast("نظر شما ثبت شد و پس از تأیید نمایش داده می‌شود.");
      } catch (_) { showToast("ثبت نظر انجام نشد؛ کمی بعد دوباره تلاش کنید."); }
    });
  }

  function setupShell() {
    const header = $("#site-header");
    const toggle = $(".menu-toggle");
    const nav = $("#main-nav");
    toggle?.addEventListener("click", () => { const open = document.body.classList.toggle("menu-open"); toggle.setAttribute("aria-expanded", String(open)); });
    nav?.addEventListener("click", () => { document.body.classList.remove("menu-open"); toggle?.setAttribute("aria-expanded", "false"); });
    const back = $(".back-top");
    window.addEventListener("scroll", () => { header?.classList.toggle("scrolled", window.scrollY > 16); back?.classList.toggle("show", window.scrollY > 500); }, { passive: true });
    back?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    $$('[data-year]').forEach((node) => { node.textContent = new Date().getFullYear().toLocaleString("fa-IR", { useGrouping: false }); });
  }

  function observeReveals() {
    const nodes = $$(".reveal:not(.visible)");
    if (!("IntersectionObserver" in window)) { nodes.forEach((node) => node.classList.add("visible")); return; }
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add("visible"); observer.unobserve(entry.target); } }), { threshold: .08 });
    nodes.forEach((node) => observer.observe(node));
  }

  function showToast(message) {
    const toast = $("#toast");
    if (!toast) return;
    toast.textContent = message; toast.classList.add("show"); window.setTimeout(() => toast.classList.remove("show"), 3500);
  }

  setupShell();
  setupReviewForm();
  loadContent();
})();
