// Before applications open: the opening day is shown, a student ticks the courses they want, and the morning
// job opens the intake on its day and tells them, even if nobody has visited.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DESK, PEOPLE, person, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const text = (page) => page.locator("main").innerText();
const waits = async () => (await testDb('SELECT "courseId" FROM course_interest ORDER BY "courseId"')).map((r) => r.courseId);

test("a new student chooses courses before applications open, and is told on the day", async () => {
  await testDb(`UPDATE intake SET "opensOn" = '2099-01-05', "startDate" = '2099-03-01', "registerBy" = '2099-02-20' WHERE name = 'March 2027'`);
  const page = await person(ctx);
  await signUp(page, PEOPLE.ama);
  assert.match(await text(page), /Applications open on Monday, January 5, 2099[\s\S]*Choose my courses/);
  await page.click('a:has-text("Choose my courses")');
  await page.waitForURL("**/apply");
  assert.match(await text(page), /Applications open on Monday, January 5, 2099/);
  await page.fill("#course-search", "quickbooks");
  await page.locator('.pick-list label:has-text("QuickBooks") input').first().check();
  // The first one stays ticked while another is looked for.
  await page.fill("#course-search", "school finance");
  await page.locator('.pick-list label:has-text("School Finance") input').first().check();
  assert.match(await page.locator("#course-count").innerText(), /2 ticked/);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/before-opening.png`, fullPage: true });
  await submit(page, 'button:has-text("Tell me when they open")');
  await page.locator('.notice.ok:has-text("your 2 courses open")').waitFor();
  assert.equal((await waits()).length, 2);
  await page.goto(`${URL_BASE}/dashboard`);
  assert.match(await text(page), /any of the 2 courses you chose/);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/before-opening-home.png` });

  // Unticking one stops telling about it.
  await page.click('a:has-text("Change my courses")');
  await page.waitForURL("**/apply");
  await page.locator('.pick-list label:has-text("School Finance") input').first().uncheck();
  await submit(page, 'button:has-text("Save my courses")');
  await page.locator('.notice.ok:has-text("your course opens")').waitFor();
  assert.deepEqual(await waits(), ["diploma--quickbooks"]);

  // The day comes, and only the morning job runs.
  await testDb(`UPDATE intake SET "opensOn" = CURRENT_DATE WHERE name = 'March 2027'`);
  assert.ok((await fetch(`${URL_BASE}/api/reminders`)).ok);
  const told = await testDb("SELECT title FROM notification WHERE title LIKE '%open for applications%'");
  assert.deepEqual(told.map((n) => n.title), ["QuickBooks is open for applications"]);
  await fetch(`${URL_BASE}/api/reminders`);
  assert.equal((await testDb("SELECT 1 FROM notification WHERE title LIKE '%open for applications%'")).length, 1, "told once");
  await page.goto(`${URL_BASE}/dashboard`);
  assert.match(await text(page), /Join your first class/);
  await page.goto(`${URL_BASE}/apply`);
  assert.match(await text(page), /Send application/);
  await page.context().close();
});

test("a page left open past the opening still tells the student at once", async () => {
  await testDb(`UPDATE intake SET status = 'PLANNED', "opensOn" = '2099-01-05' WHERE name = 'March 2027'`);
  const page = await person(ctx, DESK);
  await signUp(page, PEOPLE.ben);
  await page.goto(`${URL_BASE}/apply`);
  await page.fill("#course-search", "quickbooks");
  await page.locator('.pick-list label:has-text("QuickBooks") input').first().check();
  await testDb(`UPDATE intake SET status = 'OPEN' WHERE name = 'March 2027'`);
  await submit(page, 'button:has-text("Tell me when they open")');
  await page.locator(".notice.ok").waitFor();
  assert.equal((await testDb(`SELECT 1 FROM notification n JOIN "user" u ON u.id = n."userId" WHERE u.email = $1 AND n.title LIKE 'QuickBooks is open%'`, [PEOPLE.ben.email])).length, 1);
  assert.deepEqual(await waits(), []);
  await page.context().close();
});
