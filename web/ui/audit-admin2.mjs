import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const SHOT = n => `shots/audit-admin-${n}.png`;
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const errs = [], pgErrs = [], netErrs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
p.on("pageerror", e => pgErrs.push(String(e.message || e).slice(0, 300)));
p.on("response", r => { if (r.status() >= 400 && r.url().includes("/api/")) netErrs.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")}`); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = n => p.screenshot({ path: SHOT(n) });
const log = (...a) => console.log("▸", ...a);
const ev = (fn, ...a) => p.evaluate(fn, ...a);
const clickTxt = (sel, txt) => ev((s, t) => {
  const els = [...document.querySelectorAll(s)];
  const el = els.find(e => e.textContent.trim().toLowerCase() === t.toLowerCase())
    || els.find(e => e.textContent.trim().toLowerCase().includes(t.toLowerCase()));
  if (!el) return "NOTFOUND:" + t + " in [" + els.map(e => e.textContent.trim().slice(0, 30)).join("|") + "]";
  el.click(); return "ok";
}, sel, txt);
const setInp = (el, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
const toastTxt = () => ev(() => [...document.querySelectorAll(".toasts .toast")].map(t => t.textContent).join(" | "));

await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
await sleep(400);

// --- 1) on-call: what does gina's override block show? ---
await p.goto(BASE + "/oncall", { waitUntil: "networkidle0" });
await sleep(1200);
const ovrInfo = await ev(() => {
  const wk = [...document.querySelectorAll(".week")].find(w => w.querySelector("h4")?.textContent.includes("primary"));
  if (!wk) return "NOWEEK";
  return [...wk.querySelectorAll(".blk.ovr")].map(b => b.textContent.trim());
});
log("primary week ovr blocks:", JSON.stringify(ovrInfo));
const whoLine = await ev(() => {
  const c = [...document.querySelectorAll(".card")].find(c => c.querySelector("h3")?.textContent.includes("primary"));
  return c ? c.querySelector(".who")?.textContent.trim() : null;
});
log("primary card who:", JSON.stringify(whoLine));
const pill = await ev(() => document.querySelector(".ocpill")?.textContent.trim() || "none");
log("topbar ocpill:", JSON.stringify(pill));
await shot("30-oncall-ovr-names");

// --- 2) schedule editor: does the + user select work? (retest, slower) ---
await p.goto(BASE + "/schedules/sch_df25842e35f19108", { waitUntil: "networkidle0" });
await sleep(800);
const addUserRes = await ev(async () => {
  const frow = [...document.querySelectorAll(".editor-card .frow")].find(f => f.textContent.includes("rotation"));
  const vs = frow?.querySelector(".vsel"); if (!vs) return "NOVSEL";
  vs.querySelector(".sel-btn").click();
  await new Promise(r => setTimeout(r, 600));
  const opts = [...vs.querySelectorAll(".sel-pop .sel-it")].map(i => i.textContent.trim());
  const it = [...vs.querySelectorAll(".sel-pop .sel-it")].find(i => i.textContent.trim() === "gina");
  if (it) it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  else vs.querySelector(".sel-btn").click();
  return "opts=" + JSON.stringify(opts) + " picked=" + (it ? "gina" : "none");
});
log("layer add-user select:", addUserRes);
await sleep(500);
const orderNow = await ev(() => [...document.querySelectorAll(".editor-card .frow .uchip")].map(c => c.textContent.trim()).join(","));
log("rotation chips now:", orderNow);
await shot("31-layer-adduser");
// don't save (save is broken anyway) — check what chip shows for gina

// --- 3) new policy: create works? add step → target schedule primary ---
await p.goto(BASE + "/policies/new", { waitUntil: "networkidle0" });
await sleep(600);
await ev(setInp, await p.$(".tb input.in"), "tmp-audit-pol");
log("add step:", await clickTxt(".tb ~ * .btn, .btn", "+ step"));
await sleep(500);
// kind select → schedule
const kindRes = await ev(async () => {
  const tgt = document.querySelector(".tgt"); if (!tgt) return "NOTGT";
  const vs = tgt.querySelector(".vsel");
  vs.querySelector(".sel-btn").click();
  await new Promise(r => setTimeout(r, 400));
  const it = [...vs.querySelectorAll(".sel-it")].find(i => i.textContent.trim() === "schedule");
  if (!it) return "NOKIND opts=" + [...vs.querySelectorAll(".sel-it")].map(i => i.textContent).join(",");
  it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return "ok";
});
log("kind→schedule:", kindRes);
await sleep(400);
const schedRes = await ev(async () => {
  const tgt = document.querySelector(".tgt");
  const vss = [...tgt.querySelectorAll(".vsel")];
  const vs = vss[1]; if (!vs) return "NO2SEL";
  vs.querySelector(".sel-btn").click();
  await new Promise(r => setTimeout(r, 400));
  const it = [...vs.querySelectorAll(".sel-it")].find(i => i.textContent.trim() === "primary");
  if (!it) { vs.querySelector(".sel-btn").click(); return "NOSCHED " + [...vs.querySelectorAll(".sel-it")].map(i => i.textContent).join(","); }
  it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return "ok";
});
log("schedule→primary:", schedRes);
await shot("32-policy-new-form");
const nb = netErrs.length;
log("save new policy:", await clickTxt(".tb .btn.accent", "save"));
await sleep(1200);
log("url:", p.url(), "| toast:", JSON.stringify(await toastTxt()), "| netErrs:", netErrs.slice(nb));
await shot("33-policy-new-saved");
await sleep(2000);
// back on list: does flow column show on-call:primary?
const flowCell = await ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("tmp-audit-pol"));
  return tr ? [...tr.querySelectorAll("td")].map(td => td.textContent.trim()) : null;
});
log("tmp-audit-pol row:", JSON.stringify(flowCell));
await shot("34-policy-list");

// --- 4) re-check: policy row click + edit link both dead? quick confirm on payments policy ---
await ev(() => [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("payments oncall"))?.querySelector("a.btn")?.click());
await sleep(1800);
log("pol_payments — url:", p.url(), "| spinner?", await ev(() => !!document.querySelector(".spin")), "| netErrs:", netErrs.slice(-2));
await shot("35-policy-edit2");

// --- 5) users page: admin's own row + check for any confirm attr ---
await p.goto(BASE + "/users", { waitUntil: "networkidle0" });
await sleep(500);
await shot("36-users-final");

console.log("\n=== console errors ==="); [...new Set(errs)].forEach(e => console.log("  ", e));
console.log("=== page errors ==="); [...new Set(pgErrs)].forEach(e => console.log("  ", e));
console.log("=== api errors ==="); [...new Set(netErrs)].forEach(e => console.log("  ", e));
await b.close();
