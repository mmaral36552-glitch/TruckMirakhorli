const encoder = new TextEncoder();
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const PUBLIC_FILE_FIELDS = ["coverKey", "sourceFileKey", "sampleFileKey"];
const UPLOAD_FIELDS = ["coverKey", "sourceFileKey", "sampleFileKey", "translationFileKey"];

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = env.ALLOWED_ORIGIN || "";
  return {
    "Access-Control-Allow-Origin": origin && origin === allowed ? origin : allowed,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(request, env, body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(request, env), ...extra } });
}

function base64url(bytes) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const raw = atob(normalized);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
}

async function createToken(username, env) {
  const payload = base64url(encoder.encode(JSON.stringify({ sub: username, exp: Date.now() + 8 * 60 * 60 * 1000 })));
  return `${payload}.${await sign(payload, env.SESSION_SECRET)}`;
}

function constantTimeEqual(left = "", right = "") {
  const a = encoder.encode(String(left));
  const b = encoder.encode(String(right));
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) diff |= (a[index % (a.length || 1)] || 0) ^ (b[index % (b.length || 1)] || 0);
  return diff === 0;
}

async function verifyToken(request, env) {
  const value = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !env.SESSION_SECRET) return false;
  if (!constantTimeEqual(signature, await sign(payload, env.SESSION_SECRET))) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromBase64url(payload)));
    return data.sub === env.ADMIN_USERNAME && Number(data.exp) > Date.now();
  } catch (_) { return false; }
}

function parseItem(row) {
  return { id: row.id, kind: row.kind, data: JSON.parse(row.data || "{}"), status: row.status, sortOrder: row.sort_order };
}

function cleanText(value, max = 2000) { return String(value || "").trim().slice(0, max); }
function fileExtension(filename = "") { return (filename.match(/\.([a-zA-Z0-9]{1,8})$/)?.[1] || "bin").toLowerCase(); }

async function publicContent(request, env) {
  const { results = [] } = await env.CONTENT_DB.prepare("SELECT id, kind, data, status, sort_order FROM content_items WHERE status = 'published' ORDER BY sort_order ASC, updated_at DESC").all();
  const output = { books: [], posts: [], sections: [], testimonials: [], settings: {} };
  for (const row of results) {
    const item = parseItem(row);
    if (item.kind === "book") output.books.push({ id: item.id, ...item.data });
    if (item.kind === "post") output.posts.push({ id: item.id, ...item.data });
    if (item.kind === "section") output.sections.push({ id: item.id, ...item.data });
    if (item.kind === "settings") output.settings = item.data;
  }
  const reviews = await env.CONTENT_DB.prepare("SELECT id, name, message FROM reviews WHERE status = 'approved' ORDER BY created_at DESC LIMIT 24").all();
  output.testimonials = (reviews.results || []).map((row) => ({ id: row.id, name: row.name, message: row.message }));
  return json(request, env, output, 200, { "Cache-Control": "public, max-age=60" });
}

async function publicFile(request, env, encodedKey) {
  const key = decodeURIComponent(encodedKey || "");
  if (!key) return json(request, env, { error: "NOT_FOUND" }, 404);
  const allowed = await env.CONTENT_DB.prepare("SELECT 1 FROM content_items WHERE kind = 'book' AND status = 'published' AND (json_extract(data, '$.coverKey') = ? OR json_extract(data, '$.sourceFileKey') = ? OR json_extract(data, '$.sampleFileKey') = ?) LIMIT 1").bind(key, key, key).first();
  if (!allowed) return json(request, env, { error: "NOT_FOUND" }, 404);
  const object = await env.BOOK_FILES.get(key);
  if (!object) return json(request, env, { error: "NOT_FOUND" }, 404);
  const headers = new Headers(cors(request, env));
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", key.includes("/cover-") ? "public, max-age=86400" : "private, max-age=300");
  return new Response(object.body, { headers });
}

async function submitReview(request, env) {
  const body = await request.json().catch(() => ({}));
  if (body.website) return json(request, env, { ok: true }, 201);
  const name = cleanText(body.name, 80);
  const email = cleanText(body.email, 160).toLowerCase();
  const message = cleanText(body.message, 1000);
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || message.length < 8) return json(request, env, { error: "INVALID_REVIEW" }, 400);
  await env.CONTENT_DB.prepare("INSERT INTO reviews (id, name, email, message, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)").bind(crypto.randomUUID(), name, email, message, new Date().toISOString()).run();
  return json(request, env, { ok: true }, 201);
}

async function login(request, env) {
  const body = await request.json().catch(() => ({}));
  const username = cleanText(body.username, 100);
  const password = String(body.password || "");
  if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json(request, env, { error: "SERVER_NOT_CONFIGURED" }, 503);
  if (!constantTimeEqual(username, env.ADMIN_USERNAME) || !constantTimeEqual(password, env.ADMIN_PASSWORD)) return json(request, env, { error: "INVALID_CREDENTIALS" }, 401);
  return json(request, env, { token: await createToken(username, env), expiresIn: 28800 });
}

async function dashboard(request, env) {
  const items = await env.CONTENT_DB.prepare("SELECT id, kind, data, status, sort_order FROM content_items ORDER BY kind, sort_order, updated_at DESC").all();
  const reviews = await env.CONTENT_DB.prepare("SELECT id, name, email, message, status, created_at FROM reviews ORDER BY created_at DESC").all();
  const orders = await env.CONTENT_DB.prepare("SELECT id, book_id, book_title, email, mobile, amount, currency, status, ref_id, created_at, paid_at, download_count FROM orders ORDER BY created_at DESC LIMIT 200").all();
  return json(request, env, { items: (items.results || []).map(parseItem), reviews: reviews.results || [], orders: orders.results || [] });
}

async function saveItem(request, env, id) {
  const body = await request.json().catch(() => ({}));
  const kind = cleanText(body.kind, 20);
  if (!["book", "post", "section", "settings"].includes(kind) || !body.data || typeof body.data !== "object") return json(request, env, { error: "INVALID_ITEM" }, 400);
  const itemId = id || crypto.randomUUID();
  const status = body.status === "draft" ? "draft" : "published";
  const sortOrder = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0;
  const serialized = JSON.stringify(body.data).slice(0, 150000);
  const now = new Date().toISOString();
  await env.CONTENT_DB.prepare("INSERT INTO content_items (id, kind, data, status, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, data = excluded.data, status = excluded.status, sort_order = excluded.sort_order, updated_at = excluded.updated_at")
    .bind(itemId, kind, serialized, status, sortOrder, now, now).run();
  return json(request, env, { ok: true, id: itemId }, id ? 200 : 201);
}

async function uploadBookFile(request, env, url) {
  const bookId = cleanText(url.searchParams.get("bookId"), 100);
  const field = cleanText(url.searchParams.get("field"), 40);
  const filename = cleanText(url.searchParams.get("filename"), 220);
  if (!bookId || !UPLOAD_FIELDS.includes(field) || !filename) return json(request, env, { error: "INVALID_UPLOAD" }, 400);
  const declaredSize = Number(request.headers.get("Content-Length") || 0);
  if (declaredSize > MAX_UPLOAD_BYTES) return json(request, env, { error: "FILE_TOO_LARGE" }, 413);
  const row = await env.CONTENT_DB.prepare("SELECT id, data FROM content_items WHERE id = ? AND kind = 'book'").bind(bookId).first();
  if (!row) return json(request, env, { error: "BOOK_NOT_FOUND" }, 404);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX_UPLOAD_BYTES) return json(request, env, { error: "FILE_TOO_LARGE" }, 413);
  const contentType = request.headers.get("Content-Type") || "application/octet-stream";
  if (field === "coverKey" && !["image/jpeg", "image/png", "image/webp"].includes(contentType)) return json(request, env, { error: "INVALID_COVER_TYPE" }, 415);
  const prefix = { coverKey: "cover", sourceFileKey: "original", sampleFileKey: "sample", translationFileKey: "translation" }[field];
  const key = `books/${bookId}/${prefix}-${crypto.randomUUID()}.${fileExtension(filename)}`;
  const data = JSON.parse(row.data || "{}");
  const oldKey = data[field];
  await env.BOOK_FILES.put(key, bytes, { httpMetadata: { contentType }, customMetadata: { bookId, field, originalName: filename } });
  data[field] = key;
  await env.CONTENT_DB.prepare("UPDATE content_items SET data = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(data), new Date().toISOString(), bookId).run();
  if (oldKey && oldKey !== key) await env.BOOK_FILES.delete(oldKey);
  return json(request, env, { ok: true, key, field });
}

async function deleteItem(request, env, id) {
  const row = await env.CONTENT_DB.prepare("SELECT kind, data FROM content_items WHERE id = ?").bind(id).first();
  if (row?.kind === "book") {
    const data = JSON.parse(row.data || "{}");
    const keys = UPLOAD_FIELDS.map((field) => data[field]).filter(Boolean);
    if (keys.length) await env.BOOK_FILES.delete(keys);
  }
  await env.CONTENT_DB.prepare("DELETE FROM content_items WHERE id = ?").bind(id).run();
  return json(request, env, { ok: true });
}

async function createPayment(request, env) {
  if (!env.ZARINPAL_MERCHANT_ID || !env.PUBLIC_SITE_URL) return json(request, env, { error: "PAYMENT_NOT_CONFIGURED" }, 503);
  const body = await request.json().catch(() => ({}));
  const bookId = cleanText(body.bookId, 100);
  const email = cleanText(body.email, 160).toLowerCase();
  const mobile = cleanText(body.mobile, 30);
  if (!bookId || !/^\S+@\S+\.\S+$/.test(email) || mobile.length < 8) return json(request, env, { error: "INVALID_BUYER" }, 400);
  const row = await env.CONTENT_DB.prepare("SELECT id, data FROM content_items WHERE id = ? AND kind = 'book' AND status = 'published'").bind(bookId).first();
  if (!row) return json(request, env, { error: "BOOK_NOT_FOUND" }, 404);
  const book = JSON.parse(row.data || "{}");
  const amount = Math.trunc(Number(book.price));
  if (!amount || amount < 1000 || !book.translationFileKey) return json(request, env, { error: "TRANSLATION_NOT_FOR_SALE" }, 409);
  const orderId = crypto.randomUUID();
  const callback = `${env.PUBLIC_SITE_URL.replace(/\/$/, "")}/payment-result.html?order=${encodeURIComponent(orderId)}`;
  const gatewayResponse = await fetch("https://payment.zarinpal.com/pg/v4/payment/request.json", {
    method: "POST",
    headers: { "Accept": "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ merchant_id: env.ZARINPAL_MERCHANT_ID, currency: "IRT", amount, callback_url: callback, description: `خرید ترجمه کتاب ${book.title}`.slice(0, 500), metadata: { mobile, email, order_id: orderId, auto_verify: false } })
  });
  const gateway = await gatewayResponse.json().catch(() => ({}));
  if (!gatewayResponse.ok || Number(gateway?.data?.code) !== 100 || !gateway?.data?.authority) return json(request, env, { error: "PAYMENT_REQUEST_FAILED", gateway: gateway?.errors || [] }, 502);
  const authority = gateway.data.authority;
  const now = new Date().toISOString();
  await env.CONTENT_DB.prepare("INSERT INTO orders (id, book_id, book_title, email, mobile, amount, currency, authority, status, created_at, download_count) VALUES (?, ?, ?, ?, ?, ?, 'IRT', ?, 'pending', ?, 0)")
    .bind(orderId, bookId, cleanText(book.title, 300), email, mobile, amount, authority, now).run();
  return json(request, env, { orderId, paymentUrl: `https://payment.zarinpal.com/pg/StartPay/${authority}` }, 201);
}

async function verifyPayment(request, env, url) {
  const orderId = cleanText(url.searchParams.get("order"), 100);
  const authority = cleanText(url.searchParams.get("Authority"), 100);
  const status = cleanText(url.searchParams.get("Status"), 20).toUpperCase();
  const order = await env.CONTENT_DB.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first();
  if (!order || !constantTimeEqual(authority, order.authority)) return json(request, env, { error: "ORDER_NOT_FOUND" }, 404);
  if (status !== "OK") {
    await env.CONTENT_DB.prepare("UPDATE orders SET status = 'failed' WHERE id = ? AND status = 'pending'").bind(orderId).run();
    return json(request, env, { error: "PAYMENT_CANCELLED" }, 400);
  }
  if (order.status === "paid" && order.download_token) {
    return json(request, env, { ok: true, title: order.book_title, refId: order.ref_id, downloadUrl: `${url.origin}/api/download/${order.download_token}` });
  }
  const verifyResponse = await fetch("https://payment.zarinpal.com/pg/v4/payment/verify.json", {
    method: "POST",
    headers: { "Accept": "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ merchant_id: env.ZARINPAL_MERCHANT_ID, amount: order.amount, authority: order.authority })
  });
  const gateway = await verifyResponse.json().catch(() => ({}));
  const code = Number(gateway?.data?.code);
  if (!verifyResponse.ok || ![100, 101].includes(code)) {
    await env.CONTENT_DB.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").bind(orderId).run();
    return json(request, env, { error: "PAYMENT_VERIFY_FAILED" }, 400);
  }
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const refId = String(gateway.data.ref_id || order.ref_id || "");
  await env.CONTENT_DB.prepare("UPDATE orders SET status = 'paid', ref_id = ?, paid_at = ?, download_token = ?, download_expires_at = ? WHERE id = ?")
    .bind(refId, new Date().toISOString(), token, expires, orderId).run();
  return json(request, env, { ok: true, title: order.book_title, refId, downloadUrl: `${url.origin}/api/download/${token}` });
}

async function downloadTranslation(request, env, token) {
  const order = await env.CONTENT_DB.prepare("SELECT * FROM orders WHERE download_token = ? AND status = 'paid' AND download_expires_at > ? AND download_count < 5").bind(token, new Date().toISOString()).first();
  if (!order) return json(request, env, { error: "DOWNLOAD_EXPIRED" }, 404);
  const row = await env.CONTENT_DB.prepare("SELECT data FROM content_items WHERE id = ? AND kind = 'book'").bind(order.book_id).first();
  const book = row ? JSON.parse(row.data || "{}") : {};
  if (!book.translationFileKey) return json(request, env, { error: "FILE_NOT_FOUND" }, 404);
  const object = await env.BOOK_FILES.get(book.translationFileKey);
  if (!object) return json(request, env, { error: "FILE_NOT_FOUND" }, 404);
  await env.CONTENT_DB.prepare("UPDATE orders SET download_count = download_count + 1 WHERE id = ?").bind(order.id).run();
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`ترجمه-${order.book_title}.${fileExtension(book.translationFileKey)}`)}`);
  headers.set("Cache-Control", "private, no-store");
  return new Response(object.body, { headers });
}

async function adminRoute(request, env, url) {
  if (!(await verifyToken(request, env))) return json(request, env, { error: "UNAUTHORIZED" }, 401);
  const path = url.pathname;
  if (path === "/api/admin/dashboard" && request.method === "GET") return dashboard(request, env);
  if (path === "/api/admin/items" && request.method === "POST") return saveItem(request, env);
  if (path === "/api/admin/uploads" && request.method === "PUT") return uploadBookFile(request, env, url);
  const itemMatch = path.match(/^\/api\/admin\/items\/([^/]+)$/);
  if (itemMatch && request.method === "PUT") return saveItem(request, env, decodeURIComponent(itemMatch[1]));
  if (itemMatch && request.method === "DELETE") return deleteItem(request, env, decodeURIComponent(itemMatch[1]));
  const reviewMatch = path.match(/^\/api\/admin\/reviews\/([^/]+)$/);
  if (reviewMatch && request.method === "PUT") {
    const body = await request.json().catch(() => ({}));
    const reviewStatus = body.status === "approved" ? "approved" : "pending";
    await env.CONTENT_DB.prepare("UPDATE reviews SET status = ? WHERE id = ?").bind(reviewStatus, decodeURIComponent(reviewMatch[1])).run();
    return json(request, env, { ok: true });
  }
  if (reviewMatch && request.method === "DELETE") {
    await env.CONTENT_DB.prepare("DELETE FROM reviews WHERE id = ?").bind(decodeURIComponent(reviewMatch[1])).run();
    return json(request, env, { ok: true });
  }
  return json(request, env, { error: "NOT_FOUND" }, 404);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request, env) });
    const url = new URL(request.url);
    if (url.pathname === "/api/content" && request.method === "GET") return publicContent(request, env);
    if (url.pathname.startsWith("/api/files/") && request.method === "GET") return publicFile(request, env, url.pathname.slice("/api/files/".length));
    if (url.pathname === "/api/reviews" && request.method === "POST") return submitReview(request, env);
    if (url.pathname === "/api/auth/login" && request.method === "POST") return login(request, env);
    if (url.pathname === "/api/payments/create" && request.method === "POST") return createPayment(request, env);
    if (url.pathname === "/api/payments/verify" && request.method === "GET") return verifyPayment(request, env, url);
    if (url.pathname.startsWith("/api/download/") && request.method === "GET") return downloadTranslation(request, env, decodeURIComponent(url.pathname.slice("/api/download/".length)));
    if (url.pathname.startsWith("/api/admin/")) return adminRoute(request, env, url);
    return json(request, env, { error: "NOT_FOUND" }, 404);
  }
};
