import { LOGIN } from "./config.js";
import * as db from "./db.js";
import { billPdf, download, drawBill, pdfName } from "./bill-pdf.js";
import {
  billTotal,
  cleanPhone,
  lineAmount,
  money,
  packBill,
  showDate,
  today,
  whatsappLink,
} from "./core.js";

const $ = (id) => document.getElementById(id);

/** Builds an element. Text is always set as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function toast(message) {
  const t = $("toast");
  t.textContent = message;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 3500);
}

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
  const f = e.target;
  const id = f.elements.namedItem("id").value.trim().toLowerCase();
  if (id === LOGIN.id.toLowerCase() && f.elements.namedItem("password").value === LOGIN.password) {
    localStorage.setItem(KEY, "yes");
    f.reset();
    $("login-error").textContent = "";
    showApp();
  } else {
    $("login-error").textContent = "गलत आईडी या पासवर्ड · Wrong ID or password";
  }
});

$("logout").addEventListener("click", () => {
  localStorage.removeItem(KEY);
  showApp();
});

// ---------- Pages ----------

let items = new Map();
async function loadItems() {
  items = new Map((await db.allItems()).map((i) => [i.code, i]));
}

const PAGES = ["bill", "stock", "log"];

async function route() {
  const page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "bill";
  for (const p of PAGES) $(`page-${p}`).hidden = p !== page;
  for (const a of document.querySelectorAll("nav a")) {
    a.toggleAttribute("aria-current", a.hash === `#${page}`);
  }
  await loadItems();
  if (page === "bill") refreshLines();
  if (page === "stock") renderStock();
  if (page === "log") renderLog();
}
window.addEventListener("hashchange", () => {
  if (!$("app").hidden) route();
});

// ---------- Billing ----------

const rows = [];

function addRow(focus = false) {
  const input = (className, label, extra = {}) =>
    el("input", { className, placeholder: label, ariaLabel: label, autocomplete: "off", ...extra });
  const number = { type: "number", min: "0", step: "0.01", inputMode: "decimal" };

  const code = input("code", "नंबर");
  const photo = el("img", { className: "thumb", alt: "" });
  const name = input("name", "विवरण · Description", { maxLength: 80 });
  const stock = el("small", { className: "stock-note" });
  const qty = input("qty", "मात्रा · Qty", number);
  const rate = input("rate", "दर ₹ · Rate", number);
  const amount = el("output", { className: "amount" }, "₹0");
  const remove = el("button", { type: "button", className: "remove", ariaLabel: "Remove item" }, "✕");
  const desc = el("div", { className: "desc" }, name, stock);
  const node = el("div", { className: "line" }, code, photo, desc, qty, rate, amount, remove);
  const row = { node, code, photo, name, stock, qty, rate, amount, matched: "" };

  // Typing an item number fills in the name, price and photo.
  code.addEventListener("input", () => {
    const item = items.get(code.value.trim().toUpperCase());
    if (item) {
      row.matched = item.code;
      name.value = item.name;
      rate.value = item.price;
      if (!qty.value) qty.value = 1;
    } else if (row.matched) {
      row.matched = "";
      name.value = "";
      rate.value = "";
    }
    update();
  });
  code.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && row.matched) qty.select();
  });
  for (const field of [qty, rate]) {
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") addRow(true);
    });
  }
  for (const field of [name, qty, rate]) field.addEventListener("input", update);
  remove.addEventListener("click", () => {
    rows.splice(rows.indexOf(row), 1);
    node.remove();
    if (!rows.length) addRow();
    update();
  });

  rows.push(row);
  $("lines").append(node);
  update();
  if (focus) code.focus();
}

const filled = (row) => row.name.value.trim() || row.code.value.trim() || row.rate.value;

function update() {
  for (const row of rows) {
    const item = items.get(row.matched);
    row.photo.src = item?.photo || "assets/icon.png";
    row.photo.classList.toggle("empty", !item?.photo);
    let note = "";
    let bad = false;
    if (item) {
      bad = Number(row.qty.value) > item.qty;
      note = bad
        ? `स्टॉक में सिर्फ ${money(item.qty)} · Only ${money(item.qty)} in stock`
        : `स्टॉक: ${money(item.qty)}`;
    } else if (row.code.value.trim()) {
      note = "यह नंबर स्टॉक में नहीं · Code not found";
      bad = true;
    }
    row.stock.textContent = note;
    row.stock.classList.toggle("bad", bad);
    row.amount.textContent = `₹${money(lineAmount({ qty: row.qty.value, rate: row.rate.value }))}`;
  }
  const total = billTotal(rows.map((r) => ({ qty: r.qty.value, rate: r.rate.value })));
  $("total").textContent = `₹${money(total)}`;
}

/** After stock changes, refresh names, photos and stock counts on screen. */
function refreshLines() {
  if (!rows.length) addRow();
  for (const row of rows) if (row.matched && !items.has(row.matched)) row.matched = "";
  update();
}

$("add-line").addEventListener("click", () => addRow(true));

$("make-bill").addEventListener("click", async () => {
  const error = (text) => {
    $("bill-error").textContent = text;
  };
  error("");
  const customer = $("customer").value.trim();
  const typedPhone = $("phone").value.trim();
  const phone = cleanPhone(typedPhone);
  if (!customer) return error("ग्राहक का नाम लिखें · Enter the customer's name");
  if (typedPhone && !phone) {
    return error("मोबाइल नंबर 10 अंकों का होना चाहिए · Enter a 10-digit mobile number");
  }

  const used = rows.filter(filled);
  if (!used.length) return error("कम से कम एक सामान डालें · Add at least one item");
  const lines = [];
  for (const [i, r] of used.entries()) {
    const line = {
      code: r.matched,
      name: r.name.value.trim(),
      qty: Number(r.qty.value),
      rate: Number(r.rate.value),
    };
    if (!line.name || !(line.qty > 0) || r.rate.value === "" || line.rate < 0) {
      return error(
        `लाइन ${i + 1}: विवरण, मात्रा और दर भरें · Line ${i + 1}: fill description, quantity and rate`,
      );
    }
    lines.push(line);
  }

  const button = $("make-bill");
  button.disabled = true;
  try {
    await loadItems();
    const wanted = new Map();
    for (const l of lines) if (l.code) wanted.set(l.code, (wanted.get(l.code) ?? 0) + l.qty);
    const short = [...wanted].filter(([c, q]) => q > (items.get(c)?.qty ?? 0));
    const names = short.map(([c]) => items.get(c)?.name ?? c).join(", ");
    if (short.length && !confirm(`स्टॉक कम है: ${names}\nफिर भी बिल बनाएं? · Make the bill anyway?`)) {
      return;
    }
    const bill = await db.addBill({ date: today(), createdAt: Date.now(), customer, phone, lines });
    rows.splice(0).forEach((r) => r.node.remove());
    $("customer").value = "";
    $("phone").value = "";
    await loadItems();
    addRow();
    await showBill(bill);
  } catch (e) {
    console.error(e);
    error("कुछ गड़बड़ हुई। बिक्री पेज पर देखें कि बिल बना या नहीं। · Something went wrong. Check the Sales log.");
  } finally {
    button.disabled = false;
  }
});

// ---------- The finished bill ----------

let open = null;

/** Prepares the PDF and the WhatsApp link first, so the buttons work instantly. */
async function showBill(bill) {
  const [canvases, pdf, packed] = await Promise.all([drawBill(bill), billPdf(bill), packBill(bill)]);
  open = { bill, pdf, url: `${new URL("view.html", location.href)}#${packed}` };
  $("done-title").textContent = `बिल क्र. ${bill.no} · ₹${money(billTotal(bill.lines))}`;
  $("done-preview").src = canvases[0].toDataURL("image/jpeg", 0.7);
  $("done").showModal();
}

$("send-wa").addEventListener("click", () => {
  let phone = open.bill.phone;
  if (!phone) {
    phone = cleanPhone(prompt("ग्राहक का WhatsApp नंबर · Customer's WhatsApp number") ?? "");
    if (!phone) return toast("10 अंकों का नंबर चाहिए · A 10-digit number is needed");
  }
  window.open(whatsappLink(phone, open.bill, open.url), "_blank", "noopener");
});

$("share-pdf").addEventListener("click", async () => {
  const file = new File([open.pdf], pdfName(open.bill), { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {});
  } else {
    download(open.pdf, file.name);
    toast("PDF डाउनलोड हो गई, WhatsApp में अटैच करें · Downloaded. Attach it in WhatsApp.");
  }
});
$("save-pdf").addEventListener("click", () => download(open.pdf, pdfName(open.bill)));
$("close-done").addEventListener("click", () => $("done").close());

// ---------- Stock ----------

const form = $("item-form");
const field = (name) => form.elements.namedItem(name);
let photoData = "";
let editing = "";

function setPhoto(data) {
  photoData = data;
  $("photo-preview").src = data;
  $("photo-preview").hidden = !data;
  $("photo-hint").hidden = !!data;
}

/** Phone photos are huge; keep a small copy (at most 500 px). */
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 500 / Math.max(bitmap.width, bitmap.height));
  const c = el("canvas", {
    width: Math.round(bitmap.width * scale),
    height: Math.round(bitmap.height * scale),
  });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

$("photo").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    setPhoto(await shrink(file));
  } catch {
    toast("यह फोटो नहीं खुली · Could not open this photo");
  }
});

function startEdit(item) {
  editing = item.code;
  for (const k of ["code", "name", "price", "qty"]) field(k).value = item[k];
  setPhoto(item.photo || "");
  $("item-title").textContent = `बदलें · Edit: ${item.name}`;
  $("item-error").textContent = "";
  form.scrollIntoView({ behavior: "smooth" });
}

form.addEventListener("reset", () => {
  editing = "";
  setPhoto("");
  $("item-error").textContent = "";
  $("item-title").textContent = "नया सामान जोड़ें · Add item";
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const item = {
    code: field("code").value.trim().toUpperCase(),
    name: field("name").value.trim(),
    price: Number(field("price").value),
    qty: Number(field("qty").value),
    photo: photoData,
  };
  if (!item.code || !item.name) return;
  if (item.code !== editing && items.has(item.code)) {
    $("item-error").textContent =
      `नंबर ${item.code} पहले से "${items.get(item.code).name}" का है · This code is already used`;
    return;
  }
  const old = editing;
  try {
    await db.saveItem(item);
    if (old && old !== item.code) await db.deleteItem(old);
  } catch (err) {
    console.error(err);
    $("item-error").textContent = "सेव नहीं हुआ · Could not save";
    return;
  }
  form.reset();
  await loadItems();
  renderStock();
  toast(`सेव हो गया · Saved: ${item.name}`);
});

function renderStock() {
  const q = $("stock-search").value.trim().toLowerCase();
  const list = [...items.values()]
    .filter((i) => !q || i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  $("stock-list").replaceChildren(
    ...list.map((i) => {
      const edit = el("button", { type: "button", className: "btn btn--light" }, "✎ बदलें");
      edit.addEventListener("click", () => startEdit(i));
      const del = el("button", { type: "button", className: "link danger" }, "हटाएं");
      del.addEventListener("click", async () => {
        if (!confirm(`"${i.name}" हटाएं? · Delete this item?`)) return;
        await db.deleteItem(i.code);
        await loadItems();
        renderStock();
      });
      return el(
        "li",
        { className: "card item" },
        el("img", { src: i.photo || "assets/icon.png", alt: "", loading: "lazy" }),
        el("b", {}, `#${i.code}`),
        el("span", {}, i.name),
        el("strong", {}, `₹${money(i.price)}`),
        el("small", { className: i.qty <= 2 ? "bad" : "" }, `स्टॉक: ${money(i.qty)}`),
        el("div", { className: "row" }, edit, del),
      );
    }),
  );
  if (!list.length) {
    const text = q ? "कुछ नहीं मिला · Nothing found" : "अभी कोई सामान नहीं। ऊपर से जोड़ें। · No items yet.";
    $("stock-list").append(el("li", { className: "empty-note" }, text));
  }
}
$("stock-search").addEventListener("input", renderStock);

$("backup").addEventListener("click", async () => {
  const data = JSON.stringify(await db.backup());
  download(new Blob([data], { type: "application/json" }), `sahu-backup-${today()}.json`);
});

$("restore").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (!confirm("अभी का सारा डेटा इस बैकअप से बदल जाएगा। · This replaces all current data. Continue?")) {
    return;
  }
  try {
    await db.restore(JSON.parse(await file.text()));
    await loadItems();
    renderStock();
    toast("डेटा वापस आ गया · Restored");
  } catch (err) {
    console.error(err);
    toast("यह बैकअप फाइल नहीं है · This is not a backup file");
  }
});

// ---------- Sales log ----------

let bills = [];

async function renderLog() {
  bills = (await db.allBills()).reverse();
  drawLog();
}

function drawLog() {
  const q = $("log-search").value.trim().toLowerCase();
  const list = bills.filter(
    (b) =>
      !q ||
      [String(b.no), b.customer, b.phone, ...b.lines.flatMap((l) => [l.name, l.code])].some((v) =>
        v.toLowerCase().includes(q),
      ),
  );
  const todays = bills.filter((b) => b.date === today());
  const sold = billTotal(todays.flatMap((b) => b.lines));
  $("log-summary").textContent =
    `आज · Today: ${todays.length} बिल, ₹${money(sold)}   |   दिख रहे · Showing: ${list.length}`;
  $("log-list").replaceChildren(
    ...list.map((b) => {
      const view = el("button", { type: "button", className: "btn btn--light" }, "बिल देखें / भेजें · View");
      view.addEventListener("click", () => showBill(b));
      const del = el("button", { type: "button", className: "link danger" }, "रद्द करें · Cancel bill");
      del.addEventListener("click", async () => {
        if (!confirm(`बिल क्र. ${b.no} रद्द करें? सामान स्टॉक में वापस जुड़ जाएगा। · Cancel this bill?`)) {
          return;
        }
        await db.removeBill(b);
        await loadItems();
        renderLog();
      });
      const who = el(
        "div",
        {},
        el("b", {}, b.customer),
        el("small", {}, b.phone ? `📱 ${b.phone}` : ""),
      );
      const what = el(
        "div",
        { className: "right" },
        el("strong", {}, `₹${money(billTotal(b.lines))}`),
        el("small", {}, `बिल ${b.no} · ${showDate(b.date)}`),
      );
      const sales = b.lines.map((l) =>
        el("li", {}, `${l.code ? `#${l.code} ` : ""}${l.name}: ${money(l.qty)} × ₹${money(l.rate)}`),
      );
      return el(
        "li",
        { className: "card" },
        el("div", { className: "log-head" }, who, what),
        el("ul", {}, ...sales),
        el("div", { className: "row" }, view, del),
      );
    }),
  );
  if (!list.length) {
    const text = q ? "कुछ नहीं मिला · Nothing found" : "अभी कोई बिल नहीं बना · No bills yet";
    $("log-list").append(el("li", { className: "empty-note" }, text));
  }
}
$("log-search").addEventListener("input", drawLog);

showApp();
