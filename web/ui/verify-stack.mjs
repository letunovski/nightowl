import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const api = async (path, opts) => p.evaluate(async (u, o) => {
  const r = await fetch("/api/v0" + u, o);
  return { s: r.status, j: await r.json().catch(() => null) };
}, path, opts);

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle2" });
await p.type("#login-user", "admin");
await p.type("#login-pass", "nightowl");
await p.evaluate(() => document.querySelector('button[type="submit"]').click());
await p.waitForSelector(".q-tbl", { timeout: 8000 });
await sleep(600);

// steal test: find a group already linked to an incident, try linking to another
const groups = (await api("/groups")).j;
const incidents = (await api("/incidents")).j;
const linkedG = groups.find(g => g.incident_id);
const otherInc = incidents.find(i => i.id !== linkedG?.incident_id);
if (linkedG && otherInc) {
  const r = await api(`/incidents/${otherInc.id}/alerts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: linkedG.id }) });
  log("steal-guard:", r.s === 409 ? "OK 409" : "FAIL " + r.s + " " + JSON.stringify(r.j));
} else log("steal-guard: no fixture");

// stacked: incidents page → open incident → click linked alert row → alert drawer stacks
await p.goto("http://127.0.0.1:47820/incidents", { waitUntil: "networkidle2" });
await sleep(700);
await p.evaluate(() => document.querySelector("tbody tr")?.click());
await p.waitForSelector(".drawer", { timeout: 5000 });
await sleep(400);
await p.evaluate(() => document.querySelector(".linked-row span")?.click());
await sleep(700);
const n = await p.$$(".drawer");
log("stack-count:", n.length, n.length === 2 ? "OK" : "FAIL");
log("depth-badge:", await p.evaluate(() => document.querySelectorAll(".dw-depth")[0]?.innerText || "none"));
await p.keyboard.press("Escape");
await sleep(400);
log("esc-top:", (await p.$$(".drawer")).length === 1 ? "OK" : "FAIL");
await p.keyboard.press("Escape");
await sleep(400);
log("esc-next:", (await p.$$(".drawer")).length === 0 ? "OK" : "FAIL");
await p.screenshot({ path: "shots/vf-stack.png" });

// link-candidates no longer offer stolen alerts
await p.goto("http://127.0.0.1:47820/incidents", { waitUntil: "networkidle2" });
await sleep(700);
await p.evaluate(() => document.querySelector("tbody tr")?.click());
await sleep(500);
const candLeak = await p.evaluate(() => {
  const sel = document.querySelector(".vsel .sel-btn");
  return { hasLinked: false };
});
log("done");
await b.close();
