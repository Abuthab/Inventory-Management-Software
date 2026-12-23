import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, ArrowDown, ArrowDownCircle, ArrowRight, ArrowUp, ArrowUpCircle, Banknote, BarChart3, Bell, BookOpenCheck, Box, Boxes, CalendarClock,
  CalendarDays, CheckCircle2, ChevronDown, CreditCard, Database, Download, Gift, HelpCircle, LayoutGrid, Lock, MessageCircle, Mic, Minus, PackageX,
  Pencil, Phone, Plus, Printer, QrCode, ReceiptText, RefreshCw, ScanBarcode, Settings, SlidersHorizontal, Search, ShieldCheck, ShoppingCart, Sparkles, Store,
  Trash2, TrendingUp, Truck, X,
} from "lucide-react";
import { actionFields } from "./local-sdk";
import type { Actions } from "../../server/src/actions";
import { QRCodeSVG } from "qrcode.react";
import { api, type ApiResponse } from "./api";
import { AdvanceTab, FestivalPanel, GstPanel, LoyaltyPanel, type Role } from "./Advance";
import { AiPackTab } from "./AiPack";
import { InstallAppBanner } from "./pwa";

const FIELDS = actionFields<typeof Actions>();
type State = ApiResponse<typeof api, "getState">;
type Product = State["products"][number];
type Bill = State["bills"][number];
type Tab = "dashboard" | "products" | "billing" | "credit" | "insights" | "ai" | "suppliers" | "reports" | "advance";

const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: paise % 100 === 0 ? 0 : 2 }).format(paise / 100);
const qtyFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
const dateFmt = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const timeFmt = (ts: number) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(ts));

function stockStatus(p: Product): { label: string; cls: string } {
  if (p.stockQty <= 0) return { label: "Out of Stock", cls: "bg-[#bf2a3f]/15 text-[#a61e33] border-[#bf2a3f]/40" };
  if (p.stockQty <= p.reorderLevel) return { label: "Low Stock", cls: "bg-[#b96a00]/15 text-[#8a5200] border-[#b96a00]/40" };
  return { label: "Stock OK", cls: "bg-[#0e7c5b]/15 text-[#0b6e4f] border-[#0e7c5b]/40" };
}

const TILE_TONES = [
  "bg-[#e8f0fe] text-[#1a56db]", "bg-[#fdecec] text-[#c81e1e]", "bg-[#fef3c7] text-[#b45309]",
  "bg-[#e0f2fe] text-[#0369a1]", "bg-[#dcfce7] text-[#15803d]", "bg-[#ede9fe] text-[#6d28d9]",
];
function productTile(p: Product): string {
  let h = 0;
  for (const ch of p.category + p.name) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return TILE_TONES[h % TILE_TONES.length] ?? TILE_TONES[0]!;
}
function expiryBadge(p: Product): { label: string; cls: string } | null {
  if (p.daysToExpiry === null) return null;
  if (p.daysToExpiry < 0) return { label: `Expired ${Math.abs(p.daysToExpiry)}d ago`, cls: "bg-[#bf2a3f]/18 text-[#a61e33] border-[#bf2a3f]/50" };
  if (p.daysToExpiry === 0) return { label: "Expiry Today!", cls: "bg-[#bf2a3f]/18 text-[#a61e33] border-[#bf2a3f]/50" };
  if (p.daysToExpiry <= 7) return { label: `Expires in ${p.daysToExpiry}d`, cls: "bg-[#b96a00]/15 text-[#8a5200] border-[#b96a00]/40" };
  if (p.daysToExpiry <= 30) return { label: `Expiry ${p.daysToExpiry}d`, cls: "bg-[#205e9e]/15 text-[#1a548f] border-[#205e9e]/40" };
  return null;
}
const dateOnlyFmt = (key: string) =>
  key ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${key}T00:00:00`)) : "";
function whatsappBillLink(b: Bill): string {
  const lines = [
    "*General Store — Bill*",
    `Bill No: ${b.billNo}`,
    `Date: ${dateFmt(b.createdAt)}`,
    `Customer: ${b.customerName}`,
    "----------------",
    ...b.items.map((i) => `${i.productName} x ${qtyFmt(i.qty)} = ${money(i.lineTotalPaise)}`),
    "----------------",
  ];
  if (b.discountPaise > 0) lines.push(`Discount: -${money(b.discountPaise)}`);
  lines.push(`*Total: ${money(b.totalPaise)}* (${b.paymentMethod})`);
  if (b.gstPaise > 0) lines.push(`GST included: ${money(b.gstPaise)}`);
  if (b.pointsRedeemed > 0) lines.push(`Loyalty points redeemed: ${b.pointsRedeemed} (-${money(b.pointsRedeemed * 100)})`);
  if (b.pointsEarned > 0) lines.push(`Loyalty points earned: ${b.pointsEarned}`);
  if (b.duePaise > 0) lines.push(`Paid: ${money(b.amountPaidPaise)} · Balance credit due: ${money(b.duePaise)}${b.dueDate ? ` · Due: ${dateOnlyFmt(b.dueDate)}` : ""}`);
  lines.push("Thank you! Please visit again.");
  const text = encodeURIComponent(lines.join("\n"));
  const digits = b.customerPhone.replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits;
  return phone.length >= 11 ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

const inputCls = "w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[#205e9e] focus:ring-2 focus:ring-[#205e9e]/20 placeholder:text-[#8494a9]";
const labelCls = "block text-[13px] font-semibold text-[var(--dim)] mb-1.5";
const btnPrimary = "inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] shadow-sm hover:bg-[#1e4a7d] disabled:opacity-50";
const btnGhost = "inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold text-[#15263f] shadow-sm hover:bg-[var(--surface2)] disabled:opacity-50";

function Panel({ title, sub, right, children }: { title: string; sub?: string; right?: ReactNode; children: ReactNode }) {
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

function SalesChart({ data }: { data: State["salesByDay"] }) {
  const max = Math.max(1, ...data.map((d) => d.salesPaise));
  const niceMax = Math.ceil(max / 300000) * 300000 || 300000;
  return (
    <div>
      <div className="relative" role="img" aria-label={`Last 7 days sales chart. Highest day ${money(max)}.`}>
        <div className="pointer-events-none absolute inset-x-8 top-6 bottom-8 flex flex-col justify-between">
          {[1, 0.75, 0.5, 0.25, 0].map((f) => (
            <div key={f} className="border-t border-dashed border-[#e3eaf4]" />
          ))}
        </div>
        <div className="flex">
          <div className="flex w-8 shrink-0 flex-col justify-between pb-8 pt-1 text-right text-[10px] font-medium text-[var(--dim)]">
            {[1, 0.75, 0.5, 0.25, 0].map((f) => (
              <span key={f}>{f === 0 ? "₹0" : `₹${((niceMax * f) / 100000).toFixed(1).replace(/\.0$/, "")}k`}</span>
            ))}
          </div>
          <div className="flex h-52 flex-1 items-end gap-1.5 pl-2 sm:gap-3">
            {data.map((d, i) => {
              const today = i === data.length - 1;
              return (
                <div key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                  <span className={`whitespace-nowrap rounded-md px-1 py-0.5 text-[10px] font-bold sm:text-[11px] ${today ? "bg-[#0a2a52] text-white" : "text-[#33506f]"}`}>
                    {d.salesPaise ? money(d.salesPaise) : "₹0"}
                  </span>
                  <div
                    className={`w-full max-w-10 rounded-t-[4px] transition-all duration-500 ${today ? "bg-gradient-to-t from-[#0b4ea2] to-[#2f7fe0]" : "bg-gradient-to-t from-[#7fb0e8] to-[#b9d4f5]"}`}
                    style={{ height: `${Math.max(2, (d.salesPaise / niceMax) * 72)}%` }}
                  />
                  <span className={`text-[11px] font-semibold ${today ? "text-[#0a2a52]" : "text-[var(--dim)]"}`}>{today ? "Today" : d.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="mt-2 text-[13px] text-[var(--dim)]">
        7 days total <strong className="text-[var(--text)]">{money(data.reduce((sum, d) => sum + d.salesPaise, 0))}</strong>
        {" · "}Profit <strong className="text-[#0b6e4f]">{money(data.reduce((sum, d) => sum + d.profitPaise, 0))}</strong>
      </p>
    </div>
  );
}

type ProductForm = {
  name: string; category: string; sku: string; unit: string;
  buy: string; sell: string; stock: string; reorder: string; supplierId: string;
  barcode: string; expiryDate: string; gstRatePct: string;
};
const emptyProductForm: ProductForm = { name: "", category: "Grocery", sku: "", unit: "pcs", buy: "", sell: "", stock: "", reorder: "5", supplierId: "", barcode: "", expiryDate: "", gstRatePct: "5" };

export function App() {
  const queryClient = useQueryClient();
  const [role, setRole] = useState<Role | null>(() => {
    try { const r = sessionStorage.getItem("shop-role"); return r === "owner" || r === "cashier" ? r : null; } catch { return null; }
  });
  // Before PIN unlock only lock-screen metadata is loaded. Shop data
  // (getState) is requested only with a verified staff session.
  const lockState = useQuery({
    queryKey: ["lock-state"],
    queryFn: () => api.getLockState({}),
    enabled: !role,
    refetchInterval: 30000,
  });
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    enabled: !!role,
    refetchInterval: 3000,
    refetchOnWindowFocus: true,
  });
  const data = state.data;
  const [tab, setTab] = useState<Tab>("dashboard");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [billSearch, setBillSearch] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [payment, setPayment] = useState<"Cash" | "UPI" | "Card" | "Credit">("Cash");
  const [discount, setDiscount] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [customerForm, setCustomerForm] = useState({ name: "", phone: "", note: "" });
  const [payBill, setPayBill] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"Cash" | "UPI" | "Card">("Cash");
  const [lastBillId, setLastBillId] = useState<number | null>(null);
  const [productModal, setProductModal] = useState<{ mode: "add" } | { mode: "edit"; product: Product } | null>(null);
  const [productForm, setProductForm] = useState<ProductForm>(emptyProductForm);
  const [formError, setFormError] = useState("");
  const [adjust, setAdjust] = useState<{ product: Product; mode: "in" | "out" } | null>(null);
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [supplierForm, setSupplierForm] = useState({ name: "", phone: "", address: "", category: "Grocery" });
  const [confirm, setConfirm] = useState<{ title: string; body: string; actionLabel: string; run: () => void } | null>(null);
  const [flashed, setFlashed] = useState<Set<number>>(new Set());
  const [pointsToRedeem, setPointsToRedeem] = useState("");
  const [voiceText, setVoiceText] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [dashBillSearch, setDashBillSearch] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const globalSearchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        globalSearchRef.current?.focus();
        globalSearchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [listening, setListening] = useState(false);
  const prevStock = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    if (!data) return;
    const changed = new Set<number>();
    for (const p of data.products) {
      const prev = prevStock.current.get(p.id);
      if (prev !== undefined && prev !== p.stockQty) changed.add(p.id);
      prevStock.current.set(p.id, p.stockQty);
    }
    if (changed.size) {
      setFlashed(changed);
      const t = setTimeout(() => setFlashed(new Set()), 1400);
      return () => clearTimeout(t);
    }
  }, [data]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  function switchStore(id: number, name: string) {
    try { localStorage.setItem("shop-store-id", String(id)); } catch { /* ignore */ }
    setCart({}); setLastBillId(null); setTab("dashboard");
    setNotice(`Switched to ${name}. Products, stock, bills and reports now show this store only.`);
    void queryClient.invalidateQueries({ queryKey: ["state"] });
  }
  useEffect(() => {
    if (role && state.error && /session expired/i.test(state.error.message)) {
      setRole(null);
      try { sessionStorage.removeItem("shop-role"); sessionStorage.removeItem("shop-auth"); } catch { /* ignore */ }
    }
  }, [role, state.error]);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
  const succeed = (msg: string) => { setError(""); setNotice(msg); invalidate(); };

  const seed = useMutation({ mutationFn: () => api.seedDemo({}), onSuccess: () => succeed("Demo data loaded."), onError: fail });
  const reset = useMutation({ mutationFn: () => api.resetDemo({}), onSuccess: (r) => { setCart({}); setLastBillId(null); succeed(r.message); }, onError: fail });
  const saveProduct = useMutation({
    mutationFn: async () => {
      const payload = {
        name: productForm.name.trim(), category: productForm.category.trim(), sku: productForm.sku.trim(),
        unit: productForm.unit.trim(), buyPriceRupees: Number(productForm.buy) || 0,
        sellPriceRupees: Number(productForm.sell) || 0, stockQty: Number(productForm.stock) || 0,
        reorderLevel: Number(productForm.reorder) || 0,
        supplierId: productForm.supplierId ? Number(productForm.supplierId) : null,
        barcode: productForm.barcode.trim(), expiryDate: productForm.expiryDate, gstRatePct: Number(productForm.gstRatePct) || 0,
      };
      if (productModal?.mode === "edit") return api.updateProduct({ id: productModal.product.id, ...payload });
      return api.addProduct(payload);
    },
    onSuccess: () => { setProductModal(null); succeed(productModal?.mode === "edit" ? "Product updated. Dashboard updated live." : "Product added. Dashboard updated live."); },
    onError: fail,
  });
  const deleteProduct = useMutation({ mutationFn: (id: number) => api.deleteProduct({ id }), onSuccess: (r) => succeed(r.message), onError: fail });
  const adjustStock = useMutation({
    mutationFn: () => api.adjustStock({
      productId: adjust?.product.id ?? 0, mode: adjust?.mode ?? "in",
      qty: Number(adjustQty), reason: adjustReason.trim(),
    }),
    onSuccess: (r) => {
      const name = adjust?.product.name ?? "Product";
      const unit = adjust?.product.unit ?? "";
      setAdjust(null); setAdjustQty(""); setAdjustReason("");
      succeed(`${name} stock is now ${qtyFmt(r.stockQty)} ${unit}. Updated live.`);
    },
    onError: fail,
  });
  const addSupplier = useMutation({
    mutationFn: () => api.addSupplier({ ...supplierForm, name: supplierForm.name.trim() }),
    onSuccess: () => { setSupplierForm({ name: "", phone: "", address: "", category: "Grocery" }); succeed("Supplier added."); },
    onError: fail,
  });
  const deleteSupplier = useMutation({ mutationFn: (id: number) => api.deleteSupplier({ id }), onSuccess: (r) => succeed(r.message), onError: fail });
  const createBill = useMutation({
    mutationFn: () => api.createBill({
      customerName: customerName.trim() || "Walk-in Customer",
      customerPhone: customerPhone.trim(), paymentMethod: payment,
      discountRupees: Number(discount) || 0,
      amountPaidRupees: payment === "Credit" ? Number(amountPaid) || 0 : null,
      dueDate: payment === "Credit" ? dueDate : "",
      pointsToRedeem: Math.max(0, Math.floor(Number(pointsToRedeem) || 0)),
      items: Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ productId: Number(id), qty })),
    }),
    onSuccess: (r) => {
      setLastBillId(r.billId); setCart({}); setDiscount(""); setAmountPaid(""); setDueDate(""); setPointsToRedeem("");
      succeed(`${r.billNo} ready. Total ${money(r.totalPaise)} · Profit ${money(r.profitPaise)}${r.pointsEarned ? ` · ${r.pointsEarned} loyalty points earned` : ""}${r.pointsRedeemed ? ` · ${r.pointsRedeemed} points redeemed` : ""}. Stock reduced automatically. Use the button below to send the bill on WhatsApp.`);
    },
    onError: fail,
  });
  const cancelBill = useMutation({ mutationFn: (id: number) => api.cancelBill({ id }), onSuccess: (r) => succeed(r.message), onError: fail });
  const addCustomer = useMutation({
    mutationFn: () => api.addCustomer({ name: customerForm.name.trim(), phone: customerForm.phone.trim(), note: customerForm.note.trim() }),
    onSuccess: () => { setCustomerForm({ name: "", phone: "", note: "" }); succeed("Customer added to the credit book."); },
    onError: fail,
  });
  const deleteCustomer = useMutation({ mutationFn: (id: number) => api.deleteCustomer({ id }), onSuccess: (r) => succeed(r.message), onError: fail });
  const recordPayment = useMutation({
    mutationFn: () => api.recordPayment({ billId: payBill?.id ?? 0, amountRupees: Number(payAmount), method: payMethod, note: "" }),
    onSuccess: (r) => { setPayBill(null); setPayAmount(""); succeed(r.message); },
    onError: fail,
  });

  const categories = useMemo(() => ["All", ...new Set((data?.products ?? []).map((p) => p.category))], [data]);
  const filteredProducts = useMemo(() => (data?.products ?? []).filter((p) =>
    (category === "All" || p.category === category) &&
    `${p.name} ${p.category} ${p.sku} ${p.supplierName}`.toLowerCase().includes(search.toLowerCase())), [data, category, search]);
  const billProducts = useMemo(() => (data?.products ?? []).filter((p) =>
    `${p.name} ${p.category}`.toLowerCase().includes(billSearch.toLowerCase())), [data, billSearch]);
  const cartLines = useMemo(() => Object.entries(cart)
    .map(([id, qty]) => ({ product: data?.products.find((p) => p.id === Number(id)), qty }))
    .filter((l): l is { product: Product; qty: number } => !!l.product && l.qty > 0), [cart, data]);
  const cartSubtotal = cartLines.reduce((s, l) => s + Math.round(l.product.sellPricePaise * l.qty), 0);
  const cartProfit = cartLines.reduce((s, l) => s + Math.round((l.product.sellPricePaise - l.product.buyPricePaise) * l.qty), 0)
    - Math.round((Number(discount) || 0) * 100);
  const lastBill: Bill | undefined = data?.bills.find((b) => b.id === lastBillId);
  const lowStock = (data?.products ?? []).filter((p) => p.stockQty <= p.reorderLevel)
    .sort((a, b) => a.stockQty - b.stockQty);

  function openAddProduct() { setProductForm(emptyProductForm); setFormError(""); setProductModal({ mode: "add" }); }
  function openEditProduct(p: Product) {
    setProductForm({
      name: p.name, category: p.category, sku: p.sku, unit: p.unit,
      buy: String(p.buyPricePaise / 100), sell: String(p.sellPricePaise / 100),
      stock: String(p.stockQty), reorder: String(p.reorderLevel),
      supplierId: p.supplierId ? String(p.supplierId) : "",
      barcode: p.barcode, expiryDate: p.expiryDate, gstRatePct: String(p.gstRatePct),
    });
    setFormError(""); setProductModal({ mode: "edit", product: p });
  }
  function submitProduct(e: FormEvent) {
    e.preventDefault();
    if (!productForm.name.trim()) { setFormError("Enter the product name."); return; }
    if (productForm.sell === "" || Number(productForm.sell) < 0) { setFormError("Enter the selling price."); return; }
    setFormError(""); saveProduct.mutate();
  }
  function setCartQty(product: Product, qty: number) {
    const clamped = Math.max(0, Math.min(qty, product.stockQty));
    setCart((c) => ({ ...c, [product.id]: clamped }));
    if (qty > product.stockQty) setError(`${product.name} has only ${qtyFmt(product.stockQty)} ${product.unit} in stock.`);
  }
  function addByBarcode(code: string) {
    const clean = code.trim().toLowerCase();
    if (!clean) { setError("Enter a barcode number or scan it."); return; }
    const product = (data?.products ?? []).find(
      (p) => p.barcode.toLowerCase() === clean || p.sku.toLowerCase() === clean,
    );
    if (!product) { setError(`No product found for barcode "${code.trim()}". Set the barcode in Edit Product.`); return; }
    if (product.stockQty <= 0) { setError(`${product.name} out of stock.`); return; }
    setError("");
    setCartQty(product, (cart[product.id] ?? 0) + 1);
    setBarcodeInput("");
    setNotice(`${product.name} added to the bill (barcode scan).`);
  }
  function addByVoiceCommand(raw: string) {
    const text = raw.trim().toLowerCase();
    if (!text) { setError("Say or type a command like \"rice 10 kg\" or \"soap 2\"."); return; }
    const numberWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5 };
    let qty = 1;
    const digitMatch = text.match(/(\d+(?:\.\d+)?)/);
    if (digitMatch?.[1]) qty = Number(digitMatch[1]);
    else {
      for (const [word, value] of Object.entries(numberWords)) {
        if (new RegExp(`\\b${word}\\b`).test(text)) { qty = value; break; }
      }
    }
    const stop = new Set(["add", "please", "kg", "g", "gram", "grams", "litre", "liter", "ml", "pcs", "piece", "pieces", "packet", "packets", "box", "tray", "to", "bill", "the", "of", ...Object.keys(numberWords)]);
    const words = text.replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !stop.has(w) && !/^\d/.test(w));
    const products = data?.products ?? [];
    let best: Product | undefined; let bestScore = 0;
    for (const product of products) {
      const nameWords = product.name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
      let score = 0;
      for (const w of words) {
        if (nameWords.includes(w)) score += 3;
        else if (nameWords.some((nw) => nw.startsWith(w) || w.startsWith(nw))) score += 1;
        if (product.category.toLowerCase() === w) score += 1;
      }
      if (score > bestScore) { bestScore = score; best = product; }
    }
    if (!best || bestScore === 0) {
      setError(`Could not match "${raw.trim()}" to a product. Try the product name with quantity, like "rice 10 kg".`);
      return;
    }
    if (best.stockQty <= 0) { setError(`${best.name} is out of stock.`); return; }
    setError("");
    setCartQty(best, (cart[best.id] ?? 0) + qty);
    setVoiceText("");
    setNotice(`${best.name} × ${qtyFmt(qty)} ${best.unit} added to the bill (voice command).`);
  }
  function startVoiceBilling() {
    type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
    type Recognition = {
      lang: string; interimResults: boolean; maxAlternatives: number;
      onresult: ((e: SpeechResult) => void) | null;
      onerror: (() => void) | null; onend: (() => void) | null;
      start: () => void;
    };
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice recognition is not supported in this browser. Type the command instead, like \"rice 10 kg\".");
      return;
    }
    try {
      const recognition = new Ctor();
      recognition.lang = "en-IN";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setListening(true);
      setNotice("Listening… say something like \"rice 10 kg\".");
      recognition.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript ?? "";
        setListening(false);
        if (transcript) addByVoiceCommand(transcript);
      };
      recognition.onerror = () => {
        setListening(false);
        setError("Voice could not be heard. Check microphone permission, or type the command instead.");
      };
      recognition.onend = () => setListening(false);
      recognition.start();
    } catch {
      setListening(false);
      setError("Voice recognition could not start. Type the command instead, like \"rice 10 kg\".");
    }
  }
  function exportCsv(kind: "products" | "bills") {
    if (!data) return;
    const rows = kind === "products"
      ? [["Product", "Category", "SKU", "Barcode", "Expiry Date", "Unit", "Buy Price", "Sell Price", "Stock", "Reorder Level", "Supplier"],
         ...data.products.map((p) => [p.name, p.category, p.sku, p.barcode, p.expiryDate, p.unit, p.buyPricePaise / 100, p.sellPricePaise / 100, p.stockQty, p.reorderLevel, p.supplierName])]
      : [["Bill No", "Date", "Customer", "Phone", "Payment", "Status", "Subtotal", "Discount", "Total", "Paid", "Credit Due", "Due Date", "Profit"],
         ...data.bills.map((b) => [b.billNo, dateFmt(b.createdAt), b.customerName, b.customerPhone, b.paymentMethod, b.status, b.subtotalPaise / 100, b.discountPaise / 100, b.totalPaise / 100, b.amountPaidPaise / 100, b.duePaise / 100, b.dueDate, b.profitPaise / 100])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = kind === "products" ? "products.csv" : "sales.csv"; a.click();
    URL.revokeObjectURL(url);
    setNotice(`${kind === "products" ? "Products" : "Sales"} CSV downloaded.`);
  }

  const nav: { id: Tab; label: string; short: string; icon: ReactNode }[] = [
    { id: "dashboard", label: "Dashboard", short: "Home", icon: <LayoutGrid size={20} /> },
    { id: "products", label: "Products", short: "Stock", icon: <Box size={20} /> },
    { id: "billing", label: "Billing", short: "Billing", icon: <ReceiptText size={20} /> },
    { id: "credit", label: "Credit Book", short: "Credit", icon: <BookOpenCheck size={20} /> },
    { id: "suppliers", label: "Suppliers", short: "Supplier", icon: <Truck size={20} /> },
    { id: "reports", label: "Reports", short: "Reports", icon: <BarChart3 size={20} /> },
    { id: "ai", label: "Full AI Pack", short: "AI", icon: <Sparkles size={20} /> },
    { id: "advance", label: "Operations", short: "Tools", icon: <Settings size={20} /> },
    { id: "insights", label: "Smart Insights", short: "Insights", icon: <Sparkles size={20} /> },
  ];
  const visibleNav = role === "cashier"
    ? nav.filter((n) => n.id === "dashboard" || n.id === "products" || n.id === "billing")
    : nav;
  const isOwner = role === "owner";

  if (!role) {
    if (lockState.isPending) {
      return <div className="grid min-h-screen place-items-center bg-[var(--bg)] text-[var(--text)]"><p className="font-display text-lg font-bold">Loading…</p></div>;
    }
    if (lockState.error || !lockState.data) {
      return (
        <div className="grid min-h-screen place-items-center bg-[var(--bg)] px-4 text-center text-[var(--text)]">
          <div><p className="font-display text-xl font-bold">Could not load data</p>
          <button type="button" className={`${btnPrimary} mt-4`} onClick={() => lockState.refetch()}><RefreshCw size={16} /> Try again</button></div>
        </div>
      );
    }
    return <PinLock shopName={lockState.data.settings.shopName} pinsChanged={lockState.data.settings.pinsChanged} stores={lockState.data.stores} currentStoreId={lockState.data.currentStoreId}
      onUnlock={(r, token, storeId) => { setRole(r); try { sessionStorage.setItem("shop-role", r); sessionStorage.setItem("shop-auth", token); localStorage.setItem("shop-store-id", String(storeId)); } catch { /* ignore */ } setTab("dashboard"); void queryClient.invalidateQueries({ queryKey: ["state"] }); }} />;
  }
  if (state.isPending) {
    return <div className="grid min-h-screen place-items-center bg-[var(--bg)] text-[var(--text)]"><p className="font-display text-lg font-bold">Loading shop data…</p></div>;
  }
  if (state.error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-[var(--bg)] px-4 text-center text-[var(--text)]">
        <div><p className="font-display text-xl font-bold">Could not load data</p>
        <button type="button" className={`${btnPrimary} mt-4`} onClick={() => state.refetch()}><RefreshCw size={16} /> Try again</button></div>
      </div>
    );
  }

  const s = data.summary;
  const yesterdaySales = data.salesByDay[data.salesByDay.length - 2]?.salesPaise ?? 0;
  const salesDeltaPct = yesterdaySales > 0 ? Math.round(((s.todaySalesPaise - yesterdaySales) / yesterdaySales) * 100) : null;
  const retailDeltaPct = s.stockValuePaise > 0 ? Math.round(((s.retailValuePaise - s.stockValuePaise) / s.stockValuePaise) * 100) : null;
  const categoryCount = new Set(data.products.map((pr) => pr.category)).size;
  const cards = [
    { label: "Total Products", value: String(s.totalProducts), sub: `Across ${categoryCount} categories`,
      badge: `${qtyFmt(s.totalUnits)} units`, badgeCls: "bg-[#dcfce7] text-[#15803d]",
      icon: <Box size={24} />, tone: "text-[#1a56db] bg-[#e8f0fe]" },
    { label: "Low Stock", value: String(s.lowStockCount),
      sub: s.outOfStockCount ? `${s.outOfStockCount} out of stock · below reorder level` : "Items below reorder level",
      badge: s.lowStockCount > 0 ? "Action needed" : "All good",
      badgeCls: s.lowStockCount > 0 ? "bg-[#fef3c7] text-[#b45309]" : "bg-[#dcfce7] text-[#15803d]",
      icon: <AlertTriangle size={24} />, tone: "text-[#d97706] bg-[#fef3c7]" },
    { label: "Today Sales", value: money(s.todaySalesPaise), sub: `vs yesterday · ${s.todayBills} bills`,
      badge: salesDeltaPct === null ? "New" : `${salesDeltaPct >= 0 ? "↑" : "↓"} ${Math.abs(salesDeltaPct)}%`,
      badgeCls: salesDeltaPct !== null && salesDeltaPct < 0 ? "bg-[#fdecec] text-[#c81e1e]" : "bg-[#dcfce7] text-[#15803d]",
      icon: <ShoppingCart size={24} />, tone: "text-[#059669] bg-[#d1fae5]" },
    { label: "Stock Value", value: money(s.stockValuePaise), sub: "At cost price",
      badge: retailDeltaPct === null ? "—" : `Retail +${retailDeltaPct}%`, badgeCls: "bg-[#ede9fe] text-[#6d28d9]",
      icon: <Database size={24} />, tone: "text-[#7c3aed] bg-[#ede9fe]" },
  ];
  const alertCount = s.lowStockCount + s.expirySoonCount + s.expiredCount;
  const todayLabel = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date());
  const dashProducts = [...data.products]
    .sort((a, b) => Number(b.stockQty <= b.reorderLevel) - Number(a.stockQty <= a.reorderLevel) || a.stockQty - b.stockQty)
    .slice(0, 4);
  const reorderAlert = data.insights.stockOutRisk[0] ?? null;
  const expiryAlert = data.expiryAlerts[0] ?? null;
  const cartGst = cartLines.reduce((sum, l) => sum + (l.product.gstRatePct > 0 ? Math.round(l.product.sellPricePaise * l.qty * l.product.gstRatePct / (100 + l.product.gstRatePct)) : 0), 0);
  const cartTotal = Math.max(0, cartSubtotal - Math.round((Number(discount) || 0) * 100) - (Number(pointsToRedeem) || 0) * 100);
  const nextBillNo = (() => {
    const nums = data.bills.map((b) => Number(b.billNo.replace(/\D/g, ""))).filter((n) => n > 0);
    return nums.length ? Math.max(...nums) + 1 : 1001;
  })();
  const globalResults = globalSearch.trim() ? [
    ...data.products.filter((pr) => `${pr.name} ${pr.category} ${pr.sku}`.toLowerCase().includes(globalSearch.toLowerCase()))
      .slice(0, 4).map((pr) => ({ key: `p-${pr.id}`, label: pr.name, sub: `Product · ${qtyFmt(pr.stockQty)} ${pr.unit} · ${money(pr.sellPricePaise)}/${pr.unit}`, run: () => { setSearch(pr.name); setTab("products"); setGlobalSearch(""); } })),
    ...data.bills.filter((b) => `${b.billNo} ${b.customerName}`.toLowerCase().includes(globalSearch.toLowerCase()))
      .slice(0, 3).map((b) => ({ key: `b-${b.id}`, label: `${b.billNo} · ${b.customerName}`, sub: `Bill · ${money(b.totalPaise)} · ${dateFmt(b.createdAt)}`, run: () => { setTab("reports"); setGlobalSearch(""); } })),
    ...data.suppliers.filter((sup) => sup.name.toLowerCase().includes(globalSearch.toLowerCase()))
      .slice(0, 3).map((sup) => ({ key: `s-${sup.id}`, label: sup.name, sub: `Supplier · ${sup.category}`, run: () => { setTab("suppliers"); setGlobalSearch(""); } })),
  ] : [];
  function downloadReceipt(b: Bill) {
    const lines = [
      data?.settings.shopName ?? "General Store", `Receipt ${b.billNo}`, dateFmt(b.createdAt),
      `Customer: ${b.customerName}`, "----------------",
      ...b.items.map((i) => `${i.productName} x ${qtyFmt(i.qty)} = ${money(i.lineTotalPaise)}`),
      "----------------",
      ...(b.discountPaise > 0 ? [`Discount: -${money(b.discountPaise)}`] : []),
      `Total: ${money(b.totalPaise)} (${b.paymentMethod})`,
      ...(b.gstPaise > 0 ? [`GST included: ${money(b.gstPaise)}`] : []),
      ...(b.duePaise > 0 ? [`Balance credit due: ${money(b.duePaise)}`] : []),
      "Thank you! Please visit again.",
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${b.billNo}.txt`; a.click();
    URL.revokeObjectURL(url);
    setNotice(`${b.billNo} receipt downloaded. You can print this file.`);
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto flex max-w-[1600px]">
        {/* Desktop sidebar — StockPro navy rail like the preview */}
        <aside className="pro-sidebar sticky top-0 hidden h-screen w-[262px] shrink-0 flex-col overflow-y-auto bg-gradient-to-b from-[#05264e] via-[#04203f] to-[#031831] px-3.5 py-5 text-white lg:flex">
          <div className="flex items-center gap-2.5 px-2">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#3d7bc4]/60 bg-[#0a3565] text-[#7db8f5]">
              <Box size={26} strokeWidth={1.6} />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[22px] font-bold leading-none tracking-tight">StockPro</p>
              <p className="mt-1 text-[10px] font-semibold tracking-[0.22em] text-[#5ea8e8]">INVENTORY SUITE</p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 px-2 text-[11px] font-medium text-[#9dbfdd]">
            <span className="live-dot h-2 w-2 shrink-0 rounded-full bg-[#2fbf8f]" />
            <span className="truncate">Live sync · {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(new Date(state.dataUpdatedAt))}</span>
            <span className="ml-auto shrink-0 rounded bg-[#b96a00]/30 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#f5c15c]">DEMO</span>
          </div>
          <nav aria-label="Main" className="mt-5 space-y-1">
            {visibleNav.filter((n) => n.id !== "insights").map((n) => (
              <button key={n.id} type="button" onClick={() => setTab(n.id)} aria-current={tab === n.id ? "page" : undefined}
                className={`relative flex w-full items-center gap-3 rounded-[10px] px-3.5 py-[11px] text-left text-[15px] ${tab === n.id ? "bg-gradient-to-r from-[#0b4ea2] to-[#0d5fc4] font-semibold text-white shadow-[0_4px_14px_rgba(11,78,162,.45)]" : "font-medium text-[#c3d6ee] hover:bg-white/8 hover:text-white"}`}>
                {tab === n.id ? <span className="absolute -left-3.5 h-6 w-1 rounded-r bg-white" aria-hidden="true" /> : null}
                {n.icon}{n.label}
                {n.id === "ai" ? <span className="ml-auto rounded-md bg-[#6d5df6] px-1.5 py-0.5 text-[10px] font-bold text-white">AI</span> : null}
                {n.id === "products" && s.lowStockCount > 0 ? <span className="ml-auto rounded-full bg-[#d92d20] px-2 py-0.5 text-xs font-semibold text-white">{s.lowStockCount}</span> : null}
                {n.id === "billing" && cartLines.length > 0 ? <span className="ml-auto rounded-full bg-[#b96a00] px-2 py-0.5 text-xs font-semibold text-white">{cartLines.length}</span> : null}
                {n.id === "credit" && s.dueBillCount > 0 ? <span className="ml-auto rounded-full bg-[#b96a00] px-2 py-0.5 text-xs font-semibold text-white">{s.dueBillCount}</span> : null}
              </button>
            ))}
          </nav>
          {isOwner ? (
            <div className="relative mt-6 shrink-0 overflow-hidden rounded-2xl border border-[#2a5f9e]/70 bg-gradient-to-br from-[#0a3a75] via-[#123a7d] to-[#3b2a8f] p-4">
              <Sparkles size={90} className="pointer-events-none absolute -right-5 -top-5 text-white/10" aria-hidden="true" />
              <p className="relative flex items-center gap-2 font-display text-[15px] font-bold">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#7c6cf8] to-[#4f46e5]"><Sparkles size={15} /></span>
                Full AI Pack
              </p>
              <p className="relative mt-2 text-[13px] leading-relaxed text-[#c9dcf5]">Forecast, reorder &amp; smart billing powered by AI.</p>
              <button type="button" onClick={() => setTab("ai")}
                className="relative mt-3.5 flex w-full items-center justify-center gap-2 rounded-[10px] bg-white py-2.5 text-sm font-semibold text-[#0a2a52] hover:bg-[#e8f0fe]">
                Explore AI <ArrowRight size={16} />
              </button>
            </div>
          ) : null}
          <div className="mt-auto pt-6">
            <div className="border-t border-white/12 pt-3">
              {isOwner ? (
                <button type="button" onClick={() => setTab("advance")}
                  className={`flex w-full items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-left text-[15px] font-medium ${tab === "advance" ? "bg-white/12 text-white" : "text-[#c3d6ee] hover:bg-white/8 hover:text-white"}`}>
                  <Settings size={20} /> Settings
                </button>
              ) : null}
              <button type="button" onClick={() => setHelpOpen(true)}
                className="flex w-full items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-left text-[15px] font-medium text-[#c3d6ee] hover:bg-white/8 hover:text-white">
                <HelpCircle size={20} /> Help &amp; Support
                <ChevronDown size={16} className="ml-auto" />
              </button>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 pb-28 pt-safe sm:px-6 lg:pb-10 lg:pt-5">
          {/* Top header like the preview */}
          <header className="mt-4 lg:mt-0">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0">
                <h1 className="font-display text-[26px] font-bold leading-tight tracking-tight text-[#0a2a52] sm:text-[30px]">
                  {tab === "dashboard" ? "Inventory Management Software" : nav.find((n) => n.id === tab)?.label ?? "Inventory Management Software"}
                </h1>
                <p className="mt-1 text-sm text-[var(--dim)] sm:text-[15px]">
                  {tab === "dashboard"
                    ? "Welcome back, here's what's happening in your store today."
                    : `${data.settings.shopName} · stock, sales and profit update live.`}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2.5 sm:gap-3.5">
                <span className="hidden items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-3.5 py-2.5 text-sm font-medium shadow-[0_1px_2px_rgba(16,42,80,.05)] md:inline-flex">
                  <CalendarDays size={17} className="text-[#33506f]" /> {todayLabel}
                  <ChevronDown size={15} className="text-[var(--dim)]" />
                </span>
                <button type="button" aria-label={alertCount > 0 ? `Alerts: ${alertCount} stock and expiry alerts` : "Alerts: no alerts"}
                  className="relative grid h-11 w-11 place-items-center rounded-full text-[#33506f] hover:bg-white"
                  onClick={() => setTab(isOwner ? "insights" : "products")}>
                  <Bell size={22} />
                  {alertCount > 0 ? <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#d92d20] px-0.5 text-[9px] font-bold text-white">{alertCount}</span> : null}
                </button>
                <button type="button" aria-label="Lock and switch staff"
                  className="flex items-center gap-2.5 rounded-[10px] px-1 py-1 text-left hover:bg-white"
                  onClick={() => { setRole(null); try { sessionStorage.removeItem("shop-role"); sessionStorage.removeItem("shop-auth"); } catch { /* ignore */ } }}>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-[#0a3d7c] font-display text-lg font-bold text-white">
                    {isOwner ? "O" : "C"}
                  </span>
                  <span className="hidden min-w-0 sm:block">
                    <span className="block text-[15px] font-semibold leading-tight">{isOwner ? "Owner" : "Cashier"}</span>
                    <span className="block max-w-[170px] truncate text-[13px] text-[var(--dim)]">{data.settings.shopName}</span>
                  </span>
                  <ChevronDown size={16} className="hidden text-[var(--dim)] sm:block" />
                </button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 border-b border-[var(--border)] pb-4">
              {isOwner ? (
                <label className="relative flex items-center">
                  <span className="sr-only">Current store</span>
                  <Store size={18} className="pointer-events-none absolute left-3.5 text-[#0a3d7c]" />
                  <select aria-label="Current store"
                    className="max-w-[300px] appearance-none rounded-[10px] border border-[var(--border)] bg-white py-2.5 pl-10 pr-9 text-sm font-semibold shadow-[0_1px_2px_rgba(16,42,80,.05)]"
                    value={data.currentStoreId}
                    onChange={(e) => {
                      const st = data.stores.find((x) => x.id === Number(e.target.value));
                      if (st) switchStore(st.id, st.name);
                    }}>
                    {data.stores.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                  </select>
                  <ChevronDown size={16} className="pointer-events-none absolute right-3 text-[var(--dim)]" />
                </label>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-3.5 py-2.5 text-sm font-semibold">
                  <Store size={18} className="text-[#0a3d7c]" /> {data.settings.shopName}
                </span>
              )}
              <span className="live-dot h-2.5 w-2.5 shrink-0 rounded-full bg-[#12b76a]" aria-label="Live sync on" />
              <div className="relative min-w-[220px] flex-1 sm:max-w-xl">
                <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input ref={globalSearchRef} aria-label="Search products, bills, suppliers"
                  className="w-full rounded-[10px] border border-[var(--border)] bg-white py-2.5 pl-10 pr-20 text-sm shadow-[0_1px_2px_rgba(16,42,80,.05)] outline-none placeholder:text-[#8494a9] focus:border-[#2f7fe0] focus:ring-2 focus:ring-[#2f7fe0]/20"
                  placeholder="Search products, bills, suppliers..."
                  value={globalSearch} onChange={(e) => setGlobalSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && globalResults[0]) globalResults[0].run(); if (e.key === "Escape") setGlobalSearch(""); }} />
                <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 sm:flex" aria-hidden="true">
                  <kbd className="rounded border border-[var(--border)] bg-[#f2f5f9] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--dim)]">Ctrl</kbd>
                  <kbd className="rounded border border-[var(--border)] bg-[#f2f5f9] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--dim)]">K</kbd>
                </span>
                {globalSearch.trim() ? (
                  <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-[var(--border)] bg-white shadow-[0_16px_40px_rgba(16,42,80,.16)]">
                    {globalResults.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-[var(--dim)]">No products, bills or suppliers match “{globalSearch.trim()}”.</p>
                    ) : globalResults.map((r) => (
                      <button key={r.key} type="button" onClick={r.run}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#f2f7fd]">
                        <Search size={15} className="shrink-0 text-[var(--dim)]" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{r.label}</span>
                          <span className="block truncate text-xs text-[var(--dim)]">{r.sub}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <span className="ml-auto hidden items-center gap-2 text-xs font-medium text-[var(--dim)] xl:inline-flex">
                <span className="rounded bg-[#b96a00]/12 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#8a5200]">DEMO DATA</span>
                Updated {timeFmt(state.dataUpdatedAt)}
                <button type="button" aria-label="Refresh data" className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--border)] bg-white"
                  onClick={() => { state.refetch(); setNotice("Data refreshed."); }}>
                  <RefreshCw size={14} className={state.isFetching ? "animate-spin" : ""} />
                </button>
              </span>
            </div>
          </header>

          <InstallAppBanner />

          {notice ? (
            <div role="status" className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#0e7c5b]/30 bg-[#e9f5f0] px-4 py-3 text-sm font-medium text-[#0a5c42]">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" /><span>{notice}</span>
              <button type="button" aria-label="Close message" className="ml-auto" onClick={() => setNotice("")}><X size={16} /></button>
            </div>
          ) : null}
          {error ? (
            <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#bf2a3f]/30 bg-[#fbeeee] px-4 py-3 text-sm font-medium text-[#7f1d2d]">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" /><span>{error}</span>
              <button type="button" aria-label="Close error" className="ml-auto" onClick={() => setError("")}><X size={16} /></button>
            </div>
          ) : null}

          {data.products.length === 0 ? (
            <section className="mt-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#eef3fa] text-[#173a66]"><Boxes size={28} /></span>
              <h2 className="font-display mt-4 text-[22px] font-semibold">{data.settings.shopName} is empty</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--dim)]">Load demo products, suppliers and sample bills to try real-time billing. This is demo data only, not a real shop's data.</p>
              <button type="button" className={`${btnPrimary} mt-5`} disabled={seed.isPending} onClick={() => seed.mutate()}>
                {seed.isPending ? "Loading…" : "Load Demo Data"}
              </button>
            </section>
          ) : null}

          {data.products.length > 0 && tab === "dashboard" ? (
            <div className="mt-5 space-y-5">
              {/* Summary cards like the preview */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                {cards.map((c) => (
                  <article key={c.label} className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[0_1px_3px_rgba(16,42,80,.06)] sm:p-5">
                    <div className="flex items-start gap-3 sm:gap-3.5">
                      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] sm:h-[52px] sm:w-[52px] ${c.tone}`}>{c.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#33506f] sm:text-[15px]">{c.label}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <p className="font-display break-words text-[24px] font-bold leading-none tracking-tight text-[#0a2a52] sm:text-[30px]">{c.value}</p>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.badgeCls}`}>{c.badge}</span>
                        </div>
                        <p className="mt-1.5 text-[13px] text-[var(--dim)]">{c.sub}</p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              {/* Main grid: Products | Sales + AI | Billing, like the preview */}
              <div className="grid items-start gap-4 xl:grid-cols-12">
                <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-[0_1px_3px_rgba(16,42,80,.06)] xl:col-span-5" aria-label="Products">
                  <div className="flex items-center justify-between gap-3 px-5 pt-4">
                    <h2 className="font-display text-lg font-bold text-[#0a2a52]">Products</h2>
                    <div className="flex items-center gap-2">
                      {isOwner ? (
                        <button type="button" onClick={openAddProduct}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0a3d7c] px-2.5 py-1.5 text-[13px] font-semibold text-white hover:bg-[#0b4ea2]">
                          <Plus size={15} /> Add Product
                        </button>
                      ) : null}
                      <button type="button" onClick={() => setTab("products")}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1a56db] hover:underline">
                        View All <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 hidden grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)_minmax(0,0.75fr)_auto] gap-2.5 border-y border-[var(--border)] bg-[#fbfcfe] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)] md:grid 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.75fr)_auto]">
                    <span>Product</span><span className="hidden 2xl:block">Category</span><span>Stock</span><span>Price</span><span>Status</span>
                  </div>
                  <ul className="divide-y divide-[var(--border)]">
                    {dashProducts.map((p) => {
                      const low = p.stockQty <= p.reorderLevel;
                      const pct = Math.min(100, Math.max(3, (p.stockQty / Math.max(p.reorderLevel * 4, p.stockQty, 1)) * 100));
                      return (
                        <li key={p.id} className={`px-5 py-3.5 ${flashed.has(p.id) ? "flash" : ""}`}>
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)_minmax(0,0.75fr)_auto] 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.75fr)_auto]">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl font-display text-lg font-bold ${productTile(p)}`} aria-hidden="true">
                                {p.name.trim().charAt(0).toUpperCase() || "P"}
                              </span>
                              <div className="min-w-0">
                                {isOwner ? (
                                  <button type="button" onClick={() => openEditProduct(p)} aria-label={`Edit ${p.name}`}
                                    className="block max-w-full truncate text-left text-[15px] font-semibold text-[#0a2a52] hover:text-[#1a56db] hover:underline">
                                    {p.name}
                                  </button>
                                ) : (
                                  <p className="truncate text-[15px] font-semibold text-[#0a2a52]">{p.name}</p>
                                )}
                                <p className="truncate text-xs text-[var(--dim)]">{p.sku ? `${p.sku} · ${p.category}` : p.category}</p>
                              </div>
                            </div>
                            <span className="hidden truncate text-sm text-[#33506f] 2xl:block">{p.category}</span>
                            <div className="hidden md:block">
                              <p className={`whitespace-nowrap text-sm font-semibold ${low ? "text-[#d92d20]" : "text-[#0a2a52]"}`}>
                                {qtyFmt(p.stockQty)} <span className="font-medium text-[var(--dim)]">{p.unit}</span>
                              </p>
                              <div className="mt-1.5 h-1.5 w-full max-w-16 overflow-hidden rounded-full bg-[#e3eaf4]" aria-hidden="true">
                                <div className={`h-full rounded-full ${low ? "bg-[#d92d20]" : "bg-[#2f7fe0]"}`} style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                            <p className="hidden whitespace-nowrap text-sm font-semibold text-[#0a2a52] md:block">
                              {money(p.sellPricePaise)} <span className="font-medium text-[var(--dim)]">/{p.unit}</span>
                            </p>
                            <div className="flex items-center gap-1.5">
                              <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold ${p.stockQty <= 0 || low ? "bg-[#fdecec] text-[#c81e1e]" : "bg-[#dcfce7] text-[#15803d]"}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${p.stockQty <= 0 || low ? "bg-[#d92d20]" : "bg-[#12b76a]"}`} />
                                {p.stockQty <= 0 ? "Out of Stock" : low ? "Low Stock" : "Stock OK"}
                              </span>
                              <button type="button" aria-label={`Add ${p.name} to bill`} disabled={p.stockQty <= 0}
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[#0a3d7c] hover:bg-[#e8f0fe] disabled:opacity-40"
                                onClick={() => { setCartQty(p, (cart[p.id] ?? 0) + 1); setNotice(`${p.name} added to the bill.`); }}>
                                <Plus size={16} />
                              </button>
                            </div>
                          </div>
                          <p className="mt-2 pl-[56px] text-[13px] text-[var(--dim)] md:hidden">
                            {p.category} · <span className={low ? "font-semibold text-[#d92d20]" : "font-semibold text-[#0a2a52]"}>{qtyFmt(p.stockQty)} {p.unit}</span> · {money(p.sellPricePaise)}/{p.unit}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-3.5">
                    <p className="text-[13px] text-[var(--dim)]">Showing {dashProducts.length} of {data.products.length} products</p>
                    <button type="button" onClick={() => setTab("products")}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1a56db] hover:underline">
                      Manage Products <ArrowRight size={16} />
                    </button>
                  </div>
                </section>

                <div className="space-y-4 xl:col-span-4">
                  <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[0_1px_3px_rgba(16,42,80,.06)]" aria-label="Sales Overview">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-lg font-bold text-[#0a2a52]">Sales Overview</h2>
                      <button type="button" onClick={() => setTab("reports")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-3 py-1.5 text-[13px] font-medium hover:bg-[#f2f7fd]">
                        Last 7 Days <ChevronDown size={15} className="text-[var(--dim)]" />
                      </button>
                    </div>
                    <p className="mt-2 text-right text-[13px] font-medium">
                      {salesDeltaPct === null
                        ? <span className="text-[var(--dim)]">Today {money(s.todaySalesPaise)}</span>
                        : <span className={salesDeltaPct >= 0 ? "text-[#15803d]" : "text-[#c81e1e]"}>
                            {salesDeltaPct >= 0 ? <ArrowUp size={14} className="inline" /> : <ArrowDown size={14} className="inline" />} {Math.abs(salesDeltaPct)}% <span className="font-normal text-[var(--dim)]">vs yesterday</span>
                          </span>}
                    </p>
                    <SalesChart data={data.salesByDay} />
                  </section>

                  <section className="overflow-hidden rounded-2xl border border-[#d9d4f5] bg-gradient-to-br from-[#eef2ff] via-[#f5f3ff] to-white shadow-[0_1px_3px_rgba(16,42,80,.06)]" aria-label="AI Smart Insights">
                    <div className="flex items-center gap-2.5 px-5 pt-4">
                      <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-gradient-to-br from-[#7c6cf8] to-[#4f46e5] text-white"><Sparkles size={18} /></span>
                      <h2 className="font-display text-[17px] font-bold text-[#0a2a52]">AI Smart Insights</h2>
                      <span className="ml-auto rounded-md bg-[#ede9fe] px-1.5 py-0.5 text-[10px] font-bold text-[#6d28d9]">AI</span>
                    </div>
                    <div className="space-y-2.5 p-4">
                      {reorderAlert || lowStock[0] ? (
                        <div className="flex items-start gap-3 rounded-xl border border-white bg-white/90 p-3.5 shadow-[0_1px_2px_rgba(16,42,80,.05)]">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#fef3c7] text-[#d97706]"><AlertTriangle size={18} /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#0a2a52]">
                              {reorderAlert
                                ? `${reorderAlert.name} reorder: ${qtyFmt(reorderAlert.reorderQty)} ${reorderAlert.unit}`
                                : `${lowStock[0]!.name} is low: ${qtyFmt(lowStock[0]!.stockQty)} ${lowStock[0]!.unit} left`}
                            </p>
                            <p className="mt-0.5 text-[13px] leading-snug text-[var(--dim)]">
                              {reorderAlert
                                ? `Stock may finish in about ${reorderAlert.daysLeft ?? "a few"} days. Suggested order to avoid stockout.`
                                : "Stock is below the reorder level. Add stock to avoid stockout."}
                            </p>
                          </div>
                          <button type="button" className="inline-flex shrink-0 items-center gap-1 pt-1 text-sm font-semibold text-[#1a56db] hover:underline"
                            onClick={() => {
                              const target = data.products.find((pr) => pr.id === (reorderAlert?.productId ?? lowStock[0]!.id));
                              if (target) { setAdjust({ product: target, mode: "in" }); setAdjustQty(reorderAlert ? String(reorderAlert.reorderQty) : ""); }
                            }}>
                            Reorder <ArrowRight size={15} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3 rounded-xl border border-white bg-white/90 p-3.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#dcfce7] text-[#15803d]"><CheckCircle2 size={18} /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#0a2a52]">Stock levels look healthy</p>
                            <p className="mt-0.5 text-[13px] text-[var(--dim)]">No reorder needed right now.</p>
                          </div>
                          <button type="button" className="inline-flex shrink-0 items-center gap-1 pt-1 text-sm font-semibold text-[#1a56db] hover:underline"
                            onClick={() => setTab(isOwner ? "ai" : "products")}>
                            View <ArrowRight size={15} />
                          </button>
                        </div>
                      )}
                      {expiryAlert ? (
                        <div className="flex items-start gap-3 rounded-xl border border-white bg-white/90 p-3.5 shadow-[0_1px_2px_rgba(16,42,80,.05)]">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#fdecec] text-[#c81e1e]"><CalendarClock size={18} /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#0a2a52]">
                              Expiry Alert: {expiryAlert.name} — {expiryAlert.daysToExpiry < 0 ? "expired" : `${expiryAlert.daysToExpiry} days`}
                            </p>
                            <p className="mt-0.5 text-[13px] leading-snug text-[var(--dim)]">
                              {qtyFmt(expiryAlert.stockQty)} {expiryAlert.unit} in stock{expiryAlert.expiryDate ? `, expires ${dateOnlyFmt(expiryAlert.expiryDate)}` : ""}. Plan discount or move stock.
                            </p>
                          </div>
                          <button type="button" className="inline-flex shrink-0 items-center gap-1 pt-1 text-sm font-semibold text-[#1a56db] hover:underline"
                            onClick={() => setTab(isOwner ? "insights" : "products")}>
                            View <ArrowRight size={15} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3 rounded-xl border border-white bg-white/90 p-3.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e8f0fe] text-[#1a56db]"><Sparkles size={18} /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#0a2a52]">No expiry risk in 30 days</p>
                            <p className="mt-0.5 text-[13px] text-[var(--dim)]">{data.insights.summaryLines[1] ?? "Insights get stronger as you create more bills."}</p>
                          </div>
                          <button type="button" className="inline-flex shrink-0 items-center gap-1 pt-1 text-sm font-semibold text-[#1a56db] hover:underline"
                            onClick={() => setTab(isOwner ? "insights" : "products")}>
                            View <ArrowRight size={15} />
                          </button>
                        </div>
                      )}
                    </div>
                  </section>
                </div>

                <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[0_1px_3px_rgba(16,42,80,.06)] xl:col-span-3" aria-label="Billing">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-[#0a2a52]">Billing</h2>
                    <span className="ml-auto rounded-lg bg-[#e8f0fe] px-2.5 py-1 text-xs font-semibold text-[#1a56db]">New Bill #{nextBillNo}</span>
                    <button type="button" aria-label="Start a new bill" className="grid h-8 w-8 place-items-center rounded-lg text-[#33506f] hover:bg-[#f2f7fd]"
                      onClick={() => { setCart({}); setLastBillId(null); setDashBillSearch(""); setNotice("New bill started."); }}>
                      <Plus size={18} />
                    </button>
                  </div>
                  <div className="relative mt-3.5">
                    <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                    <input aria-label="Scan or search item" className="w-full rounded-[10px] border border-[var(--border)] py-2.5 pl-10 pr-11 text-sm outline-none placeholder:text-[#8494a9] focus:border-[#2f7fe0] focus:ring-2 focus:ring-[#2f7fe0]/20"
                      placeholder="Scan or search item..."
                      value={dashBillSearch} onChange={(e) => setDashBillSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        const q = dashBillSearch.trim();
                        const match = data.products.find((pr) => pr.barcode === q || pr.sku.toLowerCase() === q.toLowerCase())
                          ?? data.products.find((pr) => pr.name.toLowerCase().includes(q.toLowerCase()));
                        if (match && match.stockQty > 0) { setCartQty(match, (cart[match.id] ?? 0) + 1); setDashBillSearch(""); }
                        else setError(q ? `No in-stock product matches “${q}”.` : "Type a product name or barcode first.");
                      }} />
                    <button type="button" aria-label="Scan barcode with camera" className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#33506f] hover:bg-[#f2f7fd]"
                      onClick={() => setScanOpen(true)}>
                      <ScanBarcode size={19} />
                    </button>
                    {dashBillSearch.trim() ? (
                      <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-[var(--border)] bg-white shadow-[0_16px_40px_rgba(16,42,80,.16)]">
                        {data.products.filter((pr) => `${pr.name} ${pr.category} ${pr.sku} ${pr.barcode}`.toLowerCase().includes(dashBillSearch.toLowerCase())).slice(0, 5).map((pr) => (
                          <button key={pr.id} type="button" disabled={pr.stockQty <= 0}
                            className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-[#f2f7fd] disabled:opacity-50"
                            onClick={() => { setCartQty(pr, (cart[pr.id] ?? 0) + 1); setDashBillSearch(""); }}>
                            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg font-display text-sm font-bold ${productTile(pr)}`} aria-hidden="true">{pr.name.trim().charAt(0).toUpperCase()}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{pr.name}</span>
                              <span className="block text-xs text-[var(--dim)]">{qtyFmt(pr.stockQty)} {pr.unit} in stock</span>
                            </span>
                            <span className="text-sm font-semibold">{money(pr.sellPricePaise)}/{pr.unit}</span>
                          </button>
                        ))}
                        {data.products.every((pr) => !`${pr.name} ${pr.category} ${pr.sku} ${pr.barcode}`.toLowerCase().includes(dashBillSearch.toLowerCase())) ? (
                          <p className="px-4 py-3 text-sm text-[var(--dim)]">No product matches. Press Enter for barcode.</p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {cartLines.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-center">
                      <ReceiptText size={30} className="mx-auto text-[var(--dim)]" />
                      <p className="mt-2 text-sm font-semibold">Bill empty</p>
                      <p className="mt-0.5 text-[13px] text-[var(--dim)]">Search an item, scan a barcode, or tap + on a product.</p>
                    </div>
                  ) : (
                    <ul className="mt-2 divide-y divide-dashed divide-[var(--border)]">
                      {cartLines.map(({ product: p, qty }) => (
                        <li key={p.id} className="py-3">
                          <div className="flex items-center gap-2.5">
                            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl font-display text-base font-bold ${productTile(p)}`} aria-hidden="true">
                              {p.name.trim().charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-[#0a2a52]">{p.name}</p>
                              <p className="truncate text-xs text-[var(--dim)]">{qtyFmt(qty)} {p.unit} × {money(p.sellPricePaise)}</p>
                            </div>
                            <strong className="shrink-0 text-sm">{money(Math.round(p.sellPricePaise * qty))}</strong>
                            <button type="button" aria-label={`Remove ${p.name} from bill`} className="grid h-8 w-7 shrink-0 place-items-center text-[var(--dim)] hover:text-[#c81e1e]"
                              onClick={() => setCartQty(p, 0)}>
                              <Trash2 size={16} />
                            </button>
                          </div>
                          <div className="mt-2 flex items-center justify-between pl-[54px]">
                            <span className="text-xs text-[var(--dim)]">Stock {qtyFmt(p.stockQty)} → {qtyFmt(p.stockQty - qty)} {p.unit}</span>
                            <div className="flex shrink-0 items-center rounded-lg border border-[var(--border)]">
                              <button type="button" aria-label={`Reduce ${p.name} quantity`} className="grid h-8 w-8 place-items-center text-[#33506f]" onClick={() => setCartQty(p, qty - 1)}><Minus size={14} /></button>
                              <span className="w-8 text-center text-sm font-semibold">{qtyFmt(qty)}</span>
                              <button type="button" aria-label={`Increase ${p.name} quantity`} className="grid h-8 w-8 place-items-center text-[#1a56db]" onClick={() => setCartQty(p, qty + 1)}><Plus size={14} /></button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <dl className="mt-1 space-y-1.5 border-t border-dashed border-[var(--border)] pt-3.5 text-sm">
                    <div className="flex justify-between"><dt className="text-[#33506f]">Subtotal</dt><dd className="font-semibold">{money(cartSubtotal)}</dd></div>
                    <div className="flex justify-between"><dt className="text-[#33506f]">GST (included)</dt><dd className="font-semibold">{money(cartGst)}</dd></div>
                    {Number(discount) > 0 ? (
                      <div className="flex justify-between"><dt className="text-[#33506f]">Discount</dt><dd className="font-semibold">− {money(Math.round(Number(discount) * 100))}</dd></div>
                    ) : null}
                    <div className="flex items-baseline justify-between pt-1">
                      <dt className="font-display text-[15px] font-bold">Total</dt>
                      <dd className="font-display text-[26px] font-bold leading-none text-[#0a2a52]">{money(cartTotal)}</dd>
                    </div>
                  </dl>

                  <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--border)] bg-[#f7f9fc] p-1" role="group" aria-label="Payment method">
                    {([
                      { id: "UPI" as const, icon: <QrCode size={16} /> },
                      { id: "Cash" as const, icon: <Banknote size={16} /> },
                      { id: "Card" as const, icon: <CreditCard size={16} /> },
                    ]).map((m) => (
                      <button key={m.id} type="button" aria-pressed={payment === m.id} onClick={() => setPayment(m.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold ${payment === m.id ? "border border-[#2f7fe0] bg-white text-[#1a56db] shadow-[0_1px_3px_rgba(16,42,80,.1)]" : "text-[#33506f] hover:bg-white"}`}>
                        {m.icon} {m.id}
                      </button>
                    ))}
                  </div>
                  {payment === "Credit" ? <p className="mt-2 text-[13px] font-medium text-[#8a5200]">Credit bill selected — finish it in full Billing.</p> : null}

                  <div className="mt-3.5 rounded-xl border border-[var(--border)] bg-[#fbfcfe] p-4 text-center">
                    {cartTotal > 0 && data.settings.upiId ? (
                      <>
                        <div className="mx-auto w-fit rounded-lg bg-white p-2">
                          <QRCodeSVG size={118} aria-label={`UPI QR code for ${money(cartTotal)} to ${data.settings.upiId}`}
                            value={`upi://pay?pa=${encodeURIComponent(data.settings.upiId)}&pn=${encodeURIComponent(data.settings.shopName)}&am=${(cartTotal / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent("Shop bill payment")}`} />
                        </div>
                        <p className="mt-2 text-sm font-semibold">Scan to Pay</p>
                        <p className="text-xs text-[var(--dim)]">UPI ID: {data.settings.upiId}</p>
                      </>
                    ) : (
                      <>
                        <QrCode size={44} className="mx-auto text-[#b9cbe2]" />
                        <p className="mt-2 text-sm font-semibold">Scan to Pay</p>
                        <p className="text-xs text-[var(--dim)]">
                          {data.settings.upiId ? `UPI ID: ${data.settings.upiId} · add items to show the QR` : "Set the shop UPI ID in Operations to show a QR"}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                    <button type="button" disabled={createBill.isPending || (cartLines.length === 0 && !lastBill)}
                      className="flex items-center justify-center gap-2 rounded-[10px] bg-[#0a2a52] py-3 text-sm font-semibold text-white hover:bg-[#0a3d7c] disabled:opacity-45"
                      onClick={() => { if (cartLines.length > 0) createBill.mutate(); else if (lastBill) downloadReceipt(lastBill); }}>
                      <Printer size={17} /> {createBill.isPending ? "Billing…" : "Print Bill"}
                    </button>
                    {cartLines.length === 0 && lastBill ? (
                      <a href={whatsappBillLink(lastBill)} target="_blank" rel="noreferrer"
                        className="flex items-center justify-center gap-2 rounded-[10px] bg-[#1faa59] py-3 text-sm font-semibold text-white hover:bg-[#178a4c]">
                        <MessageCircle size={17} /> WhatsApp Bill
                      </a>
                    ) : (
                      <button type="button" disabled={createBill.isPending || cartLines.length === 0}
                        className="flex items-center justify-center gap-2 rounded-[10px] bg-[#1faa59] py-3 text-sm font-semibold text-white hover:bg-[#178a4c] disabled:opacity-45"
                        onClick={() => createBill.mutate()}>
                        <MessageCircle size={17} /> WhatsApp Bill
                      </button>
                    )}
                  </div>
                  <p className="mt-2.5 text-center text-xs text-[var(--dim)]">
                    {cartLines.length === 0 && lastBill
                      ? `${lastBill.billNo} ready — print the receipt or send it on WhatsApp.`
                      : "Stock updates instantly after billing."}
                  </p>
                  <button type="button" onClick={() => setTab("billing")}
                    className="mt-1 flex w-full items-center justify-center gap-1.5 py-1 text-sm font-semibold text-[#1a56db] hover:underline">
                    Open full Billing <ArrowRight size={15} />
                  </button>
                </section>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <button type="button" onClick={() => setTab("credit")} className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,42,80,.05)] hover:border-[#b96a00]/50">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#8a5200]"><BookOpenCheck size={16} /> Credit Book</span>
                  <span className="font-display mt-1.5 block text-2xl font-bold">{money(s.totalDuePaise)}</span>
                  <span className="text-sm text-[var(--dim)]">{s.dueBillCount} bills with credit pending · tap to view</span>
                </button>
                <button type="button" onClick={() => setTab("insights")} className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,42,80,.05)] hover:border-[#bf2a3f]/50">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#a61e33]"><CalendarClock size={16} /> Expiry Alert</span>
                  <span className="font-display mt-1.5 block text-2xl font-bold">{s.expirySoonCount + s.expiredCount} products</span>
                  <span className="text-sm text-[var(--dim)]">
                    {data.expiryAlerts[0] ? `${data.expiryAlerts[0].name} — ${data.expiryAlerts[0].daysToExpiry < 0 ? "expired" : `expires in ${data.expiryAlerts[0].daysToExpiry} days`}` : "No expiry within 7 days"}
                  </span>
                </button>
                <button type="button" onClick={() => setTab("billing")} className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,42,80,.05)] hover:border-[#205e9e]/50">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#1a548f]"><ScanBarcode size={16} /> Barcode Billing</span>
                  <span className="font-display mt-1.5 block text-2xl font-bold">Scan &amp; Bill</span>
                  <span className="text-sm text-[var(--dim)]">Scan with camera or type a barcode to add to the bill</span>
                </button>
              </div>

              {isOwner && data.stores.length > 1 ? (
                <Panel title="All Stores Summary" sub={`${data.allStoresSummary.storeCount} of ${data.maxStores} stores · tap a store to switch. Current store: ${data.settings.shopName}`}
                  right={<button type="button" className={btnGhost} onClick={() => setTab("advance")}>Manage Stores</button>}>
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {[
                      { label: "All Stores — Today Sales", value: money(data.allStoresSummary.todaySalesPaise) },
                      { label: "All Stores — Total Sales", value: money(data.allStoresSummary.totalSalesPaise) },
                      { label: "All Stores — Low Stock", value: String(data.allStoresSummary.lowStockCount) },
                      { label: "All Stores — Credit Due", value: money(data.allStoresSummary.creditDuePaise) },
                    ].map((c) => (
                      <article key={c.label} className="rounded-2xl bg-[#f2f5f9] p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">{c.label}</p>
                        <p className="font-display mt-1 text-xl font-bold">{c.value}</p>
                      </article>
                    ))}
                  </div>
                  <ul className="mt-3 grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                    {data.stores.map((st) => (
                      <li key={st.id}>
                        <button type="button" aria-label={`Switch to ${st.name}`}
                          className={`w-full rounded-2xl border p-3.5 text-left ${st.id === data.currentStoreId ? "border-[var(--accent)] bg-[#0e7c5b]/8" : "border-[var(--border)] bg-[#f2f5f9]"}`}
                          onClick={() => switchStore(st.id, st.name)}>
                          <span className="flex items-center gap-2 font-bold">{st.name}
                            {st.isDemo ? <span className="rounded-full bg-[#b96a00]/15 px-2 py-0.5 text-[10px] font-semibold text-[#8a5200]">DEMO</span> : null}
                            {st.id === data.currentStoreId ? <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--on-accent)]">CURRENT</span> : null}
                          </span>
                          <span className="mt-1 block text-xs text-[var(--dim)]">{st.productCount} products · Today {money(st.todaySalesPaise)} · {st.lowStockCount} low stock</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : null}
              {isOwner ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <button type="button" onClick={() => setTab("advance")} className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,42,80,.05)] hover:border-[#173a66]/40">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]"><SlidersHorizontal size={16} /> Operations</span>
                  <span className="font-display mt-1.5 block text-xl font-bold">PO · GST · Audit · Backup</span>
                  <span className="text-sm text-[var(--dim)]">{s.openPoCount} open purchase orders · Supplier due {money(s.supplierBalancePaise)}</span>
                </button>
                <button type="button" onClick={() => setTab("advance")} className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,42,80,.05)] hover:border-[#173a66]/40">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]"><Gift size={16} /> Loyalty Points</span>
                  <span className="font-display mt-1.5 block text-xl font-bold">{s.totalPointsOutstanding} points</span>
                  <span className="text-sm text-[var(--dim)]">Customers earn 1 point per ₹100 billed</span>
                </button>
                <button type="button" onClick={() => setTab("insights")} className="rounded-2xl border border-[var(--border)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,42,80,.05)] hover:border-[#173a66]/40">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]"><Sparkles size={16} /> Festival Planning</span>
                  <span className="font-display mt-1.5 block text-xl font-bold">{data.festival[0]?.name ?? "Season"} {data.festival[0]?.active ? "— season near" : ""}</span>
                  <span className="text-sm text-[var(--dim)]">{data.festival[0]?.status ?? ""}</span>
                </button>
              </div>
              ) : null}

              <Panel title="Smart Summary — Today" sub="Calculated from your shop sales, stock, credit and expiry data"
                right={<button type="button" className={btnPrimary} onClick={() => setTab("insights")}><Sparkles size={16} /> Full Insights</button>}>
                <ul className="grid gap-2.5 md:grid-cols-2">
                  {data.insights.summaryLines.map((line) => (
                    <li key={line} className="flex gap-2.5 rounded-2xl bg-[#f2f5f9] px-4 py-3 text-sm font-semibold">
                      <Sparkles size={17} className="mt-0.5 shrink-0 text-[#0b6e4f]" /><span>{line}</span>
                    </li>
                  ))}
                </ul>
              </Panel>

              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Low Stock Alert" sub="Reorder these soon"
                  right={<span className="rounded-full bg-[#bf2a3f] px-2.5 py-1 text-xs font-semibold text-white">{lowStock.length}</span>}>
                  {lowStock.length === 0 ? <p className="text-sm text-[#0b6e4f]">All product stock levels are OK.</p> : (
                    <ul className="space-y-2.5">
                      {lowStock.slice(0, 6).map((p) => (
                        <li key={p.id} className={`flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[#f2f5f9] px-3.5 py-3 ${flashed.has(p.id) ? "flash" : ""}`}>
                          <AlertTriangle size={18} className="shrink-0 text-[#a61e33]" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold">{p.name}</p>
                            <p className="text-xs text-[var(--dim)]">{p.supplierName || "No supplier"}</p>
                          </div>
                          <span className="text-sm font-semibold text-[#a61e33]">{qtyFmt(p.stockQty)} {p.unit}</span>
                          <button type="button" aria-label={`Stock in ${p.name}`} className="rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--on-accent)]"
                            onClick={() => { setAdjust({ product: p, mode: "in" }); setAdjustQty(""); }}>+ Stock</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
                <Panel title="Recent Activity" sub="Live feed of stock in / out / sale">
                  <ul className="space-y-3">
                    {data.movements.slice(0, 8).map((m) => (
                      <li key={m.id} className="flex gap-3 text-sm">
                        {m.qtyChange >= 0
                          ? <ArrowUpCircle size={19} className="mt-0.5 shrink-0 text-[#0b6e4f]" />
                          : <ArrowDownCircle size={19} className="mt-0.5 shrink-0 text-[#a61e33]" />}
                        <div className="min-w-0">
                          <p className="font-semibold">{m.productName} <span className={m.qtyChange >= 0 ? "text-[#0b6e4f]" : "text-[#a61e33]"}>{m.qtyChange >= 0 ? "+" : ""}{qtyFmt(m.qtyChange)}</span></p>
                          <p className="truncate text-xs text-[var(--dim)]">{m.reason} · Stock {qtyFmt(m.stockAfter)} · {dateFmt(m.createdAt)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
              <Panel title="Products Stock — Live" sub="Stock reduces as soon as a bill is created. Add or edit products any time — dashboard updates instantly."
                right={<button type="button" className={btnGhost} onClick={() => setTab("products")}>View all</button>}>
                <ProductTable products={data.products.slice(0, 8)} flashed={flashed}
                  onStockIn={(p) => { setAdjust({ product: p, mode: "in" }); setAdjustQty(""); }}
                  onBill={(p) => { setCartQty(p, (cart[p.id] ?? 0) + 1); setNotice(`${p.name} added to the bill.`); }} />
              </Panel>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "products" ? (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap gap-3">
                <label className="relative min-w-[220px] flex-1">
                  <span className="sr-only">Search products</span>
                  <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                  <input aria-label="Search products" className={`${inputCls} pl-10`} placeholder="Search products… (Rice, Soap)" value={search} onChange={(e) => setSearch(e.target.value)} />
                </label>
                <label>
                  <span className="sr-only">Category filter</span>
                  <select aria-label="Category filter" className={`${inputCls} w-auto`} value={category} onChange={(e) => setCategory(e.target.value)}>
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                {isOwner ? <button type="button" className={btnPrimary} onClick={openAddProduct}><Plus size={17} /> Add Product</button> : <span className="rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm font-bold text-[var(--dim)]">Cashier view — stock only</span>}
              </div>
              <Panel title={`Products (${filteredProducts.length})`} sub="Stock in/out, edit, delete — everything updates live">
                {filteredProducts.length === 0 ? <p className="text-sm text-[var(--dim)]">No products match this search.</p> : (
                  <ul className="divide-y divide-[var(--border)]">
                    {filteredProducts.map((p) => {
                      const st = stockStatus(p);
                      const margin = p.sellPricePaise - p.buyPricePaise;
                      return (
                        <li key={p.id} className={`py-3.5 ${flashed.has(p.id) ? "flash rounded-xl px-2" : ""}`}>
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--surface2)] font-display text-sm font-bold text-[#0b6e4f]">
                              {p.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                            </span>
                            <div className="min-w-[160px] flex-1">
                              <p className="font-bold">{p.name}</p>
                              <p className="text-xs text-[var(--dim)]">{p.category} · {p.sku || "No SKU"} · {p.supplierName || "No supplier"} · GST {p.gstRatePct}%</p>
                              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--dim)]">
                                {p.barcode ? <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2 py-0.5 font-bold"><ScanBarcode size={12} /> {p.barcode}</span> : null}
                                {(() => { const eb = expiryBadge(p); return eb ? <span className={`rounded-full border px-2 py-0.5 font-semibold ${eb.cls}`}>{eb.label} · {dateOnlyFmt(p.expiryDate)}</span> : p.expiryDate ? <span>Expiry {dateOnlyFmt(p.expiryDate)}</span> : null; })()}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-display text-lg font-bold">{qtyFmt(p.stockQty)} <span className="text-sm text-[var(--dim)]">{p.unit}</span></p>
                              <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
                            </div>
                            <div className="min-w-[130px] text-sm">
                              <p>Sell <strong>{money(p.sellPricePaise)}</strong></p>
                              <p className="text-xs text-[var(--dim)]">Buy {money(p.buyPricePaise)} · Profit <span className="text-[#0b6e4f]">{money(margin)}</span></p>
                            </div>
                          </div>
                          <div className="mt-2.5 flex flex-wrap gap-2 pl-0 sm:pl-14">
                            {isOwner ? (<>
                            <button type="button" aria-label={`Stock in ${p.name}`} className="rounded-lg bg-[#0e7c5b]/15 px-3 py-1.5 text-xs font-semibold text-[#0b6e4f]" onClick={() => { setAdjust({ product: p, mode: "in" }); setAdjustQty(""); }}>+ Stock In</button>
                            <button type="button" aria-label={`Stock out ${p.name}`} className="rounded-lg bg-[#b96a00]/15 px-3 py-1.5 text-xs font-semibold text-[#8a5200]" onClick={() => { setAdjust({ product: p, mode: "out" }); setAdjustQty(""); }}>− Stock Out</button>
                            <button type="button" aria-label={`Add ${p.name} to bill`} className="rounded-lg bg-[#205e9e]/20 px-3 py-1.5 text-xs font-semibold text-[#1a548f]" onClick={() => { setCartQty(p, (cart[p.id] ?? 0) + 1); setTab("billing"); }}>Add to Bill</button>
                            <button type="button" aria-label={`Edit ${p.name}`} className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface2)] px-3 py-1.5 text-xs font-semibold" onClick={() => openEditProduct(p)}><Pencil size={13} /> Edit</button>
                            <button type="button" aria-label={`Delete ${p.name}`} className="inline-flex items-center gap-1 rounded-lg bg-[#bf2a3f]/12 px-3 py-1.5 text-xs font-semibold text-[#a61e33]"
                              onClick={() => setConfirm({ title: `Delete ${p.name}?`, body: "The product will be removed from inventory. Old bills will stay as they are.", actionLabel: "Delete", run: () => deleteProduct.mutate(p.id) })}>
                              <Trash2 size={13} /> Delete
                            </button>
                            </>) : (
                            <button type="button" aria-label={`Add ${p.name} to bill`} className="rounded-lg bg-[#205e9e]/20 px-3 py-1.5 text-xs font-semibold text-[#1a548f]" onClick={() => { setCartQty(p, (cart[p.id] ?? 0) + 1); setTab("billing"); }}>Add to Bill</button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "billing" ? (
            <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1fr_400px]">
              <Panel title="Products" sub="Tap a product to add it to the bill. Only products in stock can be billed."
                right={
                  <label className="relative">
                    <span className="sr-only">Search billing products</span>
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                    <input aria-label="Search billing products" className={`${inputCls} w-52 pl-9`} placeholder="Search…" value={billSearch} onChange={(e) => setBillSearch(e.target.value)} />
                  </label>
                }>
                <form className="mb-4 flex flex-wrap gap-2 rounded-2xl border border-[#205e9e]/40 bg-[#205e9e]/8 p-3"
                  onSubmit={(e) => { e.preventDefault(); addByBarcode(barcodeInput); }}>
                  <label className="relative min-w-[200px] flex-1">
                    <span className="sr-only">Barcode number</span>
                    <ScanBarcode size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#1a548f]" />
                    <input aria-label="Barcode number" className={`${inputCls} pl-10`} placeholder="Type or paste barcode… (demo: 890100100001)"
                      value={barcodeInput} onChange={(e) => setBarcodeInput(e.target.value)} inputMode="numeric" />
                  </label>
                  <button type="submit" className={btnPrimary}><Plus size={16} /> Add</button>
                  <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#205e9e] px-4 py-2.5 text-sm font-semibold text-white"
                    onClick={() => setScanOpen(true)}>
                    <ScanBarcode size={17} /> Camera Scan
                  </button>
                </form>
                <form className="mb-4 flex flex-wrap gap-2 rounded-2xl border border-[#0e7c5b]/35 bg-[#0e7c5b]/6 p-3"
                  onSubmit={(e) => { e.preventDefault(); addByVoiceCommand(voiceText); }}>
                  <label className="relative min-w-[200px] flex-1">
                    <span className="sr-only">Voice billing command</span>
                    <Mic size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#0b6e4f]" />
                    <input aria-label="Voice billing command" className={`${inputCls} pl-10`}
                      placeholder='Voice billing: say or type "rice 10 kg", "soap 2", "milk 4"'
                      value={voiceText} onChange={(e) => setVoiceText(e.target.value)} />
                  </label>
                  <button type="submit" className={btnPrimary}><Plus size={16} /> Add</button>
                  <button type="button" className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${listening ? "bg-[#bf2a3f] text-white" : "bg-[var(--accent)] text-[var(--on-accent)]"}`}
                    onClick={startVoiceBilling} aria-label="Start voice billing">
                    <Mic size={17} /> {listening ? "Listening…" : "Speak"}
                  </button>
                  <p className="w-full text-xs text-[var(--dim)]">Voice uses your browser microphone where permitted. If voice is not supported, type the same command — it works the same way.</p>
                </form>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {billProducts.map((p) => {
                    const inCart = cart[p.id] ?? 0;
                    const st = stockStatus(p);
                    return (
                      <article key={p.id} className={`rounded-2xl border p-3.5 ${inCart ? "border-[var(--accent)] bg-[#0e7c5b]/8" : "border-[var(--border)] bg-[#f2f5f9]"} ${flashed.has(p.id) ? "flash" : ""}`}>
                        <p className="min-h-10 text-sm font-bold leading-snug">{p.name}</p>
                        <p className="mt-1 text-xs text-[var(--dim)]">{p.category}</p>
                        <p className="font-display mt-2 text-lg font-bold">{money(p.sellPricePaise)}<span className="text-xs text-[var(--dim)]"> /{p.unit}</span></p>
                        <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{qtyFmt(p.stockQty)} {p.unit} · {st.label}</span>
                        {(() => { const eb = expiryBadge(p); return eb ? <span className={`ml-1 mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${eb.cls}`}>{eb.label}</span> : null; })()}
                        {inCart === 0 ? (
                          <button type="button" aria-label={`Add ${p.name} to bill`} disabled={p.stockQty <= 0}
                            className="mt-3 w-full rounded-xl bg-[var(--accent)] py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-40"
                            onClick={() => setCartQty(p, 1)}>
                            {p.stockQty <= 0 ? "Out of Stock" : "+ Add to Bill"}
                          </button>
                        ) : (
                          <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--surface2)] p-1">
                            <button type="button" aria-label={`Reduce ${p.name} quantity`} className="grid h-9 w-9 place-items-center rounded-lg bg-[#f2f5f9] font-bold" onClick={() => setCartQty(p, inCart - 1)}><Minus size={16} /></button>
                            <span className="font-display font-bold">{qtyFmt(inCart)}</span>
                            <button type="button" aria-label={`Increase ${p.name} quantity`} className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--accent)] font-bold text-[var(--on-accent)]" onClick={() => setCartQty(p, inCart + 1)}><Plus size={16} /></button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
                {billProducts.length === 0 ? <p className="text-sm text-[var(--dim)]">No products found.</p> : null}
              </Panel>

              <div className="space-y-5 xl:sticky xl:top-6">
                <Panel title="Billing Panel" sub="Stock reduces as soon as the bill is created">
                  {cartLines.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center">
                      <ReceiptText size={34} className="mx-auto text-[var(--dim)]" />
                      <p className="mt-2 text-sm font-semibold">Bill empty</p>
                      <p className="text-xs text-[var(--dim)]">Tap a product and it will appear here.</p>
                    </div>
                  ) : (
                    <ul className="space-y-2.5">
                      {cartLines.map(({ product: p, qty }) => (
                        <li key={p.id} className="flex items-center gap-2.5 rounded-2xl bg-[#f2f5f9] px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold">{p.name}</p>
                            <p className="text-xs text-[var(--dim)]">{money(p.sellPricePaise)} × {qtyFmt(qty)} {p.unit} · Stock {qtyFmt(p.stockQty)} → {qtyFmt(p.stockQty - qty)}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button type="button" aria-label={`Reduce ${p.name} in cart`} className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface2)]" onClick={() => setCartQty(p, qty - 1)}><Minus size={14} /></button>
                            <span className="w-8 text-center text-sm font-semibold">{qtyFmt(qty)}</span>
                            <button type="button" aria-label={`Increase ${p.name} in cart`} className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface2)]" onClick={() => setCartQty(p, qty + 1)}><Plus size={14} /></button>
                          </div>
                          <strong className="w-20 text-right text-sm">{money(Math.round(p.sellPricePaise * qty))}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls} htmlFor="customer-name">Customer Name</label>
                      <input id="customer-name" {...FIELDS.createBill.customerName} className={inputCls} placeholder="Walk-in Customer" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="customer-phone">Phone</label>
                      <input id="customer-phone" {...FIELDS.createBill.customerPhone} className={inputCls} placeholder="Optional" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="payment-method">Payment</label>
                      <select id="payment-method" aria-label="Payment method" className={inputCls} value={payment} onChange={(e) => setPayment(e.target.value as typeof payment)}>
                        <option>Cash</option><option>UPI</option><option>Card</option><option>Credit</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls} htmlFor="discount">Discount ₹</label>
                      <input id="discount" {...FIELDS.createBill.discountRupees} className={inputCls} placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                    </div>
                  </div>
                  {payment === "Credit" ? (
                    <div className="mt-3 rounded-2xl border border-[#b96a00]/40 bg-[#b96a00]/8 p-3">
                      <p className="text-sm font-semibold text-[#8a5200]">Credit Bill — enter customer name and phone; it will be saved in the credit book</p>
                      <div className="mt-2.5 grid grid-cols-2 gap-3">
                        <div>
                          <label className={labelCls} htmlFor="amount-paid">Paid Now ₹</label>
                          <input id="amount-paid" {...FIELDS.createBill.amountPaidRupees} className={inputCls} placeholder="0" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} />
                        </div>
                        <div>
                          <label className={labelCls} htmlFor="due-date">Due Date</label>
                          <input id="due-date" {...FIELDS.createBill.dueDate} type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                        </div>
                      </div>
                      <p className="mt-2 text-sm font-bold">
                        Balance credit due: <span className="text-[#8a5200]">{money(Math.max(0, cartSubtotal - Math.round((Number(discount) || 0) * 100) - Math.round((Number(amountPaid) || 0) * 100)))}</span>
                      </p>
                    </div>
                  ) : null}
                  {(() => {
                    const match = data.customers.find((c) =>
                      (customerName.trim() && c.name.trim().toLowerCase() === customerName.trim().toLowerCase()) ||
                      (customerPhone.trim() && c.phone && c.phone.replace(/\D/g, "") === customerPhone.trim().replace(/\D/g, "")));
                    return (
                      <div className="mt-3 rounded-2xl border border-[#b96a00]/35 bg-[#b96a00]/6 p-3">
                        <p className="flex items-center gap-2 text-sm font-semibold text-[#8a5200]"><Gift size={16} /> Loyalty Points</p>
                        <p className="mt-1 text-xs text-[var(--dim)]">
                          {match
                            ? `${match.name} has ${match.pointsBalance} points (= ${money(match.pointsBalance * 100)} discount).`
                            : "Enter a saved customer's name or phone to see and redeem points. New customers earn 1 point per ₹100."}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <label className="flex-1">
                            <span className="sr-only">Points to redeem</span>
                            <input aria-label="Points to redeem" className={inputCls} inputMode="numeric" placeholder="Points to redeem (1 pt = ₹1)"
                              value={pointsToRedeem} onChange={(e) => setPointsToRedeem(e.target.value.replace(/[^0-9]/g, ""))} />
                          </label>
                          {match && match.pointsBalance > 0 ? (
                            <button type="button" className={btnGhost} onClick={() => setPointsToRedeem(String(match.pointsBalance))}>Use All</button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })()}
                  <dl className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-4 text-sm">
                    <div className="flex justify-between"><dt className="text-[var(--dim)]">Subtotal</dt><dd className="font-bold">{money(cartSubtotal)}</dd></div>
                    <div className="flex justify-between"><dt className="text-[var(--dim)]">Discount</dt><dd className="font-bold">− {money(Math.round((Number(discount) || 0) * 100))}</dd></div>
                    {Number(pointsToRedeem) > 0 ? (
                      <div className="flex justify-between"><dt className="text-[var(--dim)]">Points redeemed ({pointsToRedeem} pts)</dt><dd className="font-bold text-[#8a5200]">− {money(Number(pointsToRedeem) * 100)}</dd></div>
                    ) : null}
                    <div className="flex justify-between text-base"><dt className="font-semibold">Total</dt><dd className="font-display text-xl font-bold text-[#0b6e4f]">{money(Math.max(0, cartSubtotal - Math.round((Number(discount) || 0) * 100) - (Number(pointsToRedeem) || 0) * 100))}</dd></div>
                    <div className="flex justify-between"><dt className="text-[var(--dim)]">GST included in total</dt><dd className="font-bold text-[#1a548f]">{money(cartLines.reduce((sum, l) => sum + (l.product.gstRatePct > 0 ? Math.round(l.product.sellPricePaise * l.qty * l.product.gstRatePct / (100 + l.product.gstRatePct)) : 0), 0))}</dd></div>
                    <div className="flex justify-between"><dt className="text-[var(--dim)]">Expected Profit</dt><dd className="font-bold text-[#0b6e4f]">{money(cartProfit)}</dd></div>
                  </dl>
                  {payment === "UPI" && cartLines.length > 0 ? (
                    <UpiQr upiId={data.settings.upiId} shopName={data.settings.shopName}
                      amountPaise={Math.max(0, cartSubtotal - Math.round((Number(discount) || 0) * 100) - (Number(pointsToRedeem) || 0) * 100)}
                      note="Shop bill payment" />
                  ) : null}
                  <button type="button" className={`${btnPrimary} mt-4 w-full py-3.5 text-base`} disabled={cartLines.length === 0 || createBill.isPending}
                    onClick={() => createBill.mutate()}>
                    <ReceiptText size={19} /> {createBill.isPending ? "Creating bill…" : "Create Bill"}
                  </button>
                  {cartLines.length > 0 ? (
                    <button type="button" className={`${btnGhost} mt-2 w-full`} onClick={() => setCart({})}>Clear Cart</button>
                  ) : null}
                </Panel>

                {lastBill ? (
                  <Panel title={`Receipt · ${lastBill.billNo}`} sub={`${lastBill.customerName} · ${lastBill.paymentMethod} · ${dateFmt(lastBill.createdAt)}`}>
                    <div className="mb-3 border-b border-dashed border-[var(--border)] pb-3 text-center">
                      <p className="font-display text-base font-semibold">{data.settings.shopName}</p>
                      <p className="text-xs text-[var(--dim)]">Tax Invoice / Receipt · {lastBill.billNo}</p>
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {lastBill.items.map((i) => (
                        <li key={i.id} className="flex justify-between gap-3">
                          <span>{i.productName} <span className="text-[var(--dim)]">× {qtyFmt(i.qty)}</span></span>
                          <strong>{money(i.lineTotalPaise)}</strong>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex justify-between border-t border-dashed border-[var(--border)] pt-3">
                      <span className="font-semibold">Total</span>
                      <span className="font-display text-lg font-bold text-[#0b6e4f]">{money(lastBill.totalPaise)}</span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--dim)]">Profit {money(lastBill.profitPaise)} · GST included {money(lastBill.gstPaise)} · Dashboard and stock already updated.</p>
                    {lastBill.duePaise > 0 ? (
                      <p className="mt-2 rounded-xl bg-[#b96a00]/12 px-3 py-2 text-sm font-bold text-[#8a5200]">
                        Credit balance {money(lastBill.duePaise)}{lastBill.dueDate ? ` · Due ${dateOnlyFmt(lastBill.dueDate)}` : ""} — saved in the Credit Book.
                      </p>
                    ) : null}
                    {lastBill.pointsEarned > 0 || lastBill.pointsRedeemed > 0 ? (
                      <p className="mt-2 rounded-xl bg-[#b96a00]/12 px-3 py-2 text-sm font-bold text-[#8a5200]">
                        {lastBill.pointsRedeemed > 0 ? `${lastBill.pointsRedeemed} points redeemed. ` : ""}
                        {lastBill.pointsEarned > 0 ? `${lastBill.pointsEarned} loyalty points earned on this bill.` : ""}
                      </p>
                    ) : null}
                    <UpiQr upiId={data.settings.upiId} shopName={data.settings.shopName}
                      amountPaise={lastBill.duePaise > 0 ? lastBill.duePaise : lastBill.totalPaise}
                      note={`Bill ${lastBill.billNo}`} />
                    <a href={whatsappBillLink(lastBill)} target="_blank" rel="noreferrer"
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#178a4c] px-4 py-3 text-sm font-semibold text-[#ffffff]">
                      <MessageCircle size={18} /> Send Bill on WhatsApp
                    </a>
                    <p className="mt-1.5 text-center text-xs text-[var(--dim)]">Tapping opens WhatsApp; you press send yourself. Nothing is sent automatically.</p>
                  </Panel>
                ) : null}
              </div>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "credit" ? (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  { label: "Total Credit Due", value: money(s.totalDuePaise), sub: `${s.dueBillCount} bills pending` },
                  { label: "Credit Customers", value: String(data.customers.filter((c) => c.totalDuePaise > 0).length), sub: `${data.customers.length} customers in the book` },
                  { label: "Overdue Bills", value: String(data.bills.filter((b) => b.duePaise > 0 && b.dueDate && b.dueDate < new Date().toISOString().slice(0, 10)).length), sub: "Credit past its due date" },
                  { label: "Payments Received", value: money(data.payments.reduce((sum, p) => sum + p.amountPaise, 0)), sub: `${data.payments.length} credit payments` },
                ].map((c) => (
                  <article key={c.label} className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[0_1px_2px_rgba(16,42,80,.05)] sm:p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{c.label}</p>
                    <p className="font-display mt-2 text-[26px] font-semibold leading-none sm:text-[30px]">{c.value}</p>
                    <p className="mt-1 text-sm text-[var(--dim)]">{c.sub}</p>
                  </article>
                ))}
              </div>
              <div className="grid items-start gap-5 xl:grid-cols-[360px_1fr]">
                <Panel title="Add Customer" sub="Add a new customer to the credit book">
                  <form className="space-y-3" onSubmit={(e) => {
                    e.preventDefault();
                    if (!customerForm.name.trim()) { setError("Enter the customer name."); return; }
                    addCustomer.mutate();
                  }}>
                    <div><label className={labelCls} htmlFor="cust-name">Customer Name *</label>
                      <input id="cust-name" {...FIELDS.addCustomer.name} className={inputCls} placeholder="e.g. Ramesh Kumar" value={customerForm.name} onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })} /></div>
                    <div><label className={labelCls} htmlFor="cust-phone">Phone (WhatsApp)</label>
                      <input id="cust-phone" {...FIELDS.addCustomer.phone} className={inputCls} placeholder="98XXXXXXXX" value={customerForm.phone} onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })} /></div>
                    <div><label className={labelCls} htmlFor="cust-note">Note</label>
                      <input id="cust-note" {...FIELDS.addCustomer.note} className={inputCls} placeholder="e.g. Nearby house, settles monthly" value={customerForm.note} onChange={(e) => setCustomerForm({ ...customerForm, note: e.target.value })} /></div>
                    <button type="submit" className={`${btnPrimary} w-full`} disabled={addCustomer.isPending}><Plus size={16} /> Add Customer</button>
                    <p className="text-xs text-[var(--dim)]">If you choose Payment = Credit while billing, the customer is added to the credit book automatically.</p>
                  </form>
                </Panel>
                <div className="space-y-5">
                  <Panel title="Due Reminder List" sub="Who owes how much and by when — overdue first">
                    {data.bills.filter((b) => b.duePaise > 0).length === 0 ? (
                      <p className="text-sm font-semibold text-[#0b6e4f]">No credit pending. Everyone has settled.</p>
                    ) : (
                      <ul className="divide-y divide-[var(--border)]">
                        {data.bills.filter((b) => b.duePaise > 0)
                          .sort((a, b) => (a.dueDate || "9999") < (b.dueDate || "9999") ? -1 : 1)
                          .map((b) => {
                            const overdue = b.dueDate && b.dueDate < new Date().toISOString().slice(0, 10);
                            return (
                              <li key={b.id} className="flex flex-wrap items-center gap-3 py-3.5">
                                <div className="min-w-[170px] flex-1">
                                  <p className="font-bold">{b.customerName} <span className="text-xs font-semibold text-[var(--dim)]">{b.billNo}</span></p>
                                  <p className="text-xs text-[var(--dim)]">
                                    Bill {money(b.totalPaise)} · Paid {money(b.amountPaidPaise)} · {dateFmt(b.createdAt)}
                                    {b.dueDate ? <> · <span className={overdue ? "font-semibold text-[#a61e33]" : "font-bold text-[#8a5200]"}>Due {dateOnlyFmt(b.dueDate)}{overdue ? " (Overdue!)" : ""}</span></> : null}
                                  </p>
                                </div>
                                <span className="font-display text-lg font-bold text-[#8a5200]">{money(b.duePaise)}</span>
                                <button type="button" aria-label={`Record payment for ${b.billNo}`} className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)]"
                                  onClick={() => { setPayBill(b); setPayAmount(String(b.duePaise / 100)); }}>Record Payment</button>
                                <a href={whatsappBillLink(b)} target="_blank" rel="noreferrer" aria-label={`WhatsApp reminder ${b.billNo}`}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#178a4c]/15 px-3 py-2 text-xs font-semibold text-[#178a4c]">
                                  <MessageCircle size={14} /> WhatsApp
                                </a>
                              </li>
                            );
                          })}
                      </ul>
                    )}
                  </Panel>
                  <Panel title={`Customers (${data.customers.length})`} sub="Total credit due per customer">
                    {data.customers.length === 0 ? <p className="text-sm text-[var(--dim)]">No customers yet. Add one on the left or create a Credit bill.</p> : (
                      <ul className="divide-y divide-[var(--border)]">
                        {data.customers.map((c) => (
                          <li key={`${c.id}-${c.name}`} className="flex flex-wrap items-center gap-3 py-3">
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#b96a00]/15 font-display text-sm font-bold text-[#8a5200]">
                              {c.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                            </span>
                            <div className="min-w-[160px] flex-1">
                              <p className="font-bold">{c.name}</p>
                              <p className="text-xs text-[var(--dim)]">{c.phone || "No phone"}{c.note ? ` · ${c.note}` : ""} · Total billed {money(c.totalBilledPaise)}</p>
                            </div>
                            {c.totalDuePaise > 0
                              ? <span className="rounded-full bg-[#b96a00]/15 px-3 py-1 text-sm font-semibold text-[#8a5200]">Credit due {money(c.totalDuePaise)}</span>
                              : <span className="rounded-full bg-[#0e7c5b]/12 px-3 py-1 text-sm font-semibold text-[#0b6e4f]">Settled</span>}
                            {c.id > 0 ? (
                              <button type="button" aria-label={`Delete customer ${c.name}`} className="rounded-lg bg-[#bf2a3f]/12 p-2 text-[#a61e33]"
                                onClick={() => setConfirm({ title: `Remove ${c.name}?`, body: "They will be removed from the credit book list. Bill history stays as it is.", actionLabel: "Remove", run: () => deleteCustomer.mutate(c.id) })}>
                                <Trash2 size={15} />
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                  <Panel title="Payment History" sub="Payments received against credit">
                    {data.payments.length === 0 ? <p className="text-sm text-[var(--dim)]">No credit payments received yet.</p> : (
                      <ul className="space-y-2.5">
                        {data.payments.slice(0, 10).map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f2f5f9] px-4 py-3 text-sm">
                            <CheckCircle2 size={17} className="text-[#0b6e4f]" />
                            <span className="min-w-[160px] flex-1 font-semibold">{p.customerName} · {p.billNo}</span>
                            <span className="text-[var(--dim)]">{p.method} · {dateFmt(p.createdAt)}</span>
                            <strong className="text-[#0b6e4f]">+{money(p.amountPaise)}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                </div>
              </div>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "credit" && isOwner ? (
            <div className="mt-5"><LoyaltyPanel data={data} /></div>
          ) : null}

          {data.products.length > 0 && tab === "insights" ? (
            <div className="mt-5 space-y-5">
              <Panel title="Smart Summary — Today's Business" sub="Calculated from your shop sales, stock, credit, expiry and profit data. Predictions are not guaranteed; you make the final decision."
                right={<span className="inline-flex items-center gap-1.5 rounded-full bg-[#0e7c5b]/12 px-3 py-1.5 text-xs font-semibold text-[#0b6e4f]"><Sparkles size={14} /> Smart Suggestion</span>}>
                <ul className="grid gap-2.5 md:grid-cols-2">
                  {data.insights.summaryLines.map((line) => (
                    <li key={line} className="flex gap-2.5 rounded-2xl bg-[#f2f5f9] px-4 py-3 text-sm font-semibold">
                      <Sparkles size={17} className="mt-0.5 shrink-0 text-[#0b6e4f]" /><span>{line}</span>
                    </li>
                  ))}
                </ul>
              </Panel>

              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Panel title="Next 7 Days Demand Forecast" sub="Based on the last 7 days of sales speed — how much stock may be needed">
                  {data.insights.forecast.length === 0 ? <p className="text-sm text-[var(--dim)]">The forecast will appear once there is sales data.</p> : (
                    <ul className="divide-y divide-[var(--border)]">
                      {data.insights.forecast.map((f) => (
                        <li key={f.productId} className="py-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <div className="min-w-[150px] flex-1">
                              <p className="font-bold">{f.name}</p>
                              <p className="text-xs text-[var(--dim)]">Last 7d sold {qtyFmt(f.soldLast7)} {f.unit} · {qtyFmt(f.perDay)}/{f.unit} per day · Stock {qtyFmt(f.stockQty)} {f.unit}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-display text-lg font-bold text-[#1a548f]">~{qtyFmt(f.next7Forecast)} {f.unit}</p>
                              <p className="text-xs text-[var(--dim)]">needed in next 7 days</p>
                            </div>
                          </div>
                          <div className="mt-2 h-2 rounded-full bg-[#f2f5f9]">
                            <div className={`h-full rounded-full ${f.daysLeft !== null && f.daysLeft <= 7 ? "bg-[#bf2a3f]" : "bg-[#205e9e]"}`}
                              style={{ width: `${Math.min(100, f.next7Forecast > 0 ? (f.stockQty / f.next7Forecast) * 100 : 100)}%` }} />
                          </div>
                          <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">
                            {f.daysLeft === null ? "Stock safe" : f.daysLeft <= 7
                              ? <span className="text-[#a61e33]">Stock may finish in ~{f.daysLeft} days — {f.reorderQty > 0 ? `reorder ${qtyFmt(f.reorderQty)} ${f.unit}` : "check reorder"}{f.supplierName ? ` (${f.supplierName})` : ""}</span>
                              : `Stock may last ~${f.daysLeft} days${f.reorderQty > 0 ? ` · reorder suggestion ${qtyFmt(f.reorderQty)} ${f.unit}` : ""}`}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <div className="space-y-5">
                  <Panel title="Stock-Out Risk Prediction" sub="When stock may finish at the current sales speed"
                    right={<span className="rounded-full bg-[#bf2a3f] px-2.5 py-1 text-xs font-semibold text-white">{data.insights.stockOutRisk.length}</span>}>
                    {data.insights.stockOutRisk.length === 0 ? <p className="text-sm font-semibold text-[#0b6e4f]">No stock-out risk within 7 days.</p> : (
                      <ul className="space-y-2.5">
                        {data.insights.stockOutRisk.map((f) => {
                          const product = data.products.find((p) => p.id === f.productId);
                          return (
                            <li key={f.productId} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#bf2a3f]/30 bg-[#bf2a3f]/6 px-4 py-3">
                              <AlertTriangle size={18} className="shrink-0 text-[#a61e33]" />
                              <div className="min-w-[150px] flex-1">
                                <p className="font-bold">{f.name}</p>
                                <p className="text-xs text-[var(--dim)]">Stock {qtyFmt(f.stockQty)} {f.unit} · may finish in ~{f.daysLeft} days · Suggestion: {qtyFmt(f.reorderQty)} {f.unit} order</p>
                              </div>
                              {product ? (
                                <button type="button" aria-label={`Stock in ${f.name} from AI suggestion`} className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]"
                                  onClick={() => { setAdjust({ product, mode: "in" }); setAdjustQty(f.reorderQty ? String(f.reorderQty) : ""); }}>+ Stock</button>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </Panel>

                  <Panel title="Expiry Alert" sub="Products expiring within 30 days"
                    right={<span className="rounded-full bg-[#b96a00] px-2.5 py-1 text-xs font-semibold text-white">{data.expiryAlerts.length}</span>}>
                    {data.expiryAlerts.length === 0 ? <p className="text-sm font-semibold text-[#0b6e4f]">No expiry alerts.</p> : (
                      <ul className="space-y-2.5">
                        {data.expiryAlerts.map((e) => (
                          <li key={e.productId} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f2f5f9] px-4 py-3">
                            <CalendarClock size={18} className={e.daysToExpiry <= 7 ? "text-[#a61e33]" : "text-[#8a5200]"} />
                            <div className="min-w-[150px] flex-1">
                              <p className="font-bold">{e.name}</p>
                              <p className="text-xs text-[var(--dim)]">Stock {qtyFmt(e.stockQty)} {e.unit} · Expiry {dateOnlyFmt(e.expiryDate)}</p>
                            </div>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${e.daysToExpiry < 0 ? "bg-[#bf2a3f] text-white" : e.daysToExpiry <= 7 ? "bg-[#bf2a3f]/15 text-[#a61e33]" : "bg-[#b96a00]/15 text-[#8a5200]"}`}>
                              {e.daysToExpiry < 0 ? `Expired ${Math.abs(e.daysToExpiry)}d` : e.daysToExpiry === 0 ? "Today!" : `${e.daysToExpiry} days`}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                </div>
              </div>

              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Panel title="Best Profit Products" sub="Which products bring the most profit">
                  {data.insights.bestProfit.length === 0 ? <p className="text-sm text-[var(--dim)]">The profit ranking will appear once there are sales.</p> : (
                    <ul className="space-y-3">
                      {data.insights.bestProfit.map((p, i) => {
                        const max = data.insights.bestProfit[0]?.profitPaise ?? 1;
                        return (
                          <li key={p.name}>
                            <div className="flex flex-wrap justify-between gap-2 text-sm">
                              <span className="font-semibold"><span className="text-[var(--dim)]">{i + 1}.</span> {p.name} <span className="text-xs text-[var(--dim)]">({qtyFmt(p.qty)} sold · {p.marginPct}% margin)</span></span>
                              <strong className="text-[#0b6e4f]">{money(p.profitPaise)}</strong>
                            </div>
                            <div className="mt-1.5 h-2 rounded-full bg-[#f2f5f9]">
                              <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${max > 0 ? (p.profitPaise / max) * 100 : 0}%` }} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
                <Panel title="Slow / Dead Stock" sub="Products sitting in stock with no sales in the last 14 days">
                  {data.insights.deadStock.length === 0 ? (
                    <p className="flex items-center gap-2 text-sm font-semibold text-[#0b6e4f]"><CheckCircle2 size={17} /> No dead stock — every product has sold recently.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {data.insights.deadStock.map((d) => (
                        <li key={d.productId} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f2f5f9] px-4 py-3">
                          <PackageX size={18} className="text-[#8a5200]" />
                          <div className="min-w-[150px] flex-1">
                            <p className="font-bold">{d.name}</p>
                            <p className="text-xs text-[var(--dim)]">{d.category} · Stock {qtyFmt(d.stockQty)} {d.unit}</p>
                          </div>
                          <span className="text-sm font-semibold text-[#8a5200]">{money(d.tiedValuePaise)} tied</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-3 text-xs text-[var(--dim)]">Suggestion: give an offer or discount on dead stock, or order less of it next time.</p>
                </Panel>
              </div>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "insights" ? (
            <div className="mt-5"><FestivalPanel data={data} /></div>
          ) : null}

          {data.products.length > 0 && tab === "suppliers" ? (
            <div className="mt-5 grid items-start gap-5 xl:grid-cols-[380px_1fr]">
              <Panel title="Add Supplier" sub="Save a new supplier">
                <form onSubmit={(e) => { e.preventDefault(); if (!supplierForm.name.trim()) { setError("Enter the supplier name."); return; } addSupplier.mutate(); }} className="space-y-3">
                  <div><label className={labelCls} htmlFor="supplier-name">Supplier Name</label>
                    <input id="supplier-name" {...FIELDS.addSupplier.name} className={inputCls} placeholder="e.g. ABC Traders" value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} /></div>
                  <div><label className={labelCls} htmlFor="supplier-phone">Phone</label>
                    <input id="supplier-phone" {...FIELDS.addSupplier.phone} className={inputCls} placeholder="Phone number" value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} /></div>
                  <div><label className={labelCls} htmlFor="supplier-address">Address</label>
                    <input id="supplier-address" {...FIELDS.addSupplier.address} className={inputCls} placeholder="Address" value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} /></div>
                  <div><label className={labelCls} htmlFor="supplier-category">Category</label>
                    <input id="supplier-category" {...FIELDS.addSupplier.category} className={inputCls} value={supplierForm.category} onChange={(e) => setSupplierForm({ ...supplierForm, category: e.target.value })} /></div>
                  <button type="submit" className={`${btnPrimary} w-full`} disabled={addSupplier.isPending}><Plus size={16} /> Add Supplier</button>
                </form>
              </Panel>
              <div className="space-y-5">
                <Panel title={`Suppliers (${data.suppliers.length})`} sub="See what to reorder from each supplier">
                  <div className="grid gap-3 md:grid-cols-2">
                    {data.suppliers.map((sup) => (
                      <article key={sup.id} className="rounded-2xl border border-[var(--border)] bg-[#f2f5f9] p-4">
                        <div className="flex items-start gap-3">
                          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#205e9e]/18 text-[#1a548f]"><Truck size={20} /></span>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold">{sup.name}</p>
                            <p className="text-xs text-[var(--dim)]">{sup.category} · {sup.address || "No address"}</p>
                            {sup.phone ? <p className="mt-1 inline-flex items-center gap-1 text-sm font-semibold"><Phone size={14} /> {sup.phone}</p> : null}
                          </div>
                          <button type="button" aria-label={`Delete supplier ${sup.name}`} className="rounded-lg bg-[#bf2a3f]/12 p-2 text-[#a61e33]"
                            onClick={() => setConfirm({ title: `Delete ${sup.name}?`, body: "Products will stay; only the supplier link is removed.", actionLabel: "Delete", run: () => deleteSupplier.mutate(sup.id) })}>
                            <Trash2 size={16} />
                          </button>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
                          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1">{sup.productCount} products</span>
                          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1">Stock {money(sup.stockValuePaise)}</span>
                          {sup.lowStockCount > 0 ? <span className="rounded-full bg-[#bf2a3f]/15 px-2.5 py-1 text-[#a61e33]">{sup.lowStockCount} low stock</span> : null}
                          {sup.balancePaise > 0
                            ? <span className="rounded-full bg-[#b96a00]/15 px-2.5 py-1 text-[#8a5200]">Payable due {money(sup.balancePaise)}</span>
                            : <span className="rounded-full bg-[#0e7c5b]/12 px-2.5 py-1 text-[#0b6e4f]">Payments settled</span>}
                        </div>
                      </article>
                    ))}
                  </div>
                  {data.suppliers.length === 0 ? <p className="text-sm text-[var(--dim)]">No suppliers yet. Add one on the left.</p> : null}
                </Panel>
                <Panel title="Reorder List" sub="Low-stock products — order these from the supplier">
                  {lowStock.length === 0 ? <p className="text-sm text-[#0b6e4f]">Nothing to reorder. All stock levels are OK.</p> : (
                    <ul className="divide-y divide-[var(--border)]">
                      {lowStock.map((p) => (
                        <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                          <div className="min-w-[160px] flex-1">
                            <p className="font-bold">{p.name}</p>
                            <p className="text-xs text-[var(--dim)]">{p.supplierName || "No supplier assigned"}</p>
                          </div>
                          <span className="text-sm font-semibold text-[#a61e33]">{qtyFmt(p.stockQty)} {p.unit} left</span>
                          <button type="button" aria-label={`Stock in ${p.name} from reorder`} className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)]"
                            onClick={() => { setAdjust({ product: p, mode: "in" }); setAdjustQty(""); }}>Stock Received</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "reports" ? (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  { label: "Today's Sales", value: money(s.todaySalesPaise), sub: `${s.todayBills} bills` },
                  { label: "Today's Profit", value: money(s.todayProfitPaise), sub: "After discount" },
                  { label: "Month Sales", value: money(s.monthSalesPaise), sub: `Profit ${money(s.monthProfitPaise)}` },
                  { label: "Total Bills", value: String(s.totalBills), sub: `${s.supplierCount} suppliers` },
                ].map((c) => (
                  <article key={c.label} className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[0_1px_2px_rgba(16,42,80,.05)] sm:p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{c.label}</p>
                    <p className="font-display mt-2 text-[26px] font-semibold leading-none sm:text-[30px]">{c.value}</p>
                    <p className="mt-1 text-sm text-[var(--dim)]">{c.sub}</p>
                  </article>
                ))}
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                <Panel title="Sales — Last 7 Days" sub="Daily sales and profit"
                  right={<button type="button" className={btnGhost} onClick={() => exportCsv("bills")}><Download size={15} /> Sales CSV</button>}>
                  <SalesChart data={data.salesByDay} />
                </Panel>
                <Panel title="Top Selling Products" sub="Ranked by sales value"
                  right={<button type="button" className={btnGhost} onClick={() => exportCsv("products")}><Download size={15} /> Products CSV</button>}>
                  {data.topProducts.length === 0 ? <p className="text-sm text-[var(--dim)]">No sales yet.</p> : (
                    <ul className="space-y-3">
                      {data.topProducts.map((t, i) => {
                        const max = data.topProducts[0]?.salesPaise ?? 1;
                        return (
                          <li key={t.name}>
                            <div className="flex justify-between gap-3 text-sm">
                              <span className="font-semibold"><span className="text-[var(--dim)]">{i + 1}.</span> {t.name} <span className="text-xs text-[var(--dim)]">({qtyFmt(t.qty)} sold)</span></span>
                              <strong>{money(t.salesPaise)}</strong>
                            </div>
                            <div className="mt-1.5 h-2 rounded-full bg-[#f2f5f9]">
                              <div className="h-full rounded-full bg-[var(--accent)] transition-all duration-700" style={{ width: `${(t.salesPaise / max) * 100}%` }} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
              </div>
              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Panel title="Category Stock Value" sub="How much cash is tied up in stock per category">
                  <ul className="space-y-3">
                    {data.categories.map((c) => (
                      <li key={c.category} className="flex items-center justify-between gap-3 rounded-2xl bg-[#f2f5f9] px-4 py-3">
                        <span className="font-semibold">{c.category} <span className="text-xs text-[var(--dim)]">({c.products} products)</span></span>
                        <strong>{money(c.stockValuePaise)}</strong>
                      </li>
                    ))}
                  </ul>
                </Panel>
                <Panel title="Stock Movement History" sub="Recent stock in / out / sale">
                  <ul className="space-y-3">
                    {data.movements.slice(0, 10).map((m) => (
                      <li key={m.id} className="flex gap-3 text-sm">
                        {m.qtyChange >= 0 ? <ArrowUpCircle size={19} className="mt-0.5 shrink-0 text-[#0b6e4f]" /> : <ArrowDownCircle size={19} className="mt-0.5 shrink-0 text-[#a61e33]" />}
                        <div>
                          <p className="font-semibold">{m.productName} {m.qtyChange >= 0 ? "+" : ""}{qtyFmt(m.qtyChange)} → stock {qtyFmt(m.stockAfter)}</p>
                          <p className="text-xs text-[var(--dim)]">{m.reason} · {dateFmt(m.createdAt)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
              <GstPanel data={data} />
              <Panel title="Recent Bills" sub="Cancelling a bill returns stock automatically">
                <BillList bills={data.bills.slice(0, 15)} onCancel={(b) => setConfirm({
                  title: `Cancel ${b.billNo}?`, body: "The bill will be cancelled, items return to stock, and sales totals will reduce.",
                  actionLabel: "Cancel Bill", run: () => cancelBill.mutate(b.id),
                })} />
              </Panel>
            </div>
          ) : null}

          {data.products.length > 0 && tab === "ai" && isOwner ? (
            <AiPackTab data={data} succeed={succeed} fail={fail} onGoOperations={() => setTab("advance")} />
          ) : null}

          {data.products.length > 0 && tab === "advance" && isOwner ? (
            <AdvanceTab data={data} role={role} succeed={succeed} fail={fail}
              onLock={() => { setRole(null); try { sessionStorage.removeItem("shop-role"); sessionStorage.removeItem("shop-auth"); } catch { /* ignore */ } }}
              confirmAction={(title, body, actionLabel, run) => setConfirm({ title, body, actionLabel, run })} onSwitchStore={switchStore} />
          ) : null}

          {data.products.length > 0 && tab === "dashboard" ? (
            <div className="mt-5">
              <Panel title="Recent Bills" sub="Latest sales, live"
                right={<button type="button" className={btnGhost} onClick={() => setTab("reports")}><TrendingUp size={15} /> Full Reports</button>}>
                <BillList bills={data.bills.slice(0, 5)} onCancel={(b) => setConfirm({
                  title: `Cancel ${b.billNo}?`, body: "The bill will be cancelled and items will return to stock.",
                  actionLabel: "Cancel Bill", run: () => cancelBill.mutate(b.id),
                })} />
              </Panel>
            </div>
          ) : null}

          {isOwner ? <p className="mt-6 text-center text-xs text-[var(--dim)] lg:hidden">
            <button type="button" className="font-bold underline" onClick={() => setConfirm({
              title: "Reset demo data?", body: "All demo data will be deleted and fresh demo data will be loaded.",
              actionLabel: "Reset Demo", run: () => reset.mutate(),
            })}>Reset Demo Data</button>
          </p> : null}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-white/97 pb-safe shadow-[0_-4px_20px_rgba(16,42,80,.08)] backdrop-blur lg:hidden">
        <div className={`grid ${role === "cashier" ? "grid-cols-3" : "grid-cols-5"}`}>
          {(role === "cashier" ? visibleNav : nav.filter((n) => ["dashboard", "products", "billing", "credit"].includes(n.id))).map((n) => (
            <button key={n.id} type="button" onClick={() => setTab(n.id)} aria-current={tab === n.id ? "page" : undefined} aria-label={n.label}
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${tab === n.id ? "font-semibold text-[#0b4ea2]" : "text-[var(--dim)]"}`}>
              {n.icon}{n.short}
              {n.id === "products" && s.lowStockCount > 0 ? <span className="absolute right-[18%] top-1 rounded-full bg-[#d92d20] px-1.5 text-[10px] font-semibold text-white">{s.lowStockCount}</span> : null}
              {n.id === "billing" && cartLines.length > 0 ? <span className="absolute right-[18%] top-1 rounded-full bg-[#b96a00] px-1.5 text-[10px] font-semibold text-white">{cartLines.length}</span> : null}
              {n.id === "credit" && s.dueBillCount > 0 ? <span className="absolute right-[18%] top-1 rounded-full bg-[#b96a00] px-1.5 text-[10px] font-semibold text-white">{s.dueBillCount}</span> : null}
            </button>
          ))}
          {role !== "cashier" ? (
            <button type="button" onClick={() => setMoreOpen(true)} aria-label="More sections"
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${["suppliers", "reports", "ai", "advance", "insights"].includes(tab) ? "font-semibold text-[#0b4ea2]" : "text-[var(--dim)]"}`}>
              <LayoutGrid size={20} />More
            </button>
          ) : null}
        </div>
      </nav>

      {moreOpen ? (
        <Modal title="More Sections" onClose={() => setMoreOpen(false)}>
          <div className="grid grid-cols-2 gap-2.5">
            {nav.filter((n) => ["suppliers", "reports", "ai", "advance", "insights"].includes(n.id)).map((n) => (
              <button key={n.id} type="button" onClick={() => { setTab(n.id); setMoreOpen(false); }}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm font-semibold ${tab === n.id ? "border-[#0b4ea2] bg-[#e8f0fe] text-[#0a3d7c]" : "border-[var(--border)] bg-white"}`}>
                {n.icon}{n.label}
                {n.id === "ai" ? <span className="ml-auto rounded-md bg-[#6d5df6] px-1.5 py-0.5 text-[10px] font-bold text-white">AI</span> : null}
              </button>
            ))}
            <button type="button" onClick={() => { setMoreOpen(false); setHelpOpen(true); }}
              className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-white px-3.5 py-3 text-left text-sm font-semibold">
              <HelpCircle size={20} />Help &amp; Support
            </button>
          </div>
        </Modal>
      ) : null}

      {helpOpen ? (
        <Modal title="Help & Support" onClose={() => setHelpOpen(false)}>
          <ul className="space-y-3 text-sm leading-relaxed text-[#33506f]">
            <li><strong className="text-[#0a2a52]">Add stock data:</strong> Products → Add Product, or tap + Stock on any product. Dashboard, sales and AI insights update instantly.</li>
            <li><strong className="text-[#0a2a52]">Billing:</strong> search or scan an item in the Billing panel, choose UPI / Cash / Card, then Print Bill or WhatsApp Bill.</li>
            <li><strong className="text-[#0a2a52]">Stores:</strong> switch stores from the store pill at the top. Add up to 100 stores in Operations → Stores.</li>
            <li><strong className="text-[#0a2a52]">Settings:</strong> shop name, UPI ID, staff PINs, backup and full source code are in Operations.</li>
            <li><strong className="text-[#0a2a52]">Install app:</strong> tap Install App on the mobile banner, or open Operations → Install App on Mobile. On iPhone: Safari Share → Add to Home Screen. On Android: Install App, or Chrome menu → Install app.</li>
            <li><strong className="text-[#0a2a52]">Demo data:</strong> this shop is loaded with clearly labelled demo data. Replace it with your real products before shop use.</li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            {isOwner ? (
              <button type="button" className={btnGhost} onClick={() => { setHelpOpen(false); setTab("advance"); }}>
                <Settings size={16} /> Open Settings
              </button>
            ) : null}
            <button type="button" className={btnGhost} onClick={() => { setHelpOpen(false); setRole(null); try { sessionStorage.removeItem("shop-role"); sessionStorage.removeItem("shop-auth"); } catch { /* ignore */ } }}>
              <Lock size={16} /> Lock / Switch Staff
            </button>
            {isOwner ? (
              <button type="button" className={btnGhost} onClick={() => { setHelpOpen(false); setConfirm({
                title: "Reset demo data?", body: "All current demo products, bills and suppliers will be deleted and fresh demo data will be loaded.",
                actionLabel: "Reset Demo", run: () => reset.mutate(),
              }); }}>
                <RefreshCw size={16} /> Reset Demo Data
              </button>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {/* Product modal */}
      {productModal ? (
        <Modal title={productModal.mode === "edit" ? "Edit Product" : "Add Product"} onClose={() => setProductModal(null)}>
          <form onSubmit={submitProduct} className="space-y-3">
            <div><label className={labelCls} htmlFor="p-name">Product Name *</label>
              <input id="p-name" {...FIELDS.addProduct.name} className={inputCls} placeholder="e.g. Ponni Rice" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls} htmlFor="p-category">Category</label>
                <input id="p-category" {...FIELDS.addProduct.category} className={inputCls} list="category-list" value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value })} />
                <datalist id="category-list"><option value="Grocery" /><option value="Fresh" /><option value="Household" /><option value="Snacks" /><option value="Stationery" /><option value="General" /></datalist></div>
              <div><label className={labelCls} htmlFor="p-unit">Unit</label>
                <select id="p-unit" aria-label="Unit" className={inputCls} value={productForm.unit} onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}>
                  <option>pcs</option><option>kg</option><option>g</option><option>litre</option><option>ml</option><option>packet</option><option>box</option><option>tray</option>
                </select></div>
              <div><label className={labelCls} htmlFor="p-buy">Buy Price ₹</label>
                <input id="p-buy" {...FIELDS.addProduct.buyPriceRupees} className={inputCls} placeholder="52" value={productForm.buy} onChange={(e) => setProductForm({ ...productForm, buy: e.target.value })} /></div>
              <div><label className={labelCls} htmlFor="p-sell">Sell Price ₹ *</label>
                <input id="p-sell" {...FIELDS.addProduct.sellPriceRupees} className={inputCls} placeholder="60" value={productForm.sell} onChange={(e) => setProductForm({ ...productForm, sell: e.target.value })} /></div>
              <div><label className={labelCls} htmlFor="p-stock">Stock Quantity</label>
                <input id="p-stock" {...FIELDS.addProduct.stockQty} className={inputCls} placeholder="100" value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} /></div>
              <div><label className={labelCls} htmlFor="p-reorder">Low Stock Alert Level</label>
                <input id="p-reorder" {...FIELDS.addProduct.reorderLevel} className={inputCls} placeholder="10" value={productForm.reorder} onChange={(e) => setProductForm({ ...productForm, reorder: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls} htmlFor="p-sku">SKU (optional)</label>
                <input id="p-sku" {...FIELDS.addProduct.sku} className={inputCls} placeholder="DEMO-001" value={productForm.sku} onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })} /></div>
              <div><label className={labelCls} htmlFor="p-barcode">Barcode (for scanning)</label>
                <input id="p-barcode" {...FIELDS.addProduct.barcode} className={inputCls} placeholder="8901234567890" value={productForm.barcode} onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })} /></div>
              <div><label className={labelCls} htmlFor="p-expiry">Expiry Date</label>
                <input id="p-expiry" {...FIELDS.addProduct.expiryDate} type="date" className={inputCls} value={productForm.expiryDate} onChange={(e) => setProductForm({ ...productForm, expiryDate: e.target.value })} /></div>
              <div><label className={labelCls} htmlFor="p-gst">GST % (included in sell price)</label>
                <select id="p-gst" aria-label="GST percent" className={inputCls} value={productForm.gstRatePct} onChange={(e) => setProductForm({ ...productForm, gstRatePct: e.target.value })}>
                  <option value="0">0% (no GST)</option><option value="5">5%</option><option value="12">12%</option><option value="18">18%</option><option value="28">28%</option>
                </select></div>
            </div>
            <div><label className={labelCls} htmlFor="p-supplier">Supplier</label>
              <select id="p-supplier" aria-label="Supplier" className={inputCls} value={productForm.supplierId} onChange={(e) => setProductForm({ ...productForm, supplierId: e.target.value })}>
                <option value="">No supplier</option>
                {data.suppliers.map((sup) => <option key={sup.id} value={sup.id}>{sup.name}</option>)}
              </select></div>
            {productForm.buy && productForm.sell ? (
              <p className="rounded-xl bg-[#0e7c5b]/10 px-3.5 py-2.5 text-sm font-semibold text-[#0b6e4f]">
                Profit per unit: {money(Math.round((Number(productForm.sell) - Number(productForm.buy)) * 100))}
              </p>
            ) : null}
            {formError ? <p role="alert" className="text-sm font-semibold text-[#a61e33]">{formError}</p> : null}
            <div className="flex gap-2 pt-1">
              <button type="button" className={`${btnGhost} flex-1`} onClick={() => setProductModal(null)}>Cancel</button>
              <button type="submit" className={`${btnPrimary} flex-1`} disabled={saveProduct.isPending}>
                {saveProduct.isPending ? "Saving…" : productModal.mode === "edit" ? "Update Product" : "Add Product"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {/* Stock adjust modal */}
      {adjust ? (
        <Modal title={`${adjust.mode === "in" ? "Stock In" : "Stock Out"} — ${adjust.product.name}`} onClose={() => setAdjust(null)}>
          <p className="text-sm text-[var(--dim)]">Current stock: <strong className="text-[var(--text)]">{qtyFmt(adjust.product.stockQty)} {adjust.product.unit}</strong>
            {adjustQty && Number(adjustQty) > 0 ? <> → <strong className="text-[#0b6e4f]">{qtyFmt(adjust.product.stockQty + (adjust.mode === "in" ? Number(adjustQty) : -Number(adjustQty)))} {adjust.product.unit}</strong></> : null}
          </p>
          <form className="mt-4 space-y-3" onSubmit={(e) => {
            e.preventDefault();
            if (!adjustQty || Number(adjustQty) <= 0) { setError("Enter the quantity."); return; }
            adjustStock.mutate();
          }}>
            <div><label className={labelCls} htmlFor="adjust-qty">Quantity ({adjust.product.unit})</label>
              <input id="adjust-qty" {...FIELDS.adjustStock.qty} className={inputCls} placeholder="10" value={adjustQty} onChange={(e) => setAdjustQty(e.target.value)} autoFocus /></div>
            <div><label className={labelCls} htmlFor="adjust-reason">Reason (optional)</label>
              <input id="adjust-reason" {...FIELDS.adjustStock.reason} className={inputCls}
                placeholder={adjust.mode === "in" ? "Received from supplier" : "Damage / expiry"}
                value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} /></div>
            <div className="flex gap-2">
              <button type="button" className={`${btnGhost} flex-1`} onClick={() => setAdjust(null)}>Cancel</button>
              <button type="submit" className={`${btnPrimary} flex-1`} disabled={adjustStock.isPending}>
                {adjustStock.isPending ? "Updating…" : adjust.mode === "in" ? "+ Add Stock" : "− Remove Stock"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {/* Credit payment modal */}
      {payBill ? (
        <Modal title={`Credit Payment — ${payBill.billNo}`} onClose={() => setPayBill(null)}>
          <p className="text-sm text-[var(--dim)]">
            {payBill.customerName} · Bill {money(payBill.totalPaise)} · Paid {money(payBill.amountPaidPaise)} ·
            Balance <strong className="text-[#8a5200]">{money(payBill.duePaise)}</strong>
            {payBill.dueDate ? <> · Due {dateOnlyFmt(payBill.dueDate)}</> : null}
          </p>
          <form className="mt-4 space-y-3" onSubmit={(e) => {
            e.preventDefault();
            if (!payAmount || Number(payAmount) <= 0) { setError("Enter the payment amount."); return; }
            recordPayment.mutate();
          }}>
            <div><label className={labelCls} htmlFor="pay-amount">Payment Amount ₹</label>
              <input id="pay-amount" {...FIELDS.recordPayment.amountRupees} className={inputCls} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} autoFocus /></div>
            <div><label className={labelCls} htmlFor="pay-method">Payment Method</label>
              <select id="pay-method" aria-label="Payment method" className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
                <option>Cash</option><option>UPI</option><option>Card</option>
              </select></div>
            <div className="flex gap-2">
              <button type="button" className={`${btnGhost} flex-1`} onClick={() => setPayBill(null)}>Cancel</button>
              <button type="submit" className={`${btnPrimary} flex-1`} disabled={recordPayment.isPending}>
                {recordPayment.isPending ? "Saving…" : "Save Payment"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {/* Barcode camera scan modal */}
      {scanOpen ? (
        <BarcodeScanner
          onClose={() => setScanOpen(false)}
          onDetected={(code) => { setScanOpen(false); addByBarcode(code); }}
        />
      ) : null}

      {/* Confirm modal */}
      {confirm ? (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <p className="text-sm text-[var(--dim)]">{confirm.body}</p>
          <div className="mt-5 flex gap-2">
            <button type="button" className={`${btnGhost} flex-1`} onClick={() => setConfirm(null)}>No, keep it</button>
            <button type="button" className="flex-1 rounded-lg bg-[#bf2a3f] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#a61e33]"
              onClick={() => { confirm.run(); setConfirm(null); }}>{confirm.actionLabel}</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function UpiQr({ upiId, shopName, amountPaise, note }: { upiId: string; shopName: string; amountPaise: number; note: string }) {
  if (!upiId || amountPaise <= 0) {
    return (
      <p className="mt-3 rounded-2xl bg-[#f2f5f9] px-4 py-3 text-sm font-semibold text-[var(--dim)]">
        <QrCode size={16} className="mr-1.5 inline" />
        Set the shop UPI ID in Operations → Shop Settings to show a payment QR code here.
      </p>
    );
  }
  const amount = (amountPaise / 100).toFixed(2);
  const upiUrl = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(shopName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
  return (
    <div className="mt-3 rounded-2xl border border-[#205e9e]/40 bg-[#f2f5f9] p-4 text-center">
      <p className="flex items-center justify-center gap-2 text-sm font-semibold"><QrCode size={17} className="text-[#1a548f]" /> UPI QR — {money(amountPaise)}</p>
      <div className="mx-auto mt-3 w-fit rounded-2xl bg-white p-3">
        <QRCodeSVG value={upiUrl} size={168} aria-label={`UPI QR code for ${money(amountPaise)} to ${upiId}`} />
      </div>
      <p className="mt-2.5 text-sm font-semibold">{shopName} · {upiId}</p>
      <p className="mt-1 text-xs text-[var(--dim)]">Customer scans this in their UPI app (GPay / PhonePe / Paytm) and pays the exact amount. Payment happens in their app — confirm receipt before handing over goods.</p>
      {upiId === "demo-shop@upi" ? (
        <p className="mt-2 rounded-xl bg-[#b96a00]/12 px-3 py-2 text-xs font-bold text-[#7c4a00]">Demo UPI ID — set your real shop UPI ID in Operations → Shop Settings.</p>
      ) : null}
    </div>
  );
}

function PinLock({ shopName, pinsChanged, stores, currentStoreId, onUnlock }: { shopName: string; pinsChanged: boolean; stores: { id: number; name: string; address: string }[]; currentStoreId: number; onUnlock: (role: Role, token: string, storeId: number) => void }) {
  const [selectedRole, setSelectedRole] = useState<Role>("owner");
  const [selectedStoreId, setSelectedStoreId] = useState<number>(() => {
    try { return Number(localStorage.getItem("shop-store-id")) || currentStoreId; } catch { return currentStoreId; }
  });
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function unlock() {
    if (pin.length < 4) { setError("Enter your PIN (at least 4 digits)."); return; }
    setBusy(true); setError("");
    try {
      try { localStorage.setItem("shop-store-id", String(selectedStoreId)); } catch { /* ignore */ }
      const result = await api.verifyPin({ role: selectedRole, pin });
      if (result.ok) onUnlock(selectedRole, result.token, selectedStoreId);
      else setError(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify PIN. Try again.");
    } finally { setBusy(false); }
  }
  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-b from-[#05264e] to-[#031831] px-4 py-8 text-[var(--text)]">
      <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-[0_24px_60px_rgba(4,18,38,.45)] sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#0a3565] text-[#7db8f5]"><Box size={28} strokeWidth={1.6} /></span>
          <div>
            <p className="font-display text-[24px] font-bold leading-none tracking-tight text-[#0a2a52]">StockPro</p>
            <p className="mt-1 text-[10px] font-semibold tracking-[0.22em] text-[#1a56db]">INVENTORY SUITE</p>
          </div>
        </div>
        <h1 className="font-display mt-5 text-[22px] font-semibold leading-tight">{shopName}</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">Inventory &amp; billing software. Sign in with your staff PIN to continue. <span className="ml-1 rounded bg-[#b96a00]/12 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#8a5200]">DEMO DATA</span></p>
        <InstallAppBanner />
        <div className="mt-5 grid grid-cols-2 gap-2" role="group" aria-label="Select staff role">
          {(["owner", "cashier"] as Role[]).map((r) => (
            <button key={r} type="button" aria-pressed={selectedRole === r}
              className={`rounded-xl border px-4 py-3 text-left ${selectedRole === r ? "border-[#173a66] bg-[#eef3fa] ring-1 ring-[#173a66]" : "border-[var(--border)] bg-white hover:bg-[#f2f5f9]"}`}
              onClick={() => { setSelectedRole(r); setError(""); }}>
              <span className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} className="text-[#173a66]" /> {r === "owner" ? "Owner" : "Cashier"}</span>
              <span className="mt-1 block text-xs text-[var(--dim)]">{r === "owner" ? "Full access — stock, reports, settings" : "Billing and view stock only"}</span>
            </button>
          ))}
        </div>
        {stores.length > 1 ? (
          <div className="mt-4">
            <label className={labelCls} htmlFor="login-store">Store {selectedRole === "cashier" ? "(cashier is assigned to this store)" : ""}</label>
            <select id="login-store" aria-label="Select store" className={inputCls} value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(Number(e.target.value))}>
              {stores.map((st) => <option key={st.id} value={st.id}>{st.name}{st.address ? ` — ${st.address}` : ""}</option>)}
            </select>
          </div>
        ) : null}
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void unlock(); }}>
          <div>
            <label className={labelCls} htmlFor="login-pin">{selectedRole === "owner" ? "Owner" : "Cashier"} PIN</label>
            <input id="login-pin" {...FIELDS.verifyPin.pin} aria-label="Staff PIN" className={`${inputCls} text-center font-display text-2xl tracking-[0.4em]`}
              inputMode="numeric" autoComplete="off" placeholder="••••" value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} autoFocus />
          </div>
          {error ? <p role="alert" className="rounded-xl bg-[#bf2a3f]/12 px-3.5 py-2.5 text-sm font-semibold text-[#7f1d2d]">{error}</p> : null}
          <button type="submit" className={`${btnPrimary} w-full py-3.5 text-base`} disabled={busy}>
            <Lock size={18} /> {busy ? "Checking PIN…" : `Unlock as ${selectedRole === "owner" ? "Owner" : "Cashier"}`}
          </button>
        </form>
        {!pinsChanged ? (
          <p className="mt-4 rounded-xl border border-[#b96a00]/35 bg-[#fdf6e9] px-4 py-3 text-sm font-medium text-[#7c4a00]">
            Demo PINs are still active. Use the PIN shared with you privately, then change both PINs in Operations before real shop use.
          </p>
        ) : (
          <p className="mt-4 text-sm text-[var(--dim)]">PINs were changed from the demo defaults. Ask the owner if you forgot yours.</p>
        )}
        <p className="mt-5 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--dim)]">Owner: full access · Cashier: billing and stock view</p>
      </section>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0b1e38]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-white p-5 pb-safe shadow-[0_20px_50px_rgba(11,30,56,.25)] sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-[17px] font-semibold">{title}</h2>
          <button type="button" aria-label="Close dialog" className="rounded-lg bg-[var(--surface2)] p-2" onClick={onClose}><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ProductTable({ products, flashed, onStockIn, onBill }: {
  products: Product[]; flashed: Set<number>; onStockIn: (p: Product) => void; onBill: (p: Product) => void;
}) {
  return (
    <ul className="divide-y divide-[var(--border)]">
      {products.map((p) => {
        const st = stockStatus(p);
        return (
          <li key={p.id} className={`flex flex-wrap items-center gap-3 py-3 ${flashed.has(p.id) ? "flash rounded-xl px-2" : ""}`}>
            <div className="min-w-[150px] flex-1">
              <p className="font-bold">{p.name}</p>
              <p className="text-xs text-[var(--dim)]">{p.category} · {money(p.sellPricePaise)}/{p.unit}</p>
            </div>
            <span className="font-display text-lg font-bold">{qtyFmt(p.stockQty)} <span className="text-sm text-[var(--dim)]">{p.unit}</span></span>
            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
            <button type="button" aria-label={`Stock in ${p.name}`} className="rounded-lg bg-[#0e7c5b]/15 px-3 py-1.5 text-xs font-semibold text-[#0b6e4f]" onClick={() => onStockIn(p)}>+ Stock</button>
            <button type="button" aria-label={`Add ${p.name} to bill`} disabled={p.stockQty <= 0} className="rounded-lg bg-[#205e9e]/20 px-3 py-1.5 text-xs font-semibold text-[#1a548f] disabled:opacity-40" onClick={() => onBill(p)}>Bill</button>
          </li>
        );
      })}
    </ul>
  );
}

function BillList({ bills, onCancel }: { bills: Bill[]; onCancel: (b: Bill) => void }) {
  if (bills.length === 0) return <p className="text-sm text-[var(--dim)]">No bills yet. Create your first bill in Billing.</p>;
  return (
    <ul className="divide-y divide-[var(--border)]">
      {bills.map((b) => (
        <li key={b.id} className={`flex flex-wrap items-center gap-3 py-3 ${b.status === "cancelled" ? "opacity-55" : ""}`}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface2)] text-[#0b6e4f]"><ReceiptText size={18} /></span>
          <div className="min-w-[170px] flex-1">
            <p className="font-bold">{b.billNo} · {b.customerName}</p>
            <p className="truncate text-xs text-[var(--dim)]">
              {b.items.map((i) => `${i.productName} ×${qtyFmt(i.qty)}`).join(", ")} · {dateFmt(b.createdAt)}
            </p>
          </div>
          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-semibold">{b.paymentMethod}</span>
          <div className="text-right">
            <p className="font-display font-bold">{money(b.totalPaise)}</p>
            <p className="text-xs text-[#0b6e4f]">Profit {money(b.profitPaise)}</p>
            {b.duePaise > 0 ? <p className="text-xs font-semibold text-[#8a5200]">Credit due {money(b.duePaise)}{b.dueDate ? ` · Due ${dateOnlyFmt(b.dueDate)}` : ""}</p> : null}
          </div>
          {b.status !== "cancelled" ? (
            <a href={whatsappBillLink(b)} target="_blank" rel="noreferrer" aria-label={`WhatsApp bill ${b.billNo}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#178a4c]/15 px-3 py-1.5 text-xs font-semibold text-[#178a4c]">
              <MessageCircle size={14} /> WhatsApp
            </a>
          ) : null}
          {b.status === "cancelled"
            ? <span className="rounded-full bg-[#bf2a3f]/15 px-2.5 py-1 text-xs font-semibold text-[#a61e33]">Cancelled</span>
            : <button type="button" aria-label={`Cancel bill ${b.billNo}`} className="rounded-lg bg-[#bf2a3f]/12 px-3 py-1.5 text-xs font-semibold text-[#a61e33]" onClick={() => onCancel(b)}>Cancel</button>}
        </li>
      ))}
    </ul>
  );
}

type DetectedBarcode = { rawValue?: string };
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
};

function BarcodeScanner({ onClose, onDetected }: { onClose: () => void; onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState("Opening camera…");
  const [manual, setManual] = useState("");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    async function start() {
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (!Detector) {
        setStatus("Camera barcode scanning is not supported in this browser. Type the barcode number below to add it.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("No camera access. Type the barcode number below to add it.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setStatus("Show the product barcode to the camera…");
        const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
        timer = setInterval(async () => {
          if (!videoRef.current || stopped) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue;
            if (value) { stopped = true; onDetected(value); }
          } catch { /* keep scanning */ }
        }, 450);
      } catch {
        setStatus("Camera permission was not given. Allow camera access in the browser, or type the barcode below.");
      }
    }
    void start();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal title="Barcode / QR Scan" onClose={onClose}>
      <div className="overflow-hidden rounded-2xl bg-black">
        <video ref={videoRef} className="aspect-[4/3] w-full object-cover" playsInline muted aria-label="Barcode scanner camera" />
      </div>
      <p role="status" className="mt-3 text-sm font-semibold text-[var(--dim)]">{status}</p>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) onDetected(manual.trim()); }}>
        <label className="flex-1">
          <span className="sr-only">Manual barcode entry</span>
          <input aria-label="Manual barcode entry" className={inputCls} placeholder="Type barcode number" value={manual} onChange={(e) => setManual(e.target.value)} inputMode="numeric" />
        </label>
        <button type="submit" className={btnPrimary}>Add to Bill</button>
      </form>
      <button type="button" className={`${btnGhost} mt-3 w-full`} onClick={onClose}>Close</button>
    </Modal>
  );
}
