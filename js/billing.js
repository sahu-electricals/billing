// The Billing page: type an item code or name, the item fills in, make the bill.
import * as db from "./db.js";
import { billPdf, download, drawBill, pdfName, preview } from "./bill-pdf.js";
import { LOW_STOCK } from "./config.js";
import {
  billAmount,
  billTotal,
  cleanPhone,
  lineAmount,
  money,
  packBill,
  showDate,
  today,
  whatsappLink,
} from "./core.js";
import { currentUser, explain } from "./session.js";
import { designChanges } from "./design.js";
import { items, loadItems, look } from "./store.js";
import {
  $,
  animateNumber,
  ask,
  busy,
  closeSheet,
  el,
  enter,
  icon,
  leave,
  openSheet,
  reduced,
  toast,
} from "./ui.js";

const rows = [];
const photoOf = (item) => db.photoUrl(item) || "assets/icon.png";
const hasPhoto = (item) => Boolean(db.photoUrl(item));
const filled = (row) => Boolean(row.name.value.trim() || row.code.value.trim() || row.rate.value);

/** Stock items matching what was typed: exact code, then codes and names starting with it, then the rest. */
function search(text) {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const rank = (item) => {
    const code = item.code.toLowerCase();
    const name = item.name.toLowerCase();
    if (code === q) return 0;
    if (code.startsWith(q)) return 1;
    if (name.startsWith(q)) return 2;
    if (code.includes(q) || name.includes(q)) return 3;
    return -1;
  };
  return [...items.values()]
    .map((item) => [rank(item), item])
    .filter(([r]) => r >= 0)
    .sort(([a, x], [b, y]) => a - b || x.code.localeCompare(y.code, undefined, { numeric: true }))
    .slice(0, 6)
    .map(([, item]) => item);
}

// ---------- One line of the bill ----------

function fill(row, item) {
  row.matched = item.code;
  row.code.value = item.code;
  row.name.value = item.name;
  row.rate.value = item.price;
  if (!row.qty.value) row.qty.value = 1;
}

function hideList(row) {
  row.list.hidden = true;
  row.node.classList.remove("is-open");
  row.options = [];
  row.active = -1;
}

function setActive(row, i, scroll = true) {
  const n = row.options.length;
  if (!n) return;
  row.active = (i + n) % n;
  [...row.list.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === row.active)));
  if (scroll) row.list.children[row.active].scrollIntoView({ block: "nearest" });
}

function pick(row, item) {
  fill(row, item);
  hideList(row);
  update();
  row.qty.focus();
  row.qty.select();
}

function showList(row, input) {
  const found = document.activeElement === input ? search(input.value) : [];
  if (!found.length) return hideList(row);
  row.options = found;
  row.list.replaceChildren(
    ...found.map((item) => {
      const option = el(
        "li",
        { className: "suggest__item", role: "option" },
        el("img", { src: photoOf(item), alt: "", className: hasPhoto(item) ? "" : "is-empty" }),
        el(
          "span",
          { className: "suggest__main" },
          el("span", { className: "suggest__name" }, el("b", {}, item.code), item.name),
          el(
            "small",
            { className: item.qty <= LOW_STOCK ? "is-low" : "" },
            `स्टॉक ${money(item.qty)} · In stock`,
          ),
        ),
        el("strong", { className: "suggest__price num" }, `₹${money(item.price)}`),
      );
      // Keep the cursor in the box while the finger or mouse goes down.
      option.addEventListener("mousedown", (e) => e.preventDefault());
      option.addEventListener("click", () => pick(row, item));
      return option;
    }),
  );
  const opening = row.list.hidden;
  row.list.hidden = false;
  row.node.classList.add("is-open");
  setActive(row, 0, false);
  if (opening) row.list.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
}

/** Arrow keys, Enter and Escape inside the suggestion list. Returns true if used. */
function listKeys(row, e) {
  if (row.list.hidden || !row.options.length) return false;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    setActive(row, row.active + (e.key === "ArrowDown" ? 1 : -1));
    return true;
  }
  if (e.key === "Enter" && row.active >= 0) {
    e.preventDefault();
    pick(row, row.options[row.active]);
    return true;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    hideList(row);
    return true;
  }
  return false;
}

/** Enter on the last box of a line: go to the next empty line, or add one. */
function nextRow(row) {
  const next = rows[rows.indexOf(row) + 1];
  if (next && !filled(next)) next.code.focus();
  else addRow({ focus: true });
}

function addRow({ focus = false, animate = true } = {}) {
  const input = (className, placeholder, extra = {}) =>
    el("input", { className, placeholder, ariaLabel: placeholder, autocomplete: "off", ...extra });
  const number = { type: "number", min: "0", step: "any", inputMode: "decimal" };

  const thumb = el("img", { className: "line__thumb is-empty", src: "assets/icon.png", alt: "" });
  const code = input("code", "नंबर", { enterKeyHint: "next", spellcheck: false });
  const name = input("name", "सामान का नाम · Item", { maxLength: 80, enterKeyHint: "next" });
  const note = el("small", { className: "note" });
  const qty = input("qty", "मात्रा", { ...number, enterKeyHint: "next" });
  const rate = input("rate", "दर ₹", { ...number, enterKeyHint: "next" });
  const minus = el("button", { type: "button", className: "step", ariaLabel: "One less", tabIndex: -1 }, icon("minus", 18));
  const plus = el("button", { type: "button", className: "step", ariaLabel: "One more", tabIndex: -1 }, icon("plus", 18));
  const amount = el("output", { className: "amount num" }, "₹0");
  const remove = el(
    "button",
    { type: "button", className: "line__remove", ariaLabel: "Remove item", title: "हटाएं · Remove" },
    icon("close", 18),
  );
  const list = el("ul", { className: "suggest", role: "listbox", hidden: true });
  const node = el(
    "div",
    { className: "line" },
    thumb,
    el("div", { className: "line__code" }, code),
    el("div", { className: "line__desc" }, name, note),
    el("div", { className: "stepper" }, minus, qty, plus),
    el("div", { className: "line__money" }, rate, amount),
    remove,
    list,
  );
  const row = { node, thumb, code, name, note, qty, rate, amount, list, matched: "", options: [], active: -1 };

  // An exact item number fills the line at once; anything else shows suggestions.
  code.addEventListener("input", () => {
    const item = items.get(code.value.trim().toUpperCase());
    if (item) {
      fill(row, item);
      hideList(row);
    } else {
      if (row.matched) {
        row.matched = "";
        name.value = "";
        rate.value = "";
      }
      showList(row, code);
    }
    update();
  });
  name.addEventListener("input", () => {
    if (!row.matched) showList(row, name);
    update();
  });
  code.addEventListener("focus", () => (row.matched ? hideList(row) : showList(row, code)));
  name.addEventListener("focus", () => (row.matched ? hideList(row) : showList(row, name)));
  for (const box of [code, name]) {
    box.addEventListener("blur", () =>
      setTimeout(() => {
        if (document.activeElement !== code && document.activeElement !== name) hideList(row);
      }, 120),
    );
  }

  code.addEventListener("keydown", (e) => {
    if (listKeys(row, e) || e.key !== "Enter") return;
    e.preventDefault();
    if (row.matched) qty.select();
    else name.focus();
  });
  name.addEventListener("keydown", (e) => {
    if (listKeys(row, e) || e.key !== "Enter") return;
    e.preventDefault();
    qty.select();
  });
  qty.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (rate.value === "") rate.focus();
    else nextRow(row);
  });
  rate.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    nextRow(row);
  });

  const step = (by) => {
    const next = Math.round(((Number(qty.value) || 0) + by) * 100) / 100;
    if (next <= 0) return;
    qty.value = next;
    update();
  };
  minus.addEventListener("click", () => step(-1));
  plus.addEventListener("click", () => step(1));
  qty.addEventListener("input", update);
  rate.addEventListener("input", update);
  node.addEventListener("input", () => node.classList.remove("line--error"));

  remove.addEventListener("click", async () => {
    rows.splice(rows.indexOf(row), 1);
    update();
    await leave(node);
    if (!rows.length) addRow();
  });

  rows.push(row);
  $("lines").append(node);
  if (animate) enter(node);
  update();
  if (focus) code.focus();
  return row;
}

// ---------- Totals ----------

function update() {
  for (const row of rows) {
    const item = items.get(row.matched);
    const src = photoOf(item);
    if (row.thumb.getAttribute("src") !== src) row.thumb.src = src;
    row.thumb.classList.toggle("is-empty", !hasPhoto(item));
    let text = "";
    let tone = "";
    if (item) {
      const want = Number(row.qty.value) || 0;
      if (want > item.qty) {
        tone = "bad";
        text = `स्टॉक में सिर्फ ${money(item.qty)} · Only ${money(item.qty)} left`;
      } else {
        tone = item.qty - want <= LOW_STOCK ? "warn" : "";
        text = `स्टॉक ${money(item.qty)} ${item.unit || ""} · In stock`;
      }
    } else if (row.code.value.trim()) {
      // Half-typed codes that still match something just point to the list.
      const matches = search(row.code.value).length > 0;
      tone = matches ? "" : "bad";
      text = matches ? "नीचे की सूची से चुनें · Pick from the list" : "यह नंबर स्टॉक में नहीं · Code not found";
    }
    row.note.textContent = text;
    row.note.dataset.tone = tone;
    row.amount.textContent = `₹${money(lineAmount({ qty: row.qty.value, rate: row.rate.value }))}`;
  }
  const used = rows.filter(filled);
  const subtotal = billTotal(used.map((r) => ({ qty: r.qty.value, rate: r.rate.value })));
  const discount = Number($("discount").value) || 0;
  animateNumber($("total"), Math.max(0, subtotal - discount), (v) => `₹${money(v)}`);
  $("count").textContent = used.length
    ? `${used.length} सामान${discount ? ` · छूट ₹${money(discount)}` : ` · ${used.length} item${used.length === 1 ? "" : "s"}`}`
    : "अभी कोई सामान नहीं · No items yet";
}

const payment = () => document.querySelector('input[name="payment"]:checked')?.value ?? "cash";

function clearErrors() {
  for (const f of document.querySelectorAll("#page-bill .field--error")) f.classList.remove("field--error");
  for (const row of rows) row.node.classList.remove("line--error");
}

function fieldError(input, message) {
  input.closest(".field").classList.add("field--error");
  input.focus();
  toast(message, "bad");
}

function rowError(row, input, message) {
  row.node.classList.add("line--error");
  enter(row.node, "is-shake");
  input.focus({ preventScroll: true });
  row.node.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
  toast(message, "bad");
}

function resetBill() {
  for (const row of rows.splice(0)) row.node.remove();
  $("customer").value = "";
  $("phone").value = "";
  $("discount").value = "";
  document.querySelector('input[name="payment"][value="cash"]').checked = true;
  clearErrors();
  addRow({ animate: false });
}

async function makeBill() {
  const button = $("make-bill");
  if (button.disabled) return;
  clearErrors();
  const customer = $("customer").value.trim();
  const typedPhone = $("phone").value.trim();
  const phone = cleanPhone(typedPhone);
  if (!customer) return fieldError($("customer"), "ग्राहक का नाम लिखें · Enter the customer's name");
  if (typedPhone && !phone) {
    return fieldError($("phone"), "मोबाइल नंबर 10 अंकों का हो · Enter a 10-digit mobile number");
  }

  const used = rows.filter(filled);
  if (!used.length) {
    rows[0]?.code.focus();
    return toast("कम से कम एक सामान डालें · Add at least one item", "bad");
  }
  const lines = [];
  for (const row of used) {
    const line = {
      code: row.matched,
      name: row.name.value.trim(),
      qty: Number(row.qty.value),
      unit: items.get(row.matched)?.unit || "नग",
      rate: Number(row.rate.value),
    };
    if (!line.name) return rowError(row, row.name, "सामान का नाम लिखें · Enter the item name");
    if (!(line.qty > 0)) return rowError(row, row.qty, "मात्रा लिखें · Enter the quantity");
    if (row.rate.value === "" || !(line.rate >= 0)) return rowError(row, row.rate, "दर लिखें · Enter the rate");
    lines.push(line);
  }

  const discountText = $("discount").value.trim();
  const discount = Number(discountText) || 0;
  if (discountText && (!(discount >= 0) || discount > billTotal(lines))) {
    return fieldError($("discount"), "छूट कुल रकम से ज़्यादा नहीं हो सकती · Discount can't be more than the total");
  }

  const draft = {
    date: today(),
    createdAt: Date.now(),
    customer,
    phone,
    lines,
    discount,
    payment: payment(),
    by: currentUser()?.name ?? "",
  };
  busy(button, true);
  try {
    let bill;
    try {
      bill = await db.addBill(draft);
    } catch (e) {
      // Stock is checked inside the same commit, against the newest data.
      if (!e.short) throw e;
      const go = await ask(`इनका स्टॉक कम है: ${e.short.join(", ")}। फिर भी बिल बनाएं? · Not enough stock. Make the bill anyway?`, {
        ok: "हाँ, बनाएं · Yes",
      });
      if (!go) return;
      bill = await db.addBill(draft, { allowShort: true });
    }
    resetBill();
    await loadItems();
    update();
    await showBill(bill, { fresh: true });
  } catch (e) {
    toast(explain(e), "bad");
  } finally {
    busy(button, false);
  }
}

// ---------- The finished bill ----------

let current = null;

function pdfOf(c) {
  c.pdf ??= billPdf(c.bill, c.canvases).catch((e) => {
    c.pdf = null;
    throw e;
  });
  return c.pdf;
}

export async function showBill(bill, { fresh = false } = {}) {
  const shop = look();
  const [canvases, packed] = await Promise.all([
    drawBill(bill, shop),
    packBill({ ...bill, design: designChanges(shop.design, { withLogo: false }) }),
  ]);
  const mine = { bill, canvases, shopName: shop.design.name, url: `${new URL("view.html", location.href)}#${packed}`, pdf: null };
  current = mine;
  const sheet = $("done");
  sheet.classList.toggle("is-fresh", fresh);
  $("done-title").textContent = fresh ? "बिल बन गया · Bill ready" : `बिल क्र. ${bill.no}`;
  $("done-sub").textContent = fresh
    ? `बिल क्र. ${bill.no} · ${bill.customer}`
    : `${bill.customer} · ${showDate(bill.date)}`;
  $("done-total").textContent = `₹${money(billAmount(bill))}`;
  showPhone(bill);
  $("done-preview").replaceChildren(preview(canvases[0], 900));
  const pages = $("done-pages");
  pages.hidden = canvases.length < 2;
  pages.textContent = `${canvases.length} पेज · pages`;
  openSheet(sheet);
  // Make the PDF once the sheet has slid in, so the animation stays smooth.
  setTimeout(() => current === mine && pdfOf(mine).catch(() => {}), 450);
}

function showPhone(bill) {
  $("done-phone").textContent = bill.phone
    ? `WhatsApp: +91 ${bill.phone}`
    : "मोबाइल नंबर नहीं डाला, भेजते समय पूछेंगे · No number yet";
}

async function withPdf(button, work) {
  const mine = current;
  busy(button, true);
  try {
    await work(await pdfOf(mine), mine);
  } catch (e) {
    console.error(e);
    toast("PDF नहीं बनी, फिर कोशिश करें · Could not make the PDF", "bad");
  } finally {
    busy(button, false);
  }
}

async function sendWhatsApp() {
  const bill = current.bill;
  if (!bill.phone) {
    const typed = await ask("ग्राहक का WhatsApp नंबर लिखें · Customer's WhatsApp number", {
      ok: "भेजें · Send",
      input: { placeholder: "10 अंक · 10 digits", inputMode: "tel", maxLength: 16 },
    });
    if (typed === null) return;
    const phone = cleanPhone(typed);
    if (!phone) return toast("10 अंकों का सही नंबर लिखें · Enter a valid 10-digit number", "bad");
    bill.phone = phone;
    showPhone(bill);
    db.setBillPhone(bill, phone).catch((e) => toast(explain(e), "bad"));
  }
  window.open(whatsappLink(bill.phone, bill, current.url, current.shopName), "_blank", "noopener");
}

async function sharePdf({ blob }, { bill }) {
  const file = new File([blob], pdfName(bill), { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  download(blob, file.name);
  toast("PDF डाउनलोड हो गई, WhatsApp में अटैच करें · Downloaded. Attach it in WhatsApp.");
}

async function printPdf({ images }) {
  const area = $("print-area");
  area.replaceChildren(...images.map((src) => el("img", { src, alt: "" })));
  await Promise.all([...area.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
  window.print();
}

// ---------- Setup ----------

export function initBilling() {
  $("add-line").addEventListener("click", () => addRow({ focus: true }));
  $("make-bill").addEventListener("click", makeBill);
  $("discount").addEventListener("input", update);
  for (const id of ["customer", "phone", "discount"]) {
    $(id).addEventListener("input", (e) => e.target.closest(".field").classList.remove("field--error"));
  }
  $("customer").addEventListener("keydown", (e) => e.key === "Enter" && $("phone").focus());
  $("phone").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    (rows.find((r) => !filled(r)) ?? rows[0])?.code.focus();
  });
  $("clear-bill").addEventListener("click", async () => {
    const dirty = rows.some(filled) || $("customer").value.trim() || $("phone").value.trim();
    if (!dirty) return;
    if (!(await ask("यह बिल पूरा साफ़ करें? · Clear this bill?", { ok: "साफ़ करें · Clear", danger: true }))) return;
    resetBill();
    update();
    $("customer").focus();
  });
  // Ctrl + Enter makes the bill from anywhere on the page.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    if ($("page-bill").hidden || $("app").hidden || document.querySelector("dialog[open]")) return;
    e.preventDefault();
    makeBill();
  });

  $("send-wa").addEventListener("click", sendWhatsApp);
  $("share-pdf").addEventListener("click", (e) => withPdf(e.currentTarget, sharePdf));
  $("save-pdf").addEventListener("click", (e) =>
    withPdf(e.currentTarget, ({ blob }, { bill }) => {
      download(blob, pdfName(bill));
      toast("PDF डाउनलोड हो गई · Downloaded");
    }),
  );
  $("print-pdf").addEventListener("click", (e) => withPdf(e.currentTarget, printPdf));
  $("new-bill").addEventListener("click", async () => {
    await closeSheet($("done"));
    if (location.hash !== "#bill") location.hash = "#bill";
    $("customer").focus();
  });
}

/** Called whenever the Billing page opens: stock may have changed meanwhile. */
export function refreshBilling() {
  if (!rows.length) addRow({ animate: false });
  for (const row of rows) if (row.matched && !items.has(row.matched)) row.matched = "";
  update();
}
