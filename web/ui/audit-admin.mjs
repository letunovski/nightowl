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

// --- in-page helpers ---
const ev = (fn, ...a) => p.evaluate(fn, ...a);
const clickTxt = (sel, txt) => ev((s, t) => {
  const els = [...document.querySelectorAll(s)];
  const el = els.find(e => e.textContent.trim().toLowerCase() === t.toLowerCase())
    || els.find(e => e.textContent.trim().toLowerCase().startsWith(t.toLowerCase()))
    || els.find(e => e.textContent.trim().toLowerCase().includes(t.toLowerCase()));
  if (!el) return "NOTFOUND:" + t + " in [" + els.map(e => e.textContent.trim().slice(0, 30)).join("|") + "]";
  el.click(); return "ok";
}, sel, txt);
const fillLabel = (scope, labelTxt, val) => ev((sc, lt, v) => {
  const root = document.querySelector(sc); if (!root) return "NOSCOPE";
  const lab = [...root.querySelectorAll("label.f")].find(l => l.textContent.trim().toLowerCase().startsWith(lt.toLowerCase()));
  const inp = lab?.querySelector("input");
  if (!inp) return "NOINPUT:" + lt;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(inp, v);
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  return "ok";
}, scope, labelTxt, val);
const setInp = (el, v) => { // runs in page context
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
const pickSel = (scopeSel, optTxt, nth = 0) => ev((sc, ot, n) => {
  const roots = [...document.querySelectorAll(sc)];
  const root = roots[n]; if (!root) return "NOSCOPE:" + sc;
  const vs = root.classList.contains("vsel") ? root : root.querySelector(".vsel");
  if (!vs) return "NOVSEL";
  vs.querySelector(".sel-btn").click();
  return new Promise(res => setTimeout(() => {
    const its = [...vs.querySelectorAll(".sel-pop .sel-it")];
    const it = its.find(i => i.textContent.trim().toLowerCase() === ot.toLowerCase())
      || its.find(i => i.textContent.trim().toLowerCase().includes(ot.toLowerCase()));
    if (!it) { vs.querySelector(".sel-btn").click(); res("NOOPT:" + ot + " opts=" + its.map(i => i.textContent.trim()).join(",")); return; }
    it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    res("ok");
  }, 150));
}, scopeSel, optTxt, nth);
const toastTxt = () => ev(() => [...document.querySelectorAll(".toasts .toast")].map(t => t.textContent).join(" | "));
const url = () => p.url();
const mark = tag => { log(`--- ${tag} --- net errors so far: ${netErrs.length}`); };

// login
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
await sleep(400);

// ============ STEP 1: create user gina ============
mark("users");
await p.goto(BASE + "/users", { waitUntil: "networkidle0" });
await sleep(500);
await shot("01-users");
log("new user btn:", await clickTxt(".tb .btn.accent", "new user"));
await p.waitForSelector(".editor-card", { timeout: 5000 });
await fillLabel(".editor-card", "name", "gina");
await fillLabel(".editor-card", "password", "gina12345");
await fillLabel(".editor-card", "email", "gina@corp.io");
await fillLabel(".editor-card", "telegram id", "77881234");
await fillLabel(".editor-card", "phone", "+15550177");
// add rule
log("add rule:", await clickTxt(".editor-card .btn.xs", "+ rule"));
await sleep(300);
// delay input default 60 → set 60 explicitly
await ev(setInp, await p.$(".uchip input[type=number]"), "60");
log("rule channel→sms:", await pickSel(".uchip", "sms"));
await sleep(300);
// target input appears for non-log channels
const tgt = await p.$(".uchip input[placeholder]");
if (tgt) await ev(setInp, tgt, "+15550177");
await shot("02-user-form");
log("save:", await clickTxt(".editor-card .btn.accent", "save"));
await sleep(700);
log("toast:", JSON.stringify(await toastTxt()));
await shot("03-user-saved");
await sleep(2500);
// verify row
const ginaRow = () => ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("gina"));
  return tr ? [...tr.querySelectorAll("td")].map(td => td.textContent.trim()) : null;
});
log("gina row:", JSON.stringify(await ginaRow()));
await p.reload({ waitUntil: "networkidle0" }); await sleep(500);
log("gina row after reload:", JSON.stringify(await ginaRow()));
await shot("04-user-persisted");
// open edit to check fields repopulate
const ginaTr = await p.$$("tbody tr");
for (const tr of ginaTr) {
  const txt = await ev(el => el.textContent, tr);
  if (txt.includes("gina")) { await ev(el => el.querySelector(".row-actions .btn.xs:not(.danger)").click(), tr); break; }
}
await sleep(400);
const fields = await ev(() => {
  const c = document.querySelector(".editor-card");
  if (!c) return null;
  const vals = {};
  [...c.querySelectorAll("label.f")].forEach(l => { const i = l.querySelector("input"); if (i) vals[l.textContent.trim().split(/\s/)[0]] = i.value; });
  vals._rules = [...c.querySelectorAll(".uchip")].map(ch => ch.textContent.trim());
  return vals;
});
log("edit form fields:", JSON.stringify(fields));
await shot("05-user-edit");
await clickTxt(".editor-card .btn.xs", "cancel");
await sleep(300);

// ============ STEP 2: team payments + member gina ============
mark("teams");
await p.goto(BASE + "/teams", { waitUntil: "networkidle0" });
await sleep(500);
await shot("06-teams");
await ev(setInp, await p.$(".form input.in.xs"), "payments");
log("create team:", await clickTxt(".form .btn.accent", "create"));
await sleep(700);
log("toast:", JSON.stringify(await toastTxt()));
await shot("07-team-created");
await sleep(2500);
// add member gina via row select
const teamTr = () => ev(() => [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("payments")));
log("pick member gina:", await ev(async () => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("payments"));
  if (!tr) return "NOTEAMROW";
  const vs = tr.querySelector(".vsel"); if (!vs) return "NOVSEL";
  vs.querySelector(".sel-btn").click();
  await new Promise(r => setTimeout(r, 200));
  const it = [...vs.querySelectorAll(".sel-pop .sel-it")].find(i => i.textContent.trim() === "gina");
  if (!it) { vs.querySelector(".sel-btn").click(); return "NOOPT " + [...vs.querySelectorAll(".sel-it")].map(i => i.textContent).join(","); }
  it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return "ok";
}));
await sleep(800);
const payRow = () => ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("payments"));
  return tr ? tr.textContent.trim() : null;
});
log("payments row:", JSON.stringify(await payRow()));
await shot("08-member-added");
await p.reload({ waitUntil: "networkidle0" }); await sleep(500);
log("payments row after reload:", JSON.stringify(await payRow()));
await shot("09-team-persisted");

// ============ STEP 3: schedule edit ============
mark("schedules");
await p.goto(BASE + "/schedules", { waitUntil: "networkidle0" });
await sleep(500);
await shot("10-schedules");
await clickTxt("tbody a", "primary");
await sleep(800);
await p.waitForSelector(".editor-card", { timeout: 5000 });
log("url:", url());
const periodBefore = await ev(() => document.querySelector(".editor-card input[type=number]")?.value);
const orderBefore = await ev(() => [...document.querySelectorAll(".editor-card .frow .uchip")].map(c => c.textContent.trim()).join(","));
log("period before:", periodBefore, "| order:", orderBefore);
// change period to 2
await ev(setInp, await p.$(".editor-card input[type=number]"), "2");
// reorder: click ↓ on first rotation chip
await ev(() => {
  const chips = [...document.querySelectorAll(".editor-card .frow .uchip")];
  const down = chips[0]?.querySelector('button[aria-label] ~ button, button:last-child');
  // find the ↓ button (last button in chip, first is ✕)
  const btns = chips[0] ? [...chips[0].querySelectorAll("button")] : [];
  const d = btns.find(b => b.textContent === "↓");
  if (d) d.click(); return btns.map(b => b.textContent).join("|");
});
await sleep(300);
log("order after swap:", await ev(() => [...document.querySelectorAll(".editor-card .frow .uchip")].map(c => c.textContent.trim()).join(",")));
// add a window
log("add window:", await clickTxt(".editor-card .btn.xs", "+ window"));
await sleep(400);
await shot("11-sched-edited");
const netBefore = netErrs.length;
log("save:", await clickTxt(".tb .btn.accent", "save"));
await sleep(1500);
log("after save — url:", url(), "| toast:", JSON.stringify(await toastTxt()), "| new netErrs:", netErrs.slice(netBefore));
await shot("12-sched-save");
// verify persistence: reload editor
await p.reload({ waitUntil: "networkidle0" }); await sleep(800);
const periodAfter = await ev(() => document.querySelector(".editor-card input[type=number]")?.value);
const orderAfter = await ev(() => [...document.querySelectorAll(".editor-card .frow .uchip")].map(c => c.textContent.trim()).join(","));
log("period after reload:", periodAfter, "| order:", orderAfter);
await shot("13-sched-reloaded");

// create a throwaway schedule then try to delete it
mark("schedule create+delete");
await p.goto(BASE + "/schedules/new", { waitUntil: "networkidle0" });
await sleep(500);
await ev(setInp, await p.$(".tb input.in"), "tmp-audit");
log("add layer:", await clickTxt(".tb .btn", "+ layer"));
await sleep(400);
log("add user to layer:", await ev(() => {
  const frow = [...document.querySelectorAll(".editor-card .frow")].find(f => f.textContent.includes("rotation"));
  const vs = frow?.querySelector(".vsel"); if (!vs) return "NOVSEL";
  vs.querySelector(".sel-btn").click();
  return new Promise(res => setTimeout(() => {
    const it = [...vs.querySelectorAll(".sel-it")].find(i => i.textContent.trim() === "alice");
    if (!it) { vs.querySelector(".sel-btn").click(); return res("NOOPT"); }
    it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); res("ok");
  }, 200));
}));
await sleep(300);
log("save new sched:", await clickTxt(".tb .btn.accent", "save"));
await sleep(1200);
log("url after create:", url(), "| toast:", JSON.stringify(await toastTxt()));
await sleep(2200);
await shot("14-sched-created");
// open tmp-audit and delete
await clickTxt("tbody a", "tmp-audit");
await sleep(800);
const nb2 = netErrs.length;
log("delete sched:", await clickTxt(".tb .btn.danger", "delete"));
await sleep(1200);
log("after delete — url:", url(), "| toast:", JSON.stringify(await toastTxt()), "| netErrs:", netErrs.slice(nb2));
await shot("15-sched-delete");

// ============ STEP 4: on-call override ============
mark("oncall");
await p.goto(BASE + "/oncall", { waitUntil: "networkidle0" });
await sleep(900);
await shot("16-oncall");
// count ovr blocks in primary week, click a day col
const ovrCount = () => ev(() => {
  const wk = [...document.querySelectorAll(".week")].find(w => w.querySelector("h4")?.textContent.includes("primary"));
  return wk ? wk.querySelectorAll(".blk.ovr").length : -1;
});
log("ovr blocks before:", await ovrCount());
const colInfo = await ev(() => {
  const wk = [...document.querySelectorAll(".week")].find(w => w.querySelector("h4")?.textContent.includes("primary"));
  if (!wk) return "NOWEEK";
  const cols = [...wk.querySelectorAll(".calcol")];
  let idx = cols.findIndex(c => c.classList.contains("today"));
  if (idx < 0) idx = 3;
  const pick = Math.min(idx + 2, 6);
  const label = cols[pick].querySelector(".calh").textContent;
  cols[pick].click();
  return { picked: pick, label };
});
log("clicked col:", JSON.stringify(colInfo));
await sleep(500);
await p.waitForSelector(".m-card", { timeout: 5000 });
await shot("17-ovr-modal");
log("pick gina:", await pickSel(".m-card", "gina"));
await sleep(300);
// set end via custom picker: open the "to" DateTime (2nd .vsel.dt in modal), click day+1
const dtRes = await ev(() => {
  const m = document.querySelector(".m-card");
  const dts = [...m.querySelectorAll(".vsel.dt")];
  const to = dts[1] || dts[0];
  const btnBefore = to.querySelector(".sel-btn").textContent.trim();
  to.querySelector(".sel-btn").click();
  return new Promise(res => setTimeout(() => {
    const pop = to.querySelector(".dt-pop");
    if (!pop) return res("NOPOP");
    // pick tomorrow's number: find today cell, click next .dt-d
    const ds = [...pop.querySelectorAll(".dt-d")];
    const cur = ds.find(d => d.classList.contains("cur"));
    let target = cur ? ds[ds.indexOf(cur) + 1] : ds[Math.floor(ds.length / 2)];
    if (!target) { // overflow to next month
      pop.querySelector(".dt-nav .btn:last-child").click();
      return setTimeout(() => {
        const d2 = [...to.querySelectorAll(".dt-d")][1];
        if (d2) d2.click();
        res("nextmonth " + btnBefore + " -> " + to.querySelector(".sel-btn").textContent.trim());
      }, 200);
    }
    target.click();
    res(btnBefore + " -> " + to.querySelector(".sel-btn").textContent.trim());
  }, 200));
});
log("end date pick:", dtRes);
await sleep(300);
await shot("18-ovr-filled");
const addBtn = await ev(() => { const b = [...document.querySelectorAll(".m-foot .btn.accent")][0]; const d = b?.disabled; if (b && !d) b.click(); return d ? "DISABLED" : "clicked"; });
log("add override btn:", addBtn);
await sleep(600);
log("toast:", JSON.stringify(await toastTxt()));
await shot("19-ovr-toast");
await sleep(1800);
log("modal still open?", await ev(() => !!document.querySelector(".m-card")));
log("ovr blocks after:", await ovrCount());
await shot("20-ovr-blocks");

// ============ STEP 5: policy edit ============
mark("policies");
await p.goto(BASE + "/policies", { waitUntil: "networkidle0" });
await sleep(600);
await shot("21-policies");
const nb3 = netErrs.length;
await ev(() => [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("default escalation"))?.click());
await sleep(2500);
log("url:", url(), "| spinner?", await ev(() => !!document.querySelector(".spin")),
  "| editor?", await ev(() => !!document.querySelector(".steped")), "| netErrs:", netErrs.slice(nb3));
await shot("22-policy-edit-stuck");
await sleep(3000);
log("after 5s more — spinner?", await ev(() => !!document.querySelector(".spin")), "| toast:", JSON.stringify(await toastTxt()));
await shot("23-policy-stuck-later");

// ============ STEP 6: deletes ============
mark("deletes");
// team delete (has a route) — check for confirm dialog
await p.goto(BASE + "/teams", { waitUntil: "networkidle0" });
await sleep(500);
let dlgSeen = false;
p.on("dialog", d => { dlgSeen = true; d.accept(); });
const nb4 = netErrs.length;
await ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("payments"));
  tr?.querySelector(".btn.danger")?.click();
});
await sleep(800);
log("team delete — confirm dialog seen?", dlgSeen, "| row gone?", await ev(() => ![...document.querySelectorAll("tbody tr")].some(r => r.textContent.includes("payments"))),
  "| toast:", JSON.stringify(await toastTxt()), "| netErrs:", netErrs.slice(nb4));
await shot("24-team-delete");
await sleep(2200);
// user gina delete (no route → silent fail expected)
await p.goto(BASE + "/users", { waitUntil: "networkidle0" });
await sleep(500);
const nb5 = netErrs.length;
await ev(() => {
  const tr = [...document.querySelectorAll("tbody tr")].find(r => r.textContent.includes("gina"));
  tr?.querySelector(".btn.danger")?.click();
});
await sleep(1000);
log("user delete — gina row still there?", await ev(() => [...document.querySelectorAll("tbody tr")].some(r => r.textContent.includes("gina"))),
  "| toast:", JSON.stringify(await toastTxt()), "| netErrs:", netErrs.slice(nb5));
await shot("25-user-delete");
await sleep(2000);
await shot("26-user-delete-after");

mark("done");
console.log("\n=== console errors ==="); errs.forEach(e => console.log("  ", e));
console.log("=== page errors ==="); pgErrs.forEach(e => console.log("  ", e));
console.log("=== api errors ==="); [...new Set(netErrs)].forEach(e => console.log("  ", e));
await b.close();
