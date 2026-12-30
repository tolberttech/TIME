// Where an account is signed in: a new device is told to the owner, and a lost one can be signed out.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DESK, person, signIn, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const ama = { name: "Ama Kollie", email: "ama@example.test", password: "student-password-1" };
const NEWS = `SELECT title, body, href FROM notification WHERE title LIKE 'Your account was signed in%'`;
const isIn = async (page) => { await page.goto(`${URL_BASE}/account/settings`); return new URL(page.url()).pathname === "/account/settings"; };
let phone, laptop;

test("a password anyone would guess is refused, with what to do instead", async () => {
  phone = await person(ctx);
  for (const password of ["1234567890", "AmaKollie2026"]) {
    await signUp(phone, { ...ama, password });
    await phone.locator('.notice.error:has-text("too easy to guess")').waitFor();
  }
  await signUp(phone, ama);
  await phone.waitForURL("**/dashboard");
  assert.deepEqual(await testDb(NEWS), []);
});

test("signing in on a new device tells the owner, and only the first time", async () => {
  laptop = await person(ctx, DESK);
  await signIn(laptop, ama, { known: false });
  const news = await testDb(NEWS);
  assert.equal(news.length, 1);
  assert.match(news[0].body, /^Chrome on Linux computer, \d+ \w+ \d{4}.*If this was not you/);
  assert.equal(news[0].href, "/account/settings#devices");
  // The same laptop again: nothing new to say.
  await laptop.goto(`${URL_BASE}/sign-in`);
  await laptop.context().clearCookies({ name: /session/ });
  await signIn(laptop, ama, { known: false });
  assert.equal((await testDb(NEWS)).length, 1);
  assert.deepEqual((await testDb('SELECT "ipAddress" FROM session WHERE "ipAddress" IS NOT NULL')), [], "no internet address is kept");
});

test("a lost phone is signed out from another device", async () => {
  assert.ok(await isIn(phone)); assert.ok(await isIn(laptop));
  const list = laptop.locator("#devices");
  assert.equal(await list.locator("li").count(), 3);
  assert.equal(await list.locator('li:has-text("This device") button').count(), 0);
  if (process.env.SHOT_DIR) await list.screenshot({ path: `${process.env.SHOT_DIR}/devices.png` });
  // The phone's sign-in is the oldest, so it is last.
  await list.locator("li").last().locator("button").click();
  await laptop.locator('.notice.ok:has-text("has been signed out")').waitFor();
  assert.ok(!(await isIn(phone)), "the phone is out at once");
  assert.ok(await isIn(laptop), "the laptop stays in");
  await signIn(phone, ama);
  await laptop.goto(`${URL_BASE}/account/settings`);
  await submit(laptop, 'button:has-text("Sign out everywhere else")');
  await laptop.locator('.notice.ok:has-text("2 devices have")').waitFor();
  assert.ok(!(await isIn(phone))); assert.ok(await isIn(laptop));
  assert.deepEqual(laptop.problems, []);
});

test("nobody can sign out another person's device", async () => {
  const ben = await person(ctx);
  await signUp(ben, { name: "Ben Dolo", email: "ben@example.test", password: "student-password-2" });
  const other = await person(ctx);
  await signIn(other, { email: "ben@example.test", password: "student-password-2" });
  const [{ id }] = await testDb(`SELECT s.id FROM session s JOIN "user" u ON u.id = s."userId" WHERE u.email = $1 LIMIT 1`, [ama.email]);
  await ben.goto(`${URL_BASE}/account/settings`);
  await ben.locator('#devices input[name="session"]').first().evaluate((el, v) => { el.value = v; }, id);
  await submit(ben, "#devices li button");
  await ben.locator('.notice.ok:has-text("already signed out")').waitFor();
  assert.ok(await isIn(laptop));
});
