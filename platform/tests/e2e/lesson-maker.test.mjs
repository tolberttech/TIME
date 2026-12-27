// Generating lessons: a stand-in Grandpa AI writes them, each is saved as a draft, and students see
// nothing until the lecturer publishes.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const STAND_IN = 3114;
const asked = [];
let failAfter = Infinity;
const standIn = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const [system, user] = JSON.parse(body).messages.map((m) => m.content);
    asked.push(user);
    res.setHeader("Content-Type", "application/json");
    if (asked.length > failAfter) { res.statusCode = 503; res.end(JSON.stringify({ error: { code: "upstream_down" } })); return; }
    const title = /Write the lesson: (.+)/.exec(user)?.[1] ?? "Meet your computer";
    const content = system.startsWith("You plan") ? "1. The keyboard\n2. The mouse"
      : `TITLE: ${title}\n\n# What you will learn\n- name the **main parts**\n\n# ${title}\n${"You will use this part every day at work. ".repeat(8)}\n\nEND OF LESSON`;
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }));
  });
});
before(() => new Promise((resolve) => standIn.listen(STAND_IN, resolve)));
after(() => new Promise((resolve) => standIn.close(resolve)));
const ctx = useApp({ GRANDPA_API_KEY: "gpa_test_key", GRANDPA_API_URL: `http://localhost:${STAND_IN}/v1` });
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
const lessons = () => testDb("SELECT l.title, l.status, l.body, l.minutes, m.title AS module FROM lesson l JOIN module m ON m.id = l.\"moduleId\" ORDER BY l.sort");
let classId;

test("a lecturer generates one lesson, reads it, and publishes it", async () => {
  classId = await setUpClass(ctx);
  const leo = await as(ctx, PEOPLE.lecturer);
  await leo.goto(`${URL_BASE}/teach/${classId}/content`);
  await leo.click('a:has-text("Generate lessons")');
  await leo.waitForURL(/\/content\/generate$/);
  await leo.fill("#m-topic", "Parts of a computer");
  await leo.fill("#m-new", "Week 1");
  await shot(leo, "lesson-maker");
  await leo.click('button:has-text("Generate")');
  await leo.locator('.notice.ok:has-text("Students cannot see it yet")').waitFor();
  await shot(leo, "lesson-maker-done");
  assert.deepEqual((await lessons()).map(({ body, ...l }) => l), [{ title: "Meet your computer", status: "DRAFT", minutes: 30, module: "Week 1" }]);
  assert.ok(!asked.join().includes(PEOPLE.lecturer.name) && !asked.join().includes(PEOPLE.ama.name), "nobody's name is sent");
  await leo.click('a:has-text("Read and edit")');
  await leo.waitForURL(/\/content\/[^/]+$/);
  assert.match(await leo.inputValue("#body"), /^# What you will learn\n- name the \*\*main parts\*\*/);
  assert.doesNotMatch(await leo.inputValue("#body"), /END OF LESSON|TITLE:/);
  await submit(leo, 'button:has-text("Publish to students")');
  assert.equal((await lessons())[0].status, "PUBLISHED");
  assert.deepEqual(leo.problems, []);
  await leo.context().close();
});

test("several lessons are planned and written in order, and those finished are kept when Grandpa AI stops", async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/content/generate`);
  await leo.fill("#m-topic", "Using a computer");
  await leo.selectOption("#m-count", "2");
  await leo.click('button:has-text("Generate")');
  await leo.locator('.notice.ok:has-text("2 lessons are saved")').waitFor();
  assert.deepEqual((await lessons()).map((l) => [l.title, l.status, l.module]), [["Meet your computer", "PUBLISHED", "Week 1"], ["The keyboard", "DRAFT", "Week 1"], ["The mouse", "DRAFT", "Week 1"]]);
  assert.match(asked.at(-1), /do not cover them here: The keyboard/);

  failAfter = asked.length + 2;
  await leo.click('button:has-text("Generate")');
  await leo.locator('.notice.error:has-text("could not answer just now")').waitFor();
  await leo.locator('.notice.ok:has-text("The lesson is saved")').waitFor();
  assert.equal((await lessons()).length, 4);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM app_error WHERE message LIKE '%503 upstream_down%'"))[0].n, 1, "the reason is under System health");
  await leo.context().close();
});

test("students and other lecturers cannot open it", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  assert.equal((await ama.goto(`${URL_BASE}/teach/${classId}/content/generate`)).status(), 404);
  await ama.context().close();
});
