// Practice questions in lessons: the lecturer adds them, students answer and learn at once, and the
// lecturer sees what the class found hard. No grade changes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
let classId, practice, lesson;

test("a lecturer adds practice questions to a lesson", async () => {
  classId = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "checkedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', 'A cash book lists every payment.', 'PUBLISHED', 1, now(), now(), now())`);
  practice = `${URL_BASE}/teach/${classId}/content/l1/practice`;
  lesson = `${URL_BASE}/learn/${classId}/l1`;
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/content`);
  await leo.click('a:has-text("Practice (0)")');
  await leo.waitForURL(/\/practice$/);
  await leo.fill("#q-text", "What does a cash book list?");
  await leo.fill("#q-options", "Every student\nEvery payment\nEvery holiday");
  await submit(leo, 'button:has-text("Add question")');
  await leo.locator('.notice.error:has-text("Say which answer is correct")').waitFor();
  await leo.fill("#q-text", "What does a cash book list?");
  await leo.fill("#q-options", "Every student\nEvery payment\nEvery holiday");
  await leo.fill("#q-correct", "2");
  await leo.fill("#q-reason", "It is the daily record of money.");
  await submit(leo, 'button:has-text("Add question")');
  await leo.locator('.notice.ok:has-text("Students can see it now")').waitFor();
  await leo.selectOption("#q-type", "SHORT");
  await leo.fill("#q-text", "What paper proves a sale?");
  await leo.fill("#q-accepted", "receipt\na receipt");
  await submit(leo, 'button:has-text("Add question")');
  await leo.locator('h2:has-text("Questions (2)")').waitFor();
  assert.equal((await testDb("SELECT \"checkedAt\" FROM lesson WHERE id = 'l1'"))[0].checkedAt, null, "a changed lesson is checked again");
  await leo.context().close();
});

test("a student answers, sees why, and tries again; the answer is not in the page before that", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  const sent = await (await ama.goto(lesson)).text();
  assert.match(sent, /What does a cash book list/);
  assert.doesNotMatch(sent, /daily record of money|receipt|correctIndex/i);
  const [one, two] = [ama.locator(".practice form").nth(0), ama.locator(".practice form").nth(1)];
  await one.locator('button:has-text("Check my answer")').click();
  await one.locator('.notice.error:has-text("Choose an answer first")').waitFor();
  await one.locator('label:has-text("Every student")').click();
  await one.locator('button:has-text("Check my answer")').click();
  await one.locator('.notice:has-text("Not quite. The answer is: Every payment.")').waitFor();
  assert.match(await one.innerText(), /daily record of money/);
  await shot(ama, "practice-phone");
  await one.locator('button:has-text("Try again")').click();
  await one.locator('button:has-text("Check my answer")').waitFor();
  assert.equal(await one.locator(".notice").count(), 0, "trying again does not hand anything in");
  await one.locator('label:has-text("Every payment")').click();
  await one.locator('button:has-text("Check my answer")').click();
  await one.locator('.notice.ok:has-text("Correct.")').waitFor();
  await two.locator("input").fill("A Receipt.");
  await two.locator('button:has-text("Check my answer")').click();
  await ama.locator('.notice.ok:has-text("every question correctly")').waitFor();
  assert.deepEqual(await testDb('SELECT a."firstRight", a."right", a.tries FROM practice_answer a JOIN practice_question q ON q.id = a."questionId" ORDER BY q.sort'),
    [{ firstRight: false, right: true, tries: 2 }, { firstRight: true, right: true, tries: 1 }]);
  await ama.reload();
  assert.equal(await ama.locator('.practice .pill:has-text("Done before")').count(), 2);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM submission"))[0].n, 0, "nothing reaches the gradebook");
  // With no connection the student is told, and nothing is lost.
  await ama.waitForLoadState("networkidle");
  await ama.context().setOffline(true);
  await one.locator('label:has-text("Every payment")').click();
  await one.locator('button:has-text("Check my answer")').click();
  await one.locator('.notice.error:has-text("You need a connection")').waitFor();
  await ama.context().close();
});

test("quick revision mixes questions from finished lessons, the hard ones first", async () => {
  const revise = `${URL_BASE}/learn/${classId}/revise`;
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "updatedAt") VALUES
    ('l2', 'm1', 'Receipts', 'ONLINE', 'Text', 'PUBLISHED', 2, now()), ('l3', 'm1', 'Later lesson', 'ONLINE', 'Text', 'PUBLISHED', 3, now()), ('l4', 'm1', 'Hidden lesson', 'ONLINE', 'Text', 'DRAFT', 4, now())`);
  await testDb(`INSERT INTO practice_question (id, "lessonId", type, text, options, "correctIndex", accepted, reason) VALUES
    ('r2', 'l2', 'TRUE_FALSE', 'A receipt proves a sale.', '{True,False}', 0, '{}', 'secret reason'),
    ('r3', 'l3', 'TRUE_FALSE', 'Not reached yet.', '{True,False}', 0, '{}', ''),
    ('r4', 'l4', 'TRUE_FALSE', 'Not published.', '{True,False}', 0, '{}', '')`);
  const [{ id: enrolmentId }] = await testDb('SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE e."classId" = $1 AND u.email = $2', [classId, PEOPLE.ama.email]);
  await testDb(`INSERT INTO lesson_progress ("enrolmentId", "lessonId") VALUES ($1, 'l2'), ($1, 'l4')`, [enrolmentId]);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/learn/${classId}`);
  await ama.click('a:has-text("Quick revision")');
  await ama.waitForURL(revise);
  const sent = await (await ama.goto(revise)).text();
  assert.doesNotMatch(sent, /secret reason|Not reached yet|Not published|correctIndex/);
  assert.equal(await ama.locator(".practice form").count(), 3);
  const first = ama.locator(".practice form").first();
  assert.match(await first.innerText(), /A receipt proves a sale/, "a question never tried comes before those answered right today");
  await first.locator('label:has-text("False")').click();
  await first.locator('button:has-text("Check my answer")').click();
  await first.locator('.notice:has-text("Read it again: Receipts")').waitFor();
  await shot(ama, "revise-phone");
  assert.deepEqual(ama.problems, []);
  // Put things back for the next tests.
  await testDb("DELETE FROM lesson WHERE id IN ('l2', 'l3', 'l4')");
  await ama.context().close();
});

test("the lecturer sees the first tries, and corrects or removes a question", async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(practice);
  await leo.locator("text=0 of 1 right on the first try (0%)").waitFor();
  await leo.locator("text=1 of 1 right on the first try (100%)").waitFor();
  await shot(leo, "practice-staff");
  // A better explanation keeps the results; a different answer starts them again.
  await leo.click('a[aria-label="Edit question 1"]');
  await leo.locator('h2:has-text("Edit the question")').waitFor();
  assert.equal(await leo.inputValue("#q-correct"), "2");
  await leo.fill("#q-reason", "Money in and money out.");
  await submit(leo, 'button:has-text("Save changes")');
  await leo.locator("text=0 of 1 right on the first try").waitFor();
  await leo.click('a[aria-label="Edit question 1"]');
  await leo.locator('h2:has-text("Edit the question")').waitFor();
  await leo.fill("#q-options", "Every student\nEvery payment in and out\nEvery holiday");
  await submit(leo, 'button:has-text("Save changes")');
  await leo.locator("text=Nobody in your class has answered yet").waitFor();
  await leo.goto(`${URL_BASE}/teach/${classId}/content`);
  await leo.locator("text=Practice: 100% right on the first try").waitFor();
  await leo.goto(practice);
  await submit(leo, 'button[aria-label="Remove question 2"]');
  await leo.locator('h2:has-text("Questions (1)")').waitFor();
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});

test("academic leadership reads the questions; students cannot open the lecturer's page or a draft's questions", async () => {
  const dean = await as(ctx, PEOPLE.dean, DESK);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await dean.goto(`${URL_BASE}/admin/content/${courseId}`);
  await dean.locator("text=Money in and money out.").waitFor();
  await dean.context().close();
  const ama = await as(ctx, PEOPLE.ama);
  assert.equal((await ama.goto(practice)).status(), 404);
  await ama.goto(lesson);
  await testDb("UPDATE lesson SET status = 'DRAFT' WHERE id = 'l1'");
  await ama.locator('.practice label:has-text("Every holiday")').click();
  await ama.locator('.practice button:has-text("Check my answer")').click();
  await ama.locator('.notice.error:has-text("This question has changed")').waitFor();
  await ama.context().close();
});
