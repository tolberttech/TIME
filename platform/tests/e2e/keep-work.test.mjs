// What a student writes is kept on the phone until it is handed in; a timed quiz shows and keeps its time.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const ESSAY = "On Monday the shop sold rice, and I wrote it in the cash book.";
let classId, ama;
const at = (id) => `${URL_BASE}/learn/${classId}/assess/${id}`;

test("written work survives a closed page, a refused hand-in and a lost connection", async () => {
  classId = await setUpClass(ctx);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status, "timeLimitMinutes") VALUES ('w1', $1, 'Cash book', 'ASSIGNMENT', 'WRITTEN', 'Write.', 20, 'OPEN', NULL), ('q1', $1, 'Quick quiz', 'CONTINUOUS', 'QUIZ', 'Answer.', 2, 'OPEN', 30)`, [classId]);
  await testDb(`INSERT INTO question (id, "assessmentId", type, text, options, "correctIndex", points, sort, accepted) VALUES ('k1', 'q1', 'CHOICE', 'What does a cash book list?', '{Goats,Payments}', 1, 1, 0, '{}'), ('k2', 'q1', 'SHORT', 'What paper proves a sale?', '{}', -1, 1, 1, '{receipt}')`);
  ama = await as(ctx, PEOPLE.ama);
  await ama.goto(at("w1"));
  await ama.fill("#text", ESSAY);
  await ama.reload();
  await ama.locator('.notice.info:has-text("We put back")').waitFor();
  assert.equal(await ama.inputValue("#text"), ESSAY);
  // Refused by the platform: nothing is lost.
  await ama.fill("#link", "not a link at all");
  await submit(ama, 'button:has-text("Hand in")');
  await ama.locator(".notice.error").first().waitFor();
  await ama.waitForFunction((t) => document.querySelector("#text").value === t, ESSAY);
  await ama.fill("#link", "");
  await ama.context().setOffline(true);
  await ama.click('button:has-text("Hand in")');
  await ama.locator('.notice.error:has-text("no connection")').waitFor();
  if (process.env.SHOT_DIR) await ama.screenshot({ path: `${process.env.SHOT_DIR}/keep-work.png`, fullPage: true });
  assert.equal(await ama.inputValue("#text"), ESSAY);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM submission"))[0].n, 0);
  await ama.context().setOffline(false);
  await submit(ama, 'button:has-text("Hand in")');
  await ama.locator('.notice.ok:has-text("handed in")').waitFor();
  assert.equal((await testDb("SELECT text FROM submission"))[0].text, ESSAY);
  await ama.reload();
  assert.equal(await ama.locator('.notice.info:has-text("We put back")').count(), 0, "nothing is waiting any more");
  assert.equal(await ama.inputValue("#text"), ESSAY);
});

test("quiz answers come back, the time left is shown, and time running out hands them in", async () => {
  await ama.goto(at("q1"));
  await submit(ama, 'button:has-text("Start the quiz")');
  assert.match(await ama.locator('[role="timer"]').innerText(), /^(30:00|29:5\d)$/);
  await ama.locator("label", { hasText: "Payments" }).locator("input").check();
  await ama.fill("#q-k2", "receipt");
  if (process.env.SHOT_DIR) await ama.screenshot({ path: `${process.env.SHOT_DIR}/quiz-time.png`, fullPage: true });
  await testDb(`UPDATE submission SET "startedAt" = "startedAt" - interval '29 minutes 40 seconds' WHERE "assessmentId" = 'q1'`);
  // The server's time counts for the clock; the answers belong to this attempt, so keep them under its new start.
  const [{ s }] = await testDb(`SELECT to_char("startedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS s FROM submission WHERE "assessmentId" = 'q1'`);
  await ama.evaluate((base) => { const k = Object.keys(localStorage).find((x) => x.endsWith(":q1")); localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), base })); }, s);
  await ama.reload();
  await ama.locator(".time-left.last").waitFor();
  assert.equal(await ama.inputValue("#q-k2"), "receipt");
  await ama.locator('.notice.ok:has-text("You scored 2 of 2")').waitFor({ timeout: 40000 });
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
});

test("on a shared phone, the next person finds nothing", async () => {
  const phone = await as(ctx, PEOPLE.ben);
  await phone.goto(at("w1"));
  await phone.fill("#text", "Ben's answer is about something else entirely.");
  await phone.context().clearCookies();
  await phone.goto(`${URL_BASE}/sign-in`);
  await phone.fill("#email", PEOPLE.ama.email); await phone.fill("#password", PEOPLE.ama.password);
  await submit(phone, "form.form button[type=submit]");
  await phone.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("time-draft:")));
  await phone.goto(at("w1"));
  assert.equal(await phone.inputValue("#text"), ESSAY, "only what Ama handed in");
  await phone.context().close();
});

test("a paper exam: marks for the whole class on one sheet, all saved or none", async () => {
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status) VALUES ('o1', $1, 'Final exam', 'FINAL', 'OFFLINE', 'On paper.', 50, 'OPEN')`, [classId]);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  const marks = async () => (await testDb(`SELECT u.name, s.score FROM submission s JOIN enrolment e ON e.id = s."enrolmentId" JOIN "user" u ON u.id = e."userId" WHERE s."assessmentId" = 'o1' ORDER BY u.name`)).map((m) => `${m.name} ${m.score}`);
  await leo.goto(`${URL_BASE}/teach/${classId}/assessments/o1`);
  await leo.click('a:has-text("Enter marks for the whole class")');
  await leo.waitForURL("**/marks");
  await leo.getByLabel("Ama Kollie").fill("41.5");
  await leo.getByLabel("Ben Dolo").fill("60");
  await submit(leo, 'button:has-text("Save marks")');
  await leo.locator('.notice.error:has-text("Check the mark for Ben Dolo")').waitFor();
  assert.deepEqual(await marks(), []);
  await leo.waitForFunction(() => [...document.querySelectorAll(".mark-sheet input")].map((i) => i.value).join() === "41.5,60");
  await leo.getByLabel("Ben Dolo").fill("");
  await submit(leo, 'button:has-text("Save marks")');
  await leo.locator('.notice.ok:has-text("1 mark saved")').waitFor();
  assert.deepEqual(await marks(), ["Ama Kollie 41.5"]);
  assert.equal(await leo.locator(".mark-sheet input").count(), 1, "a mark already given is changed with a reason, elsewhere");
  if (process.env.SHOT_DIR) await leo.screenshot({ path: `${process.env.SHOT_DIR}/mark-sheet.png` });
  await leo.getByLabel("Ben Dolo").fill("30");
  await submit(leo, 'button:has-text("Save marks")');
  await leo.locator('.notice.ok:has-text("Every student has a mark")').waitFor();
  const told = await testDb(`SELECT u.name, n.body FROM notification n JOIN "user" u ON u.id = n."userId" WHERE n.title = 'Your work was marked: Final exam' ORDER BY u.name`);
  assert.deepEqual(told.map((n) => `${n.name} ${n.body.slice(0, 11)}`), ["Ama Kollie 41.5 of 50.", "Ben Dolo 30 of 50. O"]);
  await leo.context().close();
});

test("a lesson being written comes back, and not after it is saved", async () => {
  await testDb(`INSERT INTO module (id, "courseId", title, sort) SELECT 'm1', "courseId", 'Week 1', 0 FROM course_class WHERE id = $1`, [classId]);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  const page = `${URL_BASE}/teach/${classId}/content/new`;
  await leo.goto(page);
  await leo.fill("#title", "The cash book");
  await leo.fill("#body", "A cash book lists every payment, each day.");
  await leo.reload();
  await leo.locator('.notice.info:has-text("We put back")').waitFor();
  assert.deepEqual([await leo.inputValue("#title"), await leo.inputValue("#body")], ["The cash book", "A cash book lists every payment, each day."]);
  await submit(leo, 'button:has-text("Save draft")');
  await leo.locator(".notice.ok").first().waitFor();
  await leo.goto(page);
  assert.equal(await leo.inputValue("#title"), "");
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});

test("a closed quiz: the answers are seen only after the lecturer shows them, and then nobody can take it", async () => {
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status) VALUES ('r1', $1, 'Cash quiz', 'CONTINUOUS', 'QUIZ', 'Answer both.', 2, 'OPEN')`, [classId]);
  await testDb(`INSERT INTO question (id, "assessmentId", type, text, options, "correctIndex", accepted, points, sort) VALUES ('r1a', 'r1', 'CHOICE', 'What is an expense?', '{Rent,A sale}', 0, '{}', 1, 0), ('r1b', 'r1', 'SHORT', 'Name the daily book.', '{}', -1, '{cash book}', 1, 1)`);
  const path = `${URL_BASE}/learn/${classId}/assess/r1`;
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(path);
  await submit(ama, 'button:has-text("Start the quiz")');
  await ama.check('fieldset:has-text("What is an expense?") input[value="1"]');
  await ama.fill("#q-r1b", "Cash Book");
  await submit(ama, 'button:has-text("Hand in quiz")');
  await ama.locator('.notice.ok:has-text("You scored 1 of 2")').waitFor();
  const ben = await as(ctx, PEOPLE.ben);
  await ben.goto(path);
  await submit(ben, 'button:has-text("Start the quiz")');

  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/assessments/r1`);
  assert.equal(await leo.locator('button:has-text("Show the answers")').count(), 0, "not while it is open");
  assert.match(await leo.locator('.card:has-text("What is an expense?")').innerText(), /0 of 1 answered this correctly/);
  await submit(leo, 'button:text-is("Close")');
  await ama.goto(path);
  assert.equal(await ama.locator("#review-h").count(), 0);
  assert.ok(!/cash book/.test(await ama.content()), "closed is not enough: the page holds no answers");
  await submit(leo, 'button:has-text("Show the answers to students")');
  await leo.locator('.notice.ok:has-text("They have been told")').waitFor();
  assert.equal(await leo.locator('button:has-text("Open again"), summary:has-text("Let them take it again")').count(), 0);

  await ama.goto(path);
  await ama.locator('article:has-text("What is an expense?") .pill:has-text("Not correct")').waitFor();
  assert.match(await ama.locator('article:has-text("What is an expense?")').innerText(), /Rent\s+Right answer[\s\S]*A sale\s+Your answer/);
  assert.equal(await ama.locator('article:has-text("Name the daily book.") .pill').innerText(), "Correct");
  if (process.env.SHOT_DIR) await ama.screenshot({ path: `${process.env.SHOT_DIR}/quiz-review.png`, fullPage: true });

  // Ben still has the quiz open on his phone. It is refused, and he is not shown the answers.
  await submit(ben, 'button:has-text("Hand in quiz")');
  await ben.locator('.notice.error:has-text("can no longer be handed in")').waitFor();
  assert.ok(!/cash book/.test(await ben.content()));
  const told = await testDb(`SELECT u.name FROM notification n JOIN "user" u ON u.id = n."userId" WHERE n.title = 'Quiz answers: Cash quiz'`);
  assert.deepEqual(told.map((t) => t.name), ["Ama Kollie"]);
  for (const p of [ama, ben, leo]) { assert.deepEqual(p.problems, []); await p.context().close(); }
});
