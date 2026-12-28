// The calendar lists a person's own live classes and work due; a new class shows its lecturer what is still missing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
let classId;

test("a new class shows its lecturer what is still missing, until it is all there", async () => {
  classId = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  await leo.locator('#setup-h:has-text("0 of 4 done")').waitFor();
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', 'Text.', 'PUBLISHED', 1, now(), now())`);
  await testDb(`INSERT INTO class_session (id, "classId", title, kind, "startsAt") VALUES ('s1', $1, 'Live class: week 1', 'ONLINE', now() at time zone 'utc' + interval '2 days')`, [classId]);
  await leo.reload();
  await leo.locator('#setup-h:has-text("2 of 4 done")').waitFor();
  await shot(leo, "class-setup");
  await leo.click('.setup-steps a:has-text("Say welcome")');
  await leo.fill("#chat-input", "Welcome, everyone!");
  await leo.press("#chat-input", "Enter");
  await leo.locator("text=Welcome, everyone!").first().waitFor();
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", "dueAt", status) VALUES ('w1', $1, 'Cash book exercise', 'ASSIGNMENT', 'WRITTEN', 'Write.', 20, now() at time zone 'utc' + interval '3 days', 'OPEN'), ('w2', $1, 'Not open yet', 'ASSIGNMENT', 'WRITTEN', 'Write.', 20, now() at time zone 'utc' + interval '3 days', 'DRAFT')`, [classId]);
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  await leo.locator("#roster-h").waitFor();
  assert.equal(await leo.locator("#setup-h").count(), 0);
  await leo.context().close();
});

test("the calendar shows a student's classes and work due, and a lecturer's own", async () => {
  await testDb(`INSERT INTO submission (id, "assessmentId", "enrolmentId", text, "submittedAt") SELECT 'sub-b', 'w1', e.id, 'Done.', now() FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1`, [PEOPLE.ben.email]);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/calendar`);
  const text = await ama.locator("main").innerText();
  assert.match(text, /in 2 days[\s\S]*Live class: week 1[\s\S]*in 3 days[\s\S]*Cash book exercise[\s\S]*Hand in/);
  assert.doesNotMatch(text, /Not open yet/);
  await shot(ama, "calendar");
  await ama.click('a:has-text("Cash book exercise")');
  await ama.waitForURL("**/assess/w1");
  assert.deepEqual(ama.problems, []);
  await ama.context().close();

  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/calendar`);
  await ben.locator('.pill:has-text("Handed in")').waitFor();
  // A class whose fees block access keeps its dates hidden.
  await testDb(`UPDATE payment SET "paidOn" = current_date - 63 WHERE "enrolmentId" IN (SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1)`, [PEOPLE.ben.email]);
  await ben.reload();
  await ben.locator("text=Nothing is planned yet").waitFor();
  await ben.context().close();

  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/calendar`);
  assert.match(await leo.locator("main").innerText(), /Live class: week 1[\s\S]*Students hand in/);
  const other = await as(ctx, PEOPLE.registrar, DESK);
  await other.goto(`${URL_BASE}/calendar`);
  await other.locator("text=Nothing is planned yet").waitFor();
  await leo.context().close(); await other.context().close();
});
