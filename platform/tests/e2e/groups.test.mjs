// Official group chats: all students and all lecturers belong by themselves, and an administrator
// makes other groups, adds anybody, and keeps them in order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ADMIN, as, DESK, PEOPLE, setUpClass, signUp, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const ctx = useApp();
const { ama, ben, lecturer } = PEOPLE;
const newcomer = { name: "Nora Newcomer", email: "nora@example.test", password: "student-password-9" };
const idOf = async (p) => (await testDb('SELECT id FROM "user" WHERE email = $1', [p.email]))[0].id;
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const names = (page) => page.locator(".inbox").innerText();
const write = async (page, text) => { await page.fill("#reply", text); await page.click(".composer .send"); await page.locator(`.bubble.mine:not(.waiting):has-text("${text}")`).waitFor(); };

test("students and lecturers each have a group they are in from the start", async () => {
  await setUpClass(ctx);
  const a = await as(ctx, ama), leo = await as(ctx, lecturer, DESK), admin = await as(ctx, ADMIN, DESK);
  await a.goto(`${URL_BASE}/messages`);
  assert.match(await names(a), /TIME Students/);
  assert.doesNotMatch(await names(a), /TIME Lecturers/);
  assert.equal(await a.locator('a:has-text("Group chats")').count(), 0);
  await leo.goto(`${URL_BASE}/messages`);
  assert.match(await names(leo), /TIME Lecturers/);
  assert.doesNotMatch(await names(leo), /TIME Students/);
  // Not in it: not found, and nothing can be written.
  assert.equal((await a.goto(`${URL_BASE}/messages/group-lecturers`)).status(), 404);
  assert.equal((await a.request.post(`${URL_BASE}/api/messages`, { data: { conversationId: "group-lecturers", body: "Hello", clientId: "abcdefgh1" } })).status(), 404);
  // A message reaches every student, also one who has never opened Messages.
  await a.goto(`${URL_BASE}/messages/group-students`);
  assert.equal(await a.locator('summary[title="Call this group"]').count(), 0, "a student cannot ring everyone");
  await write(a, "Good morning, students");
  const b = await as(ctx, ben);
  await b.goto(`${URL_BASE}/messages`);
  await b.click('.inbox li.unread a:has-text("TIME Students")');
  await b.locator('.bubble:has-text("Good morning, students")').waitFor();
  assert.equal(await b.locator('.bubble-time button:has-text("Remove")').count(), 0);
  await shot(b, "group-student");
  // The administrator removes it for everyone.
  await admin.goto(`${URL_BASE}/messages/group-students`);
  admin.once("dialog", (d) => d.accept());
  await admin.locator('.msg:has-text("Good morning, students") button:has-text("Remove")').click();
  await admin.locator('.bubble:has-text("This message was removed")').waitFor();
  await b.reload();
  assert.equal(await b.locator('.bubble:has-text("Good morning, students")').count(), 0);
  for (const p of [a, b, leo, admin]) await p.context().close();
});

test("an administrator makes a group, adds anybody, removes them, and only staff can write", async () => {
  const admin = await as(ctx, ADMIN, DESK);
  await admin.goto(`${URL_BASE}/messages`);
  await admin.click('a:has-text("Group chats")');
  await admin.waitForURL(/\/messages\/groups$/);
  await shot(admin, "groups");
  await admin.click('a:has-text("New group")');
  await admin.waitForURL(/\/groups\/new/);
  await admin.fill("#g-title", "Graduation team");
  await submit(admin, 'button:has-text("Create group")');
  assert.match(await admin.locator(".notice.error").innerText(), /Choose at least one person/);
  await admin.fill("#g-title", "Graduation team");
  await admin.fill("#people-search", ama.name);
  await admin.check(`.picker-list label:has-text("${ama.name}") input`);
  await admin.fill("#people-search", lecturer.name);
  await admin.check(`.picker-list label:has-text("${lecturer.name}") input`);
  await shot(admin, "group-new");
  await admin.click('button:has-text("Create group")');
  await admin.waitForURL((u) => /\/messages\/(?!groups)/.test(u.pathname));
  const id = new URL(admin.url()).pathname.split("/").pop();
  await write(admin, "Welcome to the team");

  const a = await as(ctx, ama);
  await a.goto(`${URL_BASE}/notifications`);
  await a.locator('text=You were added to Graduation team').first().waitFor();
  await a.goto(`${URL_BASE}/messages/${id}`);
  await write(a, "Thank you");
  // Staff can call the group, and a student can join that call.
  await admin.click('summary[title="Call this group"]');
  await admin.click('button:has-text("Voice call")');
  await admin.locator('.room-call a:has-text("Join")').waitFor();
  await a.reload();
  await a.locator('.room-call a:has-text("Join")').waitFor();
  const b = await as(ctx, ben);
  assert.equal((await b.goto(`${URL_BASE}/messages/${id}`)).status(), 404);
  // Only administrators manage groups.
  for (const path of ["groups", "groups/new", `groups/${id}`]) {
    await a.goto(`${URL_BASE}/messages/${path}`);
    assert.equal(await a.locator('h1:has-text("Group chats"), h1:has-text("New group"), h1:has-text("Graduation team")').count(), 0);
  }

  // Add Ben later, let only staff write, and take Ama out.
  await admin.goto(`${URL_BASE}/messages/${id}`);
  await admin.click('a:has-text("Manage")');
  await admin.waitForURL(new RegExp(`/groups/${id}`));
  await admin.fill("#people-search", ben.name);
  await admin.check(`.picker-list label:has-text("${ben.name}") input`);
  await submit(admin, 'button:has-text("Add to the group")');
  assert.match(await admin.locator(".notice.ok").innerText(), /Added 1 person/);
  await shot(admin, "group-manage");
  await admin.check('input[name="locked"]');
  await submit(admin, 'section:has-text("Settings") button:has-text("Save")');
  await b.goto(`${URL_BASE}/messages/${id}`);
  await b.locator('text=Only staff can write in this group').waitFor();
  assert.equal((await b.request.post(`${URL_BASE}/api/messages`, { data: { conversationId: id, body: "Sneaky", clientId: "abcdefgh2" } })).status(), 403);
  await submit(admin, `li:has-text("${ama.name}") button:has-text("Remove")`);
  assert.equal((await a.goto(`${URL_BASE}/messages/${id}`)).status(), 404);

  // Deleted for everyone, after a tick.
  await admin.click('summary:has-text("Delete this group")');
  await admin.check('input[name="sure"]');
  await admin.click('button:has-text("Delete the group")');
  await admin.waitForURL(/\/messages\/groups\?/);
  assert.equal((await b.goto(`${URL_BASE}/messages/${id}`)).status(), 404);
  assert.equal((await testDb(`SELECT count(*)::int AS n FROM audit_log WHERE action LIKE 'messages.group_%' AND "entityId" = $1`, [id]))[0].n, 5);
  for (const p of [a, b, admin]) await p.context().close();
});

test("the students' group follows people's roles, and someone taken out stays out", async () => {
  const members = async (group) => (await testDb('SELECT u.email FROM conversation_member m JOIN "user" u ON u.id = m."userId" WHERE m."conversationId" = $1', [group])).map((r) => r.email);
  const admin = await as(ctx, ADMIN, DESK);
  const fresh = await (await ctx.browser.newContext()).newPage();
  await signUp(fresh, newcomer);
  await fresh.context().close();
  await admin.goto(`${URL_BASE}/messages/groups/group-students`);
  assert.ok((await members("group-students")).includes(newcomer.email));
  assert.equal(await admin.locator('summary:has-text("Delete this group")').count(), 0);
  await submit(admin, `li:has-text("${ben.name}") button:has-text("Remove")`);
  await admin.reload();
  assert.ok(!(await members("group-students")).includes(ben.email));
  const b = await as(ctx, ben);
  await b.goto(`${URL_BASE}/messages`);
  assert.doesNotMatch(await names(b), /TIME Students/);
  // A student who becomes a lecturer changes groups.
  await testDb(`UPDATE "user" SET role = 'LECTURER' WHERE id = $1`, [await idOf(newcomer)]);
  await admin.goto(`${URL_BASE}/messages/groups`);
  assert.ok(!(await members("group-students")).includes(newcomer.email));
  assert.ok((await members("group-lecturers")).includes(newcomer.email));
  await b.context().close(); await admin.context().close();
});
