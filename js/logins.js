// Login history: every login, failed try and logout is saved to the shared
// data (logs/YYYY-MM.json) with which phone or laptop it was on.
// Passwords are never recorded.
//
// A device that is not connected yet (or is offline) keeps the records and
// sends them as soon as it can.
import * as db from "./db.js";

const QUEUE = "sahu.logQueue";
const DEVICE = "sahu.deviceId";

/** A random id made once per browser, so the same phone can be recognised later. */
export function deviceId() {
  let id = localStorage.getItem(DEVICE);
  if (!id) {
    id = crypto.randomUUID().slice(0, 8).toUpperCase();
    localStorage.setItem(DEVICE, id);
  }
  return id;
}

function osOf(ua, hints) {
  if (hints.platform === "Windows" && hints.platformVersion) {
    return Number(hints.platformVersion.split(".")[0]) >= 13 ? "Windows 11" : "Windows 10";
  }
  let m;
  if ((m = ua.match(/Android ([\d.]+)/))) return `Android ${m[1]}`;
  if ((m = ua.match(/(?:iPhone|CPU) OS ([\d_]+)/))) return `${/iPad/.test(ua) ? "iPad" : "iPhone"} iOS ${m[1].replaceAll("_", ".")}`;
  if (/Windows NT/.test(ua)) return "Windows";
  if ((m = ua.match(/Mac OS X ([\d_]+)/))) return `Mac ${m[1].replaceAll("_", ".")}`;
  if (/CrOS/.test(ua)) return "Chromebook";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown";
}

function browserOf(ua) {
  const known = [
    [/EdgA?\/([\d]+)/, "Edge"],
    [/OPR\/([\d]+)/, "Opera"],
    [/SamsungBrowser\/([\d]+)/, "Samsung Internet"],
    [/(?:Chrome|CriOS)\/([\d]+)/, "Chrome"],
    [/(?:Firefox|FxiOS)\/([\d]+)/, "Firefox"],
    [/Version\/([\d]+).*Safari/, "Safari"],
  ];
  for (const [re, name] of known) {
    const m = ua.match(re);
    if (m) return `${name} ${m[1]}`;
  }
  return "Browser";
}

/** What the browser tells about this phone or laptop. */
export async function deviceInfo() {
  const ua = navigator.userAgent;
  let hints = {};
  try {
    hints = (await navigator.userAgentData?.getHighEntropyValues(["model", "platform", "platformVersion"])) ?? {};
  } catch {
    // not offered by this browser
  }
  const mobile = navigator.userAgentData?.mobile ?? /Mobi|Android|iPhone/.test(ua);
  return {
    id: deviceId(),
    type: mobile ? "phone" : "computer",
    os: osOf(ua, hints),
    model: hints.model || "",
    browser: browserOf(ua),
    screen: `${screen.width}×${screen.height}`,
    lang: navigator.language,
  };
}

export const deviceLabel = (d) =>
  [d.model, d.os, d.browser].filter(Boolean).join(" · ") || "Unknown device";

const queued = () => {
  try {
    return JSON.parse(localStorage.getItem(QUEUE)) ?? [];
  } catch {
    return [];
  }
};

let sending = null;

/** Sends waiting records, if this device is connected. Safe to call any time. */
export function flushLogs() {
  if (sending || !db.hasToken()) return sending;
  const list = queued();
  if (!list.length) return null;
  sending = db
    .addLogs(list)
    .then(() => {
      // Keep anything recorded while we were sending.
      const rest = queued().filter((e) => !list.some((s) => s.at === e.at && s.event === e.event));
      localStorage.setItem(QUEUE, JSON.stringify(rest));
    })
    .catch(() => {}) // stays queued, tried again later
    .finally(() => {
      sending = null;
    });
  return sending;
}

/**
 * Records a login event. `event`: "login" | "failed" | "logout".
 * Never pass a password here.
 */
export async function record(event, { name, via = null, note = "" }) {
  const entry = { at: Date.now(), event, name, via, note, device: await deviceInfo() };
  const list = queued();
  list.push(entry);
  localStorage.setItem(QUEUE, JSON.stringify(list.slice(-50)));
  flushLogs();
}
