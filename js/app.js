// Start-up: login, the three pages and switching between them.
import { LOGIN } from "./config.js";
import { initBilling, refreshBilling } from "./billing.js";
import { initLog, renderLog } from "./log.js";
import { initStock, renderStock } from "./stock.js";
import { loadItems } from "./store.js";
import { $, closeSheet, enter, setupIcons, setupSheets } from "./ui.js";

setupIcons();
setupSheets();
initBilling();
initStock();
initLog();

// ---------- Login ----------

const KEY = "sahu.loggedin";

function showApp() {
  const inside = localStorage.getItem(KEY) === "yes";
  $("login").hidden = inside;
  $("app").hidden = !inside;
  if (inside) route();
}

$("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const id = f.elements.namedItem("id").value.trim().toLowerCase();
  const password = f.elements.namedItem("password").value;
  if (id === LOGIN.id.toLowerCase() && password === LOGIN.password) {
    localStorage.setItem(KEY, "yes");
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
  localStorage.removeItem(KEY);
  showApp();
});

// ---------- Pages ----------

const PAGES = ["bill", "stock", "log"];
let shown = "";

async function route() {
  const page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "bill";
  // Opening another page (or pressing Back) closes any open sheet.
  for (const d of document.querySelectorAll("dialog[open]")) closeSheet(d);
  $("tabs").style.setProperty("--i", PAGES.indexOf(page));
  for (const a of document.querySelectorAll("#tabs a")) {
    if (a.hash === `#${page}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  await loadItems();
  if (page === "bill") refreshBilling();
  if (page === "stock") renderStock();
  if (page === "log") await renderLog();
  for (const p of PAGES) $(`page-${p}`).hidden = p !== page;
  if (shown !== page) {
    enter($(`page-${page}`));
    window.scrollTo({ top: 0 });
  }
  shown = page;
}
window.addEventListener("hashchange", () => !$("app").hidden && route());

// Sticky things sit just under the header, whatever its height.
new ResizeObserver(() =>
  document.documentElement.style.setProperty("--top-h", `${$("top").offsetHeight}px`),
).observe($("top"));

showApp();

// Works without internet once opened, and can be added to the home screen.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
