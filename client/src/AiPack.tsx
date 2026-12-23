import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Bot, Camera, Download, Gift, Mic, PackageSearch, Send, ShieldAlert,
  Sparkles, TrendingUp, Users, Volume2, VolumeX, Wallet, MessageCircle,
} from "lucide-react";
import { bytesToBase64 } from "./local-sdk";
import { actionFields } from "./local-sdk";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();
import { Panel, btnGhost, btnPrimary, inputCls, labelCls, money, qtyFmt } from "./Advance";

type State = ApiResponse<typeof api, "getState">;
type Msg = { from: "you" | "ai"; text: string; bullets?: string[] };

const CHIPS = [
  "What is today's profit?",
  "Which items are low on stock?",
  "How much Sugar should I reorder?",
  "How much credit is due?",
  "Which is the best product?",
  "Any expiry risk?",
  "What is the dead stock?",
  "Give me offer ideas",
];

function waLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  const num = digits.length === 10 ? `91${digits}` : digits;
  return num.length >= 11 ? `https://wa.me/${num}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

async function imageToBase64(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap) {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx2d = canvas.getContext("2d");
    if (ctx2d) {
      ctx2d.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return { dataBase64: canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "", mimeType: "image/jpeg" };
    }
  }
  const buffer = await file.arrayBuffer();
  return { dataBase64: bytesToBase64(new Uint8Array(buffer)), mimeType: file.type === "image/png" ? "image/png" : "image/jpeg" };
}

function Badge({ tone, children }: { tone: "red" | "amber" | "green" | "blue" | "grey"; children: ReactNode }) {
  const cls = {
    red: "bg-[#bf2a3f]/12 text-[#a61e33] border-[#bf2a3f]/35",
    amber: "bg-[#b96a00]/12 text-[#8a5200] border-[#b96a00]/35",
    green: "bg-[#0e7c5b]/12 text-[#0b6e4f] border-[#0e7c5b]/35",
    blue: "bg-[#205e9e]/12 text-[#1a548f] border-[#205e9e]/35",
    grey: "bg-[var(--surface2)] text-[var(--dim)] border-[var(--border)]",
  }[tone];
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>;
}

export function AiPackTab({ data, succeed, fail, onGoOperations }: {
  data: State;
  succeed: (msg: string) => void;
  fail: (e: unknown) => void;
  onGoOperations: () => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const ai = data.aiPack;
  const [section, setSection] = useState("assistant");
  const [messages, setMessages] = useState<Msg[]>([
    { from: "ai", text: `Hello! I am your shop AI assistant. Ask me about ${data.settings.shopName} profit, stock, credit dues and expiry — answers are calculated from your shop data.` },
  ]);
  const [question, setQuestion] = useState("");
  const [questionError, setQuestionError] = useState("");
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const ask = useMutation({
    mutationFn: (q: string) => api.aiAssistant({ question: q }),
    onSuccess: (r) => {
      setMessages((m) => [...m, { from: "ai", text: r.answer, bullets: r.bullets }]);
      if (speak && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(r.answer);
        utter.lang = "en-IN";
        window.speechSynthesis.speak(utter);
      }
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    },
    onError: fail,
  });
  const sendQuestion = (raw: string) => {
    const q = raw.trim();
    if (!q) { setQuestionError("Type a question first, or tap a suggestion below."); return; }
    setQuestionError("");
    setMessages((m) => [...m, { from: "you", text: q }]);
    setQuestion("");
    ask.mutate(q);
  };
  const voiceAsk = () => {
    type Recognition = {
      lang: string; interimResults: boolean;
      onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
      onend: (() => void) | null; onerror: (() => void) | null; start: () => void;
    };
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) { fail(new Error("Voice input is not supported in this browser. Please type your question.")); return; }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e) => { const text = e.results[0]?.[0]?.transcript ?? ""; if (text) sendQuestion(text); };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); fail(new Error("Could not hear clearly. Please try again or type.")); };
    setListening(true);
    rec.start();
  };

  // ---- Vision: product photo ----
  const [visionForm, setVisionForm] = useState<null | {
    name: string; category: string; unit: string; confidence: number; note: string;
    matchedProductId: number | null; matchedProductName: string;
    buy: string; sell: string; stock: string;
  }>(null);
  const scanProduct = useMutation({
    mutationFn: async (file: File) => api.visionProduct(await imageToBase64(file)),
    onSuccess: (r) => setVisionForm({ ...r, buy: "", sell: "", stock: "1" }),
    onError: fail,
  });
  const saveVisionProduct = useMutation({
    mutationFn: async () => {
      if (!visionForm) throw new Error("Scan a product photo first.");
      const qty = Number(visionForm.stock) || 0;
      if (visionForm.matchedProductId) {
        if (qty <= 0) throw new Error("Enter how many units to add to stock.");
        await api.adjustStock({ productId: visionForm.matchedProductId, mode: "in", qty, reason: "Vision AI product photo (owner confirmed)" });
        return `Added ${qty} to ${visionForm.matchedProductName} stock.`;
      }
      if (!visionForm.name.trim()) throw new Error("Product name is required.");
      await api.addProduct({
        name: visionForm.name.trim(), category: visionForm.category || "General", sku: "", unit: visionForm.unit || "pcs",
        buyPriceRupees: Number(visionForm.buy) || 0, sellPriceRupees: Number(visionForm.sell) || 0,
        stockQty: qty, reorderLevel: 5, supplierId: null, barcode: "", gstRatePct: 0, expiryDate: "",
      });
      return `${visionForm.name} created in inventory with stock ${qty}.`;
    },
    onSuccess: (msg) => { succeed(msg); setVisionForm(null); invalidate(); },
    onError: fail,
  });

  // ---- Vision: shelf photo ----
  const [shelf, setShelf] = useState<null | {
    note: string;
    items: { name: string; count: string; confidence: number; matchedProductId: number | null; systemQty: number | null }[];
  }>(null);
  const [shelfAdjust, setShelfAdjust] = useState(false);
  const scanShelf = useMutation({
    mutationFn: async (file: File) => api.visionShelf(await imageToBase64(file)),
    onSuccess: (r) => setShelf({ note: r.note, items: r.items.map((i) => ({ name: i.name, count: String(i.approxCount), confidence: i.confidence, matchedProductId: i.matchedProductId, systemQty: i.systemQty })) }),
    onError: fail,
  });
  const saveShelfAudit = useMutation({
    mutationFn: async () => {
      const items = (shelf?.items ?? [])
        .filter((i) => i.matchedProductId !== null)
        .map((i) => ({ productId: i.matchedProductId as number, countedQty: Number(i.count) || 0 }));
      if (!items.length) throw new Error("No shelf items matched your products. Check names manually in Stock Audit (Operations).");
      return api.recordStockAudit({ adjust: shelfAdjust, reason: "Vision AI shelf photo (owner confirmed counts)", items });
    },
    onSuccess: (r) => { succeed(r.message); setShelf(null); invalidate(); },
    onError: fail,
  });

  const applyPrice = useMutation({
    mutationFn: async (sug: State["aiPack"]["priceSuggestions"][number]) => {
      const p = data.products.find((x) => x.id === sug.productId);
      if (!p) throw new Error("Product not found.");
      return api.updateProduct({
        id: p.id, name: p.name, category: p.category, sku: p.sku, unit: p.unit,
        buyPriceRupees: p.buyPricePaise / 100, sellPriceRupees: sug.suggestedPaise / 100,
        stockQty: p.stockQty, reorderLevel: p.reorderLevel, supplierId: p.supplierId,
        barcode: p.barcode, gstRatePct: p.gstRatePct, expiryDate: p.expiryDate,
      });
    },
    onSuccess: (_r, sug) => { succeed(`${sug.name} price updated to ${money(sug.suggestedPaise)}.`); invalidate(); },
    onError: fail,
  });

  const downloadPoster = (offer: State["aiPack"]["offers"][number]) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080; canvas.height = 1080;
    const c = canvas.getContext("2d");
    if (!c) { fail(new Error("Poster could not be created in this browser.")); return; }
    c.fillStyle = "#102a4c"; c.fillRect(0, 0, 1080, 1080);
    c.fillStyle = "#ffffff"; c.fillRect(48, 48, 984, 984);
    c.fillStyle = "#173a66"; c.textAlign = "center";
    c.font = "700 54px sans-serif";
    c.fillText(data.settings.shopName.slice(0, 28), 540, 180);
    c.fillStyle = "#0e7c5b"; c.font = "800 72px sans-serif";
    c.fillText("SPECIAL OFFER", 540, 300);
    c.fillStyle = "#15263f"; c.font = "700 56px sans-serif";
    const words = offer.title.split(" ");
    let line = ""; let y = 440;
    for (const word of words) {
      if ((line + " " + word).trim().length > 24) { c.fillText(line.trim(), 540, y); y += 72; line = word; }
      else line += " " + word;
    }
    if (line.trim()) c.fillText(line.trim(), 540, y);
    if (offer.offerPaise > 0) {
      c.fillStyle = "#bf2a3f"; c.font = "800 110px sans-serif";
      c.fillText(money(offer.offerPaise), 540, y + 190);
      if (offer.normalPaise > offer.offerPaise) {
        c.fillStyle = "#5d6f86"; c.font = "600 48px sans-serif";
        c.fillText(`Normal price ${money(offer.normalPaise)}`, 540, y + 270);
      }
    }
    c.fillStyle = "#5d6f86"; c.font = "500 40px sans-serif";
    c.fillText("Limited stock — visit today!", 540, 950);
    canvas.toBlob((blob) => {
      if (!blob) { fail(new Error("Poster could not be created.")); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "offer-poster.png"; a.click();
      URL.revokeObjectURL(url);
      succeed("Offer poster downloaded. Share it on WhatsApp Status or print it for the shop.");
    }, "image/png");
  };

  const sections = [
    { id: "assistant", label: "AI Assistant" },
    { id: "vision", label: "Vision AI" },
    { id: "forecast", label: "Demand Forecast" },
    { id: "price", label: "Price AI" },
    { id: "credit", label: "Credit Risk" },
    { id: "alerts", label: "Mistake Alerts" },
    { id: "offers", label: "Offer AI" },
    { id: "customers", label: "Customer AI" },
  ];
  const go = (id: string) => {
    setSection(id);
    document.getElementById(`ai-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mt-5 space-y-5">
      <div className="rounded-2xl border border-[var(--border)] bg-[#102a4c] p-4 text-white sm:p-5">
        <h2 className="font-display flex items-center gap-2 text-lg font-semibold"><Sparkles size={20} /> Full AI Pack</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[#c7d8ee]">
          Assistant, Vision, Voice, Demand Forecast, Price, Credit Risk, Mistake Alerts, Offer and Customer AI —
          all calculated live from {data.settings.shopName}'s own sales, stock and credit data in this app.
          Photo recognition uses the app's built-in vision model and always asks you to review before saving.
          Suggestions are estimates, not guarantees.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {sections.map((s) => (
            <button key={s.id} type="button" onClick={() => go(s.id)}
              className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${section === s.id ? "bg-white text-[#102a4c]" : "bg-white/10 text-[#d7e5f5] hover:bg-white/20"}`}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1 + 3: AI Assistant chat with voice in/out */}
      <div id="ai-assistant" className="scroll-mt-4">
        <Panel title="AI Assistant" sub="Ask in English — Tanglish questions are also understood, and answers are always in English. Answers are calculated from this store's data; no external chat API. Voice works where your browser permits it; typing always works."
          right={
            <button type="button" className={btnGhost} aria-pressed={speak} onClick={() => setSpeak((v) => !v)}>
              {speak ? <Volume2 size={16} /> : <VolumeX size={16} />} {speak ? "Voice answer ON" : "Voice answer OFF"}
            </button>
          }>
          <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl bg-[#f2f5f9] p-3 sm:p-4" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.from === "you" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[75%] ${m.from === "you" ? "bg-[#173a66] text-white" : "border border-[var(--border)] bg-white text-[var(--text)]"}`}>
                  {m.from === "ai" ? <span className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#173a66]"><Bot size={13} /> Shop AI</span> : null}
                  <p>{m.text}</p>
                  {m.bullets && m.bullets.length ? (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px] text-[var(--dim)]">
                      {m.bullets.map((b, j) => <li key={j}>{b}</li>)}
                    </ul>
                  ) : null}
                </div>
              </div>
            ))}
            {ask.isPending ? <p className="text-sm font-medium text-[var(--dim)]">Shop AI is checking your data…</p> : null}
            <div ref={chatEndRef} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {CHIPS.map((chip) => (
              <button key={chip} type="button" disabled={ask.isPending} onClick={() => sendQuestion(chip)}
                className="rounded-full border border-[#205e9e]/40 bg-[#eef3fa] px-3 py-1.5 text-[13px] font-semibold text-[#173a66] hover:bg-[#dfeaf7] disabled:opacity-50">
                {chip}
              </button>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); sendQuestion(question); }}>
            <label className="sr-only" htmlFor="ai-question">Ask the AI assistant</label>
            <input id="ai-question" {...FIELDS.aiAssistant.question} className={inputCls} value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. How much Sugar should I reorder? / What is today's profit?" />
            <button type="button" className={btnGhost} aria-label="Ask by voice" onClick={voiceAsk} disabled={listening}>
              <Mic size={17} className={listening ? "animate-pulse text-[#bf2a3f]" : ""} />
              <span className="hidden sm:inline">{listening ? "Listening…" : "Voice"}</span>
            </button>
            <button type="submit" className={btnPrimary} disabled={ask.isPending} aria-label="Send question">
              <Send size={16} /> <span className="hidden sm:inline">Ask</span>
            </button>
          </form>
          {questionError ? <p role="alert" className="mt-2 text-sm font-medium text-[#a61e33]">{questionError}</p> : null}
          <p className="mt-2 text-xs text-[var(--dim)]">Voice billing is in the Billing tab (“rice 2 kg”). Here, voice asks questions and the answer can be spoken back.</p>
        </Panel>
      </div>

      {/* 2: Vision AI */}
      <div id="ai-vision" className="scroll-mt-4">
        <Panel title="Vision AI" sub="Photo recognition with mandatory review — nothing is saved until you confirm. Results depend on photo clarity; correct anything that looks wrong.">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-[var(--border)] p-4">
              <h3 className="flex items-center gap-2 font-semibold"><PackageSearch size={18} className="text-[#173a66]" /> Product photo</h3>
              <p className="mt-1 text-[13px] text-[var(--dim)]">Snap one product. AI names it, matches your inventory, and you confirm before stock changes.</p>
              <label className={`${btnPrimary} mt-3 w-full cursor-pointer`}>
                <Camera size={16} /> {scanProduct.isPending ? "Recognising…" : "Upload product photo"}
                <input type="file" accept="image/*" className="sr-only" aria-label="Upload product photo"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) scanProduct.mutate(f); e.target.value = ""; }} />
              </label>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-4">
              <h3 className="flex items-center gap-2 font-semibold"><Camera size={18} className="text-[#173a66]" /> Shelf photo count</h3>
              <p className="mt-1 text-[13px] text-[var(--dim)]">AI estimates visible shelf counts. You correct the numbers, then save as a stock audit.</p>
              <label className={`${btnPrimary} mt-3 w-full cursor-pointer`}>
                <Camera size={16} /> {scanShelf.isPending ? "Counting shelf…" : "Upload shelf photo"}
                <input type="file" accept="image/*" className="sr-only" aria-label="Upload shelf photo"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) scanShelf.mutate(f); e.target.value = ""; }} />
              </label>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-4">
              <h3 className="flex items-center gap-2 font-semibold"><Sparkles size={18} className="text-[#173a66]" /> Supplier bill photo</h3>
              <p className="mt-1 text-[13px] text-[var(--dim)]">Bill photo → items, prices and payable, with review before stock is added. This lives in Operations.</p>
              <button type="button" className={`${btnGhost} mt-3 w-full`} onClick={onGoOperations}>Open bill scan in Operations</button>
            </div>
          </div>

          {visionForm ? (
            <div className="mt-4 rounded-xl border border-[#205e9e]/35 bg-[#eef3fa] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">Review recognised product</h3>
                <Badge tone={visionForm.confidence >= 75 ? "green" : visionForm.confidence >= 45 ? "amber" : "red"}>Confidence {visionForm.confidence}%</Badge>
                {visionForm.matchedProductId
                  ? <Badge tone="blue">Matches: {visionForm.matchedProductName}</Badge>
                  : <Badge tone="grey">New product</Badge>}
              </div>
              {visionForm.note ? <p className="mt-1 text-[13px] text-[var(--dim)]">{visionForm.note}</p> : null}
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div><label className={labelCls} htmlFor="vision-name">Product name</label>
                  <input id="vision-name" {...FIELDS.addProduct.name} className={inputCls} value={visionForm.name}
                    onChange={(e) => setVisionForm({ ...visionForm, name: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="vision-cat">Category</label>
                  <input id="vision-cat" {...FIELDS.addProduct.category} className={inputCls} value={visionForm.category}
                    onChange={(e) => setVisionForm({ ...visionForm, category: e.target.value })} /></div>
                <div><label className={labelCls} htmlFor="vision-unit">Unit</label>
                  <input id="vision-unit" {...FIELDS.addProduct.unit} className={inputCls} value={visionForm.unit}
                    onChange={(e) => setVisionForm({ ...visionForm, unit: e.target.value })} /></div>
                {!visionForm.matchedProductId ? (
                  <>
                    <div><label className={labelCls} htmlFor="vision-buy">Buy price ₹</label>
                      <input id="vision-buy" {...FIELDS.addProduct.buyPriceRupees} className={inputCls} value={visionForm.buy}
                        onChange={(e) => setVisionForm({ ...visionForm, buy: e.target.value })} /></div>
                    <div><label className={labelCls} htmlFor="vision-sell">Sell price ₹</label>
                      <input id="vision-sell" {...FIELDS.addProduct.sellPriceRupees} className={inputCls} value={visionForm.sell}
                        onChange={(e) => setVisionForm({ ...visionForm, sell: e.target.value })} /></div>
                  </>
                ) : null}
                <div><label className={labelCls} htmlFor="vision-stock">{visionForm.matchedProductId ? "Units to add to stock" : "Opening stock"}</label>
                  <input id="vision-stock" {...FIELDS.addProduct.stockQty} className={inputCls} value={visionForm.stock}
                    onChange={(e) => setVisionForm({ ...visionForm, stock: e.target.value })} /></div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnPrimary} disabled={saveVisionProduct.isPending} onClick={() => saveVisionProduct.mutate()}>
                  {saveVisionProduct.isPending ? "Saving…" : visionForm.matchedProductId ? "Confirm & add stock" : "Confirm & create product"}
                </button>
                <button type="button" className={btnGhost} onClick={() => setVisionForm(null)}>Cancel</button>
              </div>
            </div>
          ) : null}

          {shelf ? (
            <div className="mt-4 rounded-xl border border-[#205e9e]/35 bg-[#eef3fa] p-4">
              <h3 className="font-semibold">Review shelf counts</h3>
              <p className="mt-1 text-[13px] text-[var(--dim)]">{shelf.note} Counts are visible-unit estimates — correct them before saving.</p>
              {shelf.items.length === 0 ? <p className="mt-2 text-sm font-medium">No products could be recognised in this photo. Try a clearer, closer shelf photo.</p> : (
                <ul className="mt-3 space-y-2">
                  {shelf.items.map((item, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 font-medium">{item.name}</span>
                      <Badge tone={item.confidence >= 75 ? "green" : item.confidence >= 45 ? "amber" : "red"}>{item.confidence}%</Badge>
                      {item.matchedProductId
                        ? <Badge tone="blue">System stock {qtyFmt(item.systemQty ?? 0)}</Badge>
                        : <Badge tone="grey">Not in inventory</Badge>}
                      <label className="flex items-center gap-1.5 text-[13px] font-medium">
                        Counted
                        <input aria-label={`Counted quantity for ${item.name}`} className="w-20 rounded-lg border border-[var(--border)] px-2 py-1.5 text-sm"
                          {...FIELDS.recordStockAudit.items.countedQty} value={item.count}
                          onChange={(e) => setShelf({ ...shelf, items: shelf.items.map((x, j) => j === i ? { ...x, count: e.target.value } : x) })} />
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <label className="mt-3 flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={shelfAdjust} onChange={(e) => setShelfAdjust(e.target.checked)} className="h-4 w-4" />
                Also adjust system stock to my confirmed counts
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnPrimary} disabled={saveShelfAudit.isPending} onClick={() => saveShelfAudit.mutate()}>
                  {saveShelfAudit.isPending ? "Saving…" : "Save as stock audit"}
                </button>
                <button type="button" className={btnGhost} onClick={() => setShelf(null)}>Cancel</button>
              </div>
            </div>
          ) : null}
        </Panel>
      </div>

      {/* 4: Demand forecast */}
      <div id="ai-forecast" className="scroll-mt-4">
        <Panel title="Demand Forecast AI" sub={`Next 7 and 30 days per product from the last 7 days of sales${ai.activeSeasonName ? `, with a ${ai.activeSeasonName} season boost (+25%) for seasonal categories` : ""}. Reorder plan covers 30 days.`}>
          {ai.forecast30.length === 0 ? <p className="text-sm text-[var(--dim)]">No sales in the last 7 days yet — create bills and the forecast will appear.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead><tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="py-2 pr-3">Product</th><th className="py-2 pr-3">Stock</th><th className="py-2 pr-3">Sold 7d</th>
                  <th className="py-2 pr-3">Next 7d</th><th className="py-2 pr-3">Next 30d</th><th className="py-2 pr-3">Reorder</th><th className="py-2">Supplier</th>
                </tr></thead>
                <tbody>
                  {ai.forecast30.map((f) => (
                    <tr key={f.productId} className="border-b border-[var(--border)]/60">
                      <td className="py-2.5 pr-3 font-medium">{f.name} {f.seasonFactor > 1 ? <Badge tone="amber">season +25%</Badge> : null}</td>
                      <td className="py-2.5 pr-3">{qtyFmt(f.stockQty)} {f.unit}{f.daysLeft !== null && f.daysLeft <= 7 ? <span className="block text-xs font-semibold text-[#a61e33]">~{f.daysLeft} days left</span> : null}</td>
                      <td className="py-2.5 pr-3">{qtyFmt(f.soldLast7)} {f.unit}</td>
                      <td className="py-2.5 pr-3 font-semibold">{qtyFmt(f.next7)} {f.unit}</td>
                      <td className="py-2.5 pr-3 font-semibold">{qtyFmt(f.next30)} {f.unit}</td>
                      <td className="py-2.5 pr-3">{f.reorderQty > 0 ? <Badge tone="red">{qtyFmt(f.reorderQty)} {f.unit}</Badge> : <Badge tone="green">Enough</Badge>}</td>
                      <td className="py-2.5 text-[var(--dim)]">{f.supplierName || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      {/* 5: Price AI */}
      <div id="ai-price" className="scroll-mt-4">
        <Panel title="Price AI" sub="Margin, sales speed, stock and expiry based suggestions. Impact is an estimate at last week's sales volume — you decide before applying.">
          {ai.priceSuggestions.length === 0 ? <p className="text-sm text-[var(--dim)]">Prices look balanced right now. No changes suggested.</p> : (
            <ul className="space-y-3">
              {ai.priceSuggestions.map((sug) => (
                <li key={sug.productId} className="rounded-xl border border-[var(--border)] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{sug.name}</span>
                    <Badge tone={sug.action.includes("discount") || sug.action.includes("Discount") || sug.action.includes("Clearance") ? "amber" : "blue"}>{sug.action}</Badge>
                    <span className="text-sm text-[var(--dim)]">{money(sug.sellPricePaise)} → <strong className="text-[#173a66]">{money(sug.suggestedPaise)}</strong> / {sug.unit} · margin {sug.marginPct}%</span>
                    <button type="button" className={`${btnGhost} ml-auto`} disabled={applyPrice.isPending} onClick={() => applyPrice.mutate(sug)}>
                      Apply {money(sug.suggestedPaise)}
                    </button>
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">{sug.reason}
                    {sug.estWeeklyImpactPaise !== 0 ? <> Estimated impact: <strong className={sug.estWeeklyImpactPaise > 0 ? "text-[#0b6e4f]" : "text-[#8a5200]"}>{sug.estWeeklyImpactPaise > 0 ? "+" : ""}{money(sug.estWeeklyImpactPaise)}/week</strong> at current volume (estimate).</> : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* 6: Credit risk */}
      <div id="ai-credit" className="scroll-mt-4">
        <Panel title="Credit Risk AI" sub="Risk score from due amount, overdue days, number of due bills and past repayments. Reminder opens WhatsApp — you press send.">
          {ai.creditRisk.length === 0 ? <p className="text-sm text-[var(--dim)]">No credit due right now. All credit is settled.</p> : (
            <ul className="space-y-3">
              {ai.creditRisk.map((c) => (
                <li key={c.name} className="rounded-xl border border-[var(--border)] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-2 font-semibold"><Wallet size={16} className="text-[#173a66]" /> {c.name}</span>
                    <Badge tone={c.level === "High" ? "red" : c.level === "Medium" ? "amber" : "green"}>{c.level} risk · {c.score}/100</Badge>
                    <span className="text-sm font-semibold">{money(c.totalDuePaise)} due</span>
                    <span className="text-[13px] text-[var(--dim)]">{c.dueBills} bill(s){c.overdueDays > 0 ? ` · ${c.overdueDays} days overdue` : ""} · {c.paymentsMade} repayment(s) before</span>
                    <a className={`${btnGhost} ml-auto`} href={waLink(c.phone, c.reminder)} target="_blank" rel="noreferrer">
                      <MessageCircle size={15} /> WhatsApp reminder
                    </a>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e7ecf3]" role="img" aria-label={`Risk score ${c.score} out of 100`}>
                    <div className={`h-full rounded-full ${c.level === "High" ? "bg-[#bf2a3f]" : c.level === "Medium" ? "bg-[#b96a00]" : "bg-[#0e7c5b]"}`} style={{ width: `${c.score}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* 7: Theft / mistake alerts */}
      <div id="ai-alerts" className="scroll-mt-4">
        <Panel title="Theft / Mistake Alert AI" sub="Unusual discounts, cancelled or loss bills, stock count mismatches and large adjustments from your audit trail. Review — an alert is a check, not proof.">
          {ai.anomalies.length === 0 ? (
            <p className="flex items-center gap-2 text-sm font-medium text-[#0b6e4f]"><ShieldAlert size={17} /> No alerts. Bills, discounts and stock counts look clean.</p>
          ) : (
            <ul className="space-y-2.5">
              {ai.anomalies.map((a) => (
                <li key={a.id} className="flex gap-3 rounded-xl border border-[var(--border)] p-3.5">
                  <AlertTriangle size={18} className={`mt-0.5 shrink-0 ${a.severity === "High" ? "text-[#bf2a3f]" : a.severity === "Medium" ? "text-[#b96a00]" : "text-[#205e9e]"}`} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{a.title}
                      <Badge tone={a.severity === "High" ? "red" : a.severity === "Medium" ? "amber" : "blue"}>{a.severity}</Badge>
                      <span className="text-xs font-medium text-[var(--dim)]">{new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(a.when))}</span>
                    </p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dim)]">{a.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* 8: Offer AI */}
      <div id="ai-offers" className="scroll-mt-4">
        <Panel title="Offer AI" sub="Combo and clearance offers from best sellers, slow/dead stock and expiry risk. Share on WhatsApp or download a poster for Status / shop display.">
          {ai.offers.length === 0 ? <p className="text-sm text-[var(--dim)]">No offer ideas right now — stock is moving well.</p> : (
            <div className="grid gap-3 md:grid-cols-2">
              {ai.offers.map((offer) => (
                <article key={offer.id} className="rounded-xl border border-[var(--border)] p-4">
                  <h3 className="flex items-center gap-2 font-semibold"><Gift size={17} className="text-[#0e7c5b]" /> {offer.title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">{offer.detail}</p>
                  {offer.offerPaise > 0 ? (
                    <p className="mt-2 text-sm">
                      {offer.normalPaise > offer.offerPaise ? <span className="mr-2 text-[var(--dim)] line-through">{money(offer.normalPaise)}</span> : null}
                      <strong className="text-lg text-[#a61e33]">{money(offer.offerPaise)}</strong>
                    </p>
                  ) : null}
                  <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-[#f2f5f9] p-3 font-sans text-[13px] leading-relaxed">{offer.message}</pre>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a className={btnPrimary} href={waLink("", offer.message)} target="_blank" rel="noreferrer">
                      <MessageCircle size={15} /> WhatsApp offer
                    </a>
                    <button type="button" className={btnGhost} onClick={() => downloadPoster(offer)}>
                      <Download size={15} /> Poster PNG
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* 9: Customer AI */}
      <div id="ai-customers" className="scroll-mt-4">
        <Panel title="Customer AI" sub="Regular, high-value and inactive customers from bill history, with a ready follow-up message. You send it — nothing goes automatically.">
          {ai.customerSegments.length === 0 ? <p className="text-sm text-[var(--dim)]">No named customers yet. Add customer names in billing to build segments.</p> : (
            <ul className="space-y-2.5">
              {ai.customerSegments.map((c) => (
                <li key={c.name} className="rounded-xl border border-[var(--border)] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-2 font-semibold"><Users size={16} className="text-[#173a66]" /> {c.name}</span>
                    <Badge tone={c.segment === "High value" ? "green" : c.segment.startsWith("Inactive") ? "red" : c.segment === "Regular" ? "blue" : "grey"}>{c.segment}</Badge>
                    <span className="text-[13px] text-[var(--dim)]">{c.visits} visit(s) · spent {money(c.spentPaise)} · last {c.lastDaysAgo === 0 ? "today" : `${c.lastDaysAgo} day(s) ago`}{c.points > 0 ? ` · ${c.points} points` : ""}</span>
                    <a className={`${btnGhost} ml-auto`} href={waLink(c.phone, c.followUp)} target="_blank" rel="noreferrer">
                      <MessageCircle size={15} /> Follow-up
                    </a>
                  </div>
                  <p className="mt-1 text-[13px] text-[var(--dim)]">{c.followUp}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 flex items-center gap-2 text-xs text-[var(--dim)]"><TrendingUp size={14} /> Segments update automatically as new bills are created.</p>
        </Panel>
      </div>
    </div>
  );
}
