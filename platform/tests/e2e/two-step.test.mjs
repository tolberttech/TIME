// The optional second step at sign-in for staff: a code from an app, or one from paper.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { ADMIN, as, DESK, makeStaff, PEOPLE, person, signIn, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const leo = PEOPLE.lecturer;
const at = (page) => new URL(page.url()).pathname;
let key, paper;

function code(steps = 0) {
  const bits = [...key.replace(/\s/g, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + steps));
  const h = createHmac("sha1", secret).update(counter).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
}
const wrong = () => (code() === "000000" || code(1) === "000000" || code(-1) === "000000" ? "111111" : "000000");
// Types a code on a freshly opened page, and waits until the person is where they should be.
async function enter(page, value, to = "/dashboard") {
  await page.goto(`${URL_BASE}/sign-in/code`);
  await page.fill("#code", value);
  await submit(page, 'button:has-text("Continue")');
  await page.waitForURL((u) => u.pathname === to);
  if (to.startsWith("/sign-in")) await page.locator(".notice.error").waitFor();
}
const signInToCode = async (page, who) => { await signIn(page, who); await page.waitForURL("**/sign-in/code"); };
const fresh = () => testDb('UPDATE two_step SET "lastStep" = 0, tries = 0');

test("staff set it up with their password and a first code, and get paper codes once", async () => {
  await makeStaff(ctx, leo, "LECTURER");
  const other = await as(ctx, leo, DESK);
  const page = await as(ctx, leo, DESK);
  await page.goto(`${URL_BASE}/account/two-step`);
  await page.fill("#password", "not-the-password");
  await submit(page, 'button:text-is("Start")');
  await page.locator('.notice.error:has-text("not correct")').waitFor();
  await page.fill("#password", leo.password);
  await submit(page, 'button:text-is("Start")');
  key = await page.locator(".setup-key").innerText();
  assert.equal(await page.locator(".qr svg").count(), 1);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/two-step-setup.png`, fullPage: true });
  await page.fill("#code", wrong());
  await page.click('button:text-is("Turn on")');
  await page.locator('.notice.error:has-text("That code is not right")').waitFor();
  assert.equal((await testDb('SELECT count("twoStepAt")::int AS n FROM "user"'))[0].n, 0);
  await page.fill("#code", code());
  await page.click('button:text-is("Turn on")');
  await page.locator('h2:has-text("Write these codes on paper now")').waitFor();
  paper = await page.locator(".paper-codes li").allInnerTexts();
  assert.equal(paper.length, 8);
  const [row] = await testDb("SELECT secret, codes FROM two_step");
  assert.ok(!row.secret.includes(key.replace(/\s/g, "")) && !row.codes.some((c) => paper.includes(c)), "neither is kept readable");
  await page.goto(`${URL_BASE}/dashboard`);
  assert.equal(at(page), "/dashboard", "this device stays signed in");
  await other.goto(`${URL_BASE}/dashboard`);
  assert.equal(at(other), "/sign-in", "every other one is signed out");
  await page.goto(`${URL_BASE}/account/two-step`);
  assert.equal(await page.locator(".setup-key").count(), 0, "the key is never shown again");
  assert.deepEqual(page.problems, []);
  await page.context().close(); await other.context().close();
});

test("the password alone opens nothing; a code works once", async () => {
  await fresh();
  const page = await person(ctx, DESK);
  await signInToCode(page, leo);
  assert.equal(at(page), "/sign-in/code");
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/two-step-code.png` });
  for (const p of ["/dashboard", "/teach", "/account/settings", "/account/two-step"]) { await page.goto(URL_BASE + p); assert.equal(at(page), "/sign-in", p); }
  assert.equal((await page.request.get(`${URL_BASE}/api/class-times`)).status(), 401);
  await enter(page, wrong(), "/sign-in/code");
  await page.locator('.notice.error:has-text("That code is not right")').waitFor();
  const used = code();
  await enter(page, used);
  assert.equal(at(page), "/dashboard");
  const second = await person(ctx, DESK);
  await signInToCode(second, leo);
  await enter(second, used, "/sign-in/code");
  assert.equal(at(second), "/sign-in/code", "the same code does not work again");
  await enter(second, paper[0].toLowerCase(), "/account/two-step");
  assert.equal(at(second), "/account/two-step");
  await second.locator('.notice.ok:has-text("7 left")').waitFor();
  const third = await person(ctx, DESK);
  await signInToCode(third, leo);
  await enter(third, paper[0], "/sign-in/code");
  assert.equal(at(third), "/sign-in/code", "nor does the same paper code");
  for (const p of [page, second, third]) await p.context().close();
});

test("five wrong codes end the sign-in, a right one is refused for a while, and the owner is told", async () => {
  await fresh();
  const page = await person(ctx, DESK);
  await signInToCode(page, leo);
  for (let i = 0; i < 5; i++) await enter(page, wrong(), i < 4 ? "/sign-in/code" : "/sign-in");
  assert.equal(at(page), "/sign-in");
  await page.locator('.notice.error:has-text("Too many wrong codes")').waitFor();
  await signInToCode(page, leo);
  await enter(page, code(1), "/sign-in");
  assert.equal(at(page), "/sign-in");
  assert.equal((await testDb(`SELECT count(*)::int AS n FROM notification WHERE title = 'Wrong codes were entered for your account'`))[0].n, 1);
  // Left waiting too long, a sign-in without its code is over.
  await fresh();
  await signInToCode(page, leo);
  await testDb(`UPDATE session SET "createdAt" = now() - interval '20 minutes' WHERE "codeAt" IS NULL AND "userId" = (SELECT "userId" FROM two_step)`);
  await page.goto(`${URL_BASE}/sign-in/code`);
  assert.equal(at(page), "/sign-in");
  await page.context().close();
});

test("changing the password keeps this device in, and an administrator can turn the second step off", async () => {
  await fresh();
  const page = await person(ctx, DESK);
  await signInToCode(page, leo);
  await enter(page, code());
  await page.goto(`${URL_BASE}/account/settings`);
  await page.fill("#current", leo.password);
  await page.fill("#next", "forty-green-canoes");
  await page.fill("#repeat", "forty-green-canoes");
  await submit(page, 'button:has-text("Change password")');
  await page.locator('.notice.ok:has-text("Your password has been changed")').waitFor();

  const admin = await as(ctx, ADMIN, DESK);
  const [{ id }] = await testDb('SELECT "userId" AS id FROM two_step');
  await admin.goto(`${URL_BASE}/admin/users/${id}/password`);
  await submit(admin, 'button:has-text("Turn off the second step")');
  await admin.locator('.notice.ok:has-text("password only")').waitFor();
  await page.goto(`${URL_BASE}/notifications`);
  await page.locator("text=The second step at sign-in was turned off").waitFor();
  const again = await person(ctx, DESK);
  await signIn(again, { ...leo, password: "forty-green-canoes" });
  await again.waitForURL("**/dashboard");
  const log = (await testDb(`SELECT action FROM audit_log WHERE action LIKE 'auth.two_step%' ORDER BY "createdAt"`)).map((l) => l.action);
  assert.deepEqual(log, ["auth.two_step_on", "auth.two_step_off"]);
  for (const p of [page, admin, again]) { assert.deepEqual(p.problems, []); await p.context().close(); }
});

test("it is not offered to students", async () => {
  const ama = await person(ctx);
  await signUp(ama, PEOPLE.ama);
  await ama.goto(`${URL_BASE}/account/two-step`);
  assert.equal(at(ama), "/account/settings");
  assert.equal(await ama.locator('h2:has-text("Second step")').count(), 0);
  await ama.context().close();
});
