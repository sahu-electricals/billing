// Start-up: login, the online connection, the three pages, and live updates
// from the other logins.
import { isMaster, matches } from "./auth.js";
import * as db from "./db.js";
import { initBilling, refreshBilling } from "./billing.js";
import { initLog, redrawLog, renderLog, shownMonth } from "./log.js";
import { flushLogs, locate, record } from "./logins.js";
import { cacheAuth, cachedAuth, currentUser, explain, isOwner, logIn, logOut, outdated } from "./session.js";
import { initSettings, redrawSettings, renderSettings } from "./settings.js";
import { initStock, offerOldData, renderStock } from "./stock.js";
import { loadItems, onChange, snap, sync } from "./store.js";
import { $, busy, closeSheet, enter, openSheet, setupIcons, setupSheets, toast } from "./ui.js";

setupIcons();
setupSheets();
initBilling();
initStock();
initLog();
initSettings();

const PAGES = ["bill", "stock", "log", "settings"];
const pageNow = () => (PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "bill");

// ---------- Live status ----------

function status(state, text) {
  const chip = $("sync");
  chip.dataset.state = state;
  $("sync-text").textContent = text;
}
const LIVE = "लाइव · Live";

// ---------- Login ----------

function showApp() {
  const user = currentUser();
  $("login").hidden = Boolean(user);
  $("app").hidden = !user;
  if (!user) return;
  $("who").textContent = user.name;
  if (!db.hasToken()) openConnect();
  else start();
}

function loginError(message) {
  $("login-error").textContent = message;
  $("login-error").hidden = false;
  enter($("login-form"), "is-shake");
}

/** The newest secondary-password record (or the last one seen, when offline). */
async function secondaryAuth() {
  try {
    const auth = (await sync([])).settings.auth ?? null;
    cacheAuth(auth);
    return auth;
  } catch {
    return cachedAuth();
  }
}

const NO_LOCATION = {
  denied:
    "लॉगिन के लिए लोकेशन ज़रूरी है। ऊपर पते के पास 🔒 / ⓘ दबाएं → Location / स्थान → Allow, फिर पेज दोबारा खोलें। · Location is required: allow it for this site and reload.",
  unavailable:
    "फोन की लोकेशन (GPS) बंद है। ऊपर से नीचे स्वाइप करके Location चालू करें, फिर दोबारा लॉगिन करें। · Turn on the phone's Location and try again.",
  timeout: "लोकेशन नहीं मिल पाई। खुली जगह / खिड़की के पास जाकर दोबारा कोशिश करें। · Couldn't get the location, try again.",
  "not supported": "यह ब्राउज़र लोकेशन नहीं देता, Chrome में खोलें · This browser can't share location, use Chrome.",
};

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const name = f.elements.namedItem("name").value.trim();
  const password = f.elements.namedItem("password").value;
  if (!name) return loginError("अपना नाम लिखें, यह बिल पर छपेगा · Enter your name");
  if (!password) return loginError("पासवर्ड लिखें · Enter the password");
  const button = $("login-go");
  busy(button, true);
  try {
    let session = null;
    if (await isMaster(password)) {
      session = { name, via: "master" };
    } else if (!db.hasToken()) {
      return loginError("इस डिवाइस पर पहली बार मालिक मास्टर पासवर्ड से लॉगिन करके इसे जोड़ें · First login on a new device needs the master password");
    } else {
      const auth = await secondaryAuth();
      if (!auth) return loginError("स्टाफ पासवर्ड अभी बना नहीं है · Staff password not set yet");
      if (await matches(password, auth)) session = { name, via: "secondary", stamp: auth.changedAt };
    }
    if (!session) {
      record("failed", { name });
      return loginError("गलत पासवर्ड · Wrong password");
    }
    // Staff can only log in with location on. The master password still
    // works without it, so the owner can never be locked out.
    $("login-wait").hidden = false;
    const location = await locate();
    $("login-wait").hidden = true;
    if (location.error && session.via !== "master") {
      record("failed", { name, via: session.via, note: "location " + location.error, location });
      return loginError(NO_LOCATION[location.error] ?? NO_LOCATION.unavailable);
    }
    logIn(session);
    record("login", { name, via: session.via, location });
    localStorage.setItem("sahu.lastName", name);
    f.reset();
    $("login-error").hidden = true;
    showApp();
    enter($("app"));
  } finally {
    busy(button, false);
  }
});

$("pw-eye").addEventListener("click", (e) => {
  const input = $("login-form").elements.namedItem("password");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  e.currentTarget.setAttribute("aria-pressed", String(show));
});

function leave(note = "") {
  const user = currentUser();
  if (user) record("logout", { name: user.name, via: user.via, note });
  logOut();
  $("login-form").elements.namedItem("name").value = localStorage.getItem("sahu.lastName") ?? "";
  showApp();
}
$("logout").addEventListener("click", () => leave());
$("logout-2").addEventListener("click", () => leave());

/** The staff password was changed elsewhere: this login has to sign in again. */
function checkLogin() {
  const auth = snap?.settings?.auth;
  if (snap) cacheAuth(auth ?? null);
  if (!outdated(auth)) return true;
  leave("staff password changed");
  toast("स्टाफ पासवर्ड बदल गया है, नए पासवर्ड से लॉगिन करें · Password changed, log in again", "bad");
  return false;
}

// ---------- Connecting this device to the shared data ----------

function openConnect(message = "") {
  $("connect-error").textContent = message;
  $("connect-error").hidden = !message;
  $("token").value = "";
  openSheet($("connect"));
}

$("connect-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const token = $("token").value.trim();
  if (!token) return;
  const button = $("connect-save");
  busy(button, true);
  db.setToken(token);
  try {
    await sync();
    await closeSheet($("connect"));
    toast("ऑनलाइन जुड़ गया · Connected");
    flushLogs();
    start();
  } catch (err) {
    db.setToken("");
    $("connect-error").textContent = explain(err);
    $("connect-error").hidden = false;
  } finally {
    busy(button, false);
  }
});

$("sync").addEventListener("click", async () => {
  if (!db.hasToken()) return openConnect();
  await check(true);
  toast(navigator.onLine ? "सब नया है · Up to date" : "इंटरनेट नहीं है · Offline", navigator.onLine ? "ok" : "bad");
});
$("change-token").addEventListener("click", () => isOwner() && openConnect());
window.addEventListener("sahu:needs-token", () => status("off", "टोकन देखें"));

// ---------- Pages ----------

let shown = "";

async function route() {
  if ($("app").hidden || !db.hasToken()) return;
  const page = pageNow();
  // Opening another page (or pressing Back) closes any open sheet except the connect one.
  for (const d of document.querySelectorAll("dialog[open]:not(#connect)")) closeSheet(d);
  $("tabs").style.setProperty("--i", PAGES.indexOf(page));
  for (const a of document.querySelectorAll("#tabs a")) {
    if (a.hash === `#${page}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  try {
    if (page === "log") await renderLog();
    else await loadItems();
    status("live", LIVE);
    if (!checkLogin()) return;
  } catch (e) {
    status("off", "ऑफ़लाइन · Offline");
    toast(explain(e), "bad");
  }
  if (page === "bill") refreshBilling();
  if (page === "stock") renderStock();
  if (page === "settings") renderSettings();
  for (const p of PAGES) $(`page-${p}`).hidden = p !== page;
  if (shown !== page) {
    enter($(`page-${page}`));
    window.scrollTo({ top: 0 });
  }
  shown = page;
}
window.addEventListener("hashchange", route);

// When another login saves, redraw what is on screen (forms keep what is typed).
onChange(() => {
  if ($("app").hidden || !checkLogin()) return;
  const page = pageNow();
  if (page === "bill") refreshBilling();
  if (page === "stock") renderStock();
  if (page === "log") redrawLog();
  if (page === "settings") redrawSettings();
});

/** Asks GitHub whether anybody saved; downloads only if so. */
let checking = false;
async function check(force = false) {
  if (checking || $("app").hidden || !db.hasToken()) return;
  checking = true;
  try {
    if (force || (await db.changed())) {
      status("busy", "नया डेटा…");
      await sync(pageNow() === "log" ? [...new Set([db.thisMonth(), shownMonth()])] : undefined);
    }
    status("live", LIVE);
  } catch (e) {
    status("off", e.status === 0 ? "ऑफ़लाइन · Offline" : "रुका · Paused");
  } finally {
    checking = false;
  }
}

let started = false;
function start() {
  route();
  if (started) return;
  started = true;
  offerOldData();
  setInterval(() => document.visibilityState === "visible" && check(), 15_000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
  window.addEventListener("online", () => {
    check(true);
    flushLogs();
  });
  flushLogs();
  window.addEventListener("offline", () => status("off", "ऑफ़लाइन · Offline"));
}

// Sticky things sit just under the header, whatever its height.
new ResizeObserver(() =>
  document.documentElement.style.setProperty("--top-h", `${$("top").offsetHeight}px`),
).observe($("top"));

$("login-form").elements.namedItem("name").value = localStorage.getItem("sahu.lastName") ?? "";
showApp();

// Lets the app open quickly and be added to the home screen.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
