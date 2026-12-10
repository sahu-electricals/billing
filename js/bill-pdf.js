// Draws a bill on top of the shop's own printed form and turns it into a PDF.
// Positions are pixels on assets/bill-form.jpg (2481 × 3508, an A4 page).
import { billTotal, lineAmount, money, pages, ROWS_PER_PAGE, showDate } from "./core.js";

const WIDTH = 2481;
const HEIGHT = 3508;
const FIRST_ROW_TOP = 840;
const ROW_HEIGHT = 115;
const TOTAL_ROW_MIDDLE = 2618;
const COL = { desc: [285, 1516], qty: [1516, 1776], rate: [1776, 2016], amount: [2016, 2309] };
const INK = "#111827";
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
  (artwork ??= Promise.all([loadImage("assets/bill-form.jpg"), loadImage("assets/logo.png")]));

/** Writes text, shrinking it until it fits the box. */
function write(ctx, text, x, y, maxWidth, { size = 46, align = "left", bold = false } = {}) {
  let s = size;
  do ctx.font = `${bold ? "bold " : ""}${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && (s -= 2) > 20);
  ctx.textAlign = align;
  ctx.fillText(text, x, y, maxWidth);
}

/** One canvas per page; 15 items fit on a page. */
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
    write(ctx, String(bill.no), 330, 576, 460, { size: 56, bold: true });
    write(ctx, showDate(bill.date), 1690, 576, 590, { size: 52 });
    write(ctx, bill.customer, 340, 668, 1940, { size: 54, bold: true });

    ctx.textBaseline = "middle";
    lines.forEach((line, i) => {
      const y = FIRST_ROW_TOP + ROW_HEIGHT * i + ROW_HEIGHT / 2;
      // The form numbers its rows 1–15; on later pages, paint over them with 16, 17 …
      if (page > 0) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(150, y - 40, 125, 80);
        ctx.fillStyle = INK;
        write(ctx, String(page * ROWS_PER_PAGE + i + 1), 212, y, 110, { size: 42, align: "center" });
      }
      write(ctx, line.name, COL.desc[0] + 30, y, COL.desc[1] - COL.desc[0] - 60);
      write(ctx, money(line.qty), (COL.qty[0] + COL.qty[1]) / 2, y, 220, { align: "center" });
      write(ctx, money(line.rate), COL.rate[1] - 24, y, 200, { align: "right" });
      write(ctx, money(lineAmount(line)), COL.amount[1] - 24, y, 250, { align: "right" });
    });

    const last = page === all.length - 1;
    const total = last ? `₹${money(billTotal(bill.lines))}` : "आगे जारी…";
    write(ctx, total, COL.amount[1] - 24, TOTAL_ROW_MIDDLE, 260, {
      size: 54,
      bold: true,
      align: "right",
    });
    return canvas;
  });
}

export async function billPdf(bill) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  (await drawBill(bill)).forEach((canvas, i) => {
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.85), "JPEG", 0, 0, 210, 297);
  });
  return pdf.output("blob");
}

export const pdfName = (bill) => `Sahu-Bill-${bill.no}.pdf`;

export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
