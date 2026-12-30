// What a student writes is kept on the phone until it is handed in; a timed quiz shows and keeps its time.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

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
