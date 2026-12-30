// Finance checks the waiting payments against a statement and confirms those found on it together.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, makeStaff, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { ama, ben } = PEOPLE;
const fiona = { name: "Fiona Finance", email: "fiona@example.test", password: "finance-password-1" };

async function report(who, amount, reference) {
  const page = await as(ctx, who);
  await page.goto(`${URL_BASE}/fees`);
  await page.fill("#amount", amount);
  await page.fill("#reference", reference);
  await submit(page, 'button:has-text("Send to Finance")');
  await page.locator('.notice.ok:has-text("Thank you")').waitFor();
  await page.context().close();
}

test("payments on the statement are ticked, doubtful ones are not, and the statement is never sent", async () => {
  await setUpClass(ctx, { pay: false });
  await makeStaff(ctx, fiona, "FINANCE");
  await report(ama, "87.50", "mp 2701.1123.A5");
  await report(ben, "100", "MP2701.4456.B7");
  await report(ben, "20", "MP2701.9999.C1");

  const page = await as(ctx, fiona);
  const sent = [];
  page.on("request", (r) => { if (r.method() === "POST") sent.push(r.postData() ?? ""); });
  await page.goto(`${URL_BASE}/finance/payments`);
  await page.click('summary:has-text("Check them against a statement")');
  await page.fill("#statement", "04/01/2027 MP2701.1123.A5 Received from AMA K USD 87.50 bal 1,240.00\n04/01/2027 MP2701.4456.B7 Received from BEN D USD 10.00 bal 1,250.00\n04/01/2027 MP2701.0000.ZZ SECRET-OTHER 5.00");
  await page.locator('[role=status]:has-text("2 of 3 waiting payments are on this statement")').waitFor();
  const row = (name) => page.locator(`.pick-list label:has-text("${name}")`);
  assert.ok(await row(ama.name).locator("input").isChecked());
  assert.ok(!(await row(ben.name).locator("input").isChecked()));
  assert.match(await row(ben.name).innerText(), /not this amount/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing runs off the side");
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/statement.png`, fullPage: true });
  await submit(page, 'button:has-text("Confirm 1 payment")');
  await page.locator('.notice.ok:has-text("1 payment was confirmed")').waitFor();
  const rows = await testDb('SELECT reference, status, "receiptNumber" FROM payment ORDER BY reference');
  assert.deepEqual(rows.map((r) => [r.status, Boolean(r.receiptNumber)]), [["CONFIRMED", true], ["SUBMITTED", false], ["SUBMITTED", false]]);
  assert.ok(sent.length > 0 && sent.every((b) => !b.includes("SECRET-OTHER")), "the statement stays in the browser");

  // From a file; a PDF is refused with what to do instead.
  await page.goto(`${URL_BASE}/finance/payments`);
  await page.click('summary:has-text("Check them against a statement")');
  await page.setInputFiles("#statement-file", { name: "s.csv", mimeType: "text/csv", buffer: Buffer.from("%PDF-1.7 x") });
  await page.locator('[role=alert]:has-text("cannot be read here")').waitFor();
  await page.setInputFiles("#statement-file", { name: "s.csv", mimeType: "text/csv", buffer: Buffer.from("date,ref,amount\n2027-01-04,MP2701.4456.B7,100.00\n2027-01-05,MP2701.9999.C1,20.00\n") });
  await submit(page, 'button:has-text("Confirm 2 payments")');
  await page.locator('.notice.ok:has-text("2 payments were confirmed")').waitFor();

  const student = await as(ctx, ama);
  await student.goto(`${URL_BASE}/notifications`);
  assert.match(await student.locator("main").innerText(), /Payment confirmed: US\$87\.50/);
  await student.context().close(); await page.context().close();
});

test("after a decision the list stays on the search, and leadership cannot confirm", async () => {
  await report(ama, "10", "MP2701.7777.D1");
  const page = await as(ctx, fiona);
  await page.goto(`${URL_BASE}/finance/payments?q=ama`);
  await submit(page, 'button:has-text("Confirm payment")');
  await page.waitForURL(/\?q=ama&/);
  await page.context().close();
  const lead = await as(ctx, PEOPLE.dean);
  await lead.goto(`${URL_BASE}/finance/payments`);
  assert.equal(await lead.locator("#statement").count(), 0);
  await lead.context().close();
});
