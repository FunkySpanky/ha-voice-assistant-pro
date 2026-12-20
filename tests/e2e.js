// End-to-end test: real Chrome, fake mic, mocked Gemini Live + Home Assistant.
const http = require("http"), fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const PAGE = process.argv[2], OUT = process.argv[3], MODE = process.argv[4] || "account";
const conf = []; let refuse = false, saved = []; // automations written, refuse them, automations Home Assistant lists
const wall = (ms = 0) => new Date(Date.now() + 9 * 36e5 + ms).toISOString().slice(0, 19); // the home is at UTC+9, unlike this computer
const auth = []; let restTemplates = 0; // sign-in requests; templates over REST, which need an administrator
const svc = []; let music = ["idle", null, null]; // Balcony Speakers: state, title, artist
const server = http.createServer((req, res) => {
  let body = ""; req.on("data", d => body += d); req.on("end", () => {
    if (req.url.startsWith("/local/voice/index.html")) { res.setHeader("content-type", "text/html"); return res.end(fs.readFileSync(PAGE)); }
    if (req.url === "/api/template") {
      if (!req.headers["x-mock"]) restTemplates++;
      const t = JSON.parse(body).template;
      if (t.includes("states.person")) return res.end(JSON.stringify({ phones: t.includes('"user-dana"') ? ["mobile_app_dana"] : [], tts: ["tts.other", "tts.elevenlabs"] }));
      if (t.includes("states.automation")) return res.end(JSON.stringify(saved));
      if (t.includes("integration_entities")) return res.end(JSON.stringify({ now: wall() + ".123456+09:00", sun: ["2026-12-19T21:34:10.5+00:00", "2026-12-19T07:40:00+00:00"], areas: ["Balcony", "Office"], entities: [
        ["light.balcony_govee_group", "Balcony Govee Group", "Balcony", "on", 200, null, null, ["light.neon_light_l", "light.neon_light_r"], false],
        ["light.neon_light_l", "Neon Light L", "Balcony", "on", 200, null, null, null, false],
        ["light.neon_light_r", "Neon Light R", "Balcony", "on", 200, null, null, null, false],
        ["fan.nisko", "Nisko Fan", "", "unavailable", null, null, null, null, false],
        ["script.office_ac_smart_on", "Office AC Smart On", "", "off", null, null, null, null, false],
        ["script.open_front_door", "Open front door", "", "off", null, null, null, null, false],
        ["cover.blind", "Blind", "", "open", null, null, null, null, false],
        ["switch.outdoor_lamp", "Outdoor lamp", "", "off", null, null, null, null, false],
        ["media_player.balcony_dlna", "Balcony Speakers", "", "idle", null, null, null, null, false],
        ["lock.front_door", "Front Door", "", "locked", null, null, null, null, false],
        ["media_player.balcony_speakers_2", "Balcony Speakers", "", music[0], null, null, 0.4, null, true, music[1], music[2]]] }));
      if (t.includes("selectattr('entity_id', 'in'")) return res.end(JSON.stringify([{ entity_id: "light.neon_light_l", name: "Neon Light L", state: "off", attributes: {} }]));
      return res.end(JSON.stringify([["sensor.office_temperature", "Office Temperature", "Office", "24.5", "°C"], ["sensor.balcony_humidity", "Balcony Humidity", "Balcony", "61", "%"]]));
    }
    if (req.url.startsWith("/api/config/automation/config/")) {
      if (refuse) { res.statusCode = 401; return res.end("401: Unauthorized"); }
      conf.push({ method: req.method, id: req.url.split("/").pop(), ...(body && { body: JSON.parse(body) }) }); return res.end("{}");
    }
    if (req.url.startsWith("/api/services/")) { svc.push(req.url.slice(14) + " " + body); return res.end("[]"); }
    if (req.url.startsWith("/auth/")) auth.push(req.url + " " + body);
    if (req.url.startsWith("/auth/authorize")) return res.end("login page");
    if (req.url === "/auth/revoke") return res.end();
    if (req.url === "/auth/token" && body.includes("code=bad")) { res.statusCode = 400; return res.end("{}"); }
    if (req.url === "/auth/token") return res.end(JSON.stringify({ access_token: "acc", expires_in: 1800, ...(body.includes("authorization_code") && { refresh_token: "r2" }) }));
    res.statusCode = 404; res.end();
  });
}).listen(0); // a free port, so modes can run side by side

const MOCK = `(() => {
  if (location.search.includes("signedout")) { sessionStorage.mockOut = 1; localStorage.removeItem("homeVoice"); }
  if (!sessionStorage.mockOut) localStorage.setItem("homeVoice", JSON.stringify({ refresh: "r", access: "acc", expires: Date.now() + 3e6 }));
  window.__user = { id: "user-dana", name: "Dana", is_admin: true }; window.__rules = null; window.__slow = 30;
  window.__dash = { views: [
    { title: "Balcony", visible: [{ user: "user-dana" }], cards: [{ entity: "light.balcony_govee_group" }, { entities: ["media_player.balcony_dlna", "sensor.balcony_humidity"] }] },
    { title: "Parents", visible: [{ user: "someone-else" }], cards: [{ tap_action: { target: { entity_id: "fan.nisko" } } }] },
    { title: "Sub", subview: true, cards: [{ entity: "cover.blind" }] }] };
  const RealWS = WebSocket;
  window.__log = []; addEventListener("error", e => __log.push("JSERR " + e.message)); addEventListener("unhandledrejection", e => __log.push("JSERR " + e.reason)); window.__gem = null; window.__setups = 0;
  const MODE = ${JSON.stringify(MODE)};
  const realFetch = fetch;
  window.fetch = (u, o) => String(u).includes("auth_tokens") ? (__log.push("mint " + o.headers["x-goog-api-key"]), Promise.resolve(new Response(JSON.stringify({ name: "auth_tokens/abc" })))) : realFetch(u, o);
  class Mock {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = [];
      setTimeout(() => { this.readyState = 1; if (url.includes("generativelanguage")) { window.__gem = this; __log.push("live " + url.split("access_token=")[1]); this.onopen && this.onopen(); } else this.emit({ type: "auth_required" }); }); }
    emit(m) { const t = JSON.stringify(m); this.onmessage && this.onmessage({ data: this === window.__gem ? new TextEncoder().encode(t).buffer : t }); }
    close(code) { this.readyState = 3; }
    serverClose(code, reason) { this.readyState = 3; this.onclose && this.onclose({ code, reason }); }
    send(s) { const m = JSON.parse(s); this.sent.push(m);
      if (this.url.includes("generativelanguage")) {
        if (m.setup) { __setups++; window.__setup = m.setup;
          if (MODE === "badvoice" && __setups === 1) return setTimeout(() => this.serverClose(1007, "invalid voice"), 10);
          setTimeout(() => this.emit({ setupComplete: {} }), __slow); }
        return;
      }
      setTimeout(() => {
        if (m.type === "auth") return this.emit({ type: "auth_ok" });
        if (m.type === "render_template") return realFetch("/api/template", { method: "POST", headers: { "x-mock": "1" }, body: JSON.stringify({ template: m.template }) }).then(r => r.text())
          .then(text => { this.emit({ type: "result", success: true, result: null }); this.emit({ type: "event", event: { error: "just a warning", level: "WARNING" } }); this.emit({ type: "event", event: { result: m.template[0] + text } }); });
        if (m.type === "frontend/get_system_data") return this.emit({ type: "result", success: true, result: { value: __rules } });
        if (m.type === "frontend/set_system_data") { __rules = m.value; return this.emit({ type: "result", success: true, result: null }); }
        if (m.type === "lovelace/config") return m.url_path === "home" ? this.emit({ type: "result", success: true, result: __dash })
          : this.emit({ type: "result", success: true, result: { strategy: { type: "areas" } } });
        if (m.type === "lovelace/dashboards/list") return this.emit({ type: "result", success: true, result: [{ title: "Home Control", url_path: "home" }, { title: "Areas", url_path: "areas" }] });
        if (m.type === "get_config") return this.emit({ type: "result", success: true, result: { external_url: "https://abc.example" } });
        if (m.type === "frontend/get_user_data" && sessionStorage.mockOut) return this.emit({ type: "result", success: true, result: { value: null } });
        if (m.type === "frontend/get_user_data") return this.emit({ type: "result", success: true, result: { value: { name: "Atlas", gemKey: "KEY123", voice: "Charon", userName: "Dana" } } });
        if (m.type === "auth/current_user") return this.emit({ type: "result", success: true, result: __user });
        if (m.type === "call_service") return MODE === "server" ? this.emit({ type: "result", success: true, result: { response: { token: "auth_tokens/srv" } } })
          : this.emit({ type: "result", success: false, error: { code: "not_found", message: "Action script.home_voice_token not found." } });
        this.emit({ type: "result", success: true, result: null });
      }); }
  }
  window.WebSocket = Mock;
})();`;

fs.rmSync(path.resolve(OUT, "profile-" + MODE, "DevToolsActivePort"), { force: true }); // a stale one points at an old port
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--remote-debugging-port=0",
  "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required",
  "--user-data-dir=" + path.resolve(OUT, "profile-" + MODE), "--no-first-run", "about:blank"]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let id = 0; const wait = new Map(); let ws;
const cdp = (method, params = {}) => new Promise((ok, bad) => { const i = ++id; wait.set(i, { ok, bad }); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async expr => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const results = []; const check = (name, ok, info = "") => { results.push((ok ? "PASS " : "FAIL ") + name + (info ? "  — " + info : "")); };
const shot = async name => { const r = await cdp("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.data, "base64")); };
const emit = m => js(`__gem.emit(${JSON.stringify(m)})`);
const tap = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
const sine = (sec, f) => { const n = 24000 * sec, b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i * f * 6.283 / 24000) * 9000 * Math.sin(i / n * 3.14)), i * 2); return b.toString("base64"); };

(async () => {
  let target;
  for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { const port = fs.readFileSync(path.resolve(OUT, "profile-" + MODE, "DevToolsActivePort"), "utf8").split("\n")[0]; target = (await (await fetch("http://127.0.0.1:" + port + "/json")).json()).find(t => t.type === "page"); } catch {} }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { (m.error ? wait.get(m.id).bad : wait.get(m.id).ok)(m.error || m.result); wait.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 412, height: 892, deviceScaleFactor: 2, mobile: true });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  await cdp("Page.navigate", { url: "http://127.0.0.1:" + server.address().port + "/local/voice/index.html" });
  await sleep(1500);
  check("idle screen", await js(`document.body.dataset.state`) === "idle");
  await shot(MODE + "-1-idle");
  if (MODE === "server") {
    await js(`$("gear").click(); 1`); await sleep(800);
    check("settings before talking: server mode clears the key", await js(`$("sKey").value`) === "" && await js(`cfg.gemKey`) === "");
    await js(`$("sClose").click(); 1`);
  }

  await tap(206, 330); await sleep(1500);
  const st = await js(`document.body.dataset.state`);
  check("tap starts a session and listens", st === "listening", st);
  const setup = await js(`window.__setup`);
  check("setup: model, tools, voice, transcription", setup?.model === "models/gemini-live-1" && setup.tools[0].functionDeclarations.length === 8
    && (MODE === "badvoice" ? !setup.generationConfig.speechConfig : setup.generationConfig.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName === "Charon")
    && setup.inputAudioTranscription && setup.systemInstruction.parts[0].text.includes("light.balcony_govee_group"),
    "voice=" + setup?.generationConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName);
  const log = await js(`__log`);
  check("token: " + MODE, MODE === "server" ? log.includes("live auth_tokens%2Fsrv") && !log.some(l => l.startsWith("mint")) : log.includes("mint KEY123") && log.includes("live auth_tokens%2Fabc"), log.join(", "));
  check("prompt uses the person's name", JSON.stringify(setup?.systemInstruction || "").includes("The person speaking is Dana"));
  if (MODE === "badvoice") check("unknown voice: retried without it", await js(`__setups`) === 2);
  await sleep(600);
  const audioMsgs = await js(`__gem.sent.filter(m => m.realtimeInput?.audio).length`);
  check("microphone audio streams to Gemini (16 kHz PCM)", audioMsgs > 10 && await js(`__gem.sent.find(m => m.realtimeInput?.audio).realtimeInput.audio.mimeType`) === "audio/pcm;rate=16000", audioMsgs + " chunks");

  await emit({ serverContent: { interimInputTranscription: { text: "כבה את האור" } } });
  await sleep(100);
  check("live caption while speaking", await js(`$("you").textContent`) === "כבה את האור");
  await shot(MODE + "-2-listening");

  // Group: both neons chosen -> one call to the group.
  await emit({ toolCall: { functionCalls: [{ id: "c1", name: "control", args: { actions: [
    { entity_id: "light.neon_light_l", service: "turn_off" }, { entity_id: "light.neon_light_r", service: "turn_off" }] } }] } });
  await sleep(500);
  check("neons switched as one group call", svc.length === 1 && svc[0].includes('"light.balcony_govee_group"') && !svc[0].includes("neon"), svc.join(" | "));
  const tr = await js(`__gem.sent.filter(m => m.toolResponse).pop()`);
  check("tool result returned to Gemini", tr?.toolResponse.functionResponses[0].id === "c1" && tr.toolResponse.functionResponses[0].response.results[0].status === "ok");
  check("action card shown", (await js(`$("cards").innerText`)).includes("Balcony Govee Group"));

  // Gemini answers out loud.
  await emit({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: sine(1.6, 220) } }] }, outputTranscription: { text: "בוצע, המרפסת חשוכה." } } });
  await sleep(250);
  check("speaking state with caption", await js(`document.body.dataset.state`) === "speaking" && (await js(`$("reply").textContent`)).includes("בוצע"));
  await shot(MODE + "-3-speaking");
  for (const text of [" העוצמה על שמונים", "אחוז.", "של", "ום, 24.5 ב-TV"]) await emit({ serverContent: { outputTranscription: { text } } });
  const cap = await js(`$("reply").textContent`);
  check("captions: lost Hebrew spaces restored, split words kept", cap.endsWith("העוצמה על שמונים אחוז. שלום, 24.5 ב-TV"), cap);
  await emit({ serverContent: { turnComplete: true } });
  await sleep(1900);
  check("back to listening after it finishes talking", await js(`document.body.dataset.state`) === "listening");

  // Risky actions: only a tap on the screen runs them, whatever is said and however often the model asks.
  svc.length = 0;
  const ask = async action => { await emit({ toolCall: { functionCalls: [{ id: "r", name: "control", args: { actions: [action] } }] } }); await sleep(400);
    return js(`__gem.sent.filter(m => m.toolResponse).pop().toolResponse.functionResponses[0].response.results[0].status`); };
  const heard = async text => { await emit({ serverContent: { turnComplete: true } }); await emit({ serverContent: { inputTranscription: { text } } }); };
  const confirm = async () => { await js(`document.querySelector(".card.ask button").click(); 1`); await sleep(300); };
  const front = { entity_id: "lock.front_door", service: "unlock" }, said = [await ask(front)];
  await shot(MODE + "-4-confirm");
  for (const text of ["no, don't", "yes"]) { await heard(text); said.push(await ask(front)); }
  check("unlock never runs on speech", said.every(s => s === "needs_tap") && svc.length === 0, said.join());
  check("asking again keeps one Confirm card", await js(`document.querySelectorAll(".card.ask").length`) === 1);
  await confirm();
  check("a tap on Confirm unlocks, once", svc.length === 1 && svc[0].startsWith("lock/unlock") && await js(`document.querySelectorAll(".card.ask").length`) === 0, svc.join(" | "));
  svc.length = 0;
  check("a script that opens a door needs a tap, an outdoor lamp doesn't", await ask({ entity_id: "script.open_front_door", service: "turn_on" }) === "needs_tap" && svc.length === 0 &&
    await ask({ entity_id: "switch.outdoor_lamp", service: "turn_on" }) === "ok");
  await js(`document.querySelectorAll(".card").forEach(c => c.remove()); 1`); svc.length = 0;
  await ask({ entity_id: "cover.blind", service: "set_cover_position", position: 10 });
  await js(`window.__first = document.querySelector(".card.ask"); 1`);
  await ask({ entity_id: "cover.blind", service: "set_cover_position", position: 100 });
  await js(`__first.querySelector("button").click(); 1`); await sleep(300);
  check("a tap approves exactly what its card says", svc.length === 1 && svc[0].includes('"position":10}') && await js(`__first.innerText.includes("10%")`), svc.join(" | "));
  await js(`document.querySelectorAll(".card").forEach(c => c.remove()); 1`);
  await js(`policy.rules.sensitive = ["light.neon_light_l"]; 1`); svc.length = 0;
  check("devices the owner marked need a tap, also through their group", await ask({ entity_id: "light.neon_light_l", service: "turn_on" }) === "needs_tap" &&
    await ask({ entity_id: "light.balcony_govee_group", service: "turn_on" }) === "needs_tap" && svc.length === 0);
  await js(`policy.rules = {}; document.querySelectorAll(".card").forEach(c => c.remove()); 1`);

  // Which one? Switches on the screen.
  await emit({ toolCall: { functionCalls: [{ id: "ch", name: "choose", args: { entity_ids: ["light.neon_light_l", "light.neon_light_r", "fan.nisko", "lock.front_door"] } }] } });
  await sleep(500); svc.length = 0;
  check("unclear device: switches with their states", await js(`[...document.querySelectorAll(".pick")].map(b => b.dataset.id + b.getAttribute("aria-checked") + b.disabled).join()`) ===
    "light.neon_light_ltruefalse,light.neon_light_rtruefalse,fan.niskofalsetrue");
  await shot(MODE + "-7-picker");
  await js(`document.querySelector('.pick[data-id="light.neon_light_l"]').click(); 1`); await sleep(300);
  check("a switch acts at once and shows it", svc.length === 1 && svc[0].startsWith("light/turn_off") && svc[0].includes("neon_light_l") &&
    await js(`document.querySelector('.pick[data-id="light.neon_light_l"]').getAttribute("aria-checked")`) === "false", svc.join(" | "));
  svc.length = 0;
  await js(`[...document.querySelectorAll("#picker .btn")].find(b => b.textContent === "All off").click(); 1`); await sleep(300);
  check("All off is one call, without the offline one", svc.length === 1 && svc[0].includes("neon_light_l") && svc[0].includes("neon_light_r") && !svc[0].includes("nisko"), svc.join(" | "));
  await js(`document.querySelector("#picker header button").click(); 1`);
  await emit({ serverContent: { turnComplete: true } });

  // Questions about sensors.
  await emit({ toolCall: { functionCalls: [{ id: "c5", name: "find", args: { query: "office temperature" } }] } });
  await sleep(400);
  const f = await js(`__gem.sent.filter(m => m.toolResponse).pop().toolResponse.functionResponses[0].response.matches`);
  check("find answers sensor questions", f?.[0]?.entity_id === "sensor.office_temperature" && f[0].state === "24.5 °C", JSON.stringify(f?.[0]));

  // DJ mode: a vibe becomes one Music Assistant call with a list of songs and radio mode.
  svc.length = 0;
  await emit({ toolCall: { functionCalls: [{ id: "dj", name: "control", args: { actions: [{ entity_id: "media_player.balcony_speakers_2", service: "play_music",
    tracks: ["Omer Adam - Tel Aviv", "Shlomo Artzi - Yareach"], radio_mode: true }] } }] } });
  await sleep(400);
  const dj = JSON.parse((svc[0] || " {}").slice(svc[0]?.indexOf(" ") + 1));
  check("DJ mode plays a song list with radio mode", svc[0]?.startsWith("music_assistant/play_media") && dj.media_id?.length === 2 && dj.media_type === "track" && dj.radio_mode === true && !dj.tracks, svc.join(" | "));

  // Schedules: saved as one-time automations in the home's time, with the same checks as control.
  const call = async (name, args) => {
    const n = await js(`__gem.sent.filter(m => m.toolResponse).length`);
    await emit({ toolCall: { functionCalls: [{ id: "s", name, args }] } });
    for (let i = 0; i < 50 && await js(`__gem.sent.filter(m => m.toolResponse).length`) === n; i++) await sleep(50);
    return js(`__gem.sent.filter(m => m.toolResponse).pop().toolResponse.functionResponses[0].response`);
  };
  svc.length = 0;
  const fan = [{ entity_id: "fan.nisko", service: "turn_on" }];
  const s1 = await call("schedule", { in_seconds: 1200, actions: fan }), c1 = conf.pop();
  const due = c1 && c1.body.conditions[0].value_template.match(/\d{4}-\d\d-\d\d/)[0] + "T" + c1.body.triggers[0].at;
  check("fan in 20 minutes: home's time, right date, even if offline now, nothing runs now", c1?.method === "POST" && /^home_voice_\d+_\w+$/.test(c1.id) &&
    Math.abs(Date.parse(due + "Z") - Date.parse(wall(12e5) + "Z")) <= 5000 && c1.body.actions.length === 1 && c1.body.actions[0].action === "fan.turn_on" &&
    c1.body.actions[0].target.entity_id[0] === "fan.nisko" && s1.results[0].status === "scheduled" && s1.results[0].at === due && svc.length === 0, due);
  const five = wall(864e5).slice(0, 10) + "T05:00:00";
  await call("schedule", { at: five, actions: [{ entity_id: "script.office_ac_smart_on", service: "turn_on", temperature: 24 }] });
  const c2 = conf.pop();
  check("AC to 24 at 5 tomorrow", c2?.body.triggers[0].at === "05:00:00" && c2.body.conditions[0].value_template.includes(five.slice(0, 10)) &&
    c2.body.actions[0].action === "script.turn_on" && c2.body.actions[0].data.variables.temperature === 24);
  check("card shows the day and time", (await js(`$("cards").innerText`)).includes("Tomorrow 05:00"));
  await shot(MODE + "-6-schedule");
  check("prompt has sunrise and sunset in the home's time", JSON.stringify(setup.systemInstruction).includes("Next sunrise: 2026-12-20T06:34, next sunset: 2026-12-19T16:40"));
  const off = [{ entity_id: "fan.nisko", service: "turn_off" }];
  await emit({ toolCall: { functionCalls: [{ id: "p0", name: "control", args: { actions: [{ entity_id: "light.neon_light_l", service: "turn_on" }] } },
    { id: "p1", name: "schedule", args: { in_seconds: 300, actions: fan } }, { id: "p2", name: "schedule", args: { at: five, actions: off } }] } });
  await sleep(600);
  check("on now, on later and off later in one request", svc.length === 1 && svc[0].startsWith("light/turn_on") &&
    conf.map(c => c.body.actions[0].action).sort().join() === "fan.turn_off,fan.turn_on" && new Set(conf.map(c => c.id)).size === 2, conf.map(c => c.body.triggers[0].at).join());
  conf.length = 0; svc.length = 0;
  const t1 = await call("schedule", { in_seconds: 600, timer_name: "Pasta" }), c3 = conf.pop();
  check("plain timer alerts only this user's phone", c3?.body.actions.length === 1 && c3.body.actions[0].action === "notify.mobile_app_dana" &&
    c3.body.actions[0].data.data.persistent === true && t1.alerts.join() === "the user's phone");
  await call("schedule", { in_seconds: 600, timer_name: "Pasta", speaker: "media_player.balcony_speakers_2", announcement: "הפסטה מוכנה" });
  const c4 = conf.pop(), say = c4?.body.actions[1];
  check("timer with a named speaker also announces", c4?.body.actions.length === 2 && say.action === "music_assistant.play_announcement" &&
    say.target.entity_id === "media_player.balcony_speakers_2" && say.data.message === "הפסטה מוכנה" && say.data.tts_entity_id === "tts.elevenlabs");
  const bad = [{ actions: fan }, { in_seconds: 5, actions: fan }, { at: wall(-6e4), actions: fan }, { at: "2027-02-30T05:00", actions: fan }, { in_seconds: 60 },
    { in_seconds: 60, at: five, actions: fan }, { in_seconds: 60, timer_name: "x", actions: fan }, { in_seconds: 60, timer_name: "{{ states }}" }, { in_seconds: 60, timer_name: "x", speaker: "fan.nisko" }];
  const errors = []; for (const b of bad) errors.push((await call("schedule", b)).error);
  check("bad times and requests are refused", errors.every(Boolean) && conf.length === 0, errors.filter(Boolean).length + "/" + bad.length);
  // A scheduled unlock needs a tap too, and the tap schedules it instead of unlocking now.
  const later = { in_seconds: 900, actions: [{ entity_id: "lock.front_door", service: "unlock" }] };
  const u1 = await call("schedule", later);
  await heard("yes");
  const u2 = await call("schedule", later);
  check("scheduled unlock waits for a tap", [u1, u2].every(x => x.results[0].status === "needs_tap") && conf.length === 0 && svc.length === 0);
  await confirm();
  check("the tap schedules it, nothing unlocks now", conf.pop()?.body.actions[0].action === "lock.unlock" && svc.length === 0);
  refuse = true;
  const no = await call("schedule", { in_seconds: 60, actions: fan }); refuse = false;
  check("without administrator rights it says so", no.results[0].status === "error" && no.results[0].message.includes("administrator"));
  const idAt = ms => "home_voice_" + Math.floor(Date.parse(wall(ms) + "Z") / 1000) + "_abc123";
  saved = [[idAt(36e5), "Later"], [idAt(6e5), "Sooner"], [idAt(-36e5), "Old"], [idAt(-12e4), "Just ran"], ["home_voice_mine", "The user's own"]];
  const list = await call("scheduled", {});
  check("list shows upcoming, cleans up only its own old ones", list.upcoming.map(x => x.what).join() === "Sooner,Later" && conf.length === 1 && conf[0].method === "DELETE" && conf[0].id === saved[2][0]);
  conf.length = 0; saved = [];
  const foreign = await call("scheduled", { cancel_id: "1712345678901" }), gone = conf.length;
  await call("scheduled", { cancel_id: list.upcoming[0].id });
  check("cancel deletes its own schedule, never another automation", foreign.error && gone === 0 && conf.length === 1 && conf[0].method === "DELETE" && conf[0].id === list.upcoming[0].id);
  await js(`document.querySelectorAll(".card").forEach(c => c.remove()); 1`); svc.length = 0;

  // Tap while listening = "I'm done".
  await emit({ serverContent: { turnComplete: true } }); await sleep(100);
  await tap(206, 330); await sleep(200);
  check("tap while listening sends end of speech", await js(`__gem.sent.some(m => m.realtimeInput?.audioStreamEnd)`) && await js(`document.body.dataset.state`) === "thinking");

  await emit({ toolCall: { functionCalls: [{ id: "w1", name: "whisper", args: { on: true } }] } }); await sleep(300);
  check("whisper mode lowers the speaker", await js(`audio.vol.gain.value`) < 0.5);
  await emit({ toolCall: { functionCalls: [{ id: "c6", name: "end_conversation", args: {} }] } });
  await sleep(3000);
  check("whisper mode ends with the conversation", await js(`audio.vol.gain.value`) === 1);
  check("end_conversation returns to idle and frees the mic", await js(`document.body.dataset.state`) === "idle" && await js(`audio.stream === null`));
  // It listens as soon as the microphone is open, and keeps what is said until Gemini is connected.
  await js(`__slow = 1500; startSession(); 1`);
  const hints = []; for (let i = 0; i < 12; i++) { hints.push(await js(`[S.state, S.ready, $("hint").textContent].join("/")`)); await sleep(60); }
  check("listening shows before Gemini is connected", hints.includes("listening/false/Listening, speak now"), [...new Set(hints)].join(" "));
  await sleep(1600);
  check("speech from before the connection is sent", await js(`S.ready && __gem.sent.filter(m => m.realtimeInput?.audio).length > 25`));
  await js(`endSession(); $("gear").click(); 1`); await sleep(600);
  check("settings show how long the start took", (await js(`$("timing").textContent`)).startsWith("Last start: microphone"));
  await js(`$("sClose").click(); __slow = 30; 1`);
  // Leaving while it is still starting must not leave the mic on.
  const left = await js(`(async () => { startSession(); endSession(); await new Promise(r => setTimeout(r, 1200)); return [document.body.dataset.state, audio.stream === null, S.ws === null]; })()`);
  check("leaving during start keeps the mic off", left.join() === "idle,true,true", left.join());
  // DJ button: hidden while nothing plays, opens a DJ chat about the song that is on.
  check("DJ button hidden when no music plays", await js(`$("dj").classList.contains("off")`));
  music = ["playing", "Tel Aviv", "Omer Adam"];
  await js(`refreshHome()`); await sleep(300);
  check("DJ button shows while music plays", !(await js(`$("dj").classList.contains("off")`)));
  const djIn = async language => { await js(`Object.defineProperty(navigator, "language", { value: "${language}", configurable: true }); $("dj").click(); 1`); await sleep(1500); };
  for (const [code, name] of [["en-US", "English"], ["iw-IL", "Hebrew"]]) { // some Android versions call Hebrew "iw"
    await djIn(code);
    check("DJ speaks the phone's language first: " + name, await js(`__gem.sent.filter(m => m.realtimeInput?.text).pop()?.realtimeInput.text.includes("Speak ${name} first")`));
    await js(`endSession(); 1`); await sleep(300);
  }
  await djIn("he-IL");
  const djText = await js(`__gem.sent.filter(m => m.realtimeInput?.text).map(m => m.realtimeInput.text).pop() || ""`);
  check("DJ button opens a DJ chat about the song", await js(`document.body.dataset.state`) !== "idle" && djText.includes("DJ button") && djText.includes('"Tel Aviv" by Omer Adam'), djText.slice(0, 80));
  check("DJ button hides during the chat", await js(`getComputedStyle($("dj")).opacity`) === "0");
  await js(`endSession(); 1`); await sleep(300);
  const jsErr = (await js(`__log`)).filter(l => l.startsWith("JSERR"));
  check("no page errors", jsErr.length === 0, jsErr.join(" "));
  await shot(MODE + "-5-end");

  // Home rules: the administrator picks a dashboard; a family member gets what they can see there.
  music = ["idle", null, null];
  await js(`$("gear").click(); 1`); await sleep(400);
  await js(`$("sRules").click(); 1`); await sleep(500);
  await shot(MODE + "-8-rules");
  await js(`$("rDash").value = "areas"; $("rSave").click(); 1`); await sleep(300);
  check("an automatic dashboard is refused", (await js(`$("rNote").textContent`)).includes("No devices") && await js(`__rules === null`));
  await js(`$("rDash").value = "home"; [...$("rList").children].find(r => r.textContent.includes("outdoor_lamp")).querySelectorAll("input")[1].click(); $("rSave").click(); 1`); await sleep(400);
  check("rules are saved for the whole home", JSON.stringify(await js(`__rules`)) === '{"dashboard":"home","sensitive":[],"allow":["switch.outdoor_lamp"]}');
  await js(`__user.is_admin = false; policy = null; everything = null; $("settings").classList.remove("on"); refreshHome()`);
  const seen = await js(`S.home.entities.map(e => e[0]).sort().join()`);
  check("family member: own views, group members, speaker twin and extras only", seen === "light.balcony_govee_group,light.neon_light_l,light.neon_light_r,media_player.balcony_dlna,media_player.balcony_speakers_2,switch.outdoor_lamp", seen);
  svc.length = 0;
  const denied = await js(`(async () => [(await control([{ entity_id: "fan.nisko", service: "turn_on" }])).results[0].status, (await getState(["sensor.office_temperature"])).length,
    (await findEntities("office temperature")).length, (await findEntities("balcony humidity")).length])()`);
  check("other devices can't be used, read or found", denied.join() === "error,0,0,1" && svc.length === 0, denied.join());
  await js(`$("gear").click(); 1`); await sleep(400);
  check("family member doesn't see Home rules", await js(`$("sRules").hidden`));
  await js(`const real = dashboardIds; dashboardIds = async () => { throw new Error("down"); }; policy = null; window.__closed = loadHome().then(() => "open", () => "closed").finally(() => { dashboardIds = real; }); 1`);
  check("rules that can't be read block, not open", await js(`__closed`) === "closed");

  // Invitation and sign-in.
  const base = "http://127.0.0.1:" + server.address().port + "/local/voice/index.html";
  const go = async q => { await cdp("Page.navigate", { url: base + q }); await sleep(1200); };
  await js(`$("sInvite").click(); 1`); await sleep(400);
  const link = await js(`$("inLink").value`);
  check("invitation: the home's outside address only, with a QR code", link === "https://abc.example/local/voice/index.html?invite" && await js(`Boolean($("qr"))`), link);
  await shot(MODE + "-9-invite");
  auth.length = 0;
  await go("?invite");
  check("invitation page: app link for this home, no sign-in", (await js(`$("jGo").getAttribute("href")`)).startsWith("intent://connect?address=" + encodeURIComponent(base.split("/local")[0]) + "#Intent;scheme=homevoice;") &&
    await js(`$("join").classList.contains("on")`) && auth.length === 0);
  await shot(MODE + "-10-join");
  await go("?code=bad");
  check("a link with a foreign code changes nothing", await js(`signedIn()`) && auth.length === 0);
  await go("?assist=1");
  check("a link can't open the microphone", await js(`S.state === "idle" && !audio.stream`));
  await js(`$("sOut").click(); 1`); await sleep(800);
  check("sign out also ends it in Home Assistant", auth.some(a => a === "/auth/revoke token=r"), auth.join(" | "));
  await go("?signedout");
  check("signed out: sign-in screen", await js(`$("onboard").classList.contains("on")`));
  await js(`$("obBtn").click(); 1`); await sleep(800);
  const state = await js(`new URLSearchParams(location.search).get("state")`);
  await go("?code=good&state=" + state);
  check("own sign-in is accepted, then the last step opens", state?.length > 20 && await js(`cfg.refresh`) === "r2" && await js(`$("settings").classList.contains("on") && $("sClose").hidden && $("sUser").value`) === "Dana");
  await shot(MODE + "-11-last-step");
  check("nothing used the administrator-only template call", restTemplates === 0);
  const late = (await js(`__log`)).filter(l => l.startsWith("JSERR"));
  check("no page errors at the end", late.length === 0, late.join(" "));
  console.log(results.join("\n"));
  chrome.kill(); server.close(); process.exit(0);
})().catch(e => { console.log(results.join("\n")); console.log("CRASH", e); chrome.kill(); server.close(); process.exit(1); });
