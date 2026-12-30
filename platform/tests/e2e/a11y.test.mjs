// Every main page of TIME Learning must pass the automatic accessibility checks (WCAG 2.1 A and AA),
// so people using screen readers, zoom or a keyboard can use it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, person, setUpClass, URL_BASE, useApp, testDb } from "./helpers.mjs";

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const ctx = useApp();
const PHONE = { width: 390, height: 844 };
let classId;

// The pages of one person, checked in one browser; every problem found is reported together.
async function check(page, paths) {
  const found = [];
  for (const path of paths) {
    await page.goto(`${URL_BASE}${path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
    // Evaluated directly, so the page's security headers do not stop the checker.
    await page.evaluate(axe);
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }))
      .violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}${v.nodes.length > 3 ? ` +${v.nodes.length - 3} more` : ""}`));
    found.push(...violations.map((v) => `${path} [${page.viewportSize().width}px] ${v}`));
  }
  await page.context().close();
  return found;
}

test("set-up: a class with two students", async () => {
  classId = await setUpClass(ctx);
  // A lesson with practice questions.
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', 'A cash book lists every payment.', 'PUBLISHED', 1, now(), now())`);
  await testDb(`INSERT INTO practice_question (id, "lessonId", type, text, options, "correctIndex", accepted) VALUES ('q1', 'l1', 'TRUE_FALSE', 'A cash book lists payments.', '{True,False}', 0, '{}'), ('q2', 'l1', 'SHORT', 'What paper proves a sale?', '{}', -1, '{receipt}')`);
  await testDb(`INSERT INTO lesson_question (id, "lessonId", "enrolmentId", text, answer) SELECT 'k' || row_number() OVER (), 'l1', id, 'What is a credit?', NULL FROM enrolment`);
  await testDb(`INSERT INTO class_session (id, "classId", title, kind, "startsAt") VALUES ('c1', $1, 'Week 1', 'PRACTICAL', now() + interval '3 days'), ('c2', $1, 'Week 2', 'PRACTICAL', now() + interval '10 days'), ('c0', $1, 'Welcome', 'ONLINE', now() - interval '3 days')`, [classId]);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status) VALUES ('z0', $1, 'Draft quiz', 'CONTINUOUS', 'QUIZ', 'x', 1, 'DRAFT'), ('z1', $1, 'Closed quiz', 'CONTINUOUS', 'QUIZ', 'x', 1, 'CLOSED')`, [classId]);
  await testDb(`INSERT INTO question (id, "assessmentId", type, text, options, "correctIndex", accepted, points) SELECT 'k-' || id, id, 'CHOICE', 'Which is an expense?', '{A sale,Rent}', 1, '{}', 1 FROM assessment WHERE id IN ('z0', 'z1')`);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status) VALUES ('o1', $1, 'Paper exam', 'FINAL', 'OFFLINE', 'On paper.', 100, 'OPEN')`, [classId]);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", status, guide) VALUES ('w1', $1, 'Sew a bag', 'ASSIGNMENT', 'WRITTEN', 'Send photos.', 5, 'OPEN', '[{"label":"Neat stitching","points":5}]')`, [classId]);
});

for (const [size, viewport] of [["phone", PHONE], ["desktop", DESK]]) {
  test(`pages anyone can open, on a ${size}`, async () => {
    assert.deepEqual(await check(await person(ctx, viewport), ["/sign-in", "/sign-in/help", "/sign-up", "/catalogue", "/catalogue/diploma--quickbooks", "/verify", "/account-deletion", "/no-such-page"]), []);
  });

  test(`a student's pages, on a ${size}`, async () => {
    const page = await as(ctx, PEOPLE.ama, viewport);
    assert.deepEqual(await check(page, ["/dashboard", "/my-classes", "/fees", "/calendar", "/certificates", "/apply", "/help", "/community", "/messages", "/messages/new", "/notifications", "/people", "/account/settings", `/classroom/${classId}`, `/learn/${classId}`, `/learn/${classId}/l1`, `/learn/${classId}/notes`, `/learn/${classId}/revise`, `/learn/${classId}/find?q=book`, `/learn/${classId}/assess/w1`]), []);
  });

  test(`an administrator's pages, on a ${size}`, async () => {
    const page = await as(ctx, ADMIN, viewport);
    assert.deepEqual(await check(page, ["/dashboard", "/admin", "/admin/classrooms", "/admin/users", `/admin/users/${(await testDb('SELECT id FROM "user" WHERE role = \'STUDENT\' LIMIT 1'))[0].id}`, "/admin/classes", "/admin/approvals", "/admin/setup", "/admin/activity", "/admin/system", "/admin/support", "/account/two-step", "/messages/groups", "/messages/groups/new", `/teach/${classId}/content/generate`, `/teach/${classId}/content/new`, `/teach/${classId}/sessions`, `/teach/${classId}/sessions/c1/change`, `/teach/${classId}/content`, `/teach/${classId}/content/l1/practice`, `/teach/${classId}/assessments`, `/teach/${classId}/assessments/w1`, `/teach/${classId}/assessments/z0/questions/k-z0`, `/teach/${classId}/assessments/z1/questions/k-z1`, `/teach/${classId}/questions`, `/teach/${classId}/students/${(await testDb("SELECT id FROM enrolment WHERE status = 'ACTIVE' LIMIT 1"))[0].id}`, `/teach/${classId}/assessments/o1/marks`, "/calendar", "/admin/find?q=a", "/messages/groups/group-students", "/messages/group-students", "/finance", "/finance/students"]), []);
  });
}
