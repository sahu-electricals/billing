// The shop's bill, drawn on an A4 page (2480 × 3508 px = 300 dpi) and turned
// into a PDF. Layout: shop header, customer and bill details, the items table
// (8 to 30 rows per page), totals with the amount in words, contacts.
// What it says and its colours come from the design (see design.js).
import { PAYMENTS } from "./config.js";
import { billAmount, billTotal, inWords, lineAmount, MAX_ROWS, money, pages, rowsFor, showDate } from "./core.js";
import { mergeDesign } from "./design.js";

const W = 2480;
const H = 3508;
const L = 120; // page margins
const R = W - 120;
const INK = "#111827";
const MUTED = "#4b5563";
const SOFT_TEXT = "rgb(255 255 255 / 75%)";
const LINE = "#c9d3e1";
const ZEBRA = "#f3f6fb";
const FONT = '"Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", Arial, sans-serif';

const TABLE_TOP = 800;
const HEAD_H = 104;
const BODY_TOP = TABLE_TOP + HEAD_H;
const BODY_BOTTOM = 2560;
const SPLIT = 1420; // left boxes end here, right boxes start

/** Table columns for this design: code and unit can be switched off. */
function columns(d) {
  const cols = [
    { hi: "क्र.", en: "No.", w: 110, align: "center" },
    d.showCode && { key: "code", hi: "मटेरियल कोड", en: "Code", w: 290, align: "center" },
    { key: "name", hi: "सामान का विवरण", en: "Description", w: 0, align: "left" },
    { key: "qty", hi: "मात्रा", en: "Qty", w: 200, align: "center" },
    d.showUnit && { key: "unit", hi: "इकाई", en: "Unit", w: 180, align: "center" },
    { key: "rate", hi: "दर ₹", en: "Rate", w: 250, align: "right" },
    { key: "amount", hi: "रकम ₹", en: "Amount", w: 300, align: "right" },
  ].filter(Boolean);
  cols.find((c) => c.key === "name").w = R - L - cols.reduce((s, c) => s + c.w, 0);
  let x = L;
  for (const c of cols) {
    c.x = x;
    x += c.w;
  }
  return cols;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

const logos = new Map();
function loadLogo(url) {
  if (!logos.has(url)) logos.set(url, loadImage(url).catch(() => loadImage("assets/logo.webp")));
  return logos.get(url);
}

/** Writes text, shrinking it until it fits `maxWidth`. */
function write(ctx, text, x, y, maxWidth, { size = 44, align = "left", bold = false, color = INK } = {}) {
  let s = size;
  do ctx.font = `${bold ? "bold " : ""}${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && (s -= 2) > 18);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y, maxWidth);
}

/** Splits text into lines that fit `maxWidth` at the current font. */
function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function box(ctx, x, y, w, h, { fill = "#fff", stroke = LINE, radius = 18, width = 3 } = {}) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

const timeOf = (bill) =>
  bill.createdAt ? new Date(bill.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "";

function header(ctx, d, logo, bill, page, pageCount) {
  // Shop: logo on the left, name and what the shop sells beside it.
  const logoW = Math.min((logo.width / logo.height) * 250, 700);
  ctx.drawImage(logo, L, 90, logoW, (logo.height / logo.width) * logoW);
  const tx = L + logoW + 50;
  const tw = R - tx;
  ctx.textBaseline = "alphabetic";
  write(ctx, d.name, tx, 168, tw, { size: 74, bold: true, color: d.main });
  write(ctx, d.address, tx, 230, tw, { size: 44, bold: true });
  d.lines.filter(Boolean).slice(0, 2).forEach((line, i) => write(ctx, line, tx, 286 + i * 46, tw, { size: 34, color: MUTED }));
  if (d.extra) write(ctx, d.extra, tx, 384, tw, { size: 34, bold: true });

  // Colour band under the header.
  ctx.fillStyle = d.main;
  ctx.fillRect(L, 412, R - L, 10);
  ctx.fillStyle = d.accent;
  ctx.fillRect(L, 428, R - L, 6);
  ctx.fillStyle = d.stripe;
  ctx.fillRect(L, 440, R - L, 6);

  // Customer on the left, bill details on the right.
  const top = 480;
  const h = 280;
  box(ctx, L, top, SPLIT - L - 20, h);
  write(ctx, "ग्राहक · Customer", L + 34, top + 60, 600, { size: 34, bold: true, color: MUTED });
  write(ctx, bill.customer, L + 34, top + 140, SPLIT - L - 90, { size: 66, bold: true });
  if (bill.phone) write(ctx, `मोबाइल · Mobile: +91 ${bill.phone}`, L + 34, top + 210, SPLIT - L - 90, { size: 40 });
  if (bill.payment) {
    write(ctx, `भुगतान · Payment: ${PAYMENTS[bill.payment] ?? bill.payment}`, L + 34, top + 256, SPLIT - L - 90, {
      size: 36,
      color: MUTED,
    });
  }

  const bx = SPLIT + 20;
  const bw = R - bx;
  box(ctx, bx, top, bw, h, { fill: d.main, stroke: null });
  write(ctx, d.title, bx + 34, top + 62, bw - 300, { size: 38, bold: true, color: d.stripe });
  const row = (label, value, y, size = 44) => {
    write(ctx, label, bx + 34, y, bw * 0.4, { size: 34, color: SOFT_TEXT });
    write(ctx, value, bx + bw - 34, y, bw * 0.55, { size, bold: true, align: "right", color: "#fff" });
  };
  row("बिल नं. · No.", String(bill.no), top + 130, 56);
  row("दिनांक · Date", showDate(bill.date), top + 186);
  row("समय · Time", timeOf(bill), top + 236);
  if (pageCount > 1) {
    write(ctx, `पेज ${page + 1} / ${pageCount}`, bx + bw - 34, top + 62, 260, { size: 32, align: "right", color: SOFT_TEXT });
  }
}

function table(ctx, d, cols, lines, rowCount, firstNumber) {
  const textX = (c) => (c.align === "left" ? c.x + 26 : c.align === "right" ? c.x + c.w - 26 : c.x + c.w / 2);

  ctx.fillStyle = d.main;
  ctx.beginPath();
  ctx.roundRect(L, TABLE_TOP, R - L, HEAD_H, [16, 16, 0, 0]);
  ctx.fill();
  ctx.textBaseline = "alphabetic";
  for (const c of cols) {
    write(ctx, c.hi, textX(c), TABLE_TOP + 52, c.w - 30, { size: 36, bold: true, align: c.align, color: "#fff" });
    write(ctx, c.en, textX(c), TABLE_TOP + 90, c.w - 30, { size: 26, align: c.align, color: SOFT_TEXT });
  }

  // Rows: tall when there are few items, smaller when there are many.
  const rowH = (BODY_BOTTOM - BODY_TOP) / rowCount;
  ctx.fillStyle = ZEBRA;
  for (let i = 1; i < rowCount; i += 2) ctx.fillRect(L, BODY_TOP + rowH * i, R - L, rowH);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 3;
  ctx.strokeRect(L, BODY_TOP, R - L, BODY_BOTTOM - BODY_TOP);
  ctx.beginPath();
  for (const c of cols.slice(1)) {
    ctx.moveTo(c.x, BODY_TOP);
    ctx.lineTo(c.x, BODY_BOTTOM);
  }
  for (let i = 1; i < rowCount; i++) {
    ctx.moveTo(L, BODY_TOP + rowH * i);
    ctx.lineTo(R, BODY_TOP + rowH * i);
  }
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = "middle";
  const size = Math.min(60, Math.round(rowH * 0.5));
  for (let i = 0; i < rowCount; i++) {
    write(ctx, String(firstNumber + i), textX(cols[0]), BODY_TOP + rowH * (i + 0.5), cols[0].w - 20, {
      size: Math.min(size, 44),
      align: "center",
      color: MUTED,
    });
  }
  const cell = {
    code: (l) => [l.code || "–", { bold: true, color: l.code ? d.accent : MUTED }],
    name: (l) => [l.name, { bold: true }],
    qty: (l) => [money(l.qty), { bold: true }],
    unit: (l) => [l.unit || "नग", { color: MUTED }],
    rate: (l) => [money(l.rate), {}],
    amount: (l) => [money(lineAmount(l)), { bold: true }],
  };
  lines.forEach((line, i) => {
    const y = BODY_TOP + rowH * (i + 0.5);
    for (const c of cols.slice(1)) {
      const [text, opts] = cell[c.key](line);
      write(ctx, text, textX(c), y, c.w - 44, { size, align: c.align, ...opts });
    }
  });
}

function totals(ctx, d, bill) {
  const top = BODY_BOTTOM + 40;
  const subtotal = billTotal(bill.lines);
  const discount = Number(bill.discount) || 0;
  const amount = billAmount(bill);

  // Amount in words and the note on the left.
  box(ctx, L, top, SPLIT - L - 20, 360);
  ctx.textBaseline = "alphabetic";
  if (d.showWords) {
    write(ctx, "रकम शब्दों में · Amount in words", L + 34, top + 60, 900, { size: 34, bold: true, color: MUTED });
    ctx.font = `bold 42px ${FONT}`;
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    wrap(ctx, inWords(amount), SPLIT - L - 100)
      .slice(0, 3)
      .forEach((line, i) => ctx.fillText(line, L + 34, top + 126 + i * 56));
  }
  if (d.note) write(ctx, d.note, L + 34, top + 320, SPLIT - L - 100, { size: 32, color: MUTED });

  // Totals on the right.
  const bx = SPLIT + 20;
  const bw = R - bx;
  box(ctx, bx, top, bw, 360);
  const pair = (label, value, y) => {
    write(ctx, label, bx + 34, y, bw * 0.42, { size: 36, color: MUTED });
    write(ctx, value, bx + bw - 34, y, bw * 0.5, { size: 46, bold: true, align: "right" });
  };
  pair("कुल सामान · Subtotal", `₹${money(subtotal)}`, top + 70);
  if (discount) pair("छूट · Discount", `– ₹${money(discount)}`, top + 140);
  box(ctx, bx, top + 220, bw, 140, { fill: d.accent, stroke: null, radius: [0, 0, 18, 18] });
  write(ctx, "कुल देय · Total", bx + 34, top + 305, bw * 0.4, { size: 40, bold: true, color: "#fff" });
  write(ctx, `₹${money(amount)}`, bx + bw - 34, top + 312, bw * 0.58, { size: 76, bold: true, align: "right", color: "#fff" });
}

function footer(ctx, d, bill) {
  const contacts = d.contacts.filter((c) => c.name || c.phone).slice(0, 6);
  const rows = Math.ceil(contacts.length / 2);
  const height = contacts.length ? 110 + rows * 60 : 0;
  const top = H - 110 - height;

  const sig = Math.min(3050, top - 120);
  ctx.textBaseline = "alphabetic";
  if (bill.by) write(ctx, `बिल बनाया · Billed by: ${bill.by}`, L, sig, 1000, { size: 36, color: MUTED });
  ctx.fillStyle = INK;
  ctx.fillRect(R - 640, sig - 6, 640, 3);
  if (d.sign) write(ctx, d.sign, R, sig + 48, 640, { size: 34, align: "right", color: MUTED });

  if (contacts.length) {
    box(ctx, L, top, R - L, height, { fill: "#eef2f8", stroke: null });
    write(ctx, "संपर्क · Contact", W / 2, top + 54, 800, { size: 34, bold: true, align: "center", color: d.main });
    const colW = (R - L) / 2;
    contacts.forEach((c, i) => {
      const x = L + 60 + (i % 2) * colW;
      const y = top + 118 + Math.floor(i / 2) * 60;
      write(ctx, [c.name, c.phone && `मो. ${c.phone}`].filter(Boolean).join("  |  "), x, y, colW - 100, { size: 38, bold: true });
    });
  }
  if (d.thanks) write(ctx, d.thanks, W / 2, H - 60, 1600, { size: 32, align: "center", color: MUTED });
}

function cancelledMark(ctx, d) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 7);
  ctx.globalAlpha = 0.16;
  write(ctx, "रद्द · CANCELLED", 0, 0, 2600, { size: 280, bold: true, align: "center", color: d.accent });
  ctx.restore();
}

/**
 * One canvas per page. `design` is the full design (mergeDesign); `logoUrl`
 * the uploaded logo, if any. Links opened by customers carry their own
 * design changes in bill.design.
 */
export async function drawBill(bill, { design, logoUrl } = {}) {
  const d = design ?? mergeDesign(bill.design);
  const logo = await loadLogo(logoUrl || "assets/logo.webp");
  const cols = columns(d);
  const all = pages(bill.lines);
  return all.map((lines, page) => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    header(ctx, d, logo, bill, page, all.length);
    table(ctx, d, cols, lines, all.length > 1 ? MAX_ROWS : rowsFor(lines.length), page * MAX_ROWS + 1);
    if (page === all.length - 1) totals(ctx, d, bill);
    else write(ctx, "आगे जारी… · Continued on next page", R, BODY_BOTTOM + 90, 1200, { size: 40, bold: true, align: "right", color: MUTED });
    footer(ctx, d, bill);
    if (bill.cancelled) cancelledMark(ctx, d);
    return canvas;
  });
}

/** A smaller copy for the screen: scaling the full page down in CSS looks rough. */
export function preview(canvas, width) {
  const small = document.createElement("canvas");
  small.width = width;
  small.height = Math.round((canvas.height / canvas.width) * width);
  const ctx = small.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  return small;
}

const jpeg = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("jpeg failed"))), "image/jpeg", 0.85),
  );

/**
 * The bill as a PDF, plus one image per page (for printing). toBlob encodes
 * off the main thread, so the screen doesn't freeze while it works.
 */
export async function billPdf(bill, canvases, look) {
  canvases ??= await drawBill(bill, look);
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const images = [];
  for (const [i, canvas] of canvases.entries()) {
    const page = await jpeg(canvas);
    images.push(URL.createObjectURL(page));
    if (i) pdf.addPage();
    pdf.addImage(new Uint8Array(await page.arrayBuffer()), "JPEG", 0, 0, 210, 297);
  }
  return { blob: pdf.output("blob"), images };
}

export const pdfName = (bill) => `Sahu-Bill-${bill.no}.pdf`;

export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
