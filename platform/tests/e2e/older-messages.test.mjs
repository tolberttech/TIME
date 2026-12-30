// Long chats: earlier messages can be opened, what is being read stays in place, and a pinned message is
// shown however old it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, PEOPLE, person, setUpClass, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const LIVE = { timeout: 15_000 };
const more = 'button:has-text("Show earlier messages")';
let classId, leo, ama, direct;

test("a class chat opens on the newest messages; earlier ones come a page at a time", async () => {
  classId = await setUpClass(ctx);
  const id = async (p) => (await testDb('SELECT id FROM "user" WHERE email = $1', [p.email]))[0].id;
  leo = await id(PEOPLE.lecturer); ama = await id(PEOPLE.ama);
  await testDb(`INSERT INTO class_chat_message (id, "classId", "authorId", body, "createdAt", "updatedAt", "pinnedAt")
    SELECT 'c' || lpad(n::text, 4, '0'), $1, $2, 'Class message ' || n || '.', now() - interval '2 days' + n * interval '1 minute', now() - interval '1 day', CASE WHEN n = 5 THEN now() END FROM generate_series(1, 320) n`, [classId, leo]);
  const page = await as(ctx, PEOPLE.ama);
  await page.goto(`${URL_BASE}/classroom/${classId}`);
  await page.locator('.room-text:text-is("Class message 320.")').waitFor();
  assert.equal(await page.locator(".room-msg").count(), 150);
  await page.locator('.room-pin:has-text("Class message 5.")').waitFor();
  const first = page.locator("#chat-c0171");
  await first.scrollIntoViewIfNeeded();
  await page.locator(".room-log").evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
  const before = await first.evaluate((el) => el.getBoundingClientRect().top);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/older-messages.png` });
  await page.click(more);
  await page.locator("#chat-c0021").waitFor({ state: "attached" });
  assert.equal(await page.locator(".room-msg").count(), 300);
  assert.ok(Math.abs((await first.evaluate((el) => el.getBoundingClientRect().top)) - before) < 60, "the message being read did not jump");
  // Tapping the pinned message goes and finds it.
  await page.click(".room-pin-text");
  await page.locator("#chat-c0005").waitFor(LIVE);
  await page.waitForFunction(() => { const r = document.getElementById("chat-c0005").getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; });
  assert.equal(await page.locator(".room-msg").count(), 320);
  assert.equal(await page.locator(more).count(), 0);
  assert.equal(await page.locator(".room-day").count(), new Set(await page.locator(".room-day").allInnerTexts()).size, "each day is named once");
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("unpinning a message that is too old to be on the screen clears it from the top", async () => {
  const page = await as(ctx, PEOPLE.lecturer);
  await page.goto(`${URL_BASE}/classroom/${classId}`);
  await page.click('.room-pin button:has-text("Unpin")');
  await page.locator(".room-pin").waitFor({ state: "detached", ...LIVE });
  assert.equal(await page.locator(".room-msg").count(), 150, "it is not put among the new ones");
  await page.context().close();
});

test("a private conversation does the same, and new messages do not pull a reader down", async () => {
  direct = "conv-old";
  const [{ columns }] = await testDb(`SELECT string_agg(column_name, ',') AS columns FROM information_schema.columns WHERE table_name = 'conversation' AND is_nullable = 'NO' AND column_default IS NULL`);
  const values = columns.split(",").map((c) => (c === "id" ? "'conv-old'" : /At$/.test(c) ? "now()" : `'${leo}'`));
  await testDb(`INSERT INTO conversation (${columns.split(",").map((c) => `"${c}"`).join(",")}) VALUES (${values.join(",")})`);
  await testDb(`INSERT INTO conversation_member ("conversationId", "userId", unread) VALUES ('conv-old', $1, 0), ('conv-old', $2, 0)`, [leo, ama]);
  const say = (from, to, who) => testDb(`INSERT INTO conversation_message (id, "conversationId", "authorId", body, "createdAt") SELECT 'd' || lpad(n::text, 4, '0'), 'conv-old', $1, 'Private ' || n || '.', now() - interval '1 day' + n * interval '1 minute' FROM generate_series($2::int, $3::int) n`, [who, from, to]);
  await say(1, 250, leo);
  const page = await as(ctx, PEOPLE.ama);
  await page.goto(`${URL_BASE}/messages/conv-old`);
  const text = (n) => page.locator(`.bubble-text:text-is("Private ${n}.")`);
  await text(250).waitFor();
  assert.equal(await page.locator(".bubble").count(), 200);
  await page.locator(".thread").evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
  await page.click(more);
  await text(1).waitFor({ state: "attached" });
  assert.equal(await page.locator(".bubble").count(), 250);
  assert.equal(await page.locator(more).count(), 0);
  // While she reads, three more arrive: none is lost where the two lists meet, and she stays where she is.
  await say(251, 253, leo);
  await text(253).waitFor({ state: "attached", ...LIVE });
  assert.equal(await page.locator(".bubble").count(), 253);
  assert.equal(await page.evaluate(() => { const t = document.querySelector(".thread"); return t.scrollHeight - t.scrollTop - t.clientHeight > 300; }), true);
  await page.click('button:has-text("New messages")');
  await page.waitForFunction(() => { const t = document.querySelector(".thread"); return t.scrollHeight - t.scrollTop - t.clientHeight < 80; });
  await page.locator('button:has-text("New messages")').waitFor({ state: "detached" });
  // Her own message always brings her to the end.
  await page.locator(".thread").evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
  await page.fill("#reply", "I have read them all.");
  await page.click('.composer button[type="submit"]');
  await page.waitForFunction(() => { const t = document.querySelector(".thread"); return t.innerText.includes("I have read them all.") && t.scrollHeight - t.scrollTop - t.clientHeight < 80; });
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test("earlier messages are only for those who belong there", async () => {
  const ben = await as(ctx, PEOPLE.ben);
  assert.equal((await ben.request.get(`${URL_BASE}/api/messages/older?id=conv-old&before=d0200`)).status(), 404);
  await testDb(`DELETE FROM enrolment WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)`, [PEOPLE.ben.email]);
  assert.equal((await ben.request.get(`${URL_BASE}/api/classroom/${classId}?before=c0200`)).status(), 403);
  const nobody = await person(ctx);
  for (const p of ["/api/messages/older?id=conv-old&before=d0200", `/api/classroom/${classId}?before=c0200`, "/api/community?before=x"]) assert.equal((await nobody.request.get(URL_BASE + p)).status(), 401, p);
  // A message of another conversation does not open this one's to anybody.
  const ama = await as(ctx, PEOPLE.ama);
  const { messages } = await (await ama.request.get(`${URL_BASE}/api/community?before=c0200`)).json();
  assert.deepEqual(messages, []);
  for (const p of [ben, nobody, ama]) await p.context().close();
});
