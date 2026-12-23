import { useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, CheckCircle2, ClipboardCheck, Copy, Download, FileCode2, FileUp, Gift, Landmark, Lock,
  MessageCircle, PackageCheck, Plus, QrCode, Search, ShieldCheck, ShoppingCart,
  Sparkles, Trash2, Truck, Upload, Wallet,
} from "lucide-react";
import { bytesToBase64 } from "./local-sdk";
import { actionFields } from "./local-sdk";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { api, type ApiResponse } from "./api";
import { InstallAppPanel } from "./pwa";

type State = ApiResponse<typeof api, "getState">;
export type Role = "owner" | "cashier";

export const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: paise % 100 === 0 ? 0 : 2 }).format(paise / 100);
export const qtyFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
const dateFmt = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export const inputCls = "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[#205e9e] focus:ring-2 focus:ring-[#205e9e]/20 placeholder:text-[#8494a9]";
export const labelCls = "block text-[13px] font-semibold text-[var(--dim)] mb-1.5";
export const btnPrimary = "inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] shadow-sm hover:bg-[#1e4a7d] disabled:opacity-50";
export const btnGhost = "inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold text-[#15263f] shadow-sm hover:bg-[var(--surface2)] disabled:opacity-50";

export function Panel({ title, sub, right, children }: { title: string; sub?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-[0_1px_2px_rgba(16,42,80,.06),0_6px_20px_rgba(16,42,80,.05)]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[17px] font-semibold">{title}</h2>
          {sub ? <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dim)]">{sub}</p> : null}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

type Props = {
  data: State;
  role: Role;
  onLock: () => void;
  succeed: (msg: string) => void;
  fail: (e: unknown) => void;
  confirmAction: (title: string, body: string, actionLabel: string, run: () => void) => void;
  onSwitchStore: (id: number, name: string) => void;
};

export function AdvanceTab({ data, role, onLock, succeed, fail, confirmAction, onSwitchStore }: Props) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const done = (msg: string) => { succeed(msg); invalidate(); };

  // Shop settings
  const [shopName, setShopName] = useState<string | null>(null);
  const [upiId, setUpiId] = useState<string | null>(null);
  const saveSettings = useMutation({
    mutationFn: () => api.updateSettings({
      shopName: (shopName ?? data.settings.shopName).trim(),
      upiId: (upiId ?? data.settings.upiId).trim(),
    }),
    onSuccess: (r) => done(r.message), onError: fail,
  });

  // PIN change
  const [pinRole, setPinRole] = useState<Role>("cashier");
  const [currentOwnerPin, setCurrentOwnerPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const changePin = useMutation({
    mutationFn: () => api.changePin({ role: pinRole, currentOwnerPin, newPin }),
    onSuccess: (r) => { setCurrentOwnerPin(""); setNewPin(""); done(r.message); }, onError: fail,
  });

  // Purchase orders
  const lowStock = useMemo(() => data.products.filter((p) => p.stockQty <= p.reorderLevel), [data]);
  const [poSupplierId, setPoSupplierId] = useState("");
  const [poQty, setPoQty] = useState<Record<number, string>>({});
  const suggestedQty = (productId: number) => {
    const f = data.insights.forecast.find((x) => x.productId === productId);
    const p = data.products.find((x) => x.id === productId);
    if (f && f.reorderQty > 0) return f.reorderQty;
    if (p) return Math.max(1, Math.ceil(p.reorderLevel * 2 - p.stockQty));
    return 1;
  };
  const poProducts = poSupplierId
    ? data.products.filter((p) => p.supplierId === Number(poSupplierId))
    : lowStock;
  const poItems = poProducts
    .map((p) => ({ product: p, qty: Number(poQty[p.id] ?? "") || 0 }))
    .filter((l) => l.qty > 0);
  const poTotal = poItems.reduce((sum, l) => sum + Math.round(l.product.buyPricePaise * l.qty), 0);
  const createPo = useMutation({
    mutationFn: () => api.createPurchaseOrder({
      supplierId: Number(poSupplierId), note: "",
      items: poItems.map((l) => ({ productId: l.product.id, qty: l.qty })),
    }),
    onSuccess: (r) => { setPoQty({}); done(r.message); }, onError: fail,
  });
  const poStatus = useMutation({
    mutationFn: (args: { id: number; status: "sent" | "received" | "cancelled" }) => api.updatePurchaseOrderStatus(args),
    onSuccess: (r) => done(r.message), onError: fail,
  });
  function poWhatsappLink(po: State["purchaseOrders"][number]): string {
    const supplier = data.suppliers.find((s) => s.id === po.supplierId);
    const lines = [
      `*Purchase Order ${po.poNo}*`,
      `From: ${data.settings.shopName}`,
      `Supplier: ${po.supplierName}`,
      "----------------",
      ...po.items.map((i) => `${i.productName} — ${qtyFmt(i.qty)} ${i.unit} x ${money(i.buyPricePaise)} = ${money(i.lineTotalPaise)}`),
      "----------------",
      `*Total: ${money(po.totalPaise)}*`,
      "Please confirm availability and delivery time. Thank you!",
    ];
    const text = encodeURIComponent(lines.join("\n"));
    const digits = (supplier?.phone ?? "").replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    return phone.length >= 11 ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  }

  // Supplier payment book
  const [ledgerSupplierId, setLedgerSupplierId] = useState("");
  const [ledgerType, setLedgerType] = useState<"payable" | "payment">("payment");
  const [ledgerAmount, setLedgerAmount] = useState("");
  const [ledgerMethod, setLedgerMethod] = useState<"Cash" | "UPI" | "Card" | "Bank" | "Credit">("Cash");
  const [ledgerNote, setLedgerNote] = useState("");
  const addLedger = useMutation({
    mutationFn: () => api.addSupplierLedger({
      supplierId: Number(ledgerSupplierId), type: ledgerType,
      amountRupees: Number(ledgerAmount), method: ledgerMethod, note: ledgerNote.trim(),
    }),
    onSuccess: (r) => { setLedgerAmount(""); setLedgerNote(""); done(r.message); }, onError: fail,
  });

  // Supplier bill scan + review
  type ScanRow = { name: string; category: string; qty: string; unit: string; buy: string; sell: string };
  const [scanRows, setScanRows] = useState<ScanRow[]>([]);
  const [scanNote, setScanNote] = useState("");
  const [scanSupplierId, setScanSupplierId] = useState("");
  const [scanAddPayable, setScanAddPayable] = useState(true);
  const [scanBusy, setScanBusy] = useState(false);
  const scanFileRef = useRef<HTMLInputElement | null>(null);
  async function handleBillPhoto(file: File) {
    setScanBusy(true); setScanNote("");
    try {
      const { dataBase64, mimeType } = await imageToBase64(file);
      const result = await api.scanSupplierBill({ dataBase64, mimeType });
      setScanRows(result.items.map((i) => ({
        name: i.name, category: "General", qty: String(i.qty || 1), unit: i.unit || "pcs",
        buy: String(i.buyPriceRupees || ""), sell: String(i.sellPriceRupees || ""),
      })));
      const parts = [
        result.supplierName ? `Supplier on bill: ${result.supplierName}` : "",
        result.billDate ? `Bill date: ${result.billDate}` : "",
        result.totalRupees ? `Bill total read: ${money(Math.round(result.totalRupees * 100))}` : "",
        result.note,
      ].filter(Boolean);
      setScanNote(parts.join(" · ") || "Photo read complete. Please check every row before adding to stock.");
      if (result.items.length === 0) {
        setScanNote(`${parts.join(" · ")} No items could be read clearly. Add rows manually below — nothing was added to stock.`);
      }
    } catch (e) {
      fail(e);
      setScanNote("The photo could not be read. You can still type the bill items manually below.");
    } finally {
      setScanBusy(false);
    }
  }
  const importBill = useMutation({
    mutationFn: () => api.importSupplierBill({
      supplierId: scanSupplierId ? Number(scanSupplierId) : null,
      addPayable: scanAddPayable,
      items: scanRows.filter((r) => r.name.trim() && Number(r.qty) > 0).map((r) => ({
        name: r.name.trim(), category: r.category.trim() || "General", unit: r.unit.trim() || "pcs",
        qty: Number(r.qty), buyPriceRupees: Number(r.buy) || 0, sellPriceRupees: Number(r.sell) || 0,
      })),
    }),
    onSuccess: (r) => { setScanRows([]); setScanNote(""); done(r.message); }, onError: fail,
  });

  // Stock audit
  const [counted, setCounted] = useState<Record<number, string>>({});
  const [auditReason, setAuditReason] = useState("");
  const [auditResults, setAuditResults] = useState<{ productId: number; name: string; systemQty: number; countedQty: number; diffQty: number }[]>([]);
  const auditItems = data.products
    .filter((p) => counted[p.id] !== undefined && counted[p.id] !== "")
    .map((p) => ({ productId: p.id, countedQty: Number(counted[p.id]) }));
  const runAudit = useMutation({
    mutationFn: (adjust: boolean) => api.recordStockAudit({ adjust, reason: auditReason.trim(), items: auditItems }),
    onSuccess: (r) => { setAuditResults(r.results); done(r.message); }, onError: fail,
  });

  // Backup
  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const exportBackup = useMutation({
    mutationFn: () => api.exportBackup({}),
    onSuccess: (r) => { download(r.filename, r.json, "application/json"); done("Backup file downloaded. Keep it safe — it contains all shop data."); },
    onError: fail,
  });
  const importBackup = useMutation({
    mutationFn: (json: string) => api.importBackup({ json }),
    onSuccess: (r) => done(r.message), onError: fail,
  });
  // Source code viewer (owner-only, enforced on the server too).
  // Files are loaded on demand and shown in the app — no ZIP.
  type SourceFile = { path: string; content: string };
  const [sourceFiles, setSourceFiles] = useState<SourceFile[]>([]);
  const [sourceGeneratedAt, setSourceGeneratedAt] = useState("");
  const [selectedSourcePath, setSelectedSourcePath] = useState("");
  const [sourceSearch, setSourceSearch] = useState("");
  const loadSource = useMutation({
    mutationFn: () => api.exportSourceCode({}),
    onSuccess: (r) => {
      setSourceFiles(r.files);
      setSourceGeneratedAt(r.generatedAt);
      setSelectedSourcePath(r.files.find((f) => f.path === "README.md")?.path ?? r.files[0]?.path ?? "");
      succeed(`Source code loaded: ${r.files.length} files. Select any file to view, copy or download it.`);
    },
    onError: fail,
  });
  const visibleSourceFiles = sourceFiles.filter((f) =>
    f.path.toLowerCase().includes(sourceSearch.trim().toLowerCase()));
  // Clean modular structure for a human developer: each file belongs to one
  // module. The current runtime is a prototype/demo stack — ARCHITECTURE.md
  // marks exactly where the real framework, database, env vars and
  // deployment plug in. Demo data is separate from this code structure.
  const sourceModules: { title: string; desc: string; match: (path: string) => boolean }[] = [
    { title: "README / Setup", desc: "Start here — setup, architecture and where the real stack plugs in",
      match: (path) => path === "README.md" || path === "ARCHITECTURE.md" || path === "package.json" || path === "space.json"
        || path.endsWith("tsconfig.json") || path === "tsconfig.base.json" || path.startsWith("scripts/")
        || path === "client/index.html" || path === "client/build.mjs" },
    { title: "Frontend", desc: "React UI — dashboard, billing, Operations, widget, styles",
      match: (path) => path.startsWith("client/") && path !== "client/src/AiPack.tsx" },
    { title: "Backend / API", desc: "Server actions & business logic — plug in your real API framework here",
      match: (path) => path.startsWith("server/") && path !== "server/src/schema.ts" },
    { title: "Database / Schema", desc: "Data model + migrations — connect your real database here",
      match: (path) => path === "server/src/schema.ts" || path.startsWith("drizzle/") },
    { title: "AI Logic", desc: "AI Pack UI + in-app calculations — plug in a real AI provider here",
      match: (path) => path === "client/src/AiPack.tsx" },
  ];
  // Each file appears in exactly one module: its first match above.
  const groupedSourceFiles = sourceModules
    .map((m, idx) => ({
      ...m,
      files: visibleSourceFiles.filter((f) =>
        m.match(f.path) && !sourceModules.slice(0, idx).some((earlier) => earlier.match(f.path))),
    }))
    .filter((m) => m.files.length > 0);
  const selectedSourceFile = sourceFiles.find((f) => f.path === selectedSourcePath) ?? null;
  const sourceTotalKb = Math.max(1, Math.round(sourceFiles.reduce((s, f) => s + f.content.length, 0) / 1024));
  async function copySourceFile(file: SourceFile) {
    try {
      await navigator.clipboard.writeText(file.content);
      succeed(`Copied ${file.path} (${file.content.split("\n").length} lines) to clipboard.`);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = file.content;
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) succeed(`Copied ${file.path} (${file.content.split("\n").length} lines) to clipboard.`);
      else fail(new Error("Copy was blocked by the browser. Use Download File instead."));
    }
  }
  function downloadSourceFile(file: SourceFile) {
    const name = file.path.split("/").pop() ?? "source.txt";
    download(name, file.content, "text/plain;charset=utf-8");
    succeed(`Downloaded ${file.path}.`);
  }
  async function handleBackupFile(file: File) {
    const text = await file.text();
    confirmAction(
      "Restore this backup?",
      `Restoring "${file.name}" will replace ALL current products, bills, suppliers, credit and settings with the backup data. This cannot be undone.`,
      "Restore Backup",
      () => importBackup.mutate(text),
    );
  }

  return (
    <div className="mt-5 space-y-5">
      <StoresPanel data={data} onSwitchStore={onSwitchStore} succeed={succeed} fail={fail} confirmAction={confirmAction} />
      <InstallAppPanel />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Supplier Balance Due", value: money(data.summary.supplierBalancePaise), sub: "Payable to all suppliers", icon: <Wallet size={20} /> },
          { label: "Open Purchase Orders", value: String(data.summary.openPoCount), sub: "Draft or sent, not received", icon: <ShoppingCart size={20} /> },
          { label: "Loyalty Points Outstanding", value: String(data.summary.totalPointsOutstanding), sub: "1 point = ₹1 discount", icon: <Gift size={20} /> },
          { label: "This Month GST (included)", value: money(data.gstMonthly[0]?.gstPaise ?? 0), sub: data.gstMonthly[0] ? `${data.gstMonthly[0].month} · CGST + SGST` : "No sales yet", icon: <Landmark size={20} /> },
        ].map((c) => (
          <article key={c.label} className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[0_1px_2px_rgba(16,42,80,.05)] sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{c.label}</p>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0e7c5b]/15 text-[#0b6e4f]">{c.icon}</span>
            </div>
            <p className="font-display mt-2 text-[26px] font-semibold leading-none">{c.value}</p>
            <p className="mt-1 text-sm text-[var(--dim)]">{c.sub}</p>
          </article>
        ))}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Staff Login & PIN Lock" sub="Owner has full access. Cashier can use Billing and view stock only."
          right={<span className="inline-flex items-center gap-1.5 rounded-full bg-[#0e7c5b]/12 px-3 py-1.5 text-xs font-semibold text-[#0b6e4f]"><ShieldCheck size={14} /> {role === "owner" ? "Owner" : "Cashier"} logged in</span>}>
          {!data.settings.pinsChanged ? (
            <p className="rounded-2xl border border-[#b96a00]/40 bg-[#b96a00]/10 px-4 py-3 text-sm font-semibold text-[#7c4a00]">
Demo PINs are still active. Change both PINs below before real shop use — do not share them with customers.
            </p>
          ) : (
            <p className="rounded-2xl bg-[#f2f5f9] px-4 py-3 text-sm font-semibold text-[var(--dim)]">PINs have been changed from the demo defaults.</p>
          )}
          <button type="button" className={`${btnGhost} mt-3 w-full`} onClick={onLock}><Lock size={16} /> Lock Now / Switch Staff</button>
          <form className="mt-4 space-y-3" onSubmit={(e) => {
            e.preventDefault();
            if (!/^\d{4,8}$/.test(newPin)) { fail(new Error("New PIN must be 4 to 8 digits.")); return; }
            changePin.mutate();
          }}>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls} htmlFor="pin-role">Change PIN for</label>
                <select id="pin-role" aria-label="Change PIN for" className={inputCls} value={pinRole} onChange={(e) => setPinRole(e.target.value as Role)}>
                  <option value="owner">Owner</option><option value="cashier">Cashier</option>
                </select></div>
              <div><label className={labelCls} htmlFor="pin-new">New PIN (4-8 digits)</label>
                <input id="pin-new" {...FIELDS.changePin.newPin} aria-label="New PIN" className={inputCls} inputMode="numeric" placeholder="New PIN" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))} /></div>
            </div>
            <div><label className={labelCls} htmlFor="pin-current">Current Owner PIN (to confirm)</label>
              <input id="pin-current" {...FIELDS.changePin.currentOwnerPin} aria-label="Current owner PIN" className={inputCls} inputMode="numeric" placeholder="Current owner PIN" value={currentOwnerPin} onChange={(e) => setCurrentOwnerPin(e.target.value.replace(/\D/g, ""))} /></div>
            <button type="submit" className={`${btnPrimary} w-full`} disabled={changePin.isPending}>{changePin.isPending ? "Changing…" : "Change PIN"}</button>
          </form>
        </Panel>

        <Panel title="Shop Settings & UPI QR" sub="The bill QR code is generated for the exact bill amount. Payment happens in the customer's UPI app — this software does not process payments."
          right={<span className="grid h-9 w-9 place-items-center rounded-xl bg-[#205e9e]/18 text-[#1a548f]"><QrCode size={18} /></span>}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveSettings.mutate(); }}>
            <div><label className={labelCls} htmlFor="shop-name">Shop Name</label>
              <input id="shop-name" {...FIELDS.updateSettings.shopName} aria-label="Shop name" className={inputCls} value={shopName ?? data.settings.shopName} onChange={(e) => setShopName(e.target.value)} /></div>
            <div><label className={labelCls} htmlFor="shop-upi">Shop UPI ID</label>
              <input id="shop-upi" {...FIELDS.updateSettings.upiId} aria-label="Shop UPI ID" className={inputCls} placeholder="yourshop@okbank" value={upiId ?? data.settings.upiId} onChange={(e) => setUpiId(e.target.value)} /></div>
            {(upiId ?? data.settings.upiId) === "demo-shop@upi" ? (
              <p className="rounded-xl bg-[#b96a00]/12 px-3 py-2 text-sm font-semibold text-[#7c4a00]">This is a demo UPI ID. Enter your real shop UPI ID before taking payments.</p>
            ) : null}
            <button type="submit" className={`${btnPrimary} w-full`} disabled={saveSettings.isPending}>{saveSettings.isPending ? "Saving…" : "Save Shop Settings"}</button>
            <p className="text-xs text-[var(--dim)]">In Billing, choose Payment = UPI (or finish any bill) to see the QR code for the exact amount.</p>
          </form>
        </Panel>
      </div>

      <Panel title="Purchase Orders" sub="Create an order from low-stock / reorder suggestions, send it to the supplier on WhatsApp, then mark it received to add stock."
        right={<span className="rounded-full bg-[#bf2a3f] px-2.5 py-1 text-xs font-semibold text-white">{lowStock.length} low stock</span>}>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <div><label className={labelCls} htmlFor="po-supplier">Supplier</label>
            <select id="po-supplier" aria-label="Purchase order supplier" className={inputCls} value={poSupplierId} onChange={(e) => { setPoSupplierId(e.target.value); setPoQty({}); }}>
              <option value="">Select supplier…</option>
              {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.lowStockCount} low stock)</option>)}
            </select></div>
          <button type="button" className={`${btnGhost} self-end`} disabled={!poSupplierId}
            onClick={() => {
              const next: Record<number, string> = {};
              for (const p of poProducts) if (p.stockQty <= p.reorderLevel) next[p.id] = String(suggestedQty(p.id));
              setPoQty(next);
              if (Object.keys(next).length === 0) fail(new Error("No low-stock products for this supplier. Enter quantities manually."));
            }}>
            <Sparkles size={16} /> Auto-fill from Low Stock
          </button>
        </div>
        {poSupplierId ? (
          poProducts.length === 0 ? <p className="mt-3 text-sm text-[var(--dim)]">No products are linked to this supplier yet. Set the supplier in Edit Product.</p> : (
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {poProducts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="min-w-[170px] flex-1">
                    <p className="text-sm font-bold">{p.name}</p>
                    <p className="text-xs text-[var(--dim)]">Stock {qtyFmt(p.stockQty)} {p.unit} · Buy {money(p.buyPricePaise)}/{p.unit} · Suggested {qtyFmt(suggestedQty(p.id))} {p.unit}</p>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <span className="sr-only">Order quantity for {p.name}</span>
                    <input aria-label={`Order quantity for ${p.name}`} className={`${inputCls} w-24`} inputMode="decimal" placeholder="0"
                      value={poQty[p.id] ?? ""} onChange={(e) => setPoQty({ ...poQty, [p.id]: e.target.value })} />
                    <span className="text-[var(--dim)]">{p.unit}</span>
                  </label>
                  <strong className="w-24 text-right text-sm">{money(Math.round(p.buyPricePaise * (Number(poQty[p.id]) || 0)))}</strong>
                </li>
              ))}
            </ul>
          )
        ) : <p className="mt-3 text-sm text-[var(--dim)]">Select a supplier to see their products and suggested order quantities.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold">Order total: <span className="font-display text-lg text-[#0b6e4f]">{money(poTotal)}</span></p>
          <button type="button" className={`${btnPrimary} ml-auto`} disabled={!poSupplierId || poItems.length === 0 || createPo.isPending}
            onClick={() => createPo.mutate()}>
            <ShoppingCart size={16} /> {createPo.isPending ? "Creating…" : "Create Purchase Order"}
          </button>
        </div>

        {data.purchaseOrders.length > 0 ? (
          <ul className="mt-5 space-y-3">
            {data.purchaseOrders.slice(0, 10).map((po) => (
              <li key={po.id} className="rounded-2xl border border-[var(--border)] bg-[#f2f5f9] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Truck size={18} className="text-[#1a548f]" />
                  <p className="font-bold">{po.poNo} · {po.supplierName}</p>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    po.status === "received" ? "bg-[#0e7c5b]/15 text-[#0b6e4f]"
                    : po.status === "cancelled" ? "bg-[#bf2a3f]/15 text-[#a61e33]"
                    : po.status === "sent" ? "bg-[#205e9e]/20 text-[#1a548f]" : "bg-[#b96a00]/15 text-[#8a5200]"}`}>
                    {po.status === "draft" ? "Draft" : po.status === "sent" ? "Sent" : po.status === "received" ? "Received" : "Cancelled"}
                  </span>
                  <span className="text-xs text-[var(--dim)]">{dateFmt(po.createdAt)}</span>
                  <strong className="ml-auto">{money(po.totalPaise)}</strong>
                </div>
                <p className="mt-1.5 text-sm text-[var(--dim)]">
                  {po.items.map((i) => `${i.productName} × ${qtyFmt(i.qty)} ${i.unit}`).join(" · ")}
                </p>
                {po.status === "draft" || po.status === "sent" ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={poWhatsappLink(po)} target="_blank" rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#178a4c] px-3 py-2 text-xs font-semibold text-[#ffffff]">
                      <MessageCircle size={14} /> Send Order on WhatsApp
                    </a>
                    {po.status === "draft" ? (
                      <button type="button" className="rounded-lg bg-[#205e9e]/20 px-3 py-2 text-xs font-semibold text-[#1a548f]"
                        onClick={() => poStatus.mutate({ id: po.id, status: "sent" })}>Mark Sent</button>
                    ) : null}
                    <button type="button" className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)]"
                      onClick={() => confirmAction(`Receive ${po.poNo}?`, "Stock will increase for every item and the order total will be added to the supplier payable balance.", "Receive Order",
                        () => poStatus.mutate({ id: po.id, status: "received" }))}>
                      <PackageCheck size={14} /> Mark Received — Add Stock
                    </button>
                    <button type="button" className="rounded-lg bg-[#bf2a3f]/12 px-3 py-2 text-xs font-semibold text-[#a61e33]"
                      onClick={() => poStatus.mutate({ id: po.id, status: "cancelled" })}>Cancel Order</button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-sm text-[var(--dim)]">No purchase orders yet.</p>}
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Supplier Payment Book" sub="Track how much you have to pay each supplier and record payments.">
          <ul className="space-y-2.5">
            {data.suppliers.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f2f5f9] px-4 py-3">
                <div className="min-w-[160px] flex-1">
                  <p className="font-bold">{s.name}</p>
                  <p className="text-xs text-[var(--dim)]">Payable {money(s.payablePaise)} · Paid {money(s.paidPaise)}</p>
                </div>
                {s.balancePaise > 0
                  ? <span className="rounded-full bg-[#b96a00]/15 px-3 py-1 text-sm font-semibold text-[#8a5200]">Due {money(s.balancePaise)}</span>
                  : <span className="rounded-full bg-[#0e7c5b]/12 px-3 py-1 text-sm font-semibold text-[#0b6e4f]">Settled</span>}
                <button type="button" aria-label={`Record payment for ${s.name}`} className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]"
                  onClick={() => { setLedgerSupplierId(String(s.id)); setLedgerType("payment"); setLedgerAmount(s.balancePaise > 0 ? String(s.balancePaise / 100) : ""); }}>
                  Pay
                </button>
              </li>
            ))}
          </ul>
          {data.suppliers.length === 0 ? <p className="text-sm text-[var(--dim)]">Add a supplier first in the Suppliers tab.</p> : null}
          <form className="mt-4 space-y-3" onSubmit={(e) => {
            e.preventDefault();
            if (!ledgerSupplierId) { fail(new Error("Select a supplier.")); return; }
            if (!ledgerAmount || Number(ledgerAmount) <= 0) { fail(new Error("Enter the amount.")); return; }
            addLedger.mutate();
          }}>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls} htmlFor="ledger-supplier">Supplier</label>
                <select id="ledger-supplier" aria-label="Ledger supplier" className={inputCls} value={ledgerSupplierId} onChange={(e) => setLedgerSupplierId(e.target.value)}>
                  <option value="">Select supplier…</option>
                  {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select></div>
              <div><label className={labelCls} htmlFor="ledger-type">Entry Type</label>
                <select id="ledger-type" aria-label="Entry type" className={inputCls} value={ledgerType} onChange={(e) => setLedgerType(e.target.value as typeof ledgerType)}>
                  <option value="payment">Payment to supplier</option>
                  <option value="payable">Add payable amount</option>
                </select></div>
              <div><label className={labelCls} htmlFor="ledger-amount">Amount ₹</label>
                <input id="ledger-amount" {...FIELDS.addSupplierLedger.amountRupees} aria-label="Ledger amount" className={inputCls} inputMode="decimal" placeholder="1000" value={ledgerAmount} onChange={(e) => setLedgerAmount(e.target.value)} /></div>
              <div><label className={labelCls} htmlFor="ledger-method">Method</label>
                <select id="ledger-method" aria-label="Ledger method" className={inputCls} value={ledgerMethod} onChange={(e) => setLedgerMethod(e.target.value as typeof ledgerMethod)}>
                  <option>Cash</option><option>UPI</option><option>Card</option><option>Bank</option><option>Credit</option>
                </select></div>
            </div>
            <div><label className={labelCls} htmlFor="ledger-note">Note (optional)</label>
              <input id="ledger-note" {...FIELDS.addSupplierLedger.note} aria-label="Ledger note" className={inputCls} placeholder="e.g. Weekly stock payment" value={ledgerNote} onChange={(e) => setLedgerNote(e.target.value)} /></div>
            <button type="submit" className={`${btnPrimary} w-full`} disabled={addLedger.isPending}>
              {addLedger.isPending ? "Saving…" : ledgerType === "payment" ? "Record Supplier Payment" : "Add Payable Amount"}
            </button>
          </form>
          {data.supplierLedger.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {data.supplierLedger.slice(0, 8).map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f2f5f9] px-3.5 py-2.5 text-sm">
                  <span className="min-w-[150px] flex-1 font-semibold">{l.supplierName}</span>
                  <span className="text-xs text-[var(--dim)]">{l.method}{l.note ? ` · ${l.note}` : ""} · {dateFmt(l.createdAt)}</span>
                  <strong className={l.type === "payment" ? "text-[#0b6e4f]" : "text-[#8a5200]"}>
                    {l.type === "payment" ? "−" : "+"}{money(l.amountPaise)} {l.type === "payment" ? "paid" : "payable"}
                  </strong>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>

        <Panel title="Supplier Bill Scan" sub="Upload or take a photo of a supplier bill. Items are read for your review — nothing is added to stock until you check and confirm. You can also type items manually.">
          <input ref={scanFileRef} type="file" accept="image/*" className="hidden" aria-label="Upload supplier bill photo"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleBillPhoto(f); e.target.value = ""; }} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={scanBusy} onClick={() => scanFileRef.current?.click()}>
              <FileUp size={16} /> {scanBusy ? "Reading bill photo…" : "Upload / Take Bill Photo"}
            </button>
            <button type="button" className={btnGhost}
              onClick={() => setScanRows([...scanRows, { name: "", category: "General", qty: "1", unit: "pcs", buy: "", sell: "" }])}>
              <Plus size={16} /> Add Item Manually
            </button>
          </div>
          {scanNote ? <p role="status" className="mt-3 rounded-2xl bg-[#205e9e]/10 px-4 py-3 text-sm font-semibold text-[#1a548f]">{scanNote}</p> : null}
          {scanRows.length > 0 ? (
            <>
              <p className="mt-4 text-sm font-semibold">Review items — correct anything wrong before adding:</p>
              <ul className="mt-2 space-y-2.5">
                {scanRows.map((row, i) => (
                  <li key={i} className="rounded-2xl border border-[var(--border)] bg-[#f2f5f9] p-3">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <label className="col-span-2 sm:col-span-1"><span className={labelCls}>Product</span>
                        <input aria-label={`Bill item ${i + 1} name`} className={inputCls} value={row.name}
                          onChange={(e) => setScanRows(scanRows.map((r, j) => j === i ? { ...r, name: e.target.value } : r))} /></label>
                      <label><span className={labelCls}>Qty</span>
                        <input aria-label={`Bill item ${i + 1} quantity`} className={inputCls} inputMode="decimal" value={row.qty}
                          onChange={(e) => setScanRows(scanRows.map((r, j) => j === i ? { ...r, qty: e.target.value } : r))} /></label>
                      <label><span className={labelCls}>Unit</span>
                        <input aria-label={`Bill item ${i + 1} unit`} className={inputCls} value={row.unit}
                          onChange={(e) => setScanRows(scanRows.map((r, j) => j === i ? { ...r, unit: e.target.value } : r))} /></label>
                      <label><span className={labelCls}>Buy ₹</span>
                        <input aria-label={`Bill item ${i + 1} buy price`} className={inputCls} inputMode="decimal" value={row.buy}
                          onChange={(e) => setScanRows(scanRows.map((r, j) => j === i ? { ...r, buy: e.target.value } : r))} /></label>
                      <label><span className={labelCls}>Sell ₹</span>
                        <input aria-label={`Bill item ${i + 1} sell price`} className={inputCls} inputMode="decimal" placeholder="Optional" value={row.sell}
                          onChange={(e) => setScanRows(scanRows.map((r, j) => j === i ? { ...r, sell: e.target.value } : r))} /></label>
                      <label><span className={labelCls}>Category</span>
                        <input aria-label={`Bill item ${i + 1} category`} className={inputCls} value={row.category}
                          onChange={(e) => setScanRows(scanRows.map((r, j) => j === i ? { ...r, category: e.target.value } : r))} /></label>
                    </div>
                    <button type="button" aria-label={`Remove bill item ${i + 1}`} className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#bf2a3f]/12 px-2.5 py-1.5 text-xs font-semibold text-[#a61e33]"
                      onClick={() => setScanRows(scanRows.filter((_, j) => j !== i))}>
                      <Trash2 size={13} /> Remove
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div><label className={labelCls} htmlFor="scan-supplier">Supplier</label>
                  <select id="scan-supplier" aria-label="Bill supplier" className={inputCls} value={scanSupplierId} onChange={(e) => setScanSupplierId(e.target.value)}>
                    <option value="">No supplier</option>
                    {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select></div>
                <label className="flex items-center gap-2.5 self-end rounded-xl bg-[#f2f5f9] px-3.5 py-3 text-sm font-semibold">
                  <input type="checkbox" aria-label="Add bill total to supplier payable" checked={scanAddPayable} onChange={(e) => setScanAddPayable(e.target.checked)} className="h-5 w-5 accent-[#0e7c5b]" />
                  Add bill total to supplier payable
                </label>
              </div>
              <p className="mt-3 text-sm font-bold">
                Bill value: {money(scanRows.reduce((sum, r) => sum + Math.round((Number(r.buy) || 0) * 100 * (Number(r.qty) || 0)), 0))}
              </p>
              <button type="button" className={`${btnPrimary} mt-2 w-full py-3`} disabled={importBill.isPending}
                onClick={() => {
                  const valid = scanRows.filter((r) => r.name.trim() && Number(r.qty) > 0);
                  if (valid.length === 0) { fail(new Error("Add at least one item with a name and quantity.")); return; }
                  importBill.mutate();
                }}>
                <CheckCircle2 size={17} /> {importBill.isPending ? "Adding to stock…" : "Confirm — Add Items to Stock"}
              </button>
            </>
          ) : (
            <p className="mt-3 text-sm text-[var(--dim)]">No bill items yet. Upload a photo or add items manually. Photo reading quality depends on image clarity — always review before confirming.</p>
          )}
        </Panel>
      </div>

      <Panel title="Stock Audit" sub="Count the physical stock in the shop, enter it here, and see mismatches against system stock. Adjust only if you are sure."
        right={<span className="grid h-9 w-9 place-items-center rounded-xl bg-[#b96a00]/15 text-[#8a5200]"><ClipboardCheck size={18} /></span>}>
        <div className="grid gap-2.5 md:grid-cols-2">
          {data.products.map((p) => {
            const value = counted[p.id] ?? "";
            const diff = value === "" ? null : Math.round((Number(value) - p.stockQty) * 100) / 100;
            return (
              <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-[#f2f5f9] px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{p.name}</p>
                  <p className="text-xs text-[var(--dim)]">System stock: {qtyFmt(p.stockQty)} {p.unit}</p>
                </div>
                {diff !== null && !Number.isNaN(diff) ? (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${diff === 0 ? "bg-[#0e7c5b]/12 text-[#0b6e4f]" : "bg-[#bf2a3f]/15 text-[#a61e33]"}`}>
                    {diff === 0 ? "Match" : `${diff > 0 ? "+" : ""}${qtyFmt(diff)} diff`}
                  </span>
                ) : null}
                <label className="flex items-center gap-1.5">
                  <span className="sr-only">Counted stock for {p.name}</span>
                  <input aria-label={`Counted stock for ${p.name}`} className={`${inputCls} w-24`} inputMode="decimal" placeholder="Counted"
                    value={value} onChange={(e) => setCounted({ ...counted, [p.id]: e.target.value })} />
                  <span className="text-xs text-[var(--dim)]">{p.unit}</span>
                </label>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className={labelCls} htmlFor="audit-reason">Audit Reason / Note</label>
            <input id="audit-reason" {...FIELDS.recordStockAudit.reason} aria-label="Audit reason" className={inputCls} placeholder="e.g. Monthly physical count" value={auditReason} onChange={(e) => setAuditReason(e.target.value)} />
          </div>
          <button type="button" className={btnGhost} disabled={auditItems.length === 0 || runAudit.isPending}
            onClick={() => runAudit.mutate(false)}>
            Check Mismatch Only ({auditItems.length})
          </button>
          <button type="button" className={btnPrimary} disabled={auditItems.length === 0 || runAudit.isPending}
            onClick={() => confirmAction("Adjust stock to counted quantity?", "System stock will be changed to the counted quantity for every mismatch. An audit log entry is saved.", "Adjust Stock",
              () => runAudit.mutate(true))}>
            <ClipboardCheck size={16} /> Adjust Stock to Count
          </button>
        </div>
        {auditResults.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {auditResults.map((r) => (
              <li key={r.productId} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f2f5f9] px-3.5 py-2.5 text-sm">
                {r.diffQty === 0
                  ? <CheckCircle2 size={16} className="text-[#0b6e4f]" />
                  : <AlertTriangle size={16} className="text-[#a61e33]" />}
                <span className="min-w-[150px] flex-1 font-semibold">{r.name}</span>
                <span className="text-[var(--dim)]">System {qtyFmt(r.systemQty)} · Counted {qtyFmt(r.countedQty)}</span>
                <strong className={r.diffQty === 0 ? "text-[#0b6e4f]" : "text-[#a61e33]"}>
                  {r.diffQty === 0 ? "Match" : `${r.diffQty > 0 ? "+" : ""}${qtyFmt(r.diffQty)}`}
                </strong>
              </li>
            ))}
          </ul>
        ) : null}
        {data.stockAudits.length > 0 ? (
          <>
            <p className="mt-5 text-sm font-semibold">Recent Audit Log</p>
            <ul className="mt-2 space-y-2">
              {data.stockAudits.slice(0, 8).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f2f5f9] px-3.5 py-2.5 text-sm">
                  <span className="min-w-[150px] flex-1 font-semibold">{a.productName}</span>
                  <span className="text-xs text-[var(--dim)]">System {qtyFmt(a.systemQty)} → Counted {qtyFmt(a.countedQty)} · {a.reason} · {dateFmt(a.createdAt)}</span>
                  <strong className={a.diffQty === 0 ? "text-[#0b6e4f]" : "text-[#a61e33]"}>
                    {a.diffQty === 0 ? "Match" : `${a.diffQty > 0 ? "+" : ""}${qtyFmt(a.diffQty)}`}{a.adjusted ? " · adjusted" : ""}
                  </strong>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <GstPanel data={data} />
        <LoyaltyPanel data={data} />
      </div>

      <FestivalPanel data={data} />

      <Panel title="Backup & Restore" sub="Export all shop data to a file, or restore from a previous backup. Restore replaces current data, so it always asks for confirmation."
        right={<span className="grid h-9 w-9 place-items-center rounded-xl bg-[#205e9e]/18 text-[#1a548f]"><Download size={18} /></span>}>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={btnPrimary} disabled={exportBackup.isPending} onClick={() => exportBackup.mutate()}>
            <Download size={16} /> {exportBackup.isPending ? "Preparing…" : "Download Full Backup (JSON)"}
          </button>
          <button type="button" className={btnGhost} onClick={() => {
            const rows = [["Product", "Category", "SKU", "Barcode", "GST %", "Unit", "Buy Price", "Sell Price", "Stock", "Supplier"],
              ...data.products.map((p) => [p.name, p.category, p.sku, p.barcode, p.gstRatePct, p.unit, p.buyPricePaise / 100, p.sellPricePaise / 100, p.stockQty, p.supplierName])];
            download("products.csv", rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n"), "text/csv");
            done("Products CSV downloaded.");
          }}>
            <Download size={16} /> Products CSV
          </button>
          <button type="button" className={btnGhost} onClick={() => {
            const rows = [["Bill No", "Date", "Customer", "Payment", "Status", "Total", "GST Included", "Profit", "Points Earned", "Points Redeemed"],
              ...data.bills.map((b) => [b.billNo, dateFmt(b.createdAt), b.customerName, b.paymentMethod, b.status, b.totalPaise / 100, b.gstPaise / 100, b.profitPaise / 100, b.pointsEarned, b.pointsRedeemed])];
            download("sales.csv", rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n"), "text/csv");
            done("Sales CSV downloaded.");
          }}>
            <Download size={16} /> Sales CSV
          </button>
          <input ref={backupFileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Choose backup file to restore"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleBackupFile(f); e.target.value = ""; }} />
          <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#b96a00]/50 bg-[#b96a00]/10 px-4 py-2.5 text-sm font-semibold text-[#8a5200]"
            disabled={importBackup.isPending} onClick={() => backupFileRef.current?.click()}>
            <Upload size={16} /> {importBackup.isPending ? "Restoring…" : "Restore from Backup File"}
          </button>
        </div>
        <p className="mt-3 text-sm text-[var(--dim)]">
          Backup includes products, suppliers, bills, credit book, purchase orders, supplier payments, audits, loyalty points and settings.
          Take a backup before resetting demo data or restoring.
        </p>
      </Panel>

      <Panel title="Source Code" sub="Owner only. View the complete source code here in the app, organised as clean modules — Frontend, Backend/API, Database/Schema, AI Logic and README/Setup — so a human developer can plug in the real production stack. No ZIP: open any file, copy its code, or download that single file."
        right={<span className="inline-flex items-center gap-1.5 rounded-full bg-[#0e7c5b]/12 px-3 py-1.5 text-xs font-semibold text-[#0b6e4f]"><ShieldCheck size={14} /> Owner only</span>}>
        <p className="rounded-2xl bg-[#f2f5f9] px-4 py-3 text-sm text-[var(--dim)]">
          Code structure only — live shop data and demo database records are kept separate and are not included, and staff PIN values are replaced with placeholders.
          The current runtime is a prototype/demo stack, not the production stack: open ARCHITECTURE.md for exactly where a human developer plugs in the real framework, database connection, environment variables and deployment.
          Use Backup above if you want to save shop data.
        </p>
        {sourceFiles.length === 0 ? (
          <button type="button" className={`${btnPrimary} mt-4 w-full py-3 sm:w-auto sm:px-6`}
            disabled={loadSource.isPending} onClick={() => loadSource.mutate()}>
            <FileCode2 size={17} /> {loadSource.isPending ? "Loading source code…" : "View Full Source Code"}
          </button>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="text-sm font-bold">
                {sourceFiles.length} files · {sourceTotalKb} KB
                {sourceGeneratedAt ? <span className="font-semibold text-[var(--dim)]"> · snapshot {dateFmt(sourceGeneratedAt)}</span> : null}
              </p>
              <button type="button" className={`${btnGhost} ml-auto`} disabled={loadSource.isPending}
                onClick={() => loadSource.mutate()}>
                {loadSource.isPending ? "Reloading…" : "Reload"}
              </button>
            </div>
            <div className="relative mt-3">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
              <input aria-label="Search source files" className={`${inputCls} pl-9`} placeholder="Search files — e.g. App.tsx, actions, schema, sql"
                value={sourceSearch} onChange={(e) => setSourceSearch(e.target.value)} />
            </div>
            <div className="mt-3 grid items-start gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
              <div aria-label="Source files" className="max-h-80 overflow-y-auto rounded-2xl border border-[var(--border)] bg-white lg:max-h-[560px]">
                {groupedSourceFiles.map((group) => (
                  <div key={group.title}>
                    <div className="sticky top-0 border-b border-[var(--border)] bg-[#e7ecf3] px-3 py-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#173a66]">{group.title}</p>
                      <p className="text-[11px] leading-snug text-[var(--dim)]">{group.desc}</p>
                    </div>
                    <ul className="divide-y divide-[var(--border)]">
                      {group.files.map((f) => (
                        <li key={f.path}>
                          <button type="button" aria-label={`View ${f.path}`}
                            aria-pressed={f.path === selectedSourcePath}
                            className={`flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] ${f.path === selectedSourcePath ? "bg-[#173a66] font-semibold text-white" : "hover:bg-[var(--surface2)]"}`}
                            onClick={() => setSelectedSourcePath(f.path)}>
                            <FileCode2 size={15} className="shrink-0" />
                            <span className="min-w-0 flex-1 break-all font-mono">{f.path}</span>
                            <span className={`shrink-0 text-[11px] ${f.path === selectedSourcePath ? "text-[#c9dcf2]" : "text-[var(--dim)]"}`}>
                              {Math.max(1, Math.round(f.content.length / 1024))} KB
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {visibleSourceFiles.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-[var(--dim)]">No files match “{sourceSearch}”.</p>
                ) : null}
              </div>
              {selectedSourceFile ? (
                <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-white">
                  <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[#f2f5f9] px-3.5 py-2.5">
                    <p className="min-w-0 flex-1 break-all font-mono text-[13px] font-bold">{selectedSourceFile.path}</p>
                    <span className="text-xs font-semibold text-[var(--dim)]">
                      {selectedSourceFile.content.split("\n").length} lines
                    </span>
                    <button type="button" className={btnGhost} aria-label={`Copy code of ${selectedSourceFile.path}`}
                      onClick={() => void copySourceFile(selectedSourceFile)}>
                      <Copy size={15} /> Copy Code
                    </button>
                    <button type="button" className={btnGhost} aria-label={`Download ${selectedSourceFile.path}`}
                      onClick={() => downloadSourceFile(selectedSourceFile)}>
                      <Download size={15} /> Download File
                    </button>
                  </div>
                  <pre aria-label={`Code of ${selectedSourceFile.path}`}
                    className="max-h-[480px] overflow-auto whitespace-pre p-3.5 font-mono text-xs leading-relaxed text-[#15263f] lg:max-h-[560px]">{selectedSourceFile.content}</pre>
                </div>
              ) : (
                <p className="rounded-2xl bg-[#f2f5f9] px-4 py-6 text-sm text-[var(--dim)]">Select a file from the list to view its full code.</p>
              )}
            </div>
            <p className="mt-3 text-sm text-[var(--dim)]">
              Keep the code safe like a backup — anyone with it can run their own copy of the software.
            </p>
          </>
        )}
      </Panel>
    </div>
  );
}

export function GstPanel({ data }: { data: State }) {
  const exportGst = () => {
    const rows = [["Month", "Bills", "Sales", "GST Included", "CGST", "SGST", "Profit", "Profit Margin %"],
      ...data.gstMonthly.map((g) => [g.month, g.bills, g.salesPaise / 100, g.gstPaise / 100, g.cgstPaise / 100, g.sgstPaise / 100, g.profitPaise / 100,
        g.salesPaise > 0 ? Math.round((g.profitPaise / g.salesPaise) * 1000) / 10 : 0])];
    download("gst-profit-report.csv", rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n"), "text/csv");
  };
  return (
    <Panel title="GST + Profit / Loss Report" sub="Monthly summary. Prices are treated as GST-inclusive; GST portion is split into CGST and SGST. Set each product's GST % in Edit Product."
      right={<button type="button" className={btnGhost} onClick={exportGst}><Download size={15} /> Export CSV</button>}>
      {data.gstMonthly.length === 0 ? <p className="text-sm text-[var(--dim)]">No sales yet. GST report will appear after bills are created.</p> : (
        <ul className="space-y-2.5">
          {data.gstMonthly.map((g) => (
            <li key={g.month} className="rounded-2xl bg-[#f2f5f9] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-display">{g.month}</strong>
                <span className="text-xs text-[var(--dim)]">{g.bills} bills</span>
                <span className="ml-auto text-sm font-bold">Sales {money(g.salesPaise)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span>GST included <strong className="text-[#1a548f]">{money(g.gstPaise)}</strong></span>
                <span className="text-[var(--dim)]">CGST {money(g.cgstPaise)} · SGST {money(g.sgstPaise)}</span>
                <span>Profit <strong className={g.profitPaise >= 0 ? "text-[#0b6e4f]" : "text-[#a61e33]"}>{money(g.profitPaise)}</strong>
                  {g.salesPaise > 0 ? <span className="text-[var(--dim)]"> ({Math.round((g.profitPaise / g.salesPaise) * 1000) / 10}% margin)</span> : null}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-[var(--dim)]">This is a shop summary for your records, not a GST filing. Confirm rates and filing with your accountant.</p>
    </Panel>
  );
}

export function LoyaltyPanel({ data }: { data: State }) {
  const withPoints = data.customers.filter((c) => c.pointsBalance > 0).sort((a, b) => b.pointsBalance - a.pointsBalance);
  return (
    <Panel title="Customer Loyalty Points" sub="Customers earn 1 point for every ₹100 billed. 1 point = ₹1 discount when redeemed in Billing. Enter the customer's name while billing to earn points."
      right={<span className="rounded-full bg-[#b96a00]/15 px-3 py-1.5 text-xs font-semibold text-[#8a5200]">{data.summary.totalPointsOutstanding} points outstanding</span>}>
      {withPoints.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">No points yet. Create a bill with a customer name (not Walk-in) and points will be added automatically.</p>
      ) : (
        <ul className="space-y-2.5">
          {withPoints.map((c) => (
            <li key={`${c.id}-${c.name}`} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f2f5f9] px-4 py-3">
              <Gift size={18} className="text-[#8a5200]" />
              <div className="min-w-[150px] flex-1">
                <p className="font-bold">{c.name}</p>
                <p className="text-xs text-[var(--dim)]">{c.phone || "No phone"} · Total billed {money(c.totalBilledPaise)}</p>
              </div>
              <span className="rounded-full bg-[#b96a00]/15 px-3 py-1 text-sm font-semibold text-[#8a5200]">{c.pointsBalance} points = {money(c.pointsBalance * 100)}</span>
            </li>
          ))}
        </ul>
      )}
      {data.pointsHistory.length > 0 ? (
        <>
          <p className="mt-4 text-sm font-semibold">Recent Points History</p>
          <ul className="mt-2 space-y-2">
            {data.pointsHistory.slice(0, 8).map((pl) => (
              <li key={pl.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f2f5f9] px-3.5 py-2.5 text-sm">
                <span className="min-w-[140px] flex-1 font-semibold">{pl.customerName}</span>
                <span className="text-xs text-[var(--dim)]">{pl.billNo} · {pl.reason} · {dateFmt(pl.createdAt)}</span>
                <strong className={pl.pointsChange >= 0 ? "text-[#0b6e4f]" : "text-[#8a5200]"}>
                  {pl.pointsChange >= 0 ? "+" : ""}{pl.pointsChange} pts
                </strong>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Panel>
  );
}

export function FestivalPanel({ data }: { data: State }) {
  return (
    <Panel title="Festival & Season Smart Suggestions" sub="Season planning based on the calendar plus your current stock. These are suggestions, not guarantees — festival dates like Ramzan and Diwali change every year."
      right={<span className="grid h-9 w-9 place-items-center rounded-xl bg-[#b96a00]/15 text-[#8a5200]"><Sparkles size={18} /></span>}>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.festival.map((f) => (
          <article key={f.name} className={`rounded-2xl border p-4 ${f.active ? "border-[#b96a00]/50 bg-[#b96a00]/8" : "border-[var(--border)] bg-[#f2f5f9]"}`}>
            <div className="flex items-center gap-2">
              <p className="font-display font-bold">{f.name}</p>
              {f.active ? <span className="rounded-full bg-[#b96a00] px-2 py-0.5 text-[10px] font-semibold text-white">SEASON NEAR</span> : null}
            </div>
            <p className="mt-0.5 text-xs font-semibold text-[var(--dim)]">{f.when} · {f.productCount} related products in your shop</p>
            <p className="mt-2 text-sm font-semibold">{f.status}</p>
            <p className="mt-1.5 text-sm text-[var(--dim)]">{f.tip}</p>
            {f.lowStockItems.length > 0 ? (
              <p className="mt-2 rounded-xl bg-[#bf2a3f]/10 px-3 py-2 text-xs font-bold text-[#7f1d2d]">
                Low stock now: {f.lowStockItems.join(", ")}
              </p>
            ) : (
              <p className="mt-2 rounded-xl bg-[#0e7c5b]/10 px-3 py-2 text-xs font-bold text-[#0b6e4f]">Related stock looks OK right now.</p>
            )}
          </article>
        ))}
      </div>
    </Panel>
  );
}

async function imageToBase64(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap) {
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx2d = canvas.getContext("2d");
    if (ctx2d) {
      ctx2d.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      return { dataBase64: dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg" };
    }
  }
  const buffer = await file.arrayBuffer();
  const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
  return { dataBase64: bytesToBase64(new Uint8Array(buffer)), mimeType };
}

export function StoresPanel({ data, onSwitchStore, succeed, fail, confirmAction }: {
  data: State;
  onSwitchStore: (id: number, name: string) => void;
  succeed: (msg: string) => void;
  fail: (e: unknown) => void;
  confirmAction: (title: string, body: string, actionLabel: string, run: () => void) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ name: "", address: "", phone: "", upiId: "" });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [storeFormError, setStoreFormError] = useState("");
  const filtered = data.stores.filter((st) =>
    `${st.name} ${st.address} ${st.phone}`.toLowerCase().includes(search.toLowerCase()));
  const addStore = useMutation({
    mutationFn: async () => editingId
      ? await api.updateStore({ id: editingId, ...form, name: form.name.trim() })
      : await api.addStore({ ...form, name: form.name.trim() }),
    onSuccess: (r) => {
      setForm({ name: "", address: "", phone: "", upiId: "" }); setEditingId(null);
      succeed(r.message); invalidate();
      if ("id" in r && typeof r.id === "number") onSwitchStore(r.id, form.name.trim());
    },
    onError: fail,
  });
  const deleteStore = useMutation({
    mutationFn: (id: number) => api.deleteStore({ id }),
    onSuccess: (r) => { succeed(r.message); invalidate(); },
    onError: fail,
  });
  return (
    <Panel title={`Stores (${data.stores.length} of ${data.maxStores})`}
      sub="Designed for up to 100 stores. Every store has separate products, stock, bills, credit book, suppliers, purchase orders and reports — switching stores never mixes data."
      right={<span className="rounded-full bg-[#0e7c5b]/12 px-3 py-1.5 text-xs font-semibold text-[#0b6e4f]">{data.maxStores - data.stores.length} slots left</span>}>
      <div className="mb-3 h-2.5 rounded-full bg-[#f2f5f9]" role="img" aria-label={`${data.stores.length} of ${data.maxStores} stores used`}>
        <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${Math.min(100, (data.stores.length / data.maxStores) * 100)}%` }} />
      </div>
      <label className="block">
        <span className="sr-only">Search stores</span>
        <input aria-label="Search stores" className={inputCls} placeholder="Search stores by name, address or phone…"
          value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {filtered.map((st) => {
          const current = st.id === data.currentStoreId;
          return (
            <li key={st.id} className={`rounded-2xl border p-4 ${current ? "border-[var(--accent)] bg-[#0e7c5b]/8" : "border-[var(--border)] bg-[#f2f5f9]"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-display font-bold">{st.name}</p>
                {st.isDemo ? <span className="rounded-full bg-[#b96a00]/15 px-2 py-0.5 text-[10px] font-semibold text-[#8a5200]">DEMO</span> : null}
                {current ? <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--on-accent)]">CURRENT STORE</span> : null}
              </div>
              <p className="mt-1 text-xs text-[var(--dim)]">
                {st.address || "No address"}{st.phone ? ` · ${st.phone}` : ""}{st.upiId ? ` · UPI ${st.upiId}` : ""}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-bold">
                <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1">{st.productCount} products</span>
                <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1">Today {money(st.todaySalesPaise)}</span>
                <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1">Total sales {money(st.totalSalesPaise)}</span>
                {st.lowStockCount > 0 ? <span className="rounded-full bg-[#bf2a3f]/15 px-2.5 py-1 text-[#a61e33]">{st.lowStockCount} low stock</span> : null}
                {st.creditDuePaise > 0 ? <span className="rounded-full bg-[#b96a00]/15 px-2.5 py-1 text-[#8a5200]">Credit due {money(st.creditDuePaise)}</span> : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {!current ? (
                  <button type="button" aria-label={`Switch to ${st.name}`} className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)]"
                    onClick={() => onSwitchStore(st.id, st.name)}>Switch to This Store</button>
                ) : null}
                <button type="button" aria-label={`Edit store ${st.name}`} className="rounded-lg bg-[var(--surface2)] px-3 py-2 text-xs font-semibold"
                  onClick={() => { setEditingId(st.id); setForm({ name: st.name, address: st.address, phone: st.phone, upiId: st.upiId }); }}>
                  Edit
                </button>
                {!current ? (
                  <button type="button" aria-label={`Delete store ${st.name}`} className="rounded-lg bg-[#bf2a3f]/12 px-3 py-2 text-xs font-semibold text-[#a61e33]"
                    onClick={() => confirmAction(`Delete store "${st.name}"?`, "Only empty stores can be deleted. A store with products or bills will be refused.", "Delete Store",
                      () => deleteStore.mutate(st.id))}>
                    Delete
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {filtered.length === 0 ? <p className="mt-3 text-sm text-[var(--dim)]">No stores match this search.</p> : null}
      <form className="mt-5 space-y-3 rounded-2xl border border-[var(--border)] bg-[#f2f5f9] p-4" onSubmit={(e) => {
        e.preventDefault();
        if (!form.name.trim()) { setStoreFormError("Enter the store name."); return; }
        setStoreFormError("");
        addStore.mutate();
      }}>
        <p className="font-display font-bold">{editingId ? "Edit Store" : "Add New Store"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={labelCls} htmlFor="store-name">Store Name *</label>
            <input id="store-name" {...FIELDS.addStore.name} className={inputCls} placeholder="e.g. Nellai Store — Branch 2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="store-phone">Phone</label>
            <input id="store-phone" {...FIELDS.addStore.phone} className={inputCls} placeholder="Phone number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="store-address">Address</label>
            <input id="store-address" {...FIELDS.addStore.address} className={inputCls} placeholder="Store address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="store-upi">Store UPI ID</label>
            <input id="store-upi" {...FIELDS.addStore.upiId} className={inputCls} placeholder="storename@okbank" value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} /></div>
        </div>
        {storeFormError ? <p role="alert" className="text-sm font-semibold text-[#a61e33]">{storeFormError}</p> : null}
        <div className="flex gap-2">
          {editingId ? (
            <button type="button" className={btnGhost} onClick={() => { setEditingId(null); setForm({ name: "", address: "", phone: "", upiId: "" }); }}>Cancel Edit</button>
          ) : null}
          <button type="submit" className={`${btnPrimary} flex-1`} disabled={addStore.isPending || (!editingId && data.stores.length >= data.maxStores)}>
            <Plus size={16} /> {addStore.isPending ? "Saving…" : editingId ? "Save Store Changes" : data.stores.length >= data.maxStores ? `Store Limit Reached (${data.maxStores})` : "Add Store & Switch to It"}
          </button>
        </div>
      </form>
    </Panel>
  );
}
