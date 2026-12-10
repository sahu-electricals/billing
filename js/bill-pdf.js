// Draws a bill on top of the shop's own printed form and turns it into a PDF.
// Positions are pixels on assets/bill-form.jpg (2481 × 3508, an A4 page).
import { billTotal, lineAmount, MAX_ROWS, money, pages, rowsFor, showDate } from "./core.js";

const WIDTH = 2481;
const HEIGHT = 3508;
const BODY_TOP = 840;
const BODY_BOTTOM = 2565;
const TOTAL_ROW_MIDDLE = 2618;
const EDGES = [137, 285, 1516, 1776, 2016, 2309]; // the table's upright lines
const COL = { desc: [285, 1516], qty: [1516, 1776], rate: [1776, 2016], amount: [2016, 2309] };
const INK = "#000000";
const RULE = "#17365d";
const FONT = '"Noto Sans Devanagari", "Nirmala UI", Arial, sans-serif';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

let artwork;
const loadArtwork = () =>
  (artwork ??= Promise.all([loadImage("assets/bill-form.jpg"), loadImage("assets/logo.webp")]));

/** Writes text, shrinking it until it fits the box. */
function write(ctx, text, x, y, maxWidth, { size = 46, align = "left", bold = false } = {}) {
  let s = size;
  do ctx.font = `${bold ? "bold " : ""}${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && (s -= 2) > 20);
  ctx.textAlign = align;
  ctx.fillText(text, x, y, maxWidth);
}

/** Replaces the form's 15 printed rows with exactly as many as this bill needs. */
function drawRows(ctx, count, firstNumber) {
  const height = (BODY_BOTTOM - BODY_TOP) / count;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(EDGES[0] - 3, BODY_TOP + 3, EDGES.at(-1) - EDGES[0] + 6, BODY_BOTTOM - BODY_TOP - 6);
  ctx.fillStyle = RULE;
  for (const x of EDGES) ctx.fillRect(x - 2, BODY_TOP, 4, BODY_BOTTOM - BODY_TOP);
  for (let i = 1; i < count; i++) {
    ctx.fillRect(EDGES[0], Math.round(BODY_TOP + height * i) - 2, EDGES.at(-1) - EDGES[0], 3);
  }
  ctx.fillStyle = INK;
  ctx.textBaseline = "middle";
  const size = Math.min(52, Math.round(height * 0.55));
  for (let i = 0; i < count; i++) {
    const y = BODY_TOP + height * (i + 0.5);
    write(ctx, String(firstNumber + i), (EDGES[0] + EDGES[1]) / 2, y, 120, {
      size,
      align: "center",
      bold: true,
    });
  }
  return height;
}

/** One canvas per page. */
export async function drawBill(bill) {
  const [form, logo] = await loadArtwork();
  const all = pages(bill.lines);
  return all.map((lines, page) => {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(form, 0, 0, WIDTH, HEIGHT);
    const logoHeight = 188;
    ctx.drawImage(logo, 105, 78, (logo.width / logo.height) * logoHeight, logoHeight);

    ctx.fillStyle = INK;
    ctx.textBaseline = "alphabetic";
    write(ctx, String(bill.no), 330, 576, 460, { size: 70, bold: true });
    write(ctx, showDate(bill.date), 1690, 576, 590, { size: 66, bold: true });
    write(ctx, bill.customer, 340, 668, 1940, { size: 72, bold: true });

    // One page: as many rows as items (at least 8). Several pages: full pages.
    const count = all.length > 1 ? MAX_ROWS : rowsFor(lines.length);
    const height = drawRows(ctx, count, page * MAX_ROWS + 1);
    const size = Math.min(78, Math.round(height * 0.64));
    lines.forEach((line, i) => {
      const y = BODY_TOP + height * (i + 0.5);
      const bold = { size, bold: true };
      write(ctx, line.name, COL.desc[0] + 30, y, COL.desc[1] - COL.desc[0] - 60, bold);
      write(ctx, money(line.qty), (COL.qty[0] + COL.qty[1]) / 2, y, 225, { ...bold, align: "center" });
      write(ctx, money(line.rate), COL.rate[1] - 20, y, 205, { ...bold, align: "right" });
      write(ctx, money(lineAmount(line)), COL.amount[1] - 20, y, 258, { ...bold, align: "right" });
    });

    const last = page === all.length - 1;
    const total = last ? `₹${money(billTotal(bill.lines))}` : "आगे जारी…";
    write(ctx, total, COL.amount[1] - 20, TOTAL_ROW_MIDDLE, 262, {
      size: 72,
      bold: true,
      align: "right",
    });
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
export async function billPdf(bill, canvases) {
  canvases ??= await drawBill(bill);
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
