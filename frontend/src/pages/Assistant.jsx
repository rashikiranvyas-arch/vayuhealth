import { useEffect, useRef, useState } from "react";
import { Bot, Send, Trash2, User as UserIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CitySelect } from "@/components/vayu/CitySelect";
import { DemoBadge } from "@/components/vayu/brand";
import { useVayu } from "@/context/AppContext";
import { useApi } from "@/lib/api";
import { getBand } from "@/data/aqi";

const SUGGESTIONS = [
  "Is it safe to go for a run today?",
  "Which mask should I wear?",
  "How can I protect my child from pollution?",
  "What should an asthma patient do today?",
];

const renderText = (text) =>
  text.split("\n").map((line, i) => (
    <p key={i} className={line.trim() === "" ? "h-2" : "leading-relaxed"}>
      {line.split(/(\*\*[^*]+\*\*)/g).map((seg, j) => (seg.startsWith("**") && seg.endsWith("**") ? <b key={j}>{seg.slice(2, -2)}</b> : seg))}
    </p>
  ));

export default function Assistant() {
  const api = useApi();
  const { city, current, profile, risk, dataStatus } = useVayu();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    api.get("/assistant/history").then(setMessages).catch(() => {});
  }, [api]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const context = {
    data_mode: dataStatus.mode,
    data_source: dataStatus.line,
    aqi_provenance: { standard: "CPCB NAQI", kind: dataStatus.line.startsWith("Observed") ? "observed station" : "modelled or partly demo (see data_source)", notice: dataStatus.notice },
    location: `${city.name}, ${city.region}`,
    aqi: current.aqi,
    category: getBand(current.aqi).label,
    pm25: current.pm25,
    pm10: current.pm10,
    temperature_c: current.temp,
    humidity: current.humidity,
    risk_level: risk.label,
    user_profile: { age_group: profile.age_group, conditions: profile.conditions, activity_level: profile.activity_level },
  };

  const send = async (text) => {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", content: msg }, { id: `a${Date.now()}`, role: "assistant", content: "" }]);
    try {
      await api.streamChat(msg, context, (d) => setMessages((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, content: x.content + d } : x))));
    } catch (e) {
      toast.error(e.message || "Assistant unavailable");
      setMessages((m) => (m[m.length - 1]?.content ? m : m.slice(0, -1)));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    await api.del("/assistant/history").catch(() => {});
    setMessages([]);
    toast.success("Conversation cleared");
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-3 border-b border-[#e3ece7] bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div>
          <p className="vh-eyebrow">AI Health Assistant</p>
          <h1 data-testid="page-title" className="font-display text-xl font-bold text-emerald-950 sm:text-2xl">VayuBot</h1>
        </div>
        <div className="flex items-center gap-3">
          <DemoBadge />
          <CitySelect className="sm:w-[200px]" />
          <Button variant="outline" size="icon" onClick={clear} data-testid="clear-chat-button" aria-label="Clear conversation" className="shrink-0 rounded-xl"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>

      <div className="vh-scroll min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8" data-testid="chat-messages">
        <div className="mx-auto max-w-3xl space-y-5">
          {messages.length === 0 && (
            <div className="vh-rise vh-card p-6 text-center sm:p-10" data-testid="chat-empty-state">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-800"><Bot className="h-7 w-7" /></span>
              <h2 className="mt-4 font-display text-xl font-bold text-emerald-950">Ask about the air you breathe</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">VayuBot knows your location ({city.name}, AQI {current.aqi}) and health profile. It uses the latest available environmental data and gives general guidance, not medical advice.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s, i) => (
                  <button key={s} onClick={() => send(s)} data-testid={`suggestion-${i}`} className="rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900 transition-colors hover:bg-emerald-100">{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={m.id || i} data-testid={`chat-message-${m.role}`} className={`flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${m.role === "user" ? "bg-emerald-800 text-white" : "bg-emerald-100 text-emerald-800"}`}>
                {m.role === "user" ? <UserIcon className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </span>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${m.role === "user" ? "rounded-tr-sm bg-emerald-800 text-white" : "rounded-tl-sm border border-[#e5eee9] bg-white text-slate-700 shadow-sm"}`}>
                {m.content ? renderText(m.content) : <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-[#e3ece7] bg-white px-4 py-3 sm:px-6 lg:px-8">
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mx-auto flex max-w-3xl items-end gap-2">
          <Textarea
            data-testid="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Ask VayuBot about air quality and your health…"
            rows={1}
            maxLength={2000}
            className="min-h-[44px] resize-none rounded-xl border-emerald-200"
          />
          <Button type="submit" disabled={busy || !input.trim()} data-testid="chat-send-button" className="h-11 rounded-xl bg-emerald-700 px-5 hover:bg-emerald-800"><Send className="h-4 w-4" /></Button>
        </form>
        <p className="mx-auto mt-2 max-w-3xl text-[11px] text-slate-500">AI-generated general guidance. Not medical advice; consult a doctor for symptoms.</p>
      </div>
    </div>
  );
}
