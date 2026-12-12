import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  billAmount,
  billTotal,
  inWords,
  cleanPhone,
  lineAmount,
  packBill,
  pages,
  rowsFor,
  unpackBill,
  whatsappLink,
} from "../js/core.js";

const bill = {
  no: 7,
  date: "2026-12-10",
  createdAt: 1797000000000,
  customer: "रमेश वर्मा",
  lines: [
    { code: "101", name: "सबमर्सिबल पंप 1HP", qty: 1, unit: "नग", rate: 7850 },
    { code: "", name: "Copper wire (metre)", qty: 2.5, unit: "मीटर", rate: 40.1 },
  ],
  discount: 50,
  payment: "upi",
  by: "साहू",
  cancelled: undefined,
};

test("totals are exact", () => {
  assert.equal(lineAmount({ qty: 3, rate: 0.1 }), 0.3);
  assert.equal(billTotal(bill.lines), 7950.25);
});

test("phone numbers", () => {
  assert.equal(cleanPhone("+91 93026 55580"), "9302655580");
  assert.equal(cleanPhone("09977137738"), "9977137738");
  assert.equal(cleanPhone("623181912"), "");
});

test("the table has at least 8 rows and at most 30", () => {
  assert.deepEqual([1, 8, 12, 30, 45].map(rowsFor), [8, 8, 12, 30, 30]);
});

test("more than 30 items continue on another page", () => {
  assert.deepEqual(
    pages(Array(65).fill(0)).map((p) => p.length),
    [30, 30, 5],
  );
});

test("a bill survives the trip through the customer's link", async () => {
  assert.deepEqual(await unpackBill(await packBill(bill)), bill);
});

test("WhatsApp link goes to the customer's number", () => {
  const url = whatsappLink("9302655580", bill, "https://example.com/view.html#abc");
  assert.ok(url.startsWith("https://wa.me/919302655580?text="));
  assert.match(decodeURIComponent(url), /₹7,900.25/);
});

test("calendar days, across months and years", () => {
  assert.equal(addDays("2026-12-10", -1), "2026-12-09");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("discount comes off the total", () => {
  assert.equal(billAmount(bill), 7900.25);
});

test("amount in words, Indian style", () => {
  assert.equal(inWords(0), "Rupees Zero Only");
  assert.equal(inWords(11010), "Rupees Eleven Thousand Ten Only");
  assert.equal(inWords(125050.5), "Rupees One Lakh Twenty Five Thousand Fifty and Fifty Paise Only");
  assert.equal(inWords(23400999), "Rupees Two Crore Thirty Four Lakh Nine Hundred Ninety Nine Only");
});

test("links from the first version still open", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ n: 3, d: "2026-12-10", c: "x", l: [["Pump", 1, 100]] }));
  const packed = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  const code = btoa(String.fromCharCode(...packed)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const old = await unpackBill(code);
  assert.deepEqual(old.lines, [{ code: "", name: "Pump", qty: 1, unit: "", rate: 100 }]);
});
