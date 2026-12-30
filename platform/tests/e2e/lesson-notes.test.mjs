// My notes: a student's own words under a lesson. They save by themselves and nobody else sees them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
const saved = (page) => page.locator('.ask-lesson [role="status"]:text-is("Saved")').waitFor();
let classId, lesson;

test("notes save by themselves and are there again, also on the page of all notes", async () => {
  classId = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', 'A cash book lists every payment.', 'PUBLISHED', 1, now(), now())`);
  lesson = `${URL_BASE}/learn/${classId}/l1`;
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/learn/${classId}/notes`);
  await ama.locator("text=You have no notes yet").waitFor();
  await ama.goto(lesson);
  await ama.click('summary:has-text("My notes")');
  await ama.fill("#my-notes", "Write each payment\non the day.");
  await saved(ama);
  await ama.fill("#my-notes", "Write each payment\non the same day.");
  await saved(ama);
  await ama.reload();
  assert.equal(await ama.inputValue("#my-notes"), "Write each payment\non the same day.");
  await shot(ama, "lesson-notes");
  await ama.click('a:has-text("All my notes")');
  await ama.waitForURL("**/notes");
  assert.match(await ama.locator("section.card").innerText(), /The cash book\s+Write each payment\s+on the same day\./);
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
});

test("a page left open elsewhere does not write over newer notes", async () => {
  const phone = await as(ctx, PEOPLE.ama), other = await as(ctx, PEOPLE.ama);
  await phone.goto(lesson); await other.goto(lesson);
  await phone.fill("#my-notes", "Newer"); await saved(phone);
  await other.fill("#my-notes", "Older");
  await other.locator('.ask-lesson .notice.error:has-text("changed on another page")').waitFor();
  assert.deepEqual((await testDb("SELECT text FROM lesson_note")).map((n) => n.text), ["Newer"]);
  await phone.context().close(); await other.context().close();
});

test("with no connection the notes wait, and are saved when it returns", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(lesson);
  await ama.context().setOffline(true);
  await ama.fill("#my-notes", "Written on the bus");
  await ama.locator('.ask-lesson .notice.error:has-text("no connection")').waitFor();
  await ama.context().setOffline(false);
  await saved(ama);
  assert.deepEqual((await testDb("SELECT text FROM lesson_note")).map((n) => n.text), ["Written on the bus"]);
  await ama.context().close();
});

test("a classmate and the lecturer do not see them", async () => {
  const ben = await as(ctx, PEOPLE.ben);
  for (const url of [lesson, `${URL_BASE}/learn/${classId}/notes`]) { await ben.goto(url); assert.ok(!(await ben.content()).includes("on the bus")); }
  await ben.context().close();
  const leo = await as(ctx, PEOPLE.lecturer);
  assert.equal((await leo.goto(`${URL_BASE}/learn/${classId}/notes`)).status(), 404);
  await leo.context().close();
});

test("find in this class: lessons, own notes, announcements and the discussion, and nothing that is not theirs", async () => {
  const [{ id: enrolment }] = await testDb(`SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.name = 'Ben Dolo'`);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "updatedAt") VALUES ('l2', 'm1', 'Secret draft', 'ONLINE', 'Payment draft.', 'DRAFT', 2, now())`);
  await testDb(`INSERT INTO lesson_note ("enrolmentId", "lessonId", text, "updatedAt") VALUES ($1, 'l1', 'Private payment words of Ben', now())`, [enrolment]);
  await testDb(`INSERT INTO announcement (id, "classId", title, body) VALUES ('n1', $1, 'Bring a payment slip', 'On Friday.')`, [classId]);
  await testDb(`INSERT INTO post (id, "classId", body) VALUES ('p1', $1, 'Is a refund a payment?')`, [classId]);
  await testDb(`INSERT INTO post (id, "classId", body, "hiddenAt") VALUES ('p2', $1, 'Rude payment words', now())`, [classId]);
  await testDb(`UPDATE lesson_note SET text = 'My payment note' WHERE "enrolmentId" <> $1`, [enrolment]);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/learn/${classId}`);
  await ama.fill("#class-q", "PAYMENT");
  await ama.click('.find-box button:has-text("Find")');
  await ama.waitForURL(/\/find\?q=PAYMENT/);
  const text = await ama.locator("main").innerText();
  for (const t of ["The cash book", "My payment note", "Bring a payment slip", "Is a refund a payment?"]) assert.ok(text.includes(t), t);
  for (const t of ["Secret draft", "words of Ben", "Rude"]) assert.ok(!text.includes(t), t);
  assert.ok(await ama.locator('mark:text-is("payment")').count() >= 3);
  await shot(ama, "class-find");
  await ama.click('a:has-text("Open the question")');
  await ama.waitForURL(/thread=p1/);
  assert.equal(await ama.locator("article").count(), 1);
  await ama.goto(`${URL_BASE}/learn/${classId}/find?q=giraffe`);
  await ama.locator('text=Nothing in this class has all of those words').waitFor();
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
  const leo = await as(ctx, PEOPLE.lecturer);
  assert.equal((await leo.goto(`${URL_BASE}/learn/${classId}/find?q=payment`)).status(), 404);
  await leo.context().close();
});

test("opening a notification marks it read, older ones have their own page, and nobody opens another person's", async () => {
  const [{ id }] = await testDb(`SELECT id FROM "user" WHERE name = 'Ama Kollie'`);
  await testDb('DELETE FROM notification WHERE "userId" = $1', [id]);
  await testDb(`INSERT INTO notification (id, "userId", title, body, href, "createdAt") SELECT 't' || n, $1, 'News ' || n, 'Text', '/calendar', now() - n * interval '1 minute' FROM generate_series(1, 70) n`, [id]);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/notifications`);
  await ama.locator('button:has-text("Mark all 70 as read")').waitFor();
  await ama.click('a[aria-label="Open: News 1"]');
  await ama.waitForURL("**/calendar");
  await ama.goto(`${URL_BASE}/notifications`);
  await ama.locator('button:has-text("Mark all 69 as read")').waitFor();
  await ama.click('.pager a:has-text("Older")');
  await ama.waitForURL(/page=2/);
  assert.equal(await ama.locator("article").count(), 10);
  await ama.context().close();
  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/notifications/t2/open`);
  assert.equal(new URL(ben.url()).pathname, "/notifications");
  assert.equal((await testDb(`SELECT "readAt" FROM notification WHERE id = 't2'`))[0].readAt, null);
  await testDb(`UPDATE notification SET href = '//evil.example' WHERE id = 't3'`);
  await ben.context().close();
  const again = await as(ctx, PEOPLE.ama);
  await again.goto(`${URL_BASE}/notifications/t3/open`);
  assert.equal(new URL(again.url()).href, `${URL_BASE}/notifications`);
  await again.context().close();
});
