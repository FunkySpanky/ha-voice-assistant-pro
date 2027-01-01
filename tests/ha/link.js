// End-to-end test of the Link path: a real Home Assistant, the real integration and a real browser
// with a fake microphone. Only the speech engines and the AI agent are stand-ins (fake_speech).
//   HASS=/path/to/hass node tests/ha/link.js <output folder>      (needs Linux or macOS, and Playwright)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const OUT = path.resolve(process.argv[2] || "out"), REPO = path.resolve(__dirname, "../.."), CONF = path.join(OUT, "config");
const PORT = process.env.PORT || 8199, BASE = "http://127.0.0.1:" + PORT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = "") => { if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + name + (!ok && info !== "" ? "  — " + JSON.stringify(info) : "")); };

fs.rmSync(CONF, { recursive: true, force: true });
fs.mkdirSync(path.join(CONF, "custom_components"), { recursive: true });
fs.cpSync(path.join(REPO, "custom_components/home_voice"), path.join(CONF, "custom_components/home_voice"), { recursive: true });
fs.cpSync(path.join(__dirname, "fake_speech"), path.join(CONF, "custom_components/fake_speech"), { recursive: true });
fs.writeFileSync(path.join(CONF, "configuration.yaml"), `
homeassistant: { name: Test, unit_system: metric, time_zone: Asia/Jerusalem, language: en, country: IL }
http: { server_host: 127.0.0.1, server_port: ${PORT} }
frontend:
api:
config:
onboarding:
assist_pipeline:
input_boolean:
  lamp: { name: Kitchen lamp }
`);
const hass = spawn(process.env.HASS || "hass", ["-c", CONF], { stdio: ["ignore", fs.openSync(path.join(OUT, "hass.log"), "w"), fs.openSync(path.join(OUT, "hass.err"), "w")] });

(async () => {
  const post = async (url, body, token, form) => { const r = await fetch(BASE + url, { method: "POST", headers: { ...(token && { Authorization: "Bearer " + token }), ...(!form && { "content-type": "application/json" }) },
    body: form ? new URLSearchParams(body) : JSON.stringify(body) }); const t = await r.text(); try { return JSON.parse(t); } catch { throw new Error(url + " " + r.status + " " + t); } };
  for (let i = 0; ; i++) { try { if ((await fetch(BASE + "/api/onboarding")).ok) break; } catch {} if (i > 120) throw new Error("Home Assistant did not start"); await sleep(500); }
  const { auth_code } = await post("/api/onboarding/users", { client_id: BASE + "/", name: "Dana", username: "dana", password: "test-only", language: "en" });
  const { access_token: token, refresh_token } = await post("/auth/token", { grant_type: "authorization_code", code: auth_code, client_id: BASE + "/" }, null, true);
  for (const step of ["core_config", "analytics"]) await post("/api/onboarding/" + step, {}, token);
  await post("/api/onboarding/integration", { client_id: BASE + "/", redirect_uri: BASE + "/" }, token);

  let n = 0; const calls = new Map(), ws = new WebSocket(BASE.replace("http", "ws") + "/api/websocket");
  await new Promise(ok => ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: token })); else if (m.type === "auth_ok") ok(); else calls.get(m.id)?.(m); });
  const cmd = (type, data = {}) => new Promise((ok, bad) => { calls.set(++n, m => m.success ? ok(m.result) : bad(new Error(type + ": " + JSON.stringify(m.error)))); ws.send(JSON.stringify({ id: n, type, ...data })); });
  const script = data => cmd("call_service", { domain: "fake_speech", service: "script", service_data: { received: [], said: [], ...data } });
  const report = async () => (await cmd("call_service", { domain: "fake_speech", service: "report", return_response: true })).response;
  const state = async id => (await (await fetch(BASE + "/api/states/" + id, { headers: { Authorization: "Bearer " + token } })).json()).state;
  for (let i = 0; ; i++) { // it may still be starting
    const added = await post("/api/config/config_entries/flow", { handler: "fake_speech" }, token).catch(() => ({}));
    if (added.type === "create_entry") break;
    if (i > 60) throw new Error("fake_speech did not load: " + JSON.stringify(added));
    await sleep(500);
  }

  // The integration, added as a user would.
  let flow = await post("/api/config/config_entries/flow", { handler: "home_voice" }, token);
  check("integration offers a confirmation form", flow.type === "form", flow);
  flow = await post("/api/config/config_entries/flow/" + flow.flow_id, {}, token);
  check("integration is added", flow.type === "create_entry", flow);
  const again = await post("/api/config/config_entries/flow", { handler: "home_voice" }, token);
  check("only one can be added", again.type === "abort" && again.reason === "single_instance_allowed", again);
  const panel = (await cmd("get_panels"))["home-voice"];
  check("sidebar panel opens the page", panel?.config.url === "/home_voice/index.html?v=4.0.0-beta.1" && panel.require_admin === false, panel);

  const pipe = (name, language, stt_language, agent, engines = true) => cmd("assist_pipeline/pipeline/create", { name, language, conversation_engine: agent, conversation_language: language,
    stt_engine: engines ? "stt.home_assistant_link" : null, stt_language: engines ? stt_language : null, tts_engine: engines ? "tts.home_assistant_link" : null, tts_language: engines ? stt_language : null, tts_voice: null,
    wake_word_entity: null, wake_word_id: null, prefer_local_intents: false });
  const english = await pipe("English", "en", "en-US", "conversation.home_assistant");
  const hebrew = await pipe("Hebrew", "he", "he-IL", "conversation.fake_ai");
  const deaf = await pipe("Typing only", "en", "en-US", "conversation.home_assistant", false);
  await cmd("homeassistant/expose_entity", { assistants: ["conversation"], entity_ids: ["input_boolean.lamp"], should_expose: true });
  await cmd("frontend/set_user_data", { key: "home_voice", value: { name: "Atlas", gemKey: "KEY123", voice: "Charon" } }); // saved by version 3

  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  const context = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, locale: "he-IL", permissions: ["microphone"] });
  const errors = [];
  context.on("page", p => { p.on("pageerror", e => errors.push(e.message)); });
  await context.addInitScript(t => { if (location.protocol === "http:") localStorage.setItem("homeVoice", JSON.stringify(t)); }, { refresh: refresh_token, access: token, expires: Date.now() + 1e6 });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const google = []; page.on("request", r => /googleapis/.test(r.url()) && google.push(r.url())); page.on("websocket", w => /googleapis/.test(w.url()) && google.push(w.url()));
  const is = (s, ms = 9000) => page.waitForFunction(s => document.body.dataset.state === s, s, { timeout: ms, polling: 20 }).then(() => true, () => false);
  const text = id => page.locator("#" + id).innerText();
  const shot = name => page.screenshot({ path: path.join(OUT, name + ".png") });
  const tap = () => page.mouse.click(206, 330);

  await page.goto(BASE + "/home_voice/index.html");
  await page.waitForSelector("#obLink", { state: "visible" }); await sleep(500);
  await shot("link-1-choose");
  await page.click("#obLink"); await page.waitForSelector("#onboard", { state: "hidden" });
  const saved = await cmd("frontend/get_user_data", { key: "home_voice_link" });
  check("the choice is saved in the account", saved.value.mode === "link", saved);
  check("version 3 settings are untouched", (await cmd("frontend/get_user_data", { key: "home_voice" })).value.gemKey === "KEY123");

  // A question that needs a follow-up: no tap is needed for the second sentence.
  await script({ heard: ["תדליק את איזה אור", "במטבח"] });
  await tap();
  check("tap listens", await is("listening"));
  await shot("link-2-listening");
  check("the answer is spoken", await is("speaking"));
  check("captions show both sides in Hebrew", await text("you") === "תדליק את איזה אור" && await text("reply") === "באיזה חדר?", [await text("you"), await text("reply")]);
  check("the voice reaches the speaker", await page.waitForFunction(() => levelOf(audio.outAn) > 0.01, null, { timeout: 2000 }).then(() => true, () => false));
  await shot("link-3-speaking");
  check("it asked something, so it listens again", await is("listening"));
  check("second answer, then it stops by itself", await is("speaking") && await is("idle"));
  let r = await report();
  check("the follow-up is the same conversation", r.said[1] === "בוצע. turn 2", r.said);
  check("Hebrew assistant chosen from the phone's language, with real audio", r.received.length === 2 && r.received.every(x => x.language === "he-IL" && x.sound && x.bytes >= 48000), r.received);
  check("microphone is released", await page.evaluate(() => audio.stream === null && S.ws === null));

  // Conversation continues within a few minutes of the last one.
  await script({ heard: ["ועוד אחד"] });
  await tap(); await is("speaking"); await is("idle");
  check("a new tap remembers the last conversation", (await report()).said[0] === "בוצע. turn 3", (await report()).said);

  // Tap = "I'm done".
  await script({ heard: ["[tap]זהו"] });
  await tap(); await is("listening"); await sleep(1000); await tap();
  check("tap while listening ends the recording", await is("thinking", 500) && await is("speaking", 4000));
  await tap();
  check("tap while speaking listens again", await is("listening", 1000));
  await page.click("#end");
  check("End stops everything", await is("idle", 500) && await page.evaluate(() => audio.stream === null));

  // Press and hold.
  await script({ heard: ["[tap]החזקה"] });
  await sleep(300);
  await page.mouse.move(206, 330); await page.mouse.down(); await sleep(1800); await page.mouse.up();
  check("press and hold answers on release", await is("speaking", 4000) && await text("you") === "החזקה");
  await is("idle");
  await script({ heard: ["[tap]מהר"] });
  await page.evaluate(() => { startSession({ hold: true }); pendingRelease(); });
  check("release before it is ready still answers", await is("speaking", 5000), await text("reply"));
  await is("idle");

  // Typing.
  await page.click("#kbd"); await page.fill("#text", "שלום"); await page.press("#text", "Enter");
  check("typed text is answered without the microphone", await is("speaking") && await page.evaluate(() => audio.stream === null) && (await text("reply")).startsWith("בוצע"));
  check("typing ends after the answer", await is("idle"));
  await page.click("#kbd");

  // Settings: choose the English assistant, which is the real built-in agent.
  const choose = async (id, follow = "") => { await page.click("#gear"); await page.waitForFunction(() => $("sPipe").length > 3); await page.selectOption("#sPipe", id); await page.selectOption("#sFollow", follow); };
  await choose(english.id);
  check("settings say who does what", (await text("pipeNote")) === "English: heard by Home Assistant Link, answered by conversation.home_assistant, spoken by Home Assistant Link.", await text("pipeNote"));
  await sleep(500); await shot("link-4-settings");
  await page.click("#sSave"); await page.waitForSelector("#settings", { state: "hidden" });
  await script({ heard: ["turn on Kitchen lamp"] });
  await tap(); await is("speaking");
  check("built-in agent really switches the device", await state("input_boolean.lamp") === "on");
  check("card shows what changed", (await text("cards")).includes("Kitchen lamp"), await text("cards"));
  await shot("link-5-card");
  await is("idle");

  // Always listen again.
  await choose(hebrew.id, "1"); await page.click("#sSave"); await page.waitForSelector("#settings", { state: "hidden" });
  await script({ heard: ["אחת", "שתיים"] });
  await tap();
  check("always listen again: second sentence without a tap", await is("speaking") && await is("listening") && await is("speaking"));
  check("silence ends with a clear message", await is("error") && await text("reply") === "I didn't catch that.", await text("reply"));

  // Problems.
  await choose(hebrew.id); await page.click("#sSave"); await page.waitForSelector("#settings", { state: "hidden" });
  await script({ heard: ["broken"] });
  await tap();
  check("broken voice: the answer stays readable and it says so", await page.waitForSelector(".card.err", { timeout: 9000 }).then(() => true, () => false) && await text("reply") === "broken voice", await text("reply"));
  await is("idle");
  await script({ heard: ["slow one"] });
  await tap(); await is("thinking"); await sleep(500); await page.click("#end"); await sleep(300);
  check("End while it thinks", await is("idle", 500));
  await sleep(4500); check("a cancelled answer is not spoken", (await report()).said.length === 0);
  const left = await page.evaluate(async () => { startSession(); endSession(); await new Promise(r => setTimeout(r, 1500)); return [document.body.dataset.state, audio.stream === null, S.ws === null]; });
  check("leaving during start keeps the mic off", left.join() === "idle,true,true", left);
  await choose(deaf.id); await page.click("#sSave"); await page.waitForSelector("#settings", { state: "hidden" });
  await tap(); check("assistant without speech-to-text is explained", await is("error") && (await text("reply")).includes("no speech-to-text") && await page.evaluate(() => audio.stream === null), await text("reply"));
  await choose(hebrew.id); await page.click("#sSave"); await page.waitForSelector("#settings", { state: "hidden" });
  await cmd("assist_pipeline/pipeline/delete", { pipeline_id: deaf.id });
  check("nothing was sent to Google", google.length === 0, google);

  // Inside Home Assistant: the sidebar panel uses Home Assistant's own sign-in.
  const inside = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, locale: "he-IL", permissions: ["microphone"] });
  await inside.addInitScript(t => { if (window === top) localStorage.setItem("hassTokens", JSON.stringify(t)); },
    { access_token: token, refresh_token, token_type: "Bearer", expires_in: 1800, expires: Date.now() + 1e6, hassUrl: BASE, clientId: BASE + "/", ha_auth_provider: "homeassistant" });
  inside.setDefaultTimeout(8000);
  const app = await inside.newPage(); await app.exposeFunction("reportError", m => errors.push("panel: " + m));
  await app.addInitScript(() => { if (location.pathname.startsWith("/home_voice/")) for (const t of ["error", "unhandledrejection"]) addEventListener(t, e => reportError(String(e.message || e.reason))); });
  await app.goto(BASE + "/home-voice");
  let frame; for (let i = 0; i < 60 && !(frame = app.frames().find(f => f.url().includes("/home_voice/"))); i++) await sleep(250);
  check("the sidebar panel loads the page", Boolean(frame));
  await frame.waitForFunction(() => cfg.mode === "link" && !document.querySelector("#onboard.on")); // no sign-in, no questions
  check("no second sign-in in the sidebar", await frame.evaluate(() => Boolean(hassAuth) && !cfg.refresh));
  await sleep(1000); await app.evaluate(() => document.querySelector("home-assistant").shadowRoot.querySelector("dialog-http-pending-config")?.remove()); // Home Assistant's notice about this test's port
  await script({ heard: ["מהסרגל"] });
  await frame.click("#stage");
  const spoke = await frame.waitForFunction(() => document.body.dataset.state === "speaking", null, { timeout: 9000, polling: 20 }).then(() => true, () => false);
  check("the microphone and voice work in the sidebar", spoke, await frame.locator("#reply").innerText());
  await app.screenshot({ path: path.join(OUT, "link-6-sidebar.png") });
  await frame.evaluate(() => endSession());

  // Removing it.
  const entry = (await cmd("config_entries/get", { domain: "home_voice" }))[0];
  await fetch(BASE + "/api/config/config_entries/entry/" + entry.entry_id, { method: "DELETE", headers: { Authorization: "Bearer " + token } });
  check("removing the integration removes the panel", !(await cmd("get_panels"))["home-voice"]);
  check("no page errors", errors.length === 0, errors);
  const log = fs.readFileSync(path.join(OUT, "hass.err"), "utf8") + fs.readFileSync(path.join(OUT, "hass.log"), "utf8");
  check("no Home Assistant errors from the integration", !/(ERROR|WARNING)[^\n]*(custom_components\.home_voice|integration 'home_voice')/.test(log));
  await browser.close();
})().catch(e => { failed++; console.log("CRASH", e); }).finally(() => { hass.kill(); console.log(failed ? failed + " failed" : "all passed"); setTimeout(() => process.exit(failed ? 1 : 0), 1500); });
