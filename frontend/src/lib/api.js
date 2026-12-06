// The session cookie is first-party only. If the app is opened on another host that serves this same app
// (e.g. the preview panel's alternate domain or a custom domain), call /api on the current origin;
// the ingress routes /api to this backend on every host, so the cookie is always sent.
const configured = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");
const onConfiguredOrigin = () => {
  try { return !!configured && new URL(configured).origin === window.location.origin; } catch { return false; }
};
export const API_BASE = onConfiguredOrigin() ? `${configured}/api` : "/api";
const API = API_BASE;

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const parseError = async (res) => {
  try {
    const data = await res.json();
    return typeof data.detail === "string" ? data.detail : "Something went wrong";
  } catch {
    return `Request failed (${res.status})`;
  }
};

const request = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("vh-unauthorized"));
    throw new ApiError(await parseError(res), res.status);
  }
  return res.json();
};

const streamChat = async (message, context, onDelta) => {
  const res = await fetch(`${API}/assistant/chat`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, context }),
  });
  if (!res.ok || !res.body) {
    if (res.status === 401) window.dispatchEvent(new Event("vh-unauthorized"));
    throw new ApiError(await parseError(res), res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop();
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") return;
      const evt = JSON.parse(payload);
      if (evt.error) throw new Error(evt.error);
      if (evt.delta) onDelta(evt.delta);
    }
  }
};

export const api = {
  get: (p) => request("GET", p),
  post: (p, b) => request("POST", p, b),
  put: (p, b) => request("PUT", p, b),
  del: (p, b) => request("DELETE", p, b),
  streamChat,
};

export const useApi = () => api;
