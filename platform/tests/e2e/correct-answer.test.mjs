// A quiz with a mistake in it: a draft question is changed freely, and after the quiz has opened a wrong
// "right answer" is corrected and everyone is marked again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { ama, ben, lecturer } = PEOPLE;
let classId, quiz;
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
const scores = async () => Object.fromEntries((await testDb(`SELECT u.name, s.score FROM submission s JOIN enrolment e ON e.id = s."enrolmentId" JOIN "user" u ON u.id = e."userId" WHERE s."assessmentId" = 'z1'`)).map((r) => [r.name, r.score]));

test("a draft question can be changed, with its marks", async () => {
  classId = await setUpClass(ctx);
  quiz = `${URL_BASE}/teach/${classId}/assessments/z1`;
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status, "timeLimitMinutes") VALUES ('z1', $1, 'Cash quiz', 'CONTINUOUS', 'QUIZ', 'Answer all.', 4, 'DRAFT', 30)`, [classId]);
  await testDb(`INSERT INTO question (id, "assessmentId", type, text, options, "correctIndex", accepted, points, sort) VALUES
    ('q1', 'z1', 'CHOICE', 'Which is an expence?', '{A sale,Rent paid,A gift}', 0, '{}', 2, 0), ('q2', 'z1', 'SHORT', 'What paper proves a sale?', '{}', -1, '{receipt}', 1, 1), ('q3', 'z1', 'TRUE_FALSE', 'Cash is an asset.', '{True,False}', 0, '{}', 1, 2)`);
  const leo = await as(ctx, lecturer, DESK);
  await leo.goto(quiz);
  await leo.click('a[aria-label="Change question 1"]');
  await leo.waitForURL("**/questions/q1");
  assert.equal(await leo.inputValue("#q-options"), "A sale\nRent paid\nA gift");
  await leo.fill("#q-text", "Which is an expense?");
  await leo.fill("#q-points", "3");
  await submit(leo, 'button:has-text("Save the question")');
  await leo.locator('.notice.ok:has-text("Question changed")').waitFor();
  assert.match(await leo.locator("main").innerText(), /Which is an expense\?[\s\S]*3 marks/);
  assert.match(await leo.locator("main").innerText(), /out of 5/);
  await submit(leo, 'button:has-text("Open to students")');
  await leo.context().close();
});

async function take(who, answers) {
  const page = await as(ctx, who);
  await page.goto(`${URL_BASE}/learn/${classId}/assess/z1`);
  await submit(page, 'button:has-text("Start the quiz")');
  await page.check(`fieldset:has-text("Which is an expense?") input[value="${answers[0]}"]`);
  await page.fill('input[name="q-q2"], textarea[name="q-q2"]', answers[1]);
  await page.check('fieldset:has-text("Cash is an asset.") input[value="0"]');
  await submit(page, 'button:has-text("Hand in quiz")');
  await page.locator(".notice.ok").waitFor();
  return page;
}

test("a wrong answer key is corrected, and everyone is marked again and told", async () => {
  const students = [await take(ama, [1, "An invoice"]), await take(ben, [0, "receipt"])];
  assert.deepEqual(await scores(), { "Ama Kollie": 1, "Ben Dolo": 5 });
  const leo = await as(ctx, lecturer, DESK);
  await leo.goto(quiz);
  await leo.click('a[aria-label="Correct the answer to question 1"]');
  await leo.waitForURL("**/questions/q1");
  await leo.check('label:has-text("Rent paid") input');
  await shot(leo, "correct-answer");
  await submit(leo, 'button:has-text("Save and mark again")');
  await leo.locator('.notice.ok:has-text("1 student went up and 1 student went down. They have been told.")').waitFor();
  assert.deepEqual(await scores(), { "Ama Kollie": 4, "Ben Dolo": 2 });
  await students[0].goto(`${URL_BASE}/notifications`);
  await students[0].click('a[aria-label="Open: Your mark changed: Cash quiz"]');
  await students[0].locator("text=4 of 5").first().waitFor();

  // Another right way of writing a short answer.
  await leo.goto(`${quiz}/questions/q2`);
  await leo.fill("#accepted", "receipt\ninvoice\nan invoice");
  await submit(leo, 'button:has-text("Save and mark again")');
  await leo.locator('.notice.ok:has-text("1 student went up. They have been told.")').waitFor();
  assert.deepEqual(await scores(), { "Ama Kollie": 5, "Ben Dolo": 2 });
  for (const p of [...students, leo]) await p.context().close();
});

test("late work stays at zero, published results stay, and marks waiting for approval are locked", async () => {
  const leo = await as(ctx, lecturer, DESK);
  const enrolment = async (p) => (await testDb('SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1', [p.email]))[0].id;
  await testDb(`UPDATE submission SET score = 0, "startedAt" = "submittedAt" - interval '2 hours' WHERE "enrolmentId" = $1`, [await enrolment(ben)]);
  await testDb(`INSERT INTO result ("enrolmentId", continuous, assignments, midterm, final, total, passed, status) VALUES ($1, 20, 10, 16, 26, 72, true, 'IN_REVIEW')`, [await enrolment(ama)]);
  const correct = async (n) => { await leo.goto(`${quiz}/questions/q3`); await leo.check(`input[name="correct"][value="${n}"]`); await submit(leo, 'button:has-text("Save and mark again")'); };
  await correct(2);
  await leo.locator('.notice.error:has-text("waiting for approval")').waitFor();
  await testDb("UPDATE result SET status = 'PUBLISHED'");
  await correct(2);
  await leo.locator('.notice.ok:has-text("No mark changed. The marks of 1 student with a published result stay as they are.")').waitFor();
  assert.deepEqual(await scores(), { "Ama Kollie": 5, "Ben Dolo": 0 });
  await leo.context().close();
  // Students cannot reach the answers.
  const page = await as(ctx, ama);
  assert.equal((await page.goto(`${quiz}/questions/q1`)).status(), 404);
  await page.context().close();
});
