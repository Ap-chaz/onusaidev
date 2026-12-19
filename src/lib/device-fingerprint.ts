/**
 * Lightweight zero-cost device fingerprint hash combining hardware/browser signals
 * and a persistent localStorage UUID to prevent multi-account free-credit farming.
 */

const DEVICE_ID_STORAGE_KEY = "onus_device_id";

function simpleHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function getOrCreateDeviceUuid(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return "no-storage";
  }
}

function getCanvasSignal(): string {
  if (typeof document === "undefined") return "";
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 180;
    canvas.height = 40;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.textBaseline = "top";
    ctx.font = "14px Arial";
    ctx.fillStyle = "#165c58";
    ctx.fillText("OnusAI-KE-2026", 4, 4);
    return simpleHash(canvas.toDataURL().slice(-80));
  } catch {
    return "";
  }
}

function getWebglSignal(): string {
  if (typeof document === "undefined") return "";
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return "";
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (!dbg) return String(gl.getParameter(gl.RENDERER) ?? "");
    return `${gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) ?? ""}|${gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? ""}`;
  } catch {
    return "";
  }
}

export function getDeviceHash(): string {
  if (typeof window === "undefined") return "ssr-device";
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  const screenSig =
    typeof screen !== "undefined" ? `${screen.width}x${screen.height}x${screen.colorDepth}` : "";
  const navSig =
    typeof navigator !== "undefined"
      ? `${navigator.platform ?? ""}|${navigator.userAgent ?? ""}|${navigator.language ?? ""}`
      : "";
  const uuid = getOrCreateDeviceUuid();
  const raw = [uuid, tz, screenSig, navSig, getCanvasSignal(), getWebglSignal()].join("||");
  return `dev_${simpleHash(raw)}_${simpleHash(uuid)}`;
}
