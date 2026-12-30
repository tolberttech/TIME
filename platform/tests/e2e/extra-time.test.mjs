// More time for one student, and a reminder to those who have not handed their work in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const local = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString().slice(0, 16);
const told = async (who, title) => (await testDb(`SELECT n.body FROM notification n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND n.title LIKE $2 ORDER BY n."createdAt"`, [who.email, title])).map((n) => n.body);
let classId, staff, student, leo;
const row = (name) => leo.locator(`tr:has-text("${name}")`);
async function give(name, until) {
  await row(name).locator('summary:has-text("Give more time")').click();
  await row(name).locator('input[name="until"]').fill(until);
  await Promise.all([leo.waitForResponse((r) => r.request().method() === "POST"), row(name).locator('form:has(input[name="until"]) button').click()]);
  await leo.waitForLoadState("networkidle");
}

test("a lecturer reminds those who have not handed in, once a day", async () => {
  classId = await setUpClass(ctx);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", "dueAt", status) VALUES ('x1', $1, 'Cash book page', 'ASSIGNMENT', 'WRITTEN', 'Write it.', 20, now() + interval '3 days', 'OPEN')`, [classId]);
  await testDb(`INSERT INTO submission (id, "assessmentId", "enrolmentId", text, "submittedAt") SELECT 's-ben', 'x1', e.id, 'Done.', now() FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1`, [PEOPLE.ben.email]);
  staff = `${URL_BASE}/teach/${classId}/assessments/x1`; student = `${URL_BASE}/learn/${classId}/assess/x1`;
  leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(staff);
  await leo.locator("text=1 of 2 handed in.").waitFor();
  const remind = 'button:has-text("Remind the 1 student")';
  await submit(leo, remind);
  await leo.locator('.notice.ok:has-text("1 student has been reminded")').waitFor();
  assert.match((await told(PEOPLE.ama, "Please hand in%"))[0], /is waiting for your work\. You have until/);
  assert.equal((await told(PEOPLE.ben, "Please hand in%")).length, 0, "not someone who has handed it in");
  await submit(leo, remind);
  await leo.locator('.notice.error:has-text("less than a day ago")').waitFor();
  assert.equal((await told(PEOPLE.ama, "Please hand in%")).length, 1);
});

test("one student gets more time; the class's due date stays", async () => {
  await testDb(`UPDATE assessment SET "dueAt" = now() - interval '1 hour' WHERE id = 'x1'`);
  await testDb("DELETE FROM submission WHERE id = 's-ben'");
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  await ama.goto(student);
  assert.equal(await ama.locator("#text").count(), 0, "over for everyone");
  await leo.goto(staff);
  assert.equal(await leo.locator('button:has-text("Remind")').count(), 0, "nobody can still hand it in");
  await give(PEOPLE.ama.name, local(-0.5));
  await leo.locator('.notice.error:has-text("still to come")').waitFor();
  await give(PEOPLE.ama.name, local(20));
  await leo.locator('.notice.ok:has-text("and has been told")').waitFor();
  await row(PEOPLE.ama.name).locator("text=Has until").waitFor();
  if (process.env.SHOT_DIR) await leo.screenshot({ path: `${process.env.SHOT_DIR}/extra-time.png`, fullPage: true });
  assert.match((await told(PEOPLE.ama, "More time%"))[0], /hand it in until/);

  // On her home page and in her calendar it is due on her own date.
  await ama.goto(`${URL_BASE}/dashboard`);
  await ama.locator('.agenda-lines:has-text("Cash book page") .pill.wait:has-text("Due")').waitFor();
  await ama.goto(`${URL_BASE}/calendar`);
  await ama.locator('.calendar-day a:has-text("Cash book page")').waitFor();
  await ben.goto(`${URL_BASE}/calendar`);
  assert.equal(await ben.locator('.calendar-day a:has-text("Cash book page")').count(), 0);
  // The lecturer's class page counts it as missed for Ben only.
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  assert.equal(await leo.locator('tr:has-text("Missed 1 piece")').count(), 1);
  await leo.locator(`tr:has-text("${PEOPLE.ben.name}"):has-text("Missed 1 piece")`).waitFor();

  // Ben cannot use it, not even with the form of someone who can.
  await ama.goto(student);
  await ama.locator('.notice.info:has-text("gave you more time")').waitFor();
  await ben.goto(student);
  assert.equal(await ben.locator("#text").count(), 0);
  const upload = (page) => page.request.post(`${URL_BASE}/api/lesson-file`, { data: { kind: "document", name: "a.pdf", size: 3000, work: "x1" }, headers: { origin: URL_BASE } });
  assert.equal((await upload(ben)).status(), 403);
  assert.equal((await upload(ama)).ok(), true);
  await ben.context().close();
  await ama.context().close();
});

test("she is reminded before her own date, hands it in, and it is over once her time has passed", async () => {
  // The same morning call as Vercel makes.
  const morning = async () => assert.deepEqual(await (await fetch(`${URL_BASE}/api/reminders`)).json(), { ok: true });
  await morning(); await morning();
  assert.equal((await told(PEOPLE.ama, "Due soon: Cash book page")).length, 1);
  assert.equal((await told(PEOPLE.ben, "Due soon: Cash book page")).length, 0);
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(student);
  await ama.fill("#text", "The shop sold rice for LRD 500 and paid LRD 200 for transport.");
  await testDb(`UPDATE extra_time SET until = now() - interval '1 minute'`);
  await submit(ama, 'button:has-text("Hand in")');
  await ama.locator('.notice.error:has-text("due date for this assessment has passed")').waitFor();
  await testDb(`UPDATE extra_time SET until = now() + interval '1 day'`);
  await ama.goto(student);
  await ama.fill("#text", "The shop sold rice for LRD 500 and paid LRD 200 for transport.");
  await submit(ama, 'button:has-text("Hand in")');
  await ama.locator('.notice.ok:has-text("has been handed in")').waitFor();
  await leo.goto(staff);
  assert.equal(await row(PEOPLE.ama.name).locator('summary:has-text("Give more time")').count(), 0);
  const log = (await testDb(`SELECT action FROM audit_log WHERE action IN ('assessment.reminded', 'assessment.extra_time') ORDER BY "createdAt"`)).map((l) => l.action);
  assert.deepEqual(log, ["assessment.reminded", "assessment.extra_time"]);
  assert.deepEqual([...ama.problems, ...leo.problems], []);
  await ama.context().close(); await leo.context().close();
});
