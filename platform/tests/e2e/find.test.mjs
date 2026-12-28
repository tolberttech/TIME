// "Find" takes office staff to a person, a class or a page, and only to what they may open.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, makeStaff, PEOPLE, setUpClass, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };

test("an administrator finds a person, a class and a page from the home page", async () => {
  const classId = await setUpClass(ctx);
  const admin = await as(ctx, ADMIN, DESK);
  const find = async (q) => { await admin.fill("#find-q", q); await admin.press("#find-q", "Enter"); await admin.waitForURL((u) => u.searchParams.get("q") === q); return admin.locator("main").innerText(); };
  await admin.goto(`${URL_BASE}/dashboard`);
  assert.match(await find("kollie"), /People[\s\S]*Ama Kollie[\s\S]*Student · TIME-[\s\S]*QuickBooks/);
  await shot(admin, "find");
  await admin.click('a:has-text("Ama Kollie")');
  await admin.waitForURL(/\/admin\/users\/\w+/);
  await admin.goto(`${URL_BASE}/admin`);
  const byLecturer = await find("leo quickbooks");
  assert.match(byLecturer, /Classes[\s\S]*QuickBooks/);
  assert.equal(await admin.locator('section[aria-label="Classes"] a').first().getAttribute("href"), `/admin/classes/${classId}`);
  assert.match(await find("certificate"), /Pages[\s\S]*Certificates/);
  assert.match(await find("zzzz"), /Nothing was found/);
  assert.deepEqual(admin.problems, []);
  await admin.context().close();
});

test("finance finds students only, students and lecturers cannot use it", async () => {
  const finance = { name: "Fiona Finance", email: "fiona@example.test", password: "finance-password-1" };
  await makeStaff(ctx, finance, "FINANCE");
  const fiona = await as(ctx, finance, DESK);
  await fiona.goto(`${URL_BASE}/admin/find?q=l`);
  const people = await fiona.locator('section[aria-label="People"]').innerText();
  assert.match(people, /Ama Kollie/);
  assert.doesNotMatch(people, /Leo Lecturer|@/);
  assert.equal(await fiona.locator('section[aria-label="Classes"]').count(), 0);
  await fiona.goto(`${URL_BASE}/admin/find?q=${encodeURIComponent(PEOPLE.ama.email)}`);
  await fiona.locator("text=Nothing was found").waitFor();
  await fiona.context().close();
  for (const who of [PEOPLE.ama, PEOPLE.lecturer]) {
    const page = await as(ctx, who);
    await page.goto(`${URL_BASE}/admin/find?q=ama`);
    assert.equal(new URL(page.url()).pathname, "/dashboard");
    await page.context().close();
  }
});
