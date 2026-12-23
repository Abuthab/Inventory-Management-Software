import { useEffect, useState } from "react";
import {
  CheckCircle2, Download, MonitorSmartphone, MoreVertical, Share, Smartphone, WifiOff, X,
} from "lucide-react";
import icon192 from "./assets/icon-192.png";
import icon512 from "./assets/icon-512.png";
import iconMaskable512 from "./assets/icon-maskable-512.png";
import appleTouchIcon from "./assets/apple-touch-icon.png";
import serviceWorkerAssetUrl from "./assets/stockpro-sw.txt" with { type: "file" };

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const INSTALL_EVENT = "stockpro-install-state";
const DISMISS_KEY = "stockpro-install-dismissed-at";
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let pwaSetupDone = false;

function appBaseUrl(): URL {
  const url = new URL(window.location.href);
  url.hash = "";
  url.search = "";
  if (!url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, url.pathname.lastIndexOf("/") + 1);
  }
  return url;
}

function setMeta(name: string, content: string) {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function setLink(rel: string, href: string, extra: Record<string, string> = {}) {
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement("link");
    link.rel = rel;
    document.head.appendChild(link);
  }
  link.href = href;
  for (const [key, value] of Object.entries(extra)) link.setAttribute(key, value);
  return link;
}

function buildManifest(): Record<string, unknown> {
  const base = appBaseUrl();
  const absolute = (path: string) => new URL(path, window.location.href).href;
  return {
    name: "StockPro Inventory",
    short_name: "StockPro",
    description:
      "Inventory, billing, stock, credit book and shop reports for a general store.",
    id: base.href,
    start_url: base.href,
    scope: base.href,
    display: "standalone",
    orientation: "any",
    background_color: "#04203f",
    theme_color: "#04203f",
    categories: ["business", "productivity"],
    icons: [
      { src: absolute(icon192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: absolute(icon512), sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: absolute(iconMaskable512),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

function canProbeStaticPwaFiles(): boolean {
  // Inside the Muse Space runtime (and its share links) there is no static
  // /manifest.webmanifest or /sw.js at the app path — probing them only
  // produces 404 console errors. Normal hosting (laptop, GitHub Pages, a
  // shop domain) serves client/public/ at the app root, so probe there.
  const { hostname, pathname } = window.location;
  if (hostname === "muse.ai" || hostname.endsWith(".muse.ai")) return false;
  if (pathname.includes("/spaces/") || pathname.startsWith("/s/")) return false;
  return true;
}

async function preferStaticManifest(manifestLink: HTMLLinkElement) {
  if (!canProbeStaticPwaFiles()) return;
  // Laptop / normal web hosting serves client/public/manifest.webmanifest.
  // The Muse Space runtime serves bundled assets instead, so the generated
  // manifest above remains in place there.
  try {
    const staticUrl = new URL("manifest.webmanifest", appBaseUrl());
    const response = await fetch(staticUrl, { credentials: "same-origin" });
    if (!response.ok) return;
    const text = await response.text();
    if (text.includes('"StockPro Inventory"') && text.includes('"standalone"')) {
      manifestLink.href = staticUrl.href;
      document.documentElement.dataset.pwaManifest = "static";
    }
  } catch {
    // Keep the generated manifest.
  }
}

async function registerServiceWorker() {
  const root = document.documentElement;
  if (!("serviceWorker" in navigator)) {
    root.dataset.pwaServiceWorker = "unsupported";
    return;
  }

  const base = appBaseUrl();
  const staticWorkerUrl = new URL("sw.js", base);
  root.dataset.pwaServiceWorkerAsset = new URL(
    serviceWorkerAssetUrl,
    window.location.href,
  ).href;

  if (canProbeStaticPwaFiles()) {
    try {
      const response = await fetch(staticWorkerUrl, { credentials: "same-origin" });
      const text = response.ok ? await response.text() : "";
      if (response.ok && text.includes("stockpro-shell-v1")) {
        await navigator.serviceWorker.register(staticWorkerUrl.href, { scope: base.href });
        root.dataset.pwaServiceWorker = "registered";
        return;
      }
    } catch {
      // Fall through to the bundled-asset check below.
    }
  }

  // A service worker can only control pages at or below its own path unless
  // the server sends Service-Worker-Allowed. Check that header before trying
  // the bundled asset, so this never throws a noisy registration error in a
  // runtime that serves assets from a subfolder.
  try {
    const assetUrl = new URL(serviceWorkerAssetUrl, window.location.href);
    const response = await fetch(assetUrl, { credentials: "same-origin" });
    const allowed = response.headers.get("service-worker-allowed");
    if (response.ok && allowed && base.pathname.startsWith(allowed)) {
      await navigator.serviceWorker.register(assetUrl.href, { scope: base.href });
      root.dataset.pwaServiceWorker = "registered";
      return;
    }
  } catch {
    // Offline shell caching is unavailable in this hosting runtime.
  }
  root.dataset.pwaServiceWorker = "unavailable-in-this-runtime";
}

export function setupPwa() {
  if (pwaSetupDone || typeof window === "undefined") return;
  pwaSetupDone = true;

  setMeta("theme-color", "#04203f");
  setMeta("mobile-web-app-capable", "yes");
  setMeta("apple-mobile-web-app-capable", "yes");
  setMeta("apple-mobile-web-app-status-bar-style", "black-translucent");
  setMeta("apple-mobile-web-app-title", "StockPro");
  setMeta("application-name", "StockPro");
  setMeta(
    "description",
    "StockPro Inventory — inventory, billing, stock, credit book and shop reports.",
  );
  setLink("icon", icon192, { type: "image/png", sizes: "192x192" });
  setLink("apple-touch-icon", appleTouchIcon, { sizes: "180x180" });

  const manifestBlob = new Blob([JSON.stringify(buildManifest())], {
    type: "application/manifest+json",
  });
  const manifestLink = setLink("manifest", URL.createObjectURL(manifestBlob));
  document.documentElement.dataset.pwaManifest = "generated";
  document.documentElement.dataset.pwaIcon192 = new URL(icon192, window.location.href).href;
  document.documentElement.dataset.pwaIcon512 = new URL(icon512, window.location.href).href;
  document.documentElement.dataset.pwaAppleTouchIcon = new URL(
    appleTouchIcon,
    window.location.href,
  ).href;
  void preferStaticManifest(manifestLink);

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event(INSTALL_EVENT));
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    window.dispatchEvent(new Event(INSTALL_EVENT));
  });

  void registerServiceWorker();
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches
  );
}

function platformKind(): "ios" | "android" | "desktop" {
  const ua = navigator.userAgent;
  const iPadDesktopMode =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || iPadDesktopMode) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

function isInFrame() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function useInstallState() {
  const [, setTick] = useState(0);
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  useEffect(() => {
    const refresh = () => setTick((value) => value + 1);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener(INSTALL_EVENT, refresh);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const media = window.matchMedia("(display-mode: standalone)");
    media.addEventListener?.("change", refresh);
    return () => {
      window.removeEventListener(INSTALL_EVENT, refresh);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      media.removeEventListener?.("change", refresh);
    };
  }, []);

  return {
    canInstall: deferredInstallPrompt !== null,
    installed: isStandalone(),
    online,
    platform: platformKind(),
    inFrame: isInFrame(),
  };
}

async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredInstallPrompt) return "unavailable";
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  window.dispatchEvent(new Event(INSTALL_EVENT));
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice.outcome;
}

function InstallSteps({ platform, inFrame }: { platform: "ios" | "android" | "desktop"; inFrame: boolean }) {
  return (
    <div className="mt-3 rounded-xl bg-[#eef3fa] px-3.5 py-3 text-sm leading-relaxed text-[#33506f]">
      {platform === "ios" ? (
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Tap the <Share size={15} className="inline align-[-2px]" /> <strong>Share</strong>{" "}
            button in Safari.
          </li>
          <li>
            Tap <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong>Add</strong>. StockPro will open full-screen from the home-screen icon.
          </li>
        </ol>
      ) : platform === "android" ? (
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Tap <strong>Install App</strong> above if Chrome shows the install prompt.
          </li>
          <li>
            Or tap Chrome&apos;s <MoreVertical size={15} className="inline align-[-2px]" />{" "}
            menu.
          </li>
          <li>
            Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then{" "}
            <strong>Install</strong>.
          </li>
        </ol>
      ) : (
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open StockPro in Chrome or Edge.</li>
          <li>
            Click the install icon in the address bar, or open the browser menu and choose{" "}
            <strong>Install StockPro</strong>.
          </li>
          <li>Confirm Install. StockPro opens in its own app window.</li>
        </ol>
      )}
      {inFrame ? (
        <p className="mt-2 font-medium">
          If you opened StockPro inside another app, open the shop link in{" "}
          {platform === "ios" ? "Safari" : "Chrome"} first, then follow these steps.
        </p>
      ) : null}
    </div>
  );
}

export function InstallAppBanner() {
  const { canInstall, installed, online, platform, inFrame } = useInstallState();
  const [showSteps, setShowSteps] = useState(false);
  const [message, setMessage] = useState("");
  const [dismissed, setDismissed] = useState(() => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY)) || 0;
      return Date.now() - at < 30 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });

  async function handleInstall() {
    setMessage("");
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      setMessage("Installing StockPro…");
      setShowSteps(false);
    } else {
      setShowSteps(true);
      if (outcome === "dismissed") {
        setMessage("Install was cancelled. You can install any time from Operations → Install App.");
      }
    }
  }

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // The banner stays hidden for this visit.
    }
  }

  return (
    <>
      {!online ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#b96a00]/40 bg-[#fdf6e9] px-4 py-3 text-sm font-medium text-[#7c4a00]"
        >
          <WifiOff size={18} className="mt-0.5 shrink-0" />
          <span>
            You are offline. Live stock, billing and sales need internet — old shop data is not
            shown as live. Reconnect and refresh.
          </span>
        </div>
      ) : null}

      {!installed && !dismissed ? (
        <section
          aria-label="Install StockPro app"
          className="mt-4 rounded-2xl border border-[#b9d4f5] bg-gradient-to-r from-[#e8f0fe] to-white p-3.5 shadow-[0_2px_10px_rgba(16,42,80,.06)] lg:hidden"
        >
          <div className="flex items-center gap-3">
            <img
              src={icon192}
              alt=""
              className="h-12 w-12 shrink-0 rounded-[13px] shadow-sm"
              width={48}
              height={48}
            />
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] font-bold leading-tight text-[#0a2a52]">
                Install StockPro App
              </p>
              <p className="mt-0.5 text-[13px] leading-snug text-[#33506f]">
                Add it to your home screen and open it full-screen like an app.
              </p>
            </div>
            <button
              type="button"
              aria-label="Hide install banner"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#64748f] hover:bg-white"
              onClick={dismiss}
            >
              <X size={17} />
            </button>
          </div>
          <button
            type="button"
            aria-label="Install App"
            onClick={() => void handleInstall()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#0a3d7c] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#0b4ea2]"
          >
            <Download size={17} />
            {canInstall ? "Install App" : platform === "ios" ? "Add to Home Screen" : "Install App"}
          </button>
          {message ? (
            <p role="status" className="mt-2 text-sm font-medium text-[#33506f]">
              {message}
            </p>
          ) : null}
          {showSteps ? <InstallSteps platform={platform} inFrame={inFrame} /> : null}
        </section>
      ) : null}
    </>
  );
}

export function InstallAppPanel() {
  const { canInstall, installed, online, platform, inFrame } = useInstallState();
  const [showSteps, setShowSteps] = useState(false);
  const [message, setMessage] = useState("");

  async function handleInstall() {
    setMessage("");
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      setMessage("Installing StockPro…");
      setShowSteps(false);
    } else {
      setShowSteps(true);
      if (outcome === "dismissed") {
        setMessage("Install was cancelled. Tap Install App again whenever you are ready.");
      }
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgba(16,42,80,.06),0_6px_20px_rgba(16,42,80,.05)] sm:p-5">
      <div className="flex flex-wrap items-start gap-4">
        <img
          src={icon512}
          alt="StockPro app icon"
          className="h-16 w-16 shrink-0 rounded-[18px] shadow-sm"
          width={64}
          height={64}
        />
        <div className="min-w-[220px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[17px] font-semibold text-[#0a2a52]">
              Install App on Mobile
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                installed
                  ? "bg-[#0e7c5b]/12 text-[#0b6e4f]"
                  : "bg-[#e8f0fe] text-[#1a56db]"
              }`}
            >
              {installed ? <CheckCircle2 size={13} /> : <Smartphone size={13} />}
              {installed ? "Installed" : canInstall ? "Ready to install" : "Home-screen app"}
            </span>
            {!online ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#b96a00]/12 px-2.5 py-1 text-xs font-semibold text-[#8a5200]">
                <WifiOff size={13} /> Offline
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            Install StockPro on your phone home screen. It opens full-screen with the StockPro
            icon, without browser bars. Internet is still needed for live stock, billing and
            sales; offline, the app shell opens with a clear offline message instead of old data.
          </p>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <button
              type="button"
              aria-label="Install App"
              disabled={installed}
              onClick={() => void handleInstall()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] shadow-sm hover:bg-[#1e4a7d] disabled:opacity-60"
            >
              {installed ? <CheckCircle2 size={16} /> : <Download size={16} />}
              {installed ? "App Installed" : "Install App"}
            </button>
            {!installed ? (
              <button
                type="button"
                aria-label="Show install instructions"
                aria-expanded={showSteps}
                onClick={() => setShowSteps((value) => !value)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold text-[#15263f] shadow-sm hover:bg-[var(--surface2)]"
              >
                <MonitorSmartphone size={16} />
                {showSteps ? "Hide Steps" : "Install Steps"}
              </button>
            ) : null}
          </div>
          {message ? (
            <p role="status" className="mt-2.5 text-sm font-medium text-[#33506f]">
              {message}
            </p>
          ) : null}
          {showSteps && !installed ? (
            <InstallSteps platform={platform} inFrame={inFrame} />
          ) : null}
        </div>
      </div>
    </section>
  );
}
