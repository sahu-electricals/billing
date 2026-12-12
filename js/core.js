// Calculations and the bill link. No screen or database code here.

// The bill table grows with the sale: a small bill gets tall rows and big
// writing, a long one gets more rows. Past MAX_ROWS it continues on a new page.
export const MIN_ROWS = 8;
export const MAX_ROWS = 30;

/** How many rows the table has on each page. */
export function rowsFor(itemCount) {
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, itemCount));
}

/** Money is added in paise so that 0.1 + 0.2 never shows as 0.30000000000000004. */
export function lineAmount(line) {
  return Math.round(Number(line.qty) * Number(line.rate) * 100) / 100;
}

export function billTotal(lines) {
  return lines.reduce((sum, l) => sum + Math.round(lineAmount(l) * 100), 0) / 100;
}

/** What the customer pays: items minus discount. */
export function billAmount(bill) {
  return Math.round((billTotal(bill.lines) - (Number(bill.discount) || 0)) * 100) / 100;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
  "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const upTo99 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`);
const upTo999 = (n) =>
  [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "", n % 100 ? upTo99(n % 100) : ""].filter(Boolean).join(" ");

/** 125050.5 → "Rupees One Lakh Twenty Five Thousand Fifty and Fifty Paise Only" (Indian grouping). */
export function inWords(amount) {
  const paiseTotal = Math.round(Math.abs(amount) * 100);
  let n = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;
  const parts = [];
  for (const [size, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]]) {
    if (n >= size) {
      parts.push(`${upTo999(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n) parts.push(upTo999(n));
  const rupees = parts.join(" ") || "Zero";
  return `Rupees ${rupees}${paise ? ` and ${upTo99(paise)} Paise` : ""} Only`;
}

export function money(n) {
  return Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

/** "2026-12-10" → "10/12/2026" */
export function showDate(iso) {
  return iso.split("-").reverse().join("/");
}

function isoDay(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function today() {
  return isoDay(new Date());
}

/** "2026-12-10", -1 → "2026-12-09" (calendar days, local time). */
export function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  return isoDay(new Date(y, m - 1, d + days));
}

/** Any way of typing an Indian mobile number → 10 digits, or "" if it isn't one. */
export function cleanPhone(text) {
  let d = String(text).replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : "";
}

export function pages(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i += MAX_ROWS) {
    out.push(lines.slice(i, i + MAX_ROWS));
  }
  return out.length ? out : [[]];
}

// The customer's link carries the whole bill after the "#", compressed.
// So the link works without any server or database.

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function packBill(bill) {
  const small = {
    n: bill.no,
    d: bill.date,
    t: bill.createdAt,
    c: bill.customer,
    l: bill.lines.map((x) => [x.code || "", x.name, x.qty, x.unit || "", x.rate]),
    x: bill.discount || 0,
    m: bill.payment || "",
    b: bill.by || "",
    z: bill.cancelled ? 1 : 0,
  };
  // Bill design changes made in Settings (only what differs from the defaults).
  if (bill.design && Object.keys(bill.design).length) small.s = bill.design;
  const bytes = await pipe(
    new TextEncoder().encode(JSON.stringify(small)),
    new CompressionStream("deflate-raw"),
  );
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export async function unpackBill(code) {
  const raw = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = await pipe(
    Uint8Array.from(raw, (ch) => ch.charCodeAt(0)),
    new DecompressionStream("deflate-raw"),
  );
  const s = JSON.parse(new TextDecoder().decode(bytes));
  // Links sent by the first version carry [name, qty, rate] only.
  const line = (l) =>
    l.length === 3 ? { code: "", name: l[0], qty: l[1], unit: "", rate: l[2] } : { code: l[0], name: l[1], qty: l[2], unit: l[3], rate: l[4] };
  return {
    no: s.n,
    date: s.d,
    createdAt: s.t,
    customer: s.c,
    lines: s.l.map(line),
    discount: s.x || 0,
    payment: s.m || "",
    by: s.b || "",
    cancelled: s.z ? {} : undefined,
    design: s.s,
  };
}

export function whatsappLink(phone, bill, billUrl, shopName) {
  const text = [
    `नमस्ते ${bill.customer} जी,`,
    shopName,
    `बिल क्र. ${bill.no}, दिनांक ${showDate(bill.date)}`,
    `कुल रकम: ₹${money(billAmount(bill))}`,
    ``,
    `आपका बिल यहाँ देखें और डाउनलोड करें:`,
    billUrl,
    ``,
    `धन्यवाद 🙏`,
  ].join("\n");
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}
