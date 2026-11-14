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
  if (!el) return "NOTFOUND:" + t;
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

// --- A) layer rotation add-user (correct frow: contains "rotation order") ---
await p.goto(BASE + "/schedules/sch_df25842e35f19108", { waitUntil: "networkidle0" });
await sleep(900);
const addUserRes = await ev(async () => {
  const frow = [...document.querySelectorAll(".editor-card .frow")].find(f => f.textContent.includes("rotation order"));
  const vs = frow?.querySelector(".vsel"); if (!vs) return "NOVSEL";
  vs.querySelector(".sel-btn").click();
  await new Promise(r => setTimeout(r, 600));
  const opts = [...vs.querySelectorAll(".sel-pop .sel-it")].map(i => i.textContent.trim());
  const it = [...vs.querySelectorAll(".sel-pop .sel-it")].find(i => i.textContent.trim() === "gina");
  if (it) it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  else vs.querySelector(".sel-btn").click();
  return "opts=" + JSON.stringify(opts) + " picked=" + (it ? "gina" : "none");
});
log("rotation add-user:", addUserRes);
await sleep(500);
log("rotation chips:", await ev(() => [...document.querySelectorAll(".editor-card .frow")].find(f => f.textContent.includes("rotation order"))?.textContent.trim()));
await shot("40-layer-adduser2");

// --- B) user update: change gina email, save, verify ---
await p.goto(BASE + "/users", { waitUntil: "networkidle0" });
await sleep(600);
await ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("gina"));
  tr?.querySelector(".row-actions .btn.xs:not(.danger)")?.click();
});
await sleep(500);
const emailInp = await ev(() => {
  const c = document.querySelector(".editor-card");
  const lab = [...c.querySelectorAll("label.f")].find(l => l.textContent.trim().startsWith("email"));
  const i = lab.querySelector("input");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "gina@newcorp.io");
  i.dispatchEvent(new Event("input", { bubbles: true }));
  return i.value;
});
log("email set to:", emailInp);
await clickTxt(".editor-card .btn.accent", "save");
await sleep(900);
log("toast:", JSON.stringify(await toastTxt()));
await p.reload({ waitUntil: "networkidle0" }); await sleep(600);
log("gina row after email update:", await ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("gina"));
  return tr ? tr.textContent.trim() : null;
}));

// --- C) edit bob (member role): what does role select show? ---
await ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("bob"));
  tr?.querySelector(".row-actions .btn.xs:not(.danger)")?.click();
});
await sleep(500);
const roleDisp = await ev(() => {
  const c = document.querySelector(".editor-card");
  const lab = [...c.querySelectorAll("label.f")].find(l => l.textContent.trim().startsWith("role"));
  return lab?.querySelector(".sel-val")?.textContent.trim() + " | muted=" + (lab?.querySelector(".sel-val")?.classList.contains("muted"));
});
log("bob role select shows:", JSON.stringify(roleDisp));
await shot("41-bob-role");
await clickTxt(".editor-card .btn.xs", "cancel");
await sleep(300);

// --- D) schedules list: what does tmp-audit show? + legend names on oncall ---
await p.goto(BASE + "/schedules", { waitUntil: "networkidle0" });
await sleep(700);
const schRows = await ev(() => [...document.querySelectorAll("tbody tr")].map(r => r.textContent.trim().replace(/\s+/g, " ")));
log("schedule rows:", JSON.stringify(schRows));
await shot("42-schedules-final");

// --- E) policies list: flow col content ---
await p.goto(BASE + "/policies", { waitUntil: "networkidle0" });
await sleep(700);
const polRows = await ev(() => [...document.querySelectorAll("tbody tr")].map(r => r.textContent.trim().replace(/\s+/g, " ")));
log("policy rows:", JSON.stringify(polRows));
await shot("43-policies-final");

console.log("\n=== console errors ==="); [...new Set(errs)].forEach(e => console.log("  ", e));
console.log("=== page errors ==="); [...new Set(pgErrs)].forEach(e => console.log("  ", e));
console.log("=== api errors ==="); [...new Set(netErrs)].forEach(e => console.log("  ", e));
await b.close();
