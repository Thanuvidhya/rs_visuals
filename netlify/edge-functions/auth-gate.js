const encoder = new TextEncoder();
const cookieName = "__Host-gallery_session";
const sessionLifetime = 12 * 60 * 60;
const publicPaths = new Set([
  "/login.html",
  "/js/login.js",
  "/css/style.css",
  "/images/logo.png",
  "/favicon.ico"
]);

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

function getSettings() {
  const username = Netlify.env.get("GALLERY_USERNAME");
  const password = Netlify.env.get("GALLERY_PASSWORD");
  const secret = Netlify.env.get("SESSION_SECRET");
  const problems = [];
  if (!username) problems.push("GALLERY_USERNAME is missing");
  if (!password) problems.push("GALLERY_PASSWORD is missing");
  else if (password.length < 12) problems.push("GALLERY_PASSWORD must be at least 12 characters");
  if (!secret) problems.push("SESSION_SECRET is missing");
  else if (secret.length < 32) problems.push("SESSION_SECRET must be at least 32 characters");
  return problems.length
    ? { error: `${problems.join("; ")}. Save the variables for Production and redeploy.` }
    : { settings: { username, password, secret } };
}

function constantTimeEqual(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

async function signingKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function createSession(secret) {
  const payload = encoder.encode(JSON.stringify({
    exp: Math.floor(Date.now() / 1000) + sessionLifetime
  }));
  const key = await signingKey(secret);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, payload));
  return `${base64UrlEncode(payload)}.${base64UrlEncode(signature)}`;
}

function getSessionToken(request, context) {
  const cookie = context.cookies.get(cookieName);
  if (cookie?.value) return cookie.value;

  const header = request.headers.get("cookie") || "";
  const entry = header.split(";").map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`));
  return entry?.slice(cookieName.length + 1);
}

async function isAuthenticated(request, context, secret) {
  const token = getSessionToken(request, context);
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  try {
    const payload = base64UrlDecode(parts[0]);
    const signature = base64UrlDecode(parts[1]);
    const key = await signingKey(secret);
    if (!await crypto.subtle.verify("HMAC", key, signature, payload)) return false;
    const session = JSON.parse(new TextDecoder().decode(payload));
    return Number.isInteger(session.exp) && session.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function sameOrigin(request, url) {
  return request.headers.get("origin") === url.origin;
}

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/auth/login" && request.method === "POST") {
    if (!sameOrigin(request, url)) return json({ error: "Request rejected." }, 403);
    const configuration = getSettings();
    if (!configuration.settings) return json({ error: configuration.error }, 503);
    const settings = configuration.settings;
    if (Number(request.headers.get("content-length") || 0) > 2048) {
      return json({ error: "Request is too large." }, 413);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid sign-in request." }, 400);
    }
    if (!body || typeof body.username !== "string" || typeof body.password !== "string") {
      return json({ error: "Enter your username and password." }, 400);
    }
    if (!constantTimeEqual(body.username, settings.username) ||
        !constantTimeEqual(body.password, settings.password)) {
      return json({ error: "Incorrect username or password." }, 401);
    }

    const token = await createSession(settings.secret);
    await context.cookies.set({
      name: cookieName,
      value: token,
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: true,
      maxAge: sessionLifetime
    });
    return json({ ok: true });
  }

  if (path === "/auth/session" && request.method === "GET") {
    const configuration = getSettings();
    if (!configuration.settings) return json({ error: configuration.error }, 503);
    const settings = configuration.settings;
    return isAuthenticated(request, context, settings.secret)
      ? json({ authenticated: true })
      : json({ authenticated: false }, 401);
  }

  if (path === "/auth/logout" && request.method === "POST") {
    if (!sameOrigin(request, url)) return json({ error: "Request rejected." }, 403);
    await context.cookies.delete({ name: cookieName, path: "/" });
    return json({ ok: true });
  }

  if (publicPaths.has(path)) return context.next();

  const configuration = getSettings();
  if (!configuration.settings) return new Response(configuration.error, {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
  });
  const settings = configuration.settings;
  if (!await isAuthenticated(request, context, settings.secret)) {
    const destination = `${path}${url.search}`;
    return new Response(null, {
      status: 302,
      headers: {
        Location: new URL(`/login.html?next=${encodeURIComponent(destination)}`, url).href,
        "Cache-Control": "no-store"
      }
    });
  }

  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
};
