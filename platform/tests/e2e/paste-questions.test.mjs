// Pasting a list of questions into a quiz and into a lesson's practice questions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { lecturer, ama } = PEOPLE;
let classId;
const LIST = `1. Which book records cash? (3 marks)
A) The ledger
B) The cash book
C) The diary
Answer: B

2. Cash is an asset.
Answer: True

3. Name the record of all accounts.
Answer: ledger; the ledger`;

test("a lecturer pastes a quiz, sees what is missing, and a student takes it", async () => {
  classId = await setUpClass(ctx);
  const page = await as(ctx, lecturer);
  await page.goto(`${URL_BASE}/teach/${classId}/assessments`);
  await page.fill("#a-title", "Week 1 quiz");
  await page.selectOption("#a-kind", "QUIZ");
  await page.fill("#a-instructions", "Answer every question.");
  await submit(page, 'button:has-text("Create assessment")');
  await page.waitForURL(/\/assessments\/[^/?]+/);
  await page.click('summary:has-text("Paste many questions at once")');
  await page.fill("#q-list", LIST.replace("Answer: B\n", ""));
  await page.locator('[role=status]:has-text("1 question of 3 needs a change")').waitFor();
  assert.match(await page.locator('ol[aria-label="What was understood"]').innerText(), /Say which answer is right/);
  assert.ok(await page.locator('button:has-text("Add the questions")').isDisabled());
  assert.ok((await page.inputValue("#q-list")).includes("The diary"), "what was pasted stays");
  await page.fill("#q-list", LIST);
  await page.fill("#q-each", "2");
  await page.locator('button:has-text("Add 3 questions")').waitFor();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/paste.png`, fullPage: true });
  await submit(page, 'button:has-text("Add 3 questions")');
  await page.locator('.notice.ok:has-text("3 questions added")').waitFor();
  assert.deepEqual(await testDb('SELECT type, "correctIndex", points, sort FROM question ORDER BY sort'), [
    { type: "CHOICE", correctIndex: 1, points: 3, sort: 0 }, { type: "TRUE_FALSE", correctIndex: 0, points: 2, sort: 1 }, { type: "SHORT", correctIndex: -1, points: 2, sort: 2 },
  ]);
  assert.equal((await testDb('SELECT "maxScore" FROM assessment'))[0].maxScore, 7);
  const aid = new URL(page.url()).pathname.split("/").pop();
  await submit(page, 'button:has-text("Open to students")');
  await page.locator('button:has-text("Close")').first().waitFor();
  assert.equal(await page.locator('summary:has-text("Paste many")').count(), 0, "not once it is open");

  const student = await as(ctx, ama);
  await student.goto(`${URL_BASE}/learn/${classId}/assess/${aid}`);
  const main = await student.locator("main").innerText();
  assert.doesNotMatch(main, /the ledger; /i);
  await student.context().close(); await page.context().close();
});

test("practice questions are pasted with their explanations, up to the most a lesson can have", async () => {
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 0)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', 'Text', 'PUBLISHED', 0, now())`);
  const page = await as(ctx, lecturer, DESK);
  await page.goto(`${URL_BASE}/teach/${classId}/content/l1/practice`);
  await page.click('summary:has-text("Paste many questions at once")');
  await page.fill("#q-list", Array.from({ length: 11 }, (_, i) => `${i + 1}. Statement ${i + 1}\nAnswer: True`).join("\n"));
  await page.locator('[role=status]:has-text("up to 10 questions here. This list has 11")').waitFor();
  await page.fill("#q-list", `${LIST}\nWhy: It holds every account.`);
  await submit(page, 'button:has-text("Add 3 questions")');
  await page.locator('.notice.ok:has-text("Students can see them now")').waitFor();
  const rows = await testDb("SELECT text, reason FROM practice_question ORDER BY sort");
  assert.deepEqual(rows.map((r) => r.reason), ["", "", "It holds every account."]);
  assert.equal(rows[0].text, "Which book records cash?");
  await page.context().close();
});
