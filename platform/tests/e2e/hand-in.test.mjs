// Handing in photos and files, marking with a guide, and using an assessment again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(3000, 32)]);
const photoOf = async (page) => Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 1600; c.height = 1200; const x = c.getContext("2d"); x.fillStyle = "#c33"; x.fillRect(0, 0, 1600, 1200); return c.toDataURL("image/png").split(",")[1]; }), "base64");
const sent = (page, n) => page.waitForFunction((n) => document.querySelectorAll(".added-files li").length === n && !document.querySelector(".added-files").textContent.includes("Sending"), n);
let classId, aid;
const files = () => testDb('SELECT id, name, kind, "submissionId" FROM lesson_file ORDER BY sort, "createdAt"');

test("a lecturer sets practical work with a marking guide", async () => {
  classId = await setUpClass(ctx);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/assessments`);
  await leo.fill("#a-title", "Sew a school bag");
  await leo.selectOption("#a-category", "ASSIGNMENT");
  await leo.selectOption("#a-kind", "QUIZ");
  assert.deepEqual([await leo.locator("#a-max").isVisible(), await leo.locator("#a-limit").isVisible()], [false, true]);
  await leo.selectOption("#a-kind", "WRITTEN");
  assert.deepEqual([await leo.locator("#a-max").isVisible(), await leo.locator("#a-limit").isVisible()], [true, false]);
  await leo.fill("#a-max", "100");
  await leo.fill("#a-instructions", "Sew the bag and send photos of it.");
  await submit(leo, 'button:has-text("Create assessment")');
  aid = leo.url().split("?")[0].split("/").pop();
  await leo.click('summary:has-text("Add a marking guide")');
  await leo.fill("#guide", "Neat stitching = 5\nCorrect size");
  await submit(leo, 'button:has-text("Save the guide")');
  await leo.locator('.notice.error:has-text("Correct size")').waitFor();
  await leo.click('summary:has-text("Add a marking guide")');
  await leo.fill("#guide", "Neat stitching = 5\nCorrect size = 10");
  await submit(leo, 'button:has-text("Save the guide")');
  await leo.locator('.notice.ok:has-text("out of 15")').waitFor();
  await submit(leo, 'button:has-text("Open to students")');
  const due = async (when) => { await leo.click('summary:has-text("Change the due date")'); await leo.fill("#due", when); await submit(leo, 'form:has(#due) button'); };
  await due("2020-01-01T10:00");
  await leo.locator('.notice.error:has-text("still to come")').waitFor();
  await due("2030-01-15T10:00");
  await leo.locator('.notice.ok:has-text("students have been told")').waitFor();
  await leo.locator('p:has-text("due 15 Jan 2030")').first().waitFor();
  const [{ n }] = await testDb("SELECT count(*)::int AS n FROM notification WHERE title LIKE 'New due date%' AND body LIKE '%15 Jan 2030, 10:00%'");
  assert.equal(n, 2);
  await leo.context().close();
});

test("a student hands in photos and a document, and can change them until they are marked", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  const page = `${URL_BASE}/learn/${classId}/assess/${aid}`;
  await ama.goto(page);
  await ama.locator('.guide-list:has-text("Neat stitching")').waitFor();
  await ama.setInputFiles('input[aria-label="Choose a document"]', { name: "virus.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(500, 60) });
  await ama.locator('.notice.error:has-text("Choose a PDF")').waitFor();
  await ama.setInputFiles('input[aria-label="Choose a photo"]', { name: "bag.png", mimeType: "image/png", buffer: await photoOf(ama) });
  await sent(ama, 1);
  await ama.setInputFiles('input[aria-label="Choose a document"]', { name: "Pattern.pdf", mimeType: "application/pdf", buffer: PDF });
  await sent(ama, 2);
  await shot(ama, "hand-in");
  await submit(ama, 'button:has-text("Hand in")');
  await ama.locator('.notice.ok:has-text("handed in")').waitFor();
  assert.deepEqual((await files()).map((f) => [f.name, !!f.submissionId]), [["bag.jpg", true], ["Pattern.pdf", true]]);
  await ama.click('button[aria-label="Remove Pattern.pdf"]');
  assert.equal((await files()).length, 2, "nothing goes until the work is handed in again");
  await ama.fill("#text", "Here is my school bag, finished today.");
  await submit(ama, 'button:has-text("Hand in again")');
  await ama.locator('.notice.ok:has-text("handed in")').waitFor();
  assert.deepEqual((await files()).map((f) => f.name), ["bag.jpg"]);
  assert.deepEqual(ama.problems.filter((p) => !/400/.test(p)), []);
  await ama.context().close();
});

test("only the student and those who mark the class can open the files; nobody can take another's", async () => {
  const [{ id }] = await files();
  const status = (page) => page.evaluate(async (u) => (await fetch(u, { cache: "no-store" })).status, `/api/lesson-file/${id}`);
  const ben = await as(ctx, PEOPLE.ben);
  assert.equal(await status(ben), 404);
  // A made-up form that names Ama's file is refused, and hers stays hers.
  await ben.goto(`${URL_BASE}/learn/${classId}/assess/${aid}`);
  await ben.fill("#text", "This is my own work, thank you.");
  await ben.evaluate((id) => { document.querySelector('input[name="files"]').value = id; }, id);
  await submit(ben, 'button:has-text("Hand in")');
  await ben.locator('.notice.error:has-text("no longer here")').waitFor();
  const start = (body) => ben.evaluate(async (b) => (await fetch("/api/lesson-file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).status, body);
  assert.equal(await start({ kind: "photo", name: "a.jpg", size: 500 }), 403, "students cannot add files to lessons");
  assert.equal(await start({ kind: "video", name: "a.mp4", size: 500, work: aid }), 400);
  assert.equal(await start({ kind: "photo", name: "a.jpg", size: 500, work: "nothing" }), 403);
  await ben.fill("#text", "This is my own work, thank you.");
  await submit(ben, 'button:has-text("Hand in")');
  await ben.locator('.notice.ok:has-text("handed in")').waitFor();
  assert.equal(await status(await as(ctx, PEOPLE.lecturer)), 200);
  assert.equal(await status(await as(ctx, PEOPLE.registrar)), 404);
  await ben.context().close();
});

test("the lecturer marks each part and goes on to the next student; the student sees both", async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/assessments/${aid}`);
  await leo.click('tr:has-text("Ama") a:has-text("Mark")');
  await leo.locator(".lesson-files figure img").waitFor();
  await leo.fill("#part-0", "6");
  await leo.fill("#part-1", "8");
  await submit(leo, 'button:has-text("Save mark")');
  await leo.locator('.notice.error:has-text("0 to 5")').waitFor();
  await leo.fill("#part-0", "4");
  await leo.fill("#part-1", "8.5");
  await shot(leo, "mark-guide");
  await submit(leo, 'button:has-text("mark the next (1 waiting)")');
  await leo.locator('.notice.ok:has-text("12.5 of 15 saved. Here is the next one.")').waitFor();
  assert.match(await leo.locator("h1").innerText(), /Ben/);
  await leo.goto(`${URL_BASE}/teach/${classId}/assessments/${aid}`);
  await leo.locator("text=The guide cannot change now").waitFor();
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/learn/${classId}/assess/${aid}`);
  assert.match(await ama.locator(".guide-list").innerText(), /4 of 5[\s\S]*8.5 of 10/);
  assert.equal(await ama.locator(".lesson-files figure img").count(), 1);
  await ama.context().close();

  // The same work for another time: a draft with the guide, and nobody's work.
  await submit(leo, 'button:has-text("Make a copy")');
  await leo.locator('.notice.ok:has-text("It is a draft")').waitFor();
  assert.deepEqual(await testDb(`SELECT title, status, "maxScore", jsonb_array_length(guide) AS parts, (SELECT count(*)::int FROM submission s WHERE s."assessmentId" = a.id) AS work FROM assessment a WHERE title LIKE '%(copy)'`),
    [{ title: "Sew a school bag (copy)", status: "DRAFT", maxScore: 15, parts: 2, work: 0 }]);
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});
