// Calls inside the platform, with a real LiveKit server on this machine and pretend microphones and
// cameras. It needs LIVEKIT_SERVER (the program's path), and a build made with CALL_TEST_SERVER.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomUUID, verify } from "node:crypto";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { after, before, test } from "node:test";
import { RoomServiceClient } from "livekit-server-sdk";
import { ADMIN, as, DESK, PEOPLE, setUpClass, submit, testDb, URL_BASE, useApp } from "./helpers.mjs";

const server = process.env.LIVEKIT_SERVER;
const skip = server ? false : "LIVEKIT_SERVER is not set";
let livekit, log = "";
// Browsers send sound and picture from this machine's own address, so LiveKit answers there and not on 127.0.0.1.
const address = Object.values(networkInterfaces()).flat().find((n) => n.family === "IPv4" && !n.internal)?.address ?? "127.0.0.1";
if (server) before(() => {
  livekit = spawn(server, ["--dev", "--bind", "0.0.0.0", "--node-ip", address], { stdio: ["ignore", "pipe", "pipe"] });
  for (const out of [livekit.stdout, livekit.stderr]) out.on("data", (d) => { log = (log + d).slice(-60_000); });
});
// When something fails, what LiveKit said is part of the answer.
if (server) after(() => { livekit?.kill(); if (process.env.CI) console.log(log.split("\n").filter((l) => !l.includes("DEBUG") || /ice|candidate/i.test(l)).map((l) => l.slice(0, 400)).join("\n")); });

// A stand-in for Google's notification service: it checks the platform's sign-in and keeps what it is sent.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const GOOGLE = "http://localhost:3122", pushes = [];
// Grandpa AI's stand-in: what it was sent to hear and to write from.
const heard = [], asked = [], refused = new Set();
const google = createServer((req, res) => {
  if (/^\/v1\/(audio|chat)\//.test(req.url)) {
    const chunks = [];
    return void req.on("data", (d) => chunks.push(d)).on("end", () => {
      const whole = Buffer.concat(chunks);
      const listening = req.url.endsWith("/audio/transcriptions");
      if (listening) heard.push(whole); else asked.push(JSON.parse(whole.toString()).messages);
      // Every piece is refused once: the phone sends it again.
      const print = whole.subarray(whole.indexOf("Content-Type")).toString("latin1").slice(0, 2000);
      const refuse = listening && !refused.has(print) && Boolean(refused.add(print));
      res.writeHead(refuse ? 503 : 200, { "Content-Type": "application/json", "X-Grandpa-Request-Cost-Usd": "0.01" });
      res.end(JSON.stringify(refuse ? { error: { code: "unavailable" } } : listening ? { text: "Write every sale in the cash book the same day." } : { choices: [{ message: { content: "- Write every sale in the **cash book** the same day.\n- Check the cash each evening.\n\nTo do:\n- Bring your cash book on Friday." } }] }));
    });
  }
  let body = "";
  req.on("data", (d) => { body += d; }).on("end", () => {
    const answer = (code, json) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(json)); };
    if (req.url === "/token") {
      const [head, claim, signature] = new URLSearchParams(body).get("assertion").split(".");
      const good = verify("RSA-SHA256", Buffer.from(`${head}.${claim}`), publicKey, Buffer.from(signature, "base64url"));
      return good ? answer(200, { access_token: "google-pass", expires_in: 3600 }) : answer(400, {});
    }
    if (req.url !== "/v1/projects/time-test/messages:send" || req.headers.authorization !== "Bearer google-pass") return answer(403, {});
    const { message } = JSON.parse(body);
    pushes.push(message);
    answer(message.token.startsWith("removed") ? 404 : 200, {});
  });
});
if (server) before(() => new Promise((ready) => { google.listen(3122, ready); }));
if (server) after(() => { google.close(); });
const FIREBASE = {
  FIREBASE_TEST_SERVER: GOOGLE,
  FIREBASE_APP_CONFIG: JSON.stringify({ project_info: { project_id: "time-test", project_number: "12" }, client: [{ client_info: { mobilesdk_app_id: "1:12:android:ab", android_client_info: { package_name: "org.timeliberia.learn" } }, api_key: [{ current_key: "public-key" }] }] }, null, 2),
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "time-test", client_email: "ring@time-test", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), token_uri: `${GOOGLE}/token` }, null, 2),
};
const pushed = async (type, token) => { for (let i = 0; i < 50; i++) { const p = pushes.find((m) => m.data.type === type && m.token === token); if (p) return p; await new Promise((r) => { setTimeout(r, 200); }); } throw new Error(`No "${type}" was sent to ${token}: ${JSON.stringify(pushes)}`); };
const ctx = server ? useApp({ ...FIREBASE, GRANDPA_API_KEY: "gpa_test_key", GRANDPA_API_URL: `${GOOGLE}/v1`, LIVEKIT_URL: "ws://localhost:7880", LIVEKIT_API_KEY: "devkey", LIVEKIT_API_SECRET: "secret" }, { browserArgs: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }) : {};
const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };
const idOf = async (p) => (await testDb('SELECT id FROM "user" WHERE email = $1', [p.email]))[0].id;
const open = async () => (await testDb('SELECT count(*)::int AS n FROM class_call WHERE "endedAt" IS NULL'))[0].n;
// Sound or picture is really arriving from the other person.
const receiving = (page, kind) => page.waitForFunction((k) => {
  const els = [...document.querySelectorAll(k === "audio" ? ".call-screen audio" : ".call-people li:not(.mine) video")];
  return els.some((el) => el.currentTime > 0.3 && el.srcObject?.getTracks().some((t) => t.readyState === "live" && !t.muted));
}, kind, { timeout: 25_000 }).catch(async (e) => { throw new Error(`${kind} did not arrive. The screen says: ${await page.locator("body").innerText()}`, { cause: e }); });
let classId;

test("one person calls another: it rings, they answer, talk and turn on the camera", { skip }, async () => {
  classId = await setUpClass(ctx);
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  await ben.goto(`${URL_BASE}/catalogue`);
  await ama.goto(`${URL_BASE}/people/${await idOf(PEOPLE.ben)}`);
  await ama.click('button:has-text("Voice call")');
  await ama.waitForURL(/\/call\//);
  await ama.locator('.call-screen:has-text("Calling"), .call-over').waitFor();
  assert.match(await ama.locator(".call-screen").innerText(), /Calling/);
  await shot(ama, "in-calling");
  await ben.locator('.ringer:has-text("Ama Kollie")').waitFor({ timeout: 20_000 });
  await shot(ben, "in-ringing");
  await ben.click('.ringer button[title="Answer"]');
  await Promise.all([receiving(ama, "audio"), receiving(ben, "audio")]);
  assert.match(await ama.locator(".call-people").innerText(), /Ben Dolo/);
  await ama.click('button[title="Turn camera on"]');
  await receiving(ben, "video");
  await shot(ben, "in-video");
  await ben.click('button[title="Turn microphone off"]');
  await ama.locator('.call-people li:not(.mine):has-text("microphone off")').waitFor();
  // One hangs up: it is over for both, and nothing is left ringing.
  await ben.click('button[title="End call"]');
  await ben.waitForURL(/\/messages\//);
  await ama.locator('.call-over:has-text("The call has ended")').waitFor();
  await shot(ama, "in-over");
  assert.equal(await open(), 0);
  assert.deepEqual([...ama.problems, ...ben.problems], []);

  // Declining tells the caller at once.
  await ama.click('a:has-text("Back to the chat")');
  await ama.click('summary[title="Call Ben Dolo"]');
  assert.doesNotMatch(await ama.locator(".room-panel").innerText(), /Jitsi/);
  await ama.click('.room-panel button:has-text("Video call")');
  await ama.locator('.call-screen:has-text("Calling")').waitFor();
  await ben.click('.ringer button[title="Decline"]', { timeout: 20_000 });
  await ama.locator('.call-over:has-text("could not take your call")').waitFor();
  assert.equal(await open(), 0);
  // An old link opens nothing.
  const [{ id }] = await testDb('SELECT id FROM class_call ORDER BY "startedAt" DESC LIMIT 1');
  await ben.goto(`${URL_BASE}/call/${id}`);
  await ben.locator('h1:has-text("This call is over")').waitFor();
  for (const p of [ama, ben]) await p.context().close();
});

test("a class call: students join quietly, others are kept out, and staff end it for everyone", { skip }, async () => {
  const leo = await as(ctx, PEOPLE.lecturer, DESK), ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  await leo.goto(`${URL_BASE}/classroom/${classId}`);
  await leo.click('summary[title="Call the class"]');
  await leo.click('.room-panel button:has-text("Video call")');
  await leo.waitForURL(/\/call\//);
  const call = leo.url();
  await ama.click('.ringer button[title="Answer"]', { timeout: 20_000 });
  await receiving(ama, "video");
  await receiving(ama, "audio");
  assert.equal(await ama.locator('button[title="Turn microphone on"]').count(), 1, "a student joins with the microphone off");
  assert.equal(await ama.locator('button:has-text("End class")').count(), 0);
  // Ben joins from the chat instead.
  await ben.goto(`${URL_BASE}/classroom/${classId}`);
  await ben.click('.room-call a:has-text("Join")');
  await leo.locator('.call-people li').nth(2).waitFor();
  await ama.click('button[title="Turn microphone on"]');
  await receiving(leo, "audio");
  await shot(leo, "in-class");
  await shot(ama, "in-class-phone");

  // Someone outside the class cannot get in, even with the link.
  const rita = await as(ctx, PEOPLE.registrar);
  await rita.goto(call);
  await rita.locator('h1:has-text("This call is over")').waitFor();

  // A student leaving does not end it; the lecturer ending it does.
  await ben.click('button[title="Leave class"]');
  await ben.waitForURL(/\/learn\//);
  await leo.waitForFunction(() => document.querySelectorAll(".call-people li").length === 2);
  assert.equal(await open(), 1);
  await leo.click('button:has-text("End class")');
  await ama.locator('.call-over:has-text("The class has ended")').waitFor();
  assert.equal(await open(), 0);
  assert.deepEqual([...leo.problems, ...ama.problems, ...ben.problems], []);

  const admin = await as(ctx, ADMIN);
  await admin.goto(`${URL_BASE}/admin/system`);
  assert.match(await admin.locator("main").innerText(), /Calls: working inside TIME Learning/);
  assert.match(await admin.locator("main").innerText(), /Ringing with the app closed: working/);
  for (const p of [leo, ama, ben, rita, admin]) await p.context().close();
});

test("a call rings a phone with the app closed, and only the person signed in on it", { skip }, async () => {
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  const token = "phone-of-ben-0123456789";
  // The page talks to the Android app, which answers with the phone's address.
  await ben.addInitScript((t) => {
    window.said = [];
    window.TIMEApp = { onmessage: null, postMessage(text) { const m = JSON.parse(text); window.said.push(m); if (m.type === "push") this.onmessage({ data: JSON.stringify({ type: "token", token: t }) }); } };
  }, token);
  await Promise.all([ben.waitForResponse((r) => r.url().endsWith("/api/push") && r.status() === 204), ben.goto(`${URL_BASE}/dashboard`)]);
  assert.deepEqual((await ben.evaluate(() => window.said))[0], { type: "push", config: { projectId: "time-test", senderId: "12", appId: "1:12:android:ab", apiKey: "public-key" } });
  // Google is given nothing but the call's id, and the server's key stays on the server.
  assert.doesNotMatch(await ben.content(), /PRIVATE KEY|ring@time-test/);
  await ben.goto("about:blank");

  const call = async () => {
    await ama.goto(`${URL_BASE}/people/${await idOf(PEOPLE.ben)}`);
    await ama.click('button:has-text("Voice call")');
    await ama.waitForURL(/\/call\//);
    return ama.url().split("/").pop();
  };
  let id = await call();
  assert.deepEqual(await pushed("call", token), { token, data: { type: "call", id }, android: { priority: "HIGH", ttl: "45s" } });

  // What the app does then: asks who is calling, and declines.
  const ring = await (await ben.request.get(`${URL_BASE}/api/calls/ringing`)).json();
  assert.equal(ring.ring.id, id);
  assert.equal(ring.ring.from, PEOPLE.ama.name);
  const outsider = await as(ctx, PEOPLE.registrar);
  await outsider.request.post(`${URL_BASE}/api/calls/${id}/decline`);
  assert.equal(await open(), 1, "nobody else can decline it");
  assert.equal((await ben.request.post(`${URL_BASE}/api/calls/${id}/decline`)).status(), 204);
  await ama.locator('.call-over:has-text("could not take your call")').waitFor();
  assert.equal((await pushed("ended", token)).data.id, id);

  // Answering stops the person's other phones, and the app is told to keep the call going.
  pushes.length = 0;
  id = await call();
  await pushed("call", token);
  await ben.goto(`${URL_BASE}/call/${id}`);
  await receiving(ben, "audio");
  assert.equal((await pushed("answered", token)).data.id, id);
  assert.ok((await ben.evaluate(() => window.said)).some((m) => m.type === "in-call" && m.on));
  await ben.click('button[title="End call"]');
  await ben.waitForURL(/\/messages\//);
  // Sent as the call screen goes away, which can be just after the address has changed.
  await ben.waitForFunction(() => window.said.some((m) => m.type === "in-call" && !m.on));

  // Signed out: that phone no longer rings. A phone without the app any more is forgotten.
  await submit(ben, ".signout");
  assert.equal((await testDb("SELECT count(*)::int AS n FROM push_device"))[0].n, 0);
  assert.equal((await ben.request.post(`${URL_BASE}/api/push`, { data: { token } })).status(), 401);
  const again = await as(ctx, PEOPLE.ben);
  assert.equal((await again.request.post(`${URL_BASE}/api/push`, { data: { token: "removed-phone-0123456789" } })).status(), 204);
  await again.goto("about:blank");
  await call();
  await pushed("call", "removed-phone-0123456789");
  for (let i = 0; i < 25 && (await testDb("SELECT count(*)::int AS n FROM push_device"))[0].n; i++) await new Promise((r) => { setTimeout(r, 200); });
  assert.equal((await testDb("SELECT count(*)::int AS n FROM push_device"))[0].n, 0);
  for (const p of [ama, ben, outsider, again]) await p.context().close();
});

test("a phone is told of new messages with the app closed, without names or words going to Google", { skip }, async () => {
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben), leo = await as(ctx, PEOPLE.lecturer);
  const [amaId, benId] = [await idOf(PEOPLE.ama), await idOf(PEOPLE.ben)];
  const phone = (page, token, version) => page.request.post(`${URL_BASE}/api/push`, { data: { token }, headers: { "User-Agent": `Android TIMELearningApp/${version}` } });
  assert.equal((await phone(ben, "bens-new-phone-0123456789", "1.2.0")).status(), 204);
  assert.equal((await phone(ama, "amas-old-phone-0123456789", "1.1.0")).status(), 204);
  const news = async (page, type, id) => (await (await page.request.get(`${URL_BASE}/api/messages/news?type=${type}&id=${id}`)).json()).news;
  const write = (page, toUserId, body) => page.request.post(`${URL_BASE}/api/messages`, { data: { toUserId, body, clientId: randomUUID() } });

  pushes.length = 0;
  assert.ok((await write(ama, benId, "The secret words")).ok());
  const told = await pushed("chat", "bens-new-phone-0123456789");
  assert.deepEqual(Object.keys(told.data).sort(), ["id", "type"]);
  assert.equal(told.android.ttl, "86400s");
  const chat = told.data.id;
  const { title, text, href } = await news(ben, "chat", chat);
  assert.deepEqual([title, href], [PEOPLE.ama.name, `/messages/${chat}`]);
  assert.match(text, /new message/);
  assert.equal(await news(leo, "chat", chat), null, "someone else learns nothing");
  // Read: there is nothing left to tell.
  await ben.goto(`${URL_BASE}/messages/${chat}`);
  await ben.locator("text=The secret words").first().waitFor();
  assert.equal(await news(ben, "chat", chat), null);

  // A class chat tells once, until it is opened.
  pushes.length = 0;
  await leo.goto(`${URL_BASE}/classroom/${classId}`);
  for (const m of ["First one", "Second one"]) {
    await leo.fill("#chat-input", m);
    await leo.press("#chat-input", "Enter");
    await leo.locator(`text=${m}`).first().waitFor();
  }
  await pushed("room", "bens-new-phone-0123456789");
  assert.match((await news(ben, "room", classId)).title, /QuickBooks/);
  assert.equal(pushes.filter((p) => p.data.type === "room" && p.token === "bens-new-phone-0123456789").length, 1);

  // Turned off by Ben: messages are quiet, and calls still ring. An app too old for messages gets none.
  await ben.goto(`${URL_BASE}/account/settings`);
  await shot(ben, "message-alerts");
  await ben.uncheck('input[name="messages"]');
  await submit(ben, 'form:has(input[name="messages"]) button');
  await ben.locator('.notice.ok:has-text("tell you about other news")').waitFor();
  assert.equal(await news(ben, "chat", chat), null);
  pushes.length = 0;
  assert.ok((await write(ama, benId, "Quiet")).ok());
  assert.ok((await write(ben, amaId, "To an old app")).ok());
  // Ama's last call was left by closing the page, less than a minute ago: calling again rings all the same.
  assert.equal(await open(), 1);
  // LiveKit has seen her leave, and it is more than the five seconds in which a second press means the same call.
  const [{ room }] = await testDb('SELECT room FROM class_call WHERE "endedAt" IS NULL');
  const rooms = new RoomServiceClient("http://localhost:7880", "devkey", "secret");
  const gone = async () => (await rooms.listParticipants(room).catch(() => [])).length === 0;
  for (let i = 0; i < 100 && !(await gone()); i++) await new Promise((r) => { setTimeout(r, 200); });
  await testDb(`UPDATE class_call SET "startedAt" = least("startedAt", now() at time zone 'utc' - interval '6 seconds') WHERE "endedAt" IS NULL`);
  await ama.goto(`${URL_BASE}/people/${benId}`);
  await ama.click('button:has-text("Voice call")');
  await pushed("call", "bens-new-phone-0123456789");
  await new Promise((r) => { setTimeout(r, 1000); });
  assert.deepEqual(pushes.filter((p) => p.data.type === "chat" || p.data.type === "room"), []);
  for (const p of [ama, ben, leo]) await p.context().close();
});

test("a phone is told when a class is added or cancelled, so its reminders are right", { skip }, async () => {
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  const phone = (page, token, version) => page.request.post(`${URL_BASE}/api/push`, { data: { token }, headers: { "User-Agent": `Android TIMELearningApp/${version}` } });
  assert.equal((await phone(ama, "amas-phone-13-0123456789", "1.3.0")).status(), 204);
  assert.equal((await phone(ben, "bens-phone-12-0123456789", "1.2.0")).status(), 204);
  const leo = await as(ctx, PEOPLE.lecturer, DESK);
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  await leo.fill("#s-title", "Told to phones");
  await leo.fill("#s-when", new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16));
  await leo.fill("#s-url", "https://meet.google.com/abc-defg-hij");
  pushes.length = 0;
  await submit(leo, 'button:has-text("Add session")');
  const told = await pushed("times", "amas-phone-13-0123456789");
  assert.deepEqual(told.data, { type: "times", id: classId });
  pushes.length = 0;
  await leo.click('tr:has-text("Told to phones") summary');
  await submit(leo, 'tr:has-text("Told to phones") button:has-text("Yes, cancel it")');
  await pushed("times", "amas-phone-13-0123456789");
  assert.deepEqual(pushes.filter((p) => p.token.startsWith("bens")), [], "an older app is not sent what it does not know");
  for (const p of [ama, ben, leo]) await p.context().close();
});

test("a live class is held in the classroom: the board, raised hands, the chat and who came", { skip }, async () => {
  const [{ courseId }] = await testDb('SELECT "courseId" FROM course_class WHERE id = $1', [classId]);
  await testDb(`INSERT INTO module (id, "courseId", title, sort) VALUES ('bm', $1, 'Week 1: Getting started', 1)`, [courseId]);
  await testDb(`INSERT INTO lesson (id, "moduleId", title, kind, body, status, sort, minutes, "publishedAt", "updatedAt") VALUES ('b1', 'bm', 'What is bookkeeping?', 'ONLINE', $1, 'PUBLISHED', 1, 25, now(), now()), ('b2', 'bm', 'The cash book', 'ONLINE', 'Write the date, then the amount.', 'PUBLISHED', 2, 25, now(), now()), ('b3', 'bm', 'Not ready yet', 'ONLINE', 'Draft words', 'DRAFT', 3, 25, null, now())`, ["Every business needs to know **where its money goes**.\n\n- Record every sale\n- Record every expense\n- Check the cash at the end of each day"]);
  await testDb(`UPDATE class_call SET "endedAt" = now(), "startedAt" = "startedAt" - interval '5 hours'`);
  const leo = await as(ctx, PEOPLE.lecturer, DESK), ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);

  // An online session needs no meeting link: it is held here.
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions`);
  await leo.fill("#s-title", "Week 1 live class");
  await leo.fill("#s-when", new Date(Date.now() + 5 * 60 * 1000).toISOString().slice(0, 16));
  await leo.click('button:has-text("Add session")');
  await leo.locator(".notice.ok").waitFor();
  const [{ id: sessionId }] = await testDb(`SELECT id FROM class_session WHERE title = 'Week 1 live class' AND "meetingUrl" IS NULL`);

  // Before the class: the front board says when it is, and a class without a meeting link opens here.
  await ama.goto(`${URL_BASE}/learn/${classId}`);
  await ama.locator('.front-board:has-text("Next class: Week 1 live class"):has-text("opens here when your lecturer starts")').waitFor();
  assert.match(await ama.locator(".desks").innerText(), /Leo[\s\S]*Lecturer[\s\S]*You[\s\S]*Ben/);
  assert.equal(await ama.locator('button:has-text("Start class")').count(), 0);
  await shot(ama, "front-student");
  await leo.goto(`${URL_BASE}/teach/${classId}`);
  await shot(leo, "front-staff");
  await leo.click('.front-board button:has-text("Start class")');
  await leo.waitForURL(/\/call\//);
  const callId = leo.url().split("/").pop();
  await leo.locator('.chalk:has-text("The board is empty")').waitFor();
  await ama.reload();
  await ama.click('.front-board a:has-text("Enter the classroom")');
  await ama.locator('.chalk:has-text("Welcome to class")').waitFor();
  await receiving(ama, "audio");
  await ben.goto(`${URL_BASE}/call/${callId}`);
  await leo.locator(".call-people li").nth(2).waitFor();

  // The lecturer's board reaches the students while the call goes on. Drafts are not offered.
  assert.doesNotMatch(await leo.locator("#board-lesson").innerText(), /Not ready yet/);
  await leo.selectOption("#board-lesson", "b1");
  await ama.locator('.chalk h2:has-text("What is bookkeeping?")').waitFor();
  await leo.fill("#board-note", "Today: bring your cash book");
  await leo.click('.board-tools button:has-text("Write")');
  await ama.locator('.chalk-note:has-text("bring your cash book")').waitFor();
  assert.equal(await ama.locator(".board-tools").count(), 0, "students do not write on the board");

  // Everyone sees that key points are being written; only staff can switch them off.
  await ama.locator('.call-notes:has-text("Key points are being written")').waitFor();
  assert.equal(await ama.locator(".board-check").count(), 0);
  await leo.click(".board-check input");
  await ama.locator(".call-notes").waitFor({ state: "detached" });
  await leo.click(".board-check input");
  await ama.locator(".call-notes").waitFor();

  // Hands go up for all to see; the lecturer lowers one.
  await ama.click('button[title="Raise your hand"]');
  await leo.locator('button.hand[title="Lower Ama Kollie\'s hand"]').waitFor();
  await ben.locator(".call-people .hand").waitFor();
  await shot(leo, "live-staff");
  await shot(ama, "live-student");
  await ama.click("#tab-people");
  await shot(ama, "live-people");
  await leo.click("button.hand");
  await ama.locator('button[title="Raise your hand"]').waitFor();

  // The class chat is part of the room, and the call goes on meanwhile.
  await ama.click("#tab-chat");
  await ama.fill("#chat-input", "Is the exercise due on Friday?");
  await ama.press("#chat-input", "Enter");
  await leo.click("#tab-chat");
  await leo.locator('.class-chat:has-text("Is the exercise due on Friday?")').waitFor();
  await shot(leo, "live-staff-chat");
  await shot(ama, "live-chat");
  await leo.click('.board-tools button:has-text("Next lesson")');
  await ama.click("#tab-board");
  await ama.locator('.chalk h2:has-text("The cash book")').waitFor();
  await receiving(ama, "audio");
  await leo.click('.board-tools button:has-text("Wipe")');
  await ama.locator(".chalk-note").waitFor({ state: "detached" });

  // Attendance: those who came are ready to be marked present, and nothing is saved until the lecturer does.
  const pieces = () => testDb(`SELECT "userId", text FROM class_call_word WHERE "callId" = $1 AND kind = 'SAID'`, [callId]);
  heard.length = 0; asked.length = 0;
  await new Promise((r) => { setTimeout(r, 4000); });
  await leo.click('button:has-text("End class")');
  await ama.locator('.call-over:has-text("The class has ended")').waitFor();
  await leo.waitForURL(/\/teach\//);
  // Key points: only from the microphone that was on, posted by themselves, and the words are then deleted.
  await ama.goto(`${URL_BASE}/classroom/${classId}`);
  await ama.locator('.room-text:has-text("Key points of our live class")').waitFor({ timeout: 40000 });
  await shot(ama, "key-points");
  const points = await ama.locator('.room-text:has-text("Key points of our live class")').innerText();
  assert.match(points, /QuickBooks · [\s\S]*• Write every sale in the cash book the same day\.[\s\S]*To do:\n• Bring your cash book[\s\S]*Written by Grandpa AI/);
  assert.ok(refused.size > 0 && heard.length >= 2, "a refused piece is sent again");
  const material = asked.at(-1).at(-1).content;
  assert.match(material, /The lesson "What is bookkeeping\?" was put on the board[\s\S]*Written on the board: Today: bring your cash book[\s\S]*Lecturer: Write every sale/);
  assert.doesNotMatch(material, /A student:|Ama|Leo/);
  assert.deepEqual(await pieces(), []);
  assert.equal((await testDb(`SELECT count(*)::int AS n FROM class_chat_message WHERE body LIKE '%Key points%'`))[0].n, 1);
  assert.match((await testDb(`SELECT summary FROM audit_log WHERE action = 'class_call.key_points' ORDER BY "createdAt" DESC LIMIT 1`))[0].summary, /US\$0\.\d\d of Grandpa AI credit/);
  // Too late, or never in this class: nothing is taken.
  const late = await as(ctx, PEOPLE.registrar);
  assert.equal((await late.request.post(`${URL_BASE}/api/class-words/${callId}?piece=${randomUUID()}&seconds=5&ago=0`, { headers: { Origin: URL_BASE, "Content-Type": "audio/webm" }, data: Buffer.alloc(200) })).status(), 410);
  await late.context().close();
  await leo.goto(`${URL_BASE}/teach/${classId}/sessions/${sessionId}`);
  assert.equal(await leo.locator('input[value="PRESENT"]:checked').count(), 2);
  assert.equal((await testDb('SELECT count(*)::int AS n FROM attendance WHERE "sessionId" = $1', [sessionId]))[0].n, 0);
  assert.deepEqual([...leo.problems, ...ama.problems, ...ben.problems], []);
  for (const p of [leo, ama, ben]) await p.context().close();
});

test("a phone is told of other news: work due soon, once, with the title only and nothing going to Google", { skip }, async () => {
  const ama = await as(ctx, PEOPLE.ama), ben = await as(ctx, PEOPLE.ben);
  const phone = (page, token, version) => page.request.post(`${URL_BASE}/api/push`, { data: { token }, headers: { "User-Agent": `Android TIMELearningApp/${version}` } });
  assert.equal((await phone(ama, "amas-news-phone-0123456789", "1.4.0")).status(), 204);
  assert.equal((await phone(ben, "bens-news-phone-0123456789", "1.4.0")).status(), 204);
  await testDb(`INSERT INTO assessment (id, "classId", title, category, kind, instructions, "maxScore", "dueAt", status) VALUES ('w-due', $1, 'Cash book exercise', 'ASSIGNMENT', 'WRITTEN', 'Write.', 20, now() at time zone 'utc' + interval '20 hours', 'OPEN'), ('w-later', $1, 'Later work', 'ASSIGNMENT', 'WRITTEN', 'Write.', 20, now() at time zone 'utc' + interval '3 days', 'OPEN')`, [classId]);
  await testDb(`INSERT INTO submission (id, "assessmentId", "enrolmentId", text, "submittedAt") SELECT 'sub-b', 'w-due', e.id, 'Done.', now() FROM enrolment e JOIN "user" u ON u.id = e."userId" WHERE u.email = $1`, [PEOPLE.ben.email]);
  pushes.length = 0;
  for (let i = 0; i < 2; i++) assert.ok((await ama.request.get(`${URL_BASE}/api/reminders`)).ok());
  const told = await pushed("notice", "amas-news-phone-0123456789");
  assert.deepEqual(Object.keys(told.data).sort(), ["id", "type"]);
  await new Promise((r) => { setTimeout(r, 1000); });
  assert.equal(pushes.length, 1, "once, and not to Ben, who handed it in");
  const news = async (page) => (await (await page.request.get(`${URL_BASE}/api/messages/news?type=notice&id=${told.data.id}`)).json()).news;
  assert.deepEqual(await news(ama), { title: "Due soon: Cash book exercise", text: "Tap to read", href: `/learn/${classId}/assess/w-due` });
  assert.equal(await news(ben), null, "someone else learns nothing");
  // Turned off by Ama: quiet.
  await ama.goto(`${URL_BASE}/account/settings`);
  await ama.uncheck('input[name="notices"]');
  await submit(ama, 'form:has(input[name="notices"]) button');
  assert.equal(await news(ama), null);
  pushes.length = 0;
  await testDb(`UPDATE assessment SET "remindedAt" = NULL WHERE id = 'w-due'`);
  assert.ok((await ama.request.get(`${URL_BASE}/api/reminders`)).ok());
  await new Promise((r) => { setTimeout(r, 1000); });
  assert.deepEqual(pushes, []);
  for (const p of [ama, ben]) await p.context().close();
});
