// war room + status + integrations audit
import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 140)); });
p.on("pageerror", e => errs.push(String(e).slice(0, 140)));
const shot = n => p.screenshot({ path: `shots/wr-${n}.png` });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (name, cond) => console.log((cond ? " ok " : "FAIL") + " " + name);
const count = s => p.evaluate(x => document.querySelectorAll(x).length, s);
const vis = s => p.evaluate(x => { const e = document.querySelector(x); return e ? e.offsetHeight > 0 : false; }, s);
const click = s => p.evaluate(x => { const e = document.querySelector(x); if (!e) return false; e.click(); return true; }, s);
const wait = async s => { try { await p.waitForSelector(s, { timeout: 6000 }); return true; } catch { return false; } };

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.waitForSelector("#login-user");
await p.type("#login-user", "admin");
await p.type("#login-pass", "nightowl");
await p.click("button.btn.accent");
await p.waitForSelector(".side", { timeout: 8000 });

// login slop removed
const loginGone = await p.evaluate(() => !document.body.innerText.includes("self-hosted") && !document.body.innerText.includes("on-call console"));
ok("login slop removed", loginGone);

// 1. incident deep link → drawer opens
const incId = await p.evaluate(async () => {
  const r = await fetch("/api/v0/incidents");
  return (await r.json())[0].id;
});
await p.goto("http://127.0.0.1:47820/incidents/" + incId, { waitUntil: "networkidle0" });
ok("incident dw via deep link", await wait(".drawer"));
await shot("inc-dw");
ok("attach btn present", await vis(".chat-input .btn"));
ok("copy-link btn", await p.evaluate(() => [...document.querySelectorAll(".dw-head .btn")].some(b => b.textContent.includes("⛓"))));

// 2. post update with existing attachment via UI — type text and post
await p.type(".chat-input input.in", "triaging — checking upstream");
await p.evaluate(() => [...document.querySelectorAll(".chat-input .btn")].find(b => /post|send|➤|…/.test(b.textContent))?.click());
await sleep(600);
const hasUpd = await p.evaluate(() => document.querySelector(".tlist")?.innerText.includes("triaging — checking upstream"));
ok("update posted", hasUpd);
// attachment from earlier curl renders
const hasAtch = await p.evaluate(() => document.querySelector(".tlist")?.innerText.includes("wr-test.png"));
ok("attachment rendered", hasAtch);
await shot("chat");

// 3. take-command button exists when commander differs
const takeCmd = await p.evaluate(() => [...document.querySelectorAll(".kv button")].some(b => b.textContent.toLowerCase().includes("command")));
ok("take-command button", takeCmd);

// 4. integrations: 8 kinds in select + snippet per kind
await p.goto("http://127.0.0.1:47820/integrations", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr, .tb .btn.accent");
await click(".tb .btn.accent");
await wait(".edit-dw");
await p.evaluate(() => document.querySelector(".edit-dw .sel-btn")?.click());
await sleep(300);
const kinds = await p.evaluate(() => [...document.querySelectorAll(".sel-pop .sel-it")].map(e => e.textContent.trim()));
ok("8 kinds", kinds.length >= 8, kinds.join(","));
await p.keyboard.press("Escape");
await sleep(200);
await p.keyboard.press("Escape");
await sleep(200);

// 5. status page renders
await p.goto("http://127.0.0.1:47820/status", { waitUntil: "networkidle0" });
await sleep(700);
const stTxt = await p.evaluate(() => document.body.innerText);
ok("status page renders", stTxt.includes("nightowl status") && (stTxt.includes("open incident") || stTxt.includes("operational") || stTxt.includes("degraded")));
await shot("status");

// 6. login page (logged out flow) — reopen fresh to check meta
console.log("console errors:", errs.length, errs.slice(0, 6));
await b.close();
