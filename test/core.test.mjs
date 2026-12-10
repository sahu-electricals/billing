import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  billTotal,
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
  customer: "रमेश वर्मा",
  lines: [
    { name: "सबमर्सिबल पंप 1HP", qty: 1, rate: 7850 },
    { name: "Copper wire (metre)", qty: 2.5, rate: 40.1 },
  ],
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
  assert.match(decodeURIComponent(url), /₹7,950.25/);
});

test("calendar days, across months and years", () => {
  assert.equal(addDays("2026-12-10", -1), "2026-12-09");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
