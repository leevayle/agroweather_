// All network access lives here.

const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const TOKEN_KEY = "aw.token";

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (token) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage blocked: the session lasts until reload */ }
};

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---- "Server is waking up" tracking (Render free instances sleep) ----
let pending = 0;
let slow = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(slow));
export const subscribeSlow = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const isSlow = () => slow;

function track() {
  pending += 1;
  const timer = setTimeout(() => { slow = true; emit(); }, 3500);
  return () => {
    clearTimeout(timer);
    pending = Math.max(0, pending - 1);
    if (pending === 0 && slow) { slow = false; emit(); }
  };
}

function friendly(status, detail) {
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0];
    const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : "";
    const msg = String(first.msg || "").replace(/^Value error, /, "");
    return field ? `${field}: ${msg}` : msg;
  }
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status >= 500) return "The server had a problem. Try again in a moment.";
  return "Something went wrong. Try again.";
}

export async function request(path, { method = "GET", body, signal, timeout = 70000, auth = true } = {}) {
  const done = track();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), timeout);
  if (signal) signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });

  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (res.status === 204) return null;
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    if (!res.ok) {
      if (res.status === 401 && auth && token) {
        setToken(null);
        window.dispatchEvent(new Event("aw:unauthorized"));
      }
      throw new ApiError(res.status, friendly(res.status, data && data.detail));
    }
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (signal && signal.aborted) throw err;
    if (controller.signal.aborted) {
      throw new ApiError(0, "The server took too long to answer. Try again.");
    }
    throw new ApiError(0, "Can't reach the server. Check your internet connection and try again.");
  } finally {
    clearTimeout(timer);
    done();
  }
}

export const api = {
  get: (p, o) => request(p, o),
  post: (p, body, o) => request(p, { ...o, method: "POST", body }),
  put: (p, body, o) => request(p, { ...o, method: "PUT", body }),
  patch: (p, body, o) => request(p, { ...o, method: "PATCH", body }),
  del: (p, o) => request(p, { ...o, method: "DELETE" }),
  wake: () => fetch(`${BASE}/health`, { method: "GET" }).catch(() => null),
};

// ---- Server-sent events for the farm assistant ----
export async function streamChat(message, history, { onToken, signal }) {
  const done = track();
  let res;
  try {
    res = await fetch(`${BASE}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ message, history }),
      signal,
    });
  } catch (err) {
    done();
    if (signal && signal.aborted) throw err;
    throw new ApiError(0, "Can't reach the server. Check your internet connection and try again.");
  }

  try {
    if (!res.ok) {
      let detail = null;
      try { detail = (await res.json()).detail; } catch { /* ignore */ }
      if (res.status === 401) { setToken(null); window.dispatchEvent(new Event("aw:unauthorized")); }
      throw new ApiError(res.status, friendly(res.status, detail));
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let got = false;
    for (;;) {
      const { value, done: finished } = await reader.read();
      if (finished) break;
      buffer += decoder.decode(value, { stream: true });
      let split;
      while ((split = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        let event = "message";
        let data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (event === "token") {
          got = true;
          onToken(JSON.parse(data).text);
        } else if (event === "error") {
          throw new ApiError(502, JSON.parse(data).message);
        } else if (event === "done") {
          return got;
        }
      }
    }
    return got;
  } finally {
    done();
  }
}
