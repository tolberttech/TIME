// Reminders before a class starts: the times, each person's choices, and cancelling a class.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const times = async (page) => (await page.request.get(`${URL_BASE}/api/class-times`)).json();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
let classId;

test("students and the lecturer get the class times, and nobody else does", async () => {
  classId = await setUpClass(ctx);
  await testDb(`INSERT INTO class_session (id, "classId", title, kind, "startsAt", "meetingUrl") VALUES ('soon', $1, 'Week 1 live class', 'ONLINE', now() + interval '61 minutes', 'https://meet.google.com/abc-defg-hij'), ('past', $1, 'Old class', 'ONLINE', now() - interval '1 day', null)`, [classId]);
  const ama = await as(ctx, PEOPLE.ama), leo = await as(ctx, PEOPLE.lecturer), admin = await as(ctx, ADMIN);
  const mine = await times(ama);
  assert.deepEqual([mine.reminders, mine.alarm, mine.sessions.map((s) => [s.id, s.href])], [[60, 10], false, [["soon", `/learn/${classId}`]]]);
  assert.equal((await times(leo)).sessions[0].href, `/teach/${classId}`);
  assert.deepEqual((await times(admin)).sessions, []);
  assert.equal((await (await ctx.browser.newContext()).request.get(`${URL_BASE}/api/class-times`)).status(), 401);
  await testDb(`UPDATE enrolment SET status = 'WITHDRAWN' WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)`, [PEOPLE.ama.email]);
  assert.deepEqual((await times(ama)).sessions, []);
  await testDb(`UPDATE enrolment SET status = 'ACTIVE' WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)`, [PEOPLE.ama.email]);
  for (const p of [ama, leo, admin]) await p.context().close();
});

test("a student chooses when to be reminded, and the open page reminds them once", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/account/settings#reminders`);
  await ama.uncheck('input[name="minutes"][value="60"]');
  await ama.check('input[name="minutes"][value="30"]');
  await ama.check('input[name="alarm"]');
  await submit(ama, '#reminders button:has-text("Save")');
  await ama.locator("text=30 minutes and 10 minutes before, the last time with an alarm").waitFor();
  await ama.locator("#reminders").scrollIntoViewIfNeeded();
  await shot(ama, "reminder-settings");
  assert.deepEqual((await times(ama)).reminders, [30, 10]);

  // Ten minutes before, a few seconds from now.
  await testDb(`UPDATE class_session SET "startsAt" = now() + interval '10 minutes 8 seconds' WHERE id = 'soon'`);
  await ama.goto(`${URL_BASE}/dashboard`);
  const note = ama.locator('.class-soon:has-text("Class in 10 minutes")');
  await note.waitFor({ timeout: 40_000 });
  await shot(ama, "reminder-banner");
  await note.locator('button[title="Close"]').click();
  await ama.goto(`${URL_BASE}/catalogue`);
  await ama.waitForTimeout(2500);
  assert.equal(await ama.locator(".class-soon").count(), 0, "told once");
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
});

test("a lecturer cancels a class that has not started, and students are told", async () => {
  await testDb(`UPDATE class_session SET "startsAt" = now() + interval '2 days' WHERE id = 'soon'`);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  assert.equal(await leo.locator("details.cancel-session").count(), 1, "a past class cannot be cancelled");
  await leo.click("details.cancel-session summary");
  await submit(leo, 'button:has-text("Yes, cancel it")');
  await leo.locator('.notice.ok:has-text("Session cancelled")').waitFor();
  const ama = await as(ctx, PEOPLE.ama);
  assert.deepEqual((await times(ama)).sessions, []);
  await ama.goto(`${URL_BASE}/notifications`);
  await ama.locator("text=Cancelled: Week 1 live class").waitFor();
  for (const p of [leo, ama]) await p.context().close();
});
