// The morning's reminders: a balance due soon, and an invitation back after a week away. Each once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const told = async (who) => (await testDb(`SELECT n.title, n.body, n.href FROM notification n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND (n.title LIKE 'Your balance is due%' OR n.title LIKE 'Your next lesson%') ORDER BY n."createdAt"`, [who.email]));
const morning = async () => assert.deepEqual(await (await fetch(`${URL_BASE}/api/reminders`)).json(), { ok: true });
const of = `WHERE "enrolmentId" = (SELECT e.id FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1)`;

test("a balance is reminded of once, a week before it is due, and again for a new date", async () => {
  await setUpClass(ctx);
  await testDb(`UPDATE payment SET "amountCents" = 100 ${of}`, [PEOPLE.ama.email]);
  await morning();
  assert.deepEqual(await told(PEOPLE.ama), [], "eight weeks are left");
  await testDb(`UPDATE payment SET "paidOn" = current_date - 51 ${of}`, [PEOPLE.ama.email]);
  await morning(); await morning();
  const first = await told(PEOPLE.ama);
  assert.equal(first.length, 1);
  assert.match(first[0].body, /QuickBooks: US\$[\d.]+ is due by \d+ \w+ \d{4}/);
  assert.equal(first[0].href, "/fees");
  // Finance gives more time: reminded again only near the new date.
  await testDb(`UPDATE payment SET "paidOn" = current_date - 70 ${of}`, [PEOPLE.ama.email]);
  const until = (days) => testDb(`UPDATE enrolment SET "arrangementUntil" = now() at time zone 'utc' + $2 * interval '1 day' WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)`, [PEOPLE.ama.email, days]);
  await until(20); await morning();
  assert.equal((await told(PEOPLE.ama)).length, 1);
  await until(5); await morning(); await morning();
  assert.equal((await told(PEOPLE.ama)).length, 2);
});

test("someone away for a week is told of their next lesson, at most weekly, and not for ever", async () => {
  const [{ courseId, id: classId }] = await testDb('SELECT "courseId", id FROM course_class LIMIT 1');
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'Done already', 'ONLINE', 'x', 'PUBLISHED', 1, now(), now()), ('l2', 'm1', 'The cash book', 'ONLINE', 'x', 'PUBLISHED', 2, now(), now())`);
  await testDb(`INSERT INTO lesson_progress ("enrolmentId", "lessonId") SELECT e.id, 'l1' FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1`, [PEOPLE.ben.email]);
  await testDb(`UPDATE enrolment SET "enrolledAt" = now() - interval '60 days'`);
  const seen = (days) => testDb(`UPDATE "user" SET "lastSeenAt" = now() at time zone 'utc' - $2 * interval '1 day' WHERE email = $1`, [PEOPLE.ben.email, days]);
  await seen(9); await morning();
  assert.deepEqual(await told(PEOPLE.ben), [], "the class has not started yet");
  await testDb(`UPDATE intake SET "startDate" = current_date - 30 WHERE id = (SELECT "intakeId" FROM course_class LIMIT 1)`);
  await seen(3); await morning();
  assert.deepEqual(await told(PEOPLE.ben), [], "here three days ago");
  await seen(9); await morning(); await morning();
  const one = await told(PEOPLE.ben);
  assert.deepEqual(one.map((n) => [n.title, n.href]), [["Your next lesson is ready: The cash book", `/learn/${classId}/l2`]]);
  await testDb(`UPDATE enrolment SET "invitedBackAt" = now() at time zone 'utc' - interval '8 days'`);
  await seen(40); await morning();
  assert.equal((await told(PEOPLE.ben)).length, 1, "after five weeks it stops");
  await seen(16); await morning();
  assert.equal((await told(PEOPLE.ben)).length, 2);
});
