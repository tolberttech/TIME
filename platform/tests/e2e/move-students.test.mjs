// Moving a student between the weekday and the Saturday class of a course: nothing is lost or charged twice.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { ama, ben, registrar, dean } = PEOPLE;
let weekday, saturday;
const placeOf = async (who) => (await testDb(`SELECT e."classId" FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1`, [who.email])).map((r) => r.classId);
const money = async () => (await testDb(`SELECT (SELECT count(*)::int FROM charge) AS charges, (SELECT count(*)::int FROM payment) AS payments`))[0];
async function move(page, from, names) {
  await page.goto(`${URL_BASE}/admin/classes/${from}`);
  await page.click('summary:has-text("Move students to other days")');
  for (const n of names) await page.check(`details .pick-list label:has-text("${n}") input`);
  await submit(page, 'button:has-text("Move ticked students")');
  await page.locator(".notice").first().waitFor();
}

test("a student moves with lessons and payments, and is told", async () => {
  weekday = await setUpClass(ctx);
  [{ id: saturday }] = await testDb(`SELECT o.id FROM course_class c JOIN course_class o ON o."courseId" = c."courseId" AND o."intakeId" = c."intakeId" AND o.id <> c.id WHERE c.id = $1`, [weekday]);
  const before = await money();
  const reg = await as(ctx, registrar, DESK);
  await move(reg, weekday, [ama.name]);
  assert.match(await reg.locator(".notice.ok").innerText(), /Ama Kollie was moved to Saturdays/);
  assert.deepEqual(await placeOf(ama), [saturday]);
  assert.deepEqual(await placeOf(ben), [weekday]);
  assert.deepEqual(await money(), before, "nothing charged again, payments kept");
  if (process.env.SHOT_DIR) { await reg.click('summary:has-text("Move students to other days")'); await reg.screenshot({ path: `${process.env.SHOT_DIR}/move.png`, fullPage: true }); }
  const page = await as(ctx, ama);
  await page.goto(`${URL_BASE}/notifications`);
  assert.match(await page.locator("main").innerText(), /your class days changed[\s\S]*saturdays class/i);
  await page.goto(`${URL_BASE}/learn/${saturday}`);
  assert.match(await page.locator("h1").innerText(), /QuickBooks/, "already paid, so the class is open");
  await page.context().close(); await reg.context().close();
});

test("a full class, handed-in work and other courses are refused", async () => {
  const reg = await as(ctx, registrar, DESK);
  await testDb("UPDATE course_class SET capacity = 1 WHERE id = $1", [saturday]);
  await move(reg, weekday, [ben.name]);
  assert.match(await reg.locator(".notice.error").innerText(), /That class is full/);
  await testDb("UPDATE course_class SET capacity = NULL WHERE id = $1", [saturday]);

  // Another course's class, sent by changing the form.
  const [{ id: foreign }] = await testDb(`SELECT id FROM course_class WHERE "courseId" <> (SELECT "courseId" FROM course_class WHERE id = $1) LIMIT 1`, [weekday]);
  await reg.goto(`${URL_BASE}/admin/classes/${weekday}`);
  await reg.click('summary:has-text("Move students to other days")');
  await reg.check(`details .pick-list label:has-text("${ben.name}") input`);
  await reg.evaluate((id) => { const o = document.querySelector("#move-to option"); o.value = id; }, foreign);
  await submit(reg, 'button:has-text("Move ticked students")');
  await reg.locator('.notice.error:has-text("same course and intake")').waitFor();

  const [{ id: enrolment }] = await testDb(`SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1`, [ben.email]);
  await testDb(`INSERT INTO result ("enrolmentId", continuous, assignments, midterm, final, total, passed) VALUES ($1, 20, 20, 20, 20, 80, true)`, [enrolment]);
  await move(reg, weekday, [ben.name]);
  assert.match(await reg.locator(".notice.error").innerText(), /already handed in work/);
  assert.deepEqual(await placeOf(ben), [weekday]);
  await reg.context().close();

  const lead = await as(ctx, dean, DESK);
  await lead.goto(`${URL_BASE}/admin/classes/${weekday}`);
  assert.equal(await lead.locator('summary:has-text("Move students")').count(), 0, "leadership only looks");
  await lead.context().close();
});
