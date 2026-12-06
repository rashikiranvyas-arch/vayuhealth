import { useCallback, useMemo } from "react";
import { useAuth } from "@clerk/react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const useApi = () => {
  const { getToken } = useAuth();

  const request = useCallback(
    async (method, path, body) => {
      const token = await getToken();
      const res = await fetch(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      return res.json();
    },
    [getToken],
  );

  const streamChat = useCallback(
    async (message, context, onDelta) => {
      const token = await getToken();
      const res = await fetch(`${API}/assistant/chat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message, context }),
      });
      if (!res.ok || !res.body) throw new Error(`Chat failed (${res.status})`);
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
    },
    [getToken],
  );

  return useMemo(
    () => ({ get: (p) => request("GET", p), put: (p, b) => request("PUT", p, b), del: (p) => request("DELETE", p), streamChat }),
    [request, streamChat],
  );
};
