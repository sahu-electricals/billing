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
    c: bill.customer,
    l: bill.lines.map((x) => [x.name, x.qty, x.rate]),
  };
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
  return {
    no: s.n,
    date: s.d,
    customer: s.c,
    lines: s.l.map(([name, qty, rate]) => ({ name, qty, rate })),
  };
}

export function whatsappLink(phone, bill, billUrl) {
  const text = [
    `नमस्ते ${bill.customer} जी,`,
    `मे. साहू मोटर रिवाइंडिंग वर्कशॉप एंड इलेक्ट्रिकल्स`,
    `बिल क्र. ${bill.no}, दिनांक ${showDate(bill.date)}`,
    `कुल रकम: ₹${money(billTotal(bill.lines))}`,
    ``,
    `आपका बिल यहाँ देखें और डाउनलोड करें:`,
    billUrl,
    ``,
    `धन्यवाद 🙏`,
  ].join("\n");
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}
