// "Listen" reads a lesson aloud, piece by piece: with the browser's voice, and inside the app with the phone's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
let lesson;

// A voice that says nothing until the test tells it that a piece is finished.
const fakeVoice = () => {
  window.said = [];
  let now = null;
  window.finish = () => { const u = now; now = null; u?.onend?.({}); };
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(text) { this.text = text; } } });
  Object.defineProperty(window, "speechSynthesis", { value: { speak: (u) => { window.said.push(`${u.text}@${u.rate}`); now = u; }, cancel: () => { now = null; } } });
};

test("a lesson is read piece by piece, pauses, goes on slower, and marks its place", async () => {
  const classId = await setUpClass(ctx);
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('m1', $1, 'Week 1', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, "publishedAt", "updatedAt") VALUES ('l1', 'm1', 'The cash book', 'ONLINE', $1, 'PUBLISHED', 1, now(), now())`, ["# What it is\nIt lists **payments**. Write each one down.\n\n- Money in\n- Money out"]);
  lesson = `${URL_BASE}/learn/${classId}/l1`;
  const ama = await as(ctx, PEOPLE.ama);
  await ama.addInitScript(fakeVoice);
  await ama.goto(lesson);
  await ama.click('button:has-text("Listen")');
  const said = () => ama.evaluate(() => window.said);
  const place = () => ama.locator(".being-read").innerText();
  assert.deepEqual(await said(), ["What it is@1"]);
  await ama.evaluate(() => window.finish());
  await shot(ama, "listen");
  assert.match(await place(), /^It lists payments/);
  await ama.evaluate(() => window.finish());
  await ama.click('button:has-text("Pause")');
  await ama.click('button:has-text("Slower")');
  await ama.click('button:has-text("Go on")');
  assert.deepEqual(await said(), ["What it is@1", "It lists payments.@1", "Write each one down.@1", "Write each one down.@0.75"]);
  for (const next of ["Money in", "Money out"]) { await ama.evaluate(() => window.finish()); assert.equal(await place(), next); }
  await ama.evaluate(() => window.finish());
  await ama.locator('button:has-text("Listen")').waitFor();
  assert.equal(await ama.locator(".being-read").count(), 0);
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
});

test("inside the app the phone's voice reads; an older app shows no button, and a phone with no voice says so", async () => {
  const inApp = async (version, voice) => {
    const page = await as(ctx, PEOPLE.ama);
    await page.addInitScript(([v, has]) => {
      Object.defineProperty(navigator, "userAgent", { get: () => `Android TIMELearningApp/${v}` });
      delete Window.prototype.speechSynthesis; delete window.speechSynthesis;
      window.heard = [];
      window.TIMEApp = { onmessage: null, postMessage(text) {
        const m = JSON.parse(text);
        if (m.type === "speak") { window.heard.push(m.text); setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: "spoke", id: m.id, ok: has }) }), 5); }
      } };
    }, [version, voice]);
    await page.goto(lesson);
    return page;
  };
  const good = await inApp("1.4.0", true);
  await good.click('button:has-text("Listen")');
  await good.waitForFunction(() => window.heard.length === 5);
  await good.locator('button:has-text("Listen")').waitFor();
  assert.deepEqual(await good.evaluate(() => window.heard), ["What it is", "It lists payments.", "Write each one down.", "Money in", "Money out"]);
  await good.context().close();
  const mute = await inApp("1.4.0", false);
  await mute.click('button:has-text("Listen")');
  await mute.locator("text=This phone has no reading voice").waitFor();
  await mute.context().close();
  const old = await inApp("1.3.0", true);
  await old.locator(".lesson-body").waitFor();
  await old.waitForLoadState("networkidle");
  assert.equal(await old.locator(".listen").count(), 0);
  await old.context().close();
});

test("the words of a lesson can be made bigger, and stay so on the next visit", async () => {
  const ama = await as(ctx, PEOPLE.ama);
  await ama.goto(lesson);
  const height = () => ama.locator(".lesson-body p").first().evaluate((e) => e.getBoundingClientRect().height);
  const small = await height();
  await ama.click('button:has-text("Bigger words")');
  await ama.click('button:has-text("Even bigger")');
  assert.ok((await height()) > small * 1.3);
  await ama.reload();
  await ama.locator('button:has-text("Normal words")').waitFor();
  assert.ok((await height()) > small * 1.3);
  assert.ok(await ama.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing runs off the side");
  await shot(ama, "bigger-words");
  await ama.click('button:has-text("Normal words")');
  assert.equal(await height(), small);
  assert.deepEqual(ama.problems, []);
  await ama.context().close();
});
