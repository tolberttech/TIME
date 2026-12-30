// One student in one class: lessons, work, marks and attendance on a page for the staff who teach them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, makeStaff, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const fay = { name: "Fay Facilitator", email: "fay@example.test", password: "facilitator-password-1" };
const other = { name: "Olu Other", email: "olu@example.test", password: "another-lecturer-1" };
let classId, amas, bens;

test("a lecturer opens a student from the class list and sees where to help", async () => {
  classId = await setUpClass(ctx);
  const enrolment = async (p) => (await testDb('SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1', [p.email]))[0].id;
  amas = await enrolment(PEOPLE.ama); bens = await enrolment(PEOPLE.ben);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES
    ('l1', 'm1', 'The cash book', 'ONLINE', 'x', 'PUBLISHED', 1, now() - interval '20 days', now()), ('l2', 'm1', 'Receipts', 'ONLINE', 'x', 'PUBLISHED', 2, now() - interval '20 days', now()),
    ('l3', 'm1', 'Totals', 'ONLINE', 'x', 'PUBLISHED', 3, now() - interval '20 days', now()), ('l4', 'm1', 'A draft lesson', 'ONLINE', 'x', 'DRAFT', 4, NULL, now())`);
  await testDb(`INSERT INTO lesson_progress ("enrolmentId", "lessonId") VALUES ($1, 'l1')`, [amas]);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", "dueAt", status) VALUES
    ('w1', $1, 'Cash book page', 'ASSIGNMENT', 'WRITTEN', 'x', 20, now() - interval '2 days', 'OPEN'), ('w2', $1, 'Receipt exercise', 'ASSIGNMENT', 'WRITTEN', 'x', 10, now() + interval '2 days', 'OPEN'),
    ('w3', $1, 'Midterm', 'MIDTERM', 'OFFLINE', 'x', 50, NULL, 'OPEN'), ('w4', $1, 'Hidden draft', 'FINAL', 'OFFLINE', 'x', 50, NULL, 'DRAFT')`, [classId]);
  await testDb(`INSERT INTO submission (id, "assessmentId", "enrolmentId", text, "submittedAt", score) VALUES ('s2', 'w2', $1, 'Done.', now(), NULL), ('s3', 'w3', $1, NULL, now(), 41), ('s4', 'w3', $2, NULL, now(), 12)`, [amas, bens]);
  await testDb(`INSERT INTO class_session (id, "classId", title, kind, "startsAt") VALUES ('c1', $1, 'First class', 'ONLINE', now() - interval '9 days'), ('c2', $1, 'Second class', 'ONLINE', now() - interval '2 days')`, [classId]);
  await testDb(`INSERT INTO attendance ("sessionId", "enrolmentId", status) VALUES ('c1', $1, 'PRESENT'), ('c2', $1, 'ABSENT')`, [amas]);

  const leo = await as(ctx, PEOPLE.lecturer);
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  await leo.click(`#roster-h >> xpath=ancestor::section >> a:text-is("${PEOPLE.ama.name}")`);
  await leo.waitForURL(`**/teach/${classId}/students/${amas}`);
  const main = await leo.locator("main").innerText();
  for (const said of ["Attendance 50%", "Behind on lessons: 1 of 3", "Missed 1 piece of work", "Not handed in", "To mark", "41 of 50", "so far: 41%"]) assert.ok(main.includes(said), said);
  assert.doesNotMatch(main, /draft|12 of 50/i);
  await leo.click('summary:has-text("Week 1")');
  await leo.locator('li:has-text("Receipts") .pill:has-text("Not yet")').waitFor();
  if (process.env.SHOT_DIR) await leo.screenshot({ path: `${process.env.SHOT_DIR}/student-page.png`, fullPage: true });
  // Straight to marking the work that waits, and back.
  await leo.click('a:text-is("Receipt exercise")');
  await leo.waitForURL(`**/assessments/w2/mark/${amas}`);
  await leo.click('a:text-is("Their progress")');
  await leo.click('a:has-text("Next: ")');
  await leo.locator(`h1:text-is("${PEOPLE.ben.name}")`).waitFor();
  await leo.click(`a:has-text("Message ${PEOPLE.ben.name.split(" ")[0]}")`);
  await leo.locator(`.chips li:has-text("${PEOPLE.ben.name}")`).waitFor();
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});

test("a facilitator sees it without marks; nobody else sees it at all", async () => {
  await makeStaff(ctx, fay, "FACILITATOR");
  await makeStaff(ctx, other, "LECTURER");
  await testDb(`INSERT INTO class_staff ("classId", "userId", role) SELECT $1, id, 'FACILITATOR' FROM "user" WHERE email = $2`, [classId, fay.email]);
  const page = `${URL_BASE}/teach/${classId}/students/${amas}`;
  const helper = await as(ctx, fay, DESK);
  await helper.goto(page);
  await helper.locator('h2:has-text("Attendance: 50%")').waitFor();
  assert.equal(await helper.locator("#work-h").count(), 0);
  assert.doesNotMatch(await helper.content(), /41 of 50|Midterm/);
  await helper.context().close();
  for (const who of [other, PEOPLE.ama, PEOPLE.ben]) {
    const p = await as(ctx, who, DESK);
    assert.equal((await p.goto(page)).status(), 404, who.name);
    await p.context().close();
  }
  // A student of another class does not open through this one.
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  assert.equal((await leo.goto(`${URL_BASE}/teach/${classId}/students/not-here`)).status(), 404);
  await testDb(`UPDATE enrolment SET status = 'WITHDRAWN' WHERE id = $1`, [amas]);
  assert.equal((await leo.goto(page)).status(), 404, "only students who are in the class");
  await leo.context().close();
});

test("the student sees their marks so far, until the result is published", async () => {
  await testDb(`UPDATE enrolment SET status = 'ACTIVE' WHERE id = $1`, [amas]);
  const page = await as(ctx, PEOPLE.ama);
  await page.goto(`${URL_BASE}/learn/${classId}`);
  const card = page.locator('section[aria-labelledby="sofar-h"]');
  const text = await card.innerText();
  // The missed work counts as zero, the midterm is 82%, and the work still to be marked is left out.
  for (const said of ["Your marks so far: 41%", "The pass mark is 70", "82%", "0%", "1 piece of work was not handed in", "not your final result"]) assert.ok(text.includes(said), said);
  if (process.env.SHOT_DIR) await card.screenshot({ path: `${process.env.SHOT_DIR}/so-far.png` });
  await testDb("UPDATE assessment SET \"dueAt\" = now() + interval '1 day' WHERE id = 'w1'");
  await page.reload();
  assert.match(await card.innerText(), /Your marks so far: 82%[\s\S]*Above the pass mark/);
  assert.doesNotMatch(await card.innerText(), /not handed in/);
  await card.waitFor();
  await testDb(`INSERT INTO result ("enrolmentId", continuous, assignments, midterm, final, total, passed, status) VALUES ($1, 20, 10, 16, 26, 72, true, 'PUBLISHED')`, [amas]);
  await page.reload();
  assert.equal(await card.count(), 0);
  await page.locator('h2:has-text("Your result: 72 of 100")').waitFor();
  await page.context().close();
});
