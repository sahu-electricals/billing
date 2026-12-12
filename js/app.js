// Start-up: login, the online connection, the three pages, and live updates
// from the other logins.
import { USERS } from "./config.js";
import * as db from "./db.js";
import { initBilling, refreshBilling } from "./billing.js";
import { initLog, redrawLog, renderLog, shownMonth } from "./log.js";
import { currentUser, explain, logIn, logOut } from "./session.js";
import { initStock, offerOldData, renderStock } from "./stock.js";
import { loadItems, onChange, sync } from "./store.js";
import { $, busy, closeSheet, enter, openSheet, setupIcons, setupSheets, toast } from "./ui.js";

setupIcons();
setupSheets();
initBilling();
initStock();
initLog();

const PAGES = ["bill", "stock", "log"];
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

$("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const id = f.elements.namedItem("id").value.trim().toLowerCase();
  const password = f.elements.namedItem("password").value;
  const user = USERS.find((u) => u.id.toLowerCase() === id && u.password === password);
  if (user) {
    logIn(user);
    f.reset();
    $("login-error").hidden = true;
    showApp();
    enter($("app"));
  } else {
    $("login-error").textContent = "गलत आईडी या पासवर्ड · Wrong ID or password";
    $("login-error").hidden = false;
    enter(f, "is-shake");
  }
});

$("pw-eye").addEventListener("click", (e) => {
  const input = $("login-form").elements.namedItem("password");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  e.currentTarget.setAttribute("aria-pressed", String(show));
});

$("logout").addEventListener("click", () => {
  logOut();
  showApp();
});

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
$("change-token").addEventListener("click", () => openConnect());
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
  } catch (e) {
    status("off", "ऑफ़लाइन · Offline");
    toast(explain(e), "bad");
  }
  if (page === "bill") refreshBilling();
  if (page === "stock") renderStock();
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
  if ($("app").hidden) return;
  const page = pageNow();
  if (page === "bill") refreshBilling();
  if (page === "stock") renderStock();
  if (page === "log") redrawLog();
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
  window.addEventListener("online", () => check(true));
  window.addEventListener("offline", () => status("off", "ऑफ़लाइन · Offline"));
}

// Sticky things sit just under the header, whatever its height.
new ResizeObserver(() =>
  document.documentElement.style.setProperty("--top-h", `${$("top").offsetHeight}px`),
).observe($("top"));

showApp();

// Lets the app open quickly and be added to the home screen.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
