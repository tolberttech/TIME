// Password guessing across many accounts, and opening accounts by the hundred, are stopped; people who share
// a connection with it, on a device they used before, are not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DESK, PEOPLE, person, signIn, signUp, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { ama, ben } = PEOPLE;
const at = (page) => new URL(page.url()).pathname;
// Everyone in this test shares one connection, unless said otherwise.
async function from(address) {
  const page = await person(ctx, DESK);
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": address });
  return page;
}
const fill = (name) => testDb("UPDATE tries SET count = $1 WHERE count > 0", [name]);

test("wrong passwords on many accounts from one connection are stopped", async () => {
  for (const who of [ama, ben]) { const p = await from("192.0.2.9"); await signUp(p, who); assert.equal(at(p), "/dashboard"); await p.context().close(); }
  await testDb("DELETE FROM tries");
  const bad = await from("192.0.2.1");
  await signIn(bad, { email: "nobody@example.test", password: "a-common-password" }, { known: false });
  await bad.locator('.notice.error:has-text("not correct")').waitFor();
  const rows = await testDb("SELECT key, count FROM tries");
  assert.deepEqual(rows.map((r) => r.count), [1, 1]);
  assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.key)), "neither the address nor the account can be read");
  await fill(60);
  await signIn(bad, { email: "another@example.test", password: "a-common-password" }, { known: false });
  await bad.locator('.notice.error:has-text("Too many wrong passwords from this internet connection")').waitFor();
  // Even the right password does not get a new device in from there...
  await signIn(bad, ama, { known: false });
  assert.equal(at(bad), "/sign-in");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM audit_log WHERE action = 'auth.many_wrong'"))[0].n, 1, "written down once");
  // ...but her own phone on the same connection does, and so does anyone on another one.
  const own = await from("192.0.2.1");
  await signIn(own, ama);
  assert.equal(at(own), "/dashboard");
  const elsewhere = await from("198.51.100.7");
  await signIn(elsewhere, ben, { known: false });
  assert.equal(at(elsewhere), "/dashboard");
  for (const p of [bad, own, elsewhere]) await p.context().close();
});

test("signing in with the right password uses up nothing", async () => {
  await testDb("DELETE FROM tries");
  for (let i = 0; i < 3; i++) { const p = await from("192.0.2.2"); await signIn(p, ben, { known: false }); assert.equal(at(p), "/dashboard"); await p.context().close(); }
  assert.deepEqual((await testDb("SELECT count FROM tries")).map((r) => r.count), [0, 0]);
});

test("many guesses for one account at the same moment do not give more tries", async () => {
  await testDb("DELETE FROM tries"); await testDb("DELETE FROM audit_log WHERE action = 'auth.sign_in_failed'");
  const pages = await Promise.all(Array.from({ length: 9 }, (_, i) => from(`203.0.113.${i}`)));
  await Promise.all(pages.map(async (p) => { await p.goto(`${URL_BASE}/sign-in`); await p.fill("#email", ben.email); await p.fill("#password", "wrong-password-here"); }));
  await Promise.all(pages.map((p) => p.click("form.form button[type=submit]")));
  await Promise.all(pages.map((p) => p.locator(".notice.error").waitFor()));
  const [{ n }] = await testDb("SELECT count(*)::int AS n FROM audit_log WHERE action = 'auth.sign_in_failed'");
  assert.equal(n, 5, "five were looked at, the others were refused");
  await Promise.all(pages.map((p) => p.context().close()));
});

test("accounts cannot be opened by the hundred, and old counts are deleted", async () => {
  await testDb("DELETE FROM tries");
  const one = await from("192.0.2.3");
  await signUp(one, { name: "First Person", email: "first@example.test", password: "seven-green-canoes" });
  assert.equal(at(one), "/dashboard");
  await fill(100);
  const more = await from("192.0.2.3");
  await signUp(more, { name: "Next Person", email: "next@example.test", password: "seven-green-canoes" });
  await more.locator('.notice.error:has-text("Many accounts were opened")').waitFor();
  assert.equal(await more.inputValue("#name"), "Next Person", "what was typed is kept");
  assert.equal((await testDb(`SELECT count(*)::int AS n FROM "user" WHERE email = 'next@example.test'`))[0].n, 0);
  const other = await from("198.51.100.8");
  await signUp(other, { name: "Next Person", email: "next@example.test", password: "seven-green-canoes" });
  assert.equal(at(other), "/dashboard");
  await testDb("UPDATE tries SET until = now() - interval '2 hours' WHERE count > 50");
  await fetch(`${URL_BASE}/api/reminders`);
  assert.equal((await testDb("SELECT count(*)::int AS n FROM tries WHERE count > 50"))[0].n, 0);
  for (const p of [one, more, other]) await p.context().close();
});
