// A term of weekly classes from one form, attendance in two taps, and lessons put in the right order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
let classId, courseId, leo;

test("weekly classes are added at once, and students are told once", async () => {
  classId = await setUpClass(ctx);
  [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  await leo.fill("#s-title", "Week 1 live class");
  await leo.fill("#s-when", "2030-01-15T10:00");
  await leo.fill("#s-url", "https://meet.example.test/term");
  await leo.fill("#s-weeks", "4");
  await submit(leo, 'button:has-text("Add session")');
  await leo.locator('.notice.ok:has-text("4 weekly sessions added")').waitFor();
  const made = await testDb('SELECT title, "startsAt"::text AS at FROM class_session ORDER BY "startsAt"');
  assert.deepEqual(made.map((s) => `${s.title} ${s.at.slice(0, 16)}`), ["Week 1 live class 2030-01-15 10:00", "Week 2 live class 2030-01-22 10:00", "Week 3 live class 2030-01-29 10:00", "Week 4 live class 2030-02-05 10:00"]);
  const [{ n }] = await testDb(`SELECT count(*)::int AS n FROM notification n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND n.title LIKE 'Live class%' AND n.body LIKE '%every week for 4 weeks%'`, [PEOPLE.ama.email]);
  assert.equal(n, 1);
});

const told = (title) => testDb(`SELECT n.title, n.body FROM notification n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND n.title LIKE $2`, [PEOPLE.ama.email, title]);
const planned = async () => (await testDb('SELECT title, "startsAt"::text AS at, "meetingUrl" AS url FROM class_session ORDER BY "startsAt"')).map((s) => `${s.title} ${s.at.slice(0, 16)} ${s.url.split("/").pop()}`);

test("a class moves to another time, alone or with the weeks after it, in one message", async () => {
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  await leo.click('a[aria-label="Change Week 2 live class"]');
  await leo.waitForURL("**/change");
  assert.equal(await leo.inputValue("#c-when"), "2030-01-22T10:00");
  await leo.fill("#c-when", "2020-01-22T10:00");
  await submit(leo, 'button:has-text("Save the change")');
  await leo.locator('.notice.error:has-text("has not passed")').waitFor();
  await leo.fill("#c-when", "2030-01-22T15:30");
  await leo.check('input[name="later"]');
  await shot(leo, "change-session");
  await submit(leo, 'button:has-text("Save the change")');
  await leo.locator('.notice.ok:has-text("and 2 later sessions changed. Your students have been told.")').waitFor();
  await shot(leo, "sessions-list");
  assert.deepEqual(await planned(), ["Week 1 live class 2030-01-15 10:00 term", "Week 2 live class 2030-01-22 15:30 term", "Week 3 live class 2030-01-29 15:30 term", "Week 4 live class 2030-02-05 15:30 term"]);
  const [note, ...more] = await told("New time:%");
  assert.equal(more.length, 0);
  assert.match(note.body, /2 weekly sessions after it change the same way/);
  // One alone, with only another title: nobody is disturbed.
  await leo.click('a[aria-label="Change Week 4 live class"]');
  await leo.waitForURL("**/change");
  assert.equal(await leo.locator('input[name="later"]').count(), 0, "nothing comes after the last one");
  await leo.fill("#c-title", "Revision class");
  await submit(leo, 'button:has-text("Save the change")');
  await leo.locator('.notice.ok:text-is(\'"Revision class" changed.\')').waitFor();
  assert.equal((await told("New %")).length, 1);
  // Not for students, and not once it has started.
  const [{ id }] = await testDb("SELECT id FROM class_session WHERE title = 'Revision class'");
  const ama = await as(ctx, PEOPLE.ama);
  assert.equal((await ama.goto(`${URL_BASE}/teach/${classId}/sessions/${id}/change`)).status(), 404);
  await ama.context().close();
  await testDb(`UPDATE class_session SET "startsAt" = now() - interval '1 hour' WHERE id = $1`, [id]);
  assert.equal((await leo.goto(`${URL_BASE}/teach/${classId}/sessions/${id}/change`)).status(), 404);
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  await leo.locator('section[aria-labelledby="to-take-h"] tr:has-text("Revision class")').waitFor();
  await testDb(`UPDATE class_session SET "startsAt" = '2030-02-05 10:00' WHERE id = $1`, [id]);
});

test("attendance: one tap for everyone else, and a mark already made stays", async () => {
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  await leo.click('a:has-text("Take attendance") >> nth=0');
  await leo.waitForURL(/\/sessions\/\w+/);
  await leo.locator("fieldset", { hasText: "Ben Dolo" }).locator('input[value="ABSENT"]').check();
  await leo.click('button:has-text("Mark the rest present")');
  await shot(leo, "attendance");
  await submit(leo, 'button:has-text("Save attendance")');
  await leo.locator(".notice.ok").waitFor();
  const marks = await testDb(`SELECT u.name, a.status FROM attendance a JOIN enrolment e ON e.id = a."enrolmentId" JOIN "user" u ON u.id = e."userId" ORDER BY u.name`);
  assert.deepEqual(marks.map((m) => `${m.name} ${m.status}`), ["Ama Kollie PRESENT", "Ben Dolo ABSENT"]);
});

test("someone marked absent is told once, so they can catch up", async () => {
  const told = () => testDb(`SELECT u.name, n.title, n.href FROM notification n JOIN "user" u ON u.id = n."userId" WHERE n.title LIKE 'You missed:%'`);
  assert.deepEqual(await told(), [], "the class has not been held yet");
  const [{ id }] = await testDb('SELECT "sessionId" AS id FROM attendance LIMIT 1');
  await testDb(`UPDATE class_session SET "startsAt" = now() at time zone 'utc' - interval '2 hours', title = 'Cash book class' WHERE id = $1`, [id]);
  const save = async (name, mark) => {
    await leo.goto(`${URL_BASE}/teach/${classId}/sessions/${id}`);
    await leo.locator("fieldset", { hasText: name }).locator(`input[value="${mark}"]`).check();
    await submit(leo, 'button:has-text("Save attendance")');
    await leo.locator(".notice.ok").waitFor();
  };
  await save("Ama Kollie", "ABSENT");
  await save("Ama Kollie", "ABSENT");
  assert.deepEqual(await told(), [{ name: "Ama Kollie", title: "You missed: Cash book class", href: `/learn/${classId}` }]);
});

test("lessons and modules move up and down; a module is renamed, or removed only when empty", async () => {
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 0), ('m2', $1, 'Week 2', 1)`, [courseId]);
  // Two lessons with the same number, as copies made earlier can have.
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "updatedAt") VALUES ('a', 'm1', 'First', 'ONLINE', 'x', 'DRAFT', 0, now()), ('b', 'm1', 'Second', 'ONLINE', 'x', 'DRAFT', 0, now()), ('c', 'm1', 'Third', 'ONLINE', 'x', 'DRAFT', 1, now())`);
  const page = `${URL_BASE}/teach/${classId}/content`;
  const order = async () => (await testDb(`SELECT id FROM lesson WHERE "moduleId" = 'm1' ORDER BY sort, id`)).map((l) => l.id).join("");
  await leo.goto(page);
  await shot(leo, "content-order");
  assert.equal(await leo.locator('button[aria-label="Move First up"]').isDisabled(), true);
  await submit(leo, 'button[aria-label="Move Third up"]');
  assert.equal(await order(), "acb");
  await submit(leo, 'button[aria-label="Move First down"]');
  assert.equal(await order(), "cab");
  await submit(leo, 'button[aria-label="Move Week 2 up"]');
  assert.deepEqual((await testDb("SELECT id FROM module ORDER BY sort")).map((m) => m.id), ["m2", "m1"]);
  const first = leo.locator('section[aria-label="Week 1"]');
  await first.locator('summary:has-text("Rename")').click();
  assert.equal(await first.locator('button:has-text("Remove module")').count(), 0);
  await first.locator('input[name="title"]').fill("Getting started");
  await submit(leo, 'section[aria-label="Week 1"] .rename button:has-text("Save")');
  await leo.locator('h2:has-text("Getting started")').waitFor();
  await leo.locator('section[aria-label="Week 2"] summary:has-text("Rename")').click();
  await submit(leo, 'button:has-text("Remove module")');
  assert.deepEqual((await testDb("SELECT title FROM module")).map((m) => m.title), ["Getting started"]);
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});
