// "I don't understand something": a student asks about a lesson, staff answer, and a shared answer never
// says who asked. The office's home page shows the work that is waiting.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
let classId, lesson;

test("a student asks what a lesson means; only the lecturer is told who", async () => {
  classId = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', 'A cash book lists every payment.', 'PUBLISHED', 1, now(), now())`);
  lesson = `${URL_BASE}/learn/${classId}/l1`;
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(lesson);
  await ama.click('summary:has-text("I don\'t understand something")');
  await ama.fill("#ask-text", "What is a credit?");
  await shot(ama, "ask-lesson");
  await submit(ama, 'button:has-text("Ask my lecturer")');
  await ama.locator('.notice.ok:has-text("with your lecturer")').waitFor();
  await ama.locator('.pill:has-text("Waiting for your lecturer")').waitFor();
  await ama.context().close();
  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(lesson);
  assert.equal(await ben.locator("text=What is a credit?").count(), 0);
  assert.equal((await ben.goto(`${URL_BASE}/teach/${classId}/questions`)).status(), 404);
  await ben.context().close();
});

test("the lecturer answers from the home page and shares it without the name", async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.locator('section:has(#teaching-h) :text("1 question about lessons")').waitFor();
  await leo.click('section:has(#teaching-h) a:has-text("Answer")');
  await leo.waitForURL(/\/questions$/);
  await leo.locator("text=Ama Kollie").waitFor();
  await leo.fill('textarea[name="answer"]', "Money that goes out of the business.");
  await leo.check('input[name="shared"]');
  await shot(leo, "questions-staff");
  await submit(leo, 'button:has-text("Send the answer")');
  await leo.locator('h2:has-text("Waiting for an answer (0)")').waitFor();
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(lesson);
  const text = await ben.locator("#asked").innerText();
  assert.match(text, /A classmate asked\s+What is a credit\?\s+Money that goes out/);
  assert.ok(!(await ben.content()).includes("Kollie"), "the name is nowhere in the page");
  await ben.context().close();
  const [n] = await testDb(`SELECT n.href FROM notification n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND n.title = 'Your question was answered'`, [PEOPLE.ama.email]);
  assert.equal(n.href, `/learn/${classId}/l1#asked`);
});

test("office staff see what is waiting for them, and only that", async () => {
  await testDb(`INSERT INTO payment (id, "enrolmentId", "amountCents", method, reference, "paidOn", status) SELECT 'p1', id, 500, 'BANK_TRANSFER', 'REF1', current_date, 'SUBMITTED' FROM enrolment LIMIT 1`).catch(async () => testDb(`INSERT INTO payment (id, "enrolmentId", "amountCents", method, reference, "paidOn", status) SELECT 'p1', id, 500, (enum_range(NULL::"PaymentMethod"))[1], 'REF1', current_date, 'SUBMITTED' FROM enrolment LIMIT 1`));
  await testDb(`DELETE FROM class_staff`);
  const admin = await as(ctx, ADMIN, DESK);
  await admin.goto(`${URL_BASE}/dashboard`);
  const todo = await admin.locator("section:has(#todo-h)").innerText();
  assert.match(todo, /1\s+payment to check/);
  assert.match(todo, /1\s+class with students but no lecturer/);
  assert.match(todo, /1\s+new lesson to check/);
  await admin.goto(`${URL_BASE}/admin`);
  assert.equal(await admin.locator(".directory a").count(), 15);
  await shot(admin, "admin-overview");
  await admin.context().close();
  const reg = await as(ctx, PEOPLE.registrar, DESK);
  await reg.goto(`${URL_BASE}/dashboard`);
  assert.doesNotMatch(await reg.locator("section:has(#todo-h)").innerText(), /payment|lesson to check|System/);
  await reg.goto(`${URL_BASE}/admin`);
  assert.doesNotMatch(await reg.locator(".directory").innerText(), /Finance|Activity|System health|New lessons/);
  await reg.click('a:has-text("class with students but no lecturer")');
  await reg.waitForURL(/\/admin\/classes/);
  await reg.context().close();
  const ama = await as(ctx, PEOPLE.ama);
  assert.equal(await ama.locator("#todo-h").count(), 0);
  await ama.context().close();
});
