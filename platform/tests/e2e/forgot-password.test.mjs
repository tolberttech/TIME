// Someone forgets their password: they ask from the sign-in page, an administrator gives them one, and they
// choose their own before anything opens.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, person, signIn, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { ama, ben } = PEOPLE;
const at = (page) => new URL(page.url()).pathname;
async function ask(page, login) {
  await page.goto(`${URL_BASE}/sign-in`);
  await page.click('a:has-text("Forgot your password?")');
  await page.waitForURL("**/sign-in/help");
  await page.fill("#login", login);
  await submit(page, 'button:has-text("Ask for a new password")');
  await page.locator(".notice").first().waitFor();
  return page.locator(".notice").first().innerText();
}

test("asking says the same whether or not there is an account, and tells the office once", async () => {
  for (const who of [ama, ben]) { const p = await person(ctx); await signUp(p, who); await p.context().close(); }
  await testDb(`UPDATE "user" SET phone = '0777 123 456', "phoneKey" = '+231777123456' WHERE email = $1`, [ama.email]);
  const page = await person(ctx);
  const known = await ask(page, "0777-123-456");
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/forgot.png` });
  assert.equal(await ask(page, "nobody@example.test"), known);
  assert.equal(await ask(page, ama.email), known);
  assert.match(await ask(page, "hello"), /Enter the email address or phone number/);
  assert.equal((await testDb("SELECT 1 FROM notification WHERE title = 'Ama Kollie needs a new password'")).length, 1);
  // Nothing changes for the account: the old password still works, and using it closes the request.
  await ask(page, ben.email);
  await signIn(page, ben);
  assert.equal(at(page), "/dashboard");
  assert.deepEqual((await testDb('SELECT name FROM "user" WHERE "passwordHelpAt" IS NOT NULL')).map((u) => u.name), ["Ama Kollie"]);
  await page.context().close();
});

test("the office gives a password, and nothing opens until the person has chosen their own", async () => {
  // She has tried too often already; a new password must work at once.
  const page = await person(ctx);
  for (let i = 0; i < 6; i++) await signIn(page, { ...ama, password: "not-her-password" });
  assert.match(await page.locator(".notice.error").innerText(), /Too many/);

  const admin = await as(ctx, ADMIN, DESK);
  await admin.click('a:has-text("person needs a new password")');
  await admin.waitForURL("**/admin/users?show=password");
  assert.equal(await admin.locator("tbody tr").count(), 1);
  await admin.click('a:has-text("New password")');
  await admin.waitForURL(/\/password$/);
  assert.match(await admin.locator("main").innerText(), /Contact Ama Kollie yourself on (0777 123 456|\+231 777 123 456|ama@example\.test)/);
  const given = await admin.inputValue("#password");
  assert.match(given, /^([a-z]+-){3}\d\d$/);
  await submit(admin, 'button:has-text("Set password")');
  await admin.locator('.notice.ok:has-text("has a new password")').waitFor();
  await admin.goto(`${URL_BASE}/dashboard`);
  assert.equal(await admin.locator('a:has-text("needs a new password")').count(), 0);

  await signIn(page, { ...ama, password: given });
  await page.waitForURL("**/sign-in/new-password");
  for (const path of ["/dashboard", "/my-classes", "/messages"]) { await page.goto(`${URL_BASE}${path}`); assert.equal(at(page), "/sign-in/new-password", path); }
  assert.equal((await page.request.get(`${URL_BASE}/api/messages/news`)).status(), 401);
  await page.fill("#password", given);
  await submit(page, 'button:has-text("Save and continue")');
  await page.locator('.notice.error:has-text("different from the one you were given")').waitFor();
  await page.fill("#password", "seven-tall-palms");
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/own-password.png` });
  await submit(page, 'button:has-text("Save and continue")');
  await page.waitForURL("**/dashboard?**");
  await page.goto(`${URL_BASE}/sign-in/new-password`);
  assert.equal(at(page), "/dashboard");
  const again = await person(ctx);
  await signIn(again, { ...ama, password: "seven-tall-palms" });
  assert.equal(at(again), "/dashboard");
  const log = JSON.stringify(await testDb("SELECT * FROM audit_log"));
  assert.ok(!log.includes(given) && !log.includes("seven-tall-palms"), "passwords never appear in the log");
  for (const p of [page, admin, again]) await p.context().close();
});
