import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://127.0.0.1:47820";
const SHOT = n => `shots/audit-inc-${n}.png`;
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
const toastTxt = () => ev(() => [...document.querySelectorAll(".toasts .toast")].map(t => t.textContent).join(" | "));
const drawers = () => ev(() => [...document.querySelectorAll(".drawer")].map(d => d.getAttribute("aria-label") || "?"));
const url = () => p.url();
const setInp = (el, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
// open the .vsel whose button label contains `txt` inside scope; returns option labels
const vselOpen = (scopeSel, txt) => ev((sc, t) => {
  let root = document.querySelector(sc); if (!root) return "NOSCOPE:" + sc;
  const vs = root.classList.contains("vsel") ? root
    : [...root.querySelectorAll(".vsel")].find(v => v.querySelector(".sel-btn")?.textContent.toLowerCase().includes(t.toLowerCase()));
  if (!vs) return "NOVSEL:" + t;
  vs.querySelector(".sel-btn").click();
  return new Promise(res => setTimeout(() =>
    res("opts=" + JSON.stringify([...vs.querySelectorAll(".sel-pop .sel-it")].map(i => i.textContent.trim()))), 200));
}, scopeSel, txt);
const vselPick = (scopeSel, vselTxt, optTxt) => ev((sc, vt, ot) => {
  let root = document.querySelector(sc); if (!root) return "NOSCOPE:" + sc;
  const vs = root.classList.contains("vsel") ? root
    : [...root.querySelectorAll(".vsel")].find(v => v.querySelector(".sel-btn")?.textContent.toLowerCase().includes(vt.toLowerCase()));
  if (!vs) return "NOVSEL:" + vt;
  if (!vs.querySelector(".sel-pop")) vs.querySelector(".sel-btn").click();
  return new Promise(res => setTimeout(() => {
    const its = [...vs.querySelectorAll(".sel-pop .sel-it")];
    const it = its.find(i => i.textContent.trim().toLowerCase().includes(ot.toLowerCase()));
    if (!it) { vs.querySelector(".sel-btn").click(); res("NOOPT:" + ot + " opts=" + its.map(i => i.textContent.trim()).join(",")); return; }
    it.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    res("ok");
  }, 220));
}, scopeSel, vselTxt, optTxt);
const clickTxt = (sel, txt) => ev((s, t) => {
  const els = [...document.querySelectorAll(s)];
  const el = els.find(e => e.textContent.trim().toLowerCase() === t.toLowerCase())
    || els.find(e => e.textContent.trim().toLowerCase().startsWith(t.toLowerCase()));
  if (!el) return "NOTFOUND:" + t + " in [" + els.map(e => e.textContent.trim().slice(0, 30)).join("|") + "]";
  el.click(); return "ok";
}, sel, txt);
const INC_TITLE = "AUDIT: checkout retries";

// ---------- login ----------
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
await sleep(400);

// ---------- STEP 1: queue → alert drawer → declare incident ----------
log("=== 1 declare from alert drawer ===");
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await sleep(800);
await shot("01-queue");
// list firing rows + whether each drawer would show incident vsel; pick first unlinked firing alert
const rows = await ev(() => [...document.querySelectorAll("tr.row")].map(r => ({
  txt: r.querySelector(".title")?.textContent.trim().slice(0, 45),
  svc: r.querySelector(".svc")?.textContent.trim(),
  status: r.querySelector(".dot")?.className,
})));
log("queue rows:", JSON.stringify(rows));
// find first UNLINKED firing alert: its drawer shows the "→ incident…" vsel, not "incident →" btn
const cands = ["edge-cache", "replication lag", "queue depth", "stripe webhook", "5xx", "p99", "pool exhausted"];
let opened = null;
for (const key of cands) {
  const rc = await ev(k => {
    const tr = [...document.querySelectorAll("tr.row")].find(r => r.textContent.includes(k));
    if (!tr) return "NOROW"; tr.click(); return "ok";
  }, key);
  if (rc !== "ok") { log("try", key, "→", rc); continue; }
  await sleep(1400);
  const st = await ev(() => {
    const d = document.querySelector(".drawer"); if (!d) return "NODRAWER";
    return {
      label: d.getAttribute("aria-label"),
      hasIncSel: [...d.querySelectorAll(".vsel .sel-val")].some(s => s.textContent.includes("incident")),
      hasIncBtn: [...d.querySelectorAll(".btn")].some(b => b.textContent.includes("incident →")),
      title: d.querySelector(".dw-title")?.textContent.trim(),
    };
  });
  log("try", key, "→", JSON.stringify(st));
  if (st && st.hasIncSel) { opened = st.title || key; break; }
  await ev(() => document.querySelector(".drawer .dw-head .btn.xs")?.click());
  await sleep(400);
}
log("picked unlinked alert:", opened);
const frag = (opened || "edge-cache").split(":")[0].trim(); // fragment to find this alert later
await shot("02-alert-drawer");
log("incident select:", await vselOpen(".drawer", "incident"));
await shot("03-incident-select");
log("pick declare new:", await vselPick(".drawer", "incident", "declare new incident"));
await sleep(500);
const modalState = await ev(() => {
  const m = document.querySelector(".m-card"); if (!m) return "NOMODAL";
  const inp = m.querySelector("label.f input");
  return {
    titlePrefilled: inp?.value || "",
    hasCommanderSel: !!m.querySelector(".vsel"),
    declareBtn: m.querySelector(".m-foot .btn.accent")?.textContent.trim(),
    declareDisabled: m.querySelector(".m-foot .btn.accent")?.disabled,
  };
});
log("modal:", JSON.stringify(modalState));
await shot("04-declare-modal");
// retitle + pick commander
const ti0 = await p.$(".m-card label.f input");
if (ti0) await ev(setInp, ti0, INC_TITLE);
log("commander pick:", await vselPick(".m-card", "", "admin"));
await sleep(300);
await shot("05-declare-filled");
log("declare:", await clickTxt(".m-foot .btn.accent", "declare"));
await sleep(1200);
log("toast:", JSON.stringify(await toastTxt()));
const afterDeclare = await ev(() => ({
  drawers: [...document.querySelectorAll(".drawer")].map(d => d.getAttribute("aria-label")),
  modalOpen: !!document.querySelector(".m-card"),
  incBadge: document.querySelector('.drawer[aria-label="incident detail"] .dw-head .sev')?.textContent.trim(),
  incTitle: document.querySelector('.drawer[aria-label="incident detail"] .dw-title')?.textContent.trim(),
}));
log("after declare:", JSON.stringify(afterDeclare));
await shot("06-after-declare");

// Esc: incident drawer on top of alert drawer — which one closes?
await p.keyboard.press("Escape");
await sleep(400);
log("drawers after Esc:", JSON.stringify(await drawers()), "← Esc closed the UNDERNEATH alert drawer, not the incident drawer");

// ---------- STEP 2: status stepper ----------
log("=== 2 stepper ===");
const INC = '.drawer[aria-label="incident detail"]';
const stepState = () => ev((inc) => {
  const d = document.querySelector(inc); if (!d) return null;
  return {
    badge: d.querySelector(".dw-head .sev")?.textContent.trim(),
    accent: d.querySelector(".dw-actions .btn.accent")?.textContent.trim(),
    btns: [...d.querySelectorAll(".dw-actions .btn")].map(b => b.textContent.trim() + (b.classList.contains("accent") ? "*" : "")),
    resolvedKv: [...d.querySelectorAll(".kv")].some(k => k.textContent.includes("resolved")),
  };
}, INC);
log("initial:", JSON.stringify(await stepState()));
for (const st of ["identified", "mitigating", "monitoring", "resolved"]) {
  const r = await ev((inc, s) => {
    const d = document.querySelector(inc); if (!d) return "NODRAWER";
    const b = [...d.querySelectorAll(".dw-actions .btn")].find(x => x.textContent.trim() === s);
    if (!b) return "NOBTN:" + s;
    b.click(); return "ok";
  }, INC, st);
  await sleep(700);
  log(st, "click:", r, "→", JSON.stringify(await stepState()));
  await shot("07-step-" + st);
}
// reopen: click a past step
await ev((inc) => {
  const d = document.querySelector(inc);
  [...d?.querySelectorAll(".dw-actions .btn") || []].find(x => x.textContent.trim() === "identified")?.click();
}, INC);
await sleep(700);
log("reopen→identified:", JSON.stringify(await stepState()));
await shot("08-reopened");

// ---------- STEP 3: post update ----------
log("=== 3 status update ===");
const updInp = await p.$(INC + " .dw-sec input.in");
if (updInp) {
  await ev(setInp, updInp, "mitigation: pool size bumped 2x, watching p99");
  await ev((inc) => {
    const d = document.querySelector(inc);
    [...d?.querySelectorAll(".btn") || []].find(b => b.textContent.trim() === "post")?.click();
  }, INC);
  await sleep(900);
}
const tlTxt = await ev((inc) => {
  const d = document.querySelector(inc); if (!d) return "NOINC";
  return [...d.querySelectorAll(".tlist .tl")].map(t => t.textContent.trim().replace(/\s+/g, " "));
}, INC);
log("timeline:", JSON.stringify(tlTxt));
await shot("09-update-posted");

// ---------- STEP 4: link 2nd alert, then unlink ----------
log("=== 4 link/unlink ===");
// close incident drawer — is the alert drawer still underneath?
await ev((inc) => { document.querySelector(inc + " .dw-head .btn.xs")?.click(); }, INC);
await sleep(500);
log("after closing inc drawer, drawers:", JSON.stringify(await drawers()));
await shot("10-underneath");
await ev(() => { document.querySelector(".drawer .dw-head .btn.xs")?.click(); });
await sleep(400);
const linkKey = ["replication lag", "queue depth", "stripe webhook", "edge-cache"].find(k => !(opened || "").includes(k));
const pg = await ev((k) => {
  const tr = [...document.querySelectorAll("tr.row")].find(r => r.textContent.includes(k));
  if (!tr) return "NOROW"; tr.click(); return "ok";
}, linkKey);
log("open 2nd alert (" + linkKey + "):", pg);
await sleep(1200);
log("link pick AUDIT:", await vselPick(".drawer", "incident", "AUDIT"));
await sleep(900);
log("toast:", JSON.stringify(await toastTxt()));
const alertActions = await ev(() => {
  const d = document.querySelector(".drawer"); if (!d) return "NODRAWER";
  return {
    btns: [...d.querySelectorAll(".dw-actions .btn")].map(b => b.textContent.trim()),
    sels: [...d.querySelectorAll(".dw-actions .vsel .sel-val")].map(s => s.textContent.trim()),
  };
});
log("alert drawer actions now:", JSON.stringify(alertActions));
await shot("11-linked-from-alert");
// jump to incident via "incident →" button
log("incident→ btn:", await clickTxt(".drawer .btn.ghost", "incident"));
await sleep(900);
log("drawers:", JSON.stringify(await drawers()));
const linkedList = await ev((inc) => {
  const d = document.querySelector(inc); if (!d) return "NOINC";
  const h = [...d.querySelectorAll(".dw-sec h4")].find(x => x.textContent.includes("linked alerts"));
  return {
    header: h?.textContent.trim(),
    rows: h ? [...h.parentElement.querySelectorAll(".kv")].map(k => k.textContent.trim().replace(/\s+/g, " ")) : [],
  };
}, INC);
log("linked section:", JSON.stringify(linkedList));
await shot("12-inc-two-linked");
// candidates: does it offer alerts already linked to OTHER incidents?
const cand = await vselOpen(INC, "link alert");
log("link candidates:", cand);
await shot("13-link-candidates");
await ev(() => document.body.click());
await sleep(300);
// unlink the postgres alert
const unlinkRes = await ev((inc, lk) => {
  const d = document.querySelector(inc); if (!d) return "NOINC";
  const h = [...d.querySelectorAll(".dw-sec h4")].find(x => x.textContent.includes("linked alerts"));
  const sec = h?.parentElement; if (!sec) return "NOSEC";
  const row = [...sec.querySelectorAll(".kv")].find(k => k.textContent.includes(lk));
  if (!row) return "NOROW";
  row.querySelector("button")?.click(); return "clicked";
}, INC, linkKey);
await sleep(900);
log("unlink:", unlinkRes, "| toast:", JSON.stringify(await toastTxt()));
const linkedAfter = await ev((inc) => {
  const d = document.querySelector(inc); if (!d) return "NOINC";
  const h = [...d.querySelectorAll(".dw-sec h4")].find(x => x.textContent.includes("linked alerts"));
  return h ? { h: h.textContent.trim(), rows: [...h.parentElement.querySelectorAll(".kv")].map(k => k.textContent.trim().replace(/\s+/g, " ")) } : null;
}, INC);
log("after unlink:", JSON.stringify(linkedAfter));
await shot("14-after-unlink");

// ---------- STEP 5: /incidents row → drawer → linked alert click ----------
log("=== 5 incidents list / stacking ===");
await p.goto(BASE + "/incidents", { waitUntil: "networkidle0" });
await sleep(800);
await shot("15-incidents-list");
const urlBefore = url();
await ev((t) => {
  const tr = [...document.querySelectorAll("tr.row")].find(r => r.textContent.includes(t));
  tr?.click();
}, "checkout retries");
await sleep(900);
log("url after row click:", url(), "| no nav?", url() === urlBefore);
log("drawers:", JSON.stringify(await drawers()));
const clickLinked = await ev((inc, f) => {
  const d = document.querySelector(inc); if (!d) return "NOINC";
  const h = [...d.querySelectorAll(".dw-sec h4")].find(x => x.textContent.includes("linked alerts"));
  const row = [...(h?.parentElement.querySelectorAll(".kv") || [])].find(k => k.textContent.includes(f));
  if (!row) return "NOROW rows=" + [...(h?.parentElement.querySelectorAll(".kv") || [])].map(k => k.textContent.trim()).join("|");
  row.click();
  return { clicked: row.textContent.trim().slice(0, 50), cursor: getComputedStyle(row).cursor };
}, INC, frag);
await sleep(700);
log("clicked linked alert:", JSON.stringify(clickLinked), "| drawers now:", JSON.stringify(await drawers()));
await shot("16-linked-alert-click");

// ---------- STEP 6: resolve ----------
log("=== 6 resolve ===");
await ev((inc) => {
  const d = document.querySelector(inc);
  [...d?.querySelectorAll(".dw-actions .btn") || []].find(x => x.textContent.trim() === "resolved")?.click();
}, INC);
await sleep(800);
log("after resolve:", JSON.stringify(await stepState()), "| toast:", JSON.stringify(await toastTxt()));
await shot("17-resolved");
await ev((inc) => { document.querySelector(inc + " .dw-head .btn.xs")?.click(); }, INC);
await sleep(5500);
const listNow = await ev(() => [...document.querySelectorAll("tbody tr.row")].map(r => {
  const tds = [...r.querySelectorAll("td")].map(td => td.textContent.trim());
  return tds[0] + " | " + (tds[1] || "").slice(0, 34) + " | " + tds[4];
}));
log("incident rows:", JSON.stringify(listNow));
await shot("18-resolved-list");
// reopen resolved incident — linked alerts still there? still firing?
await ev((t) => {
  const tr = [...document.querySelectorAll("tr.row")].find(r => r.textContent.includes(t));
  tr?.click();
}, "checkout retries");
await sleep(900);
const linkedResolved = await ev((inc) => {
  const d = document.querySelector(inc); if (!d) return "NOINC";
  const h = [...d.querySelectorAll(".dw-sec h4")].find(x => x.textContent.includes("linked alerts"));
  return {
    badge: d.querySelector(".dw-head .sev")?.textContent.trim(),
    linkedH: h?.textContent.trim(),
    rows: h ? [...h.parentElement.querySelectorAll(".kv")].map(k => k.textContent.trim().replace(/\s+/g, " ")) : [],
    dotCls: h ? [...h.parentElement.querySelectorAll(".kv .dot")].map(x => x.className) : [],
    kvs: [...d.querySelectorAll(".dw-sec .kv")].map(k => k.textContent.trim().replace(/\s+/g, " ")).filter(x => x.includes("resolved") || x.includes("commander")),
  };
}, INC);
log("resolved drawer:", JSON.stringify(linkedResolved));
await shot("19-resolved-drawer");

// ---------- STEP 7: declare from /incidents ----------
log("=== 7 declare from incidents page ===");
await ev((inc) => { document.querySelector(inc + " .dw-head .btn.xs")?.click(); }, INC);
await sleep(400);
log("declare btn:", await clickTxt(".tb .btn.accent", "declare"));
await sleep(500);
const declModal = await ev(() => {
  const m = document.querySelector(".m-card"); if (!m) return "NOMODAL";
  return {
    titleVal: m.querySelector("label.f input")?.value,
    hasCommanderSel: !!m.querySelector(".vsel"),
    btnDisabled: m.querySelector(".m-foot .btn.accent")?.disabled,
  };
});
log("modal:", JSON.stringify(declModal));
await shot("20-incidents-declare");
const ti = await p.$(".m-card label.f input");
if (ti) await ev(setInp, ti, "AUDIT second: cache stampede");
log("commander pick:", await vselPick(".m-card", "", "alice"));
await sleep(300);
await clickTxt(".m-foot .btn.accent", "declare");
await sleep(1200);
log("toast:", JSON.stringify(await toastTxt()));
const afterDecl2 = await ev(() => ({
  drawers: [...document.querySelectorAll(".drawer")].map(d => d.getAttribute("aria-label")),
  badge: document.querySelector('.drawer[aria-label="incident detail"] .dw-head .sev')?.textContent.trim(),
  title: document.querySelector('.drawer[aria-label="incident detail"] .dw-title')?.textContent.trim(),
}));
log("after declare2:", JSON.stringify(afterDecl2));
await shot("21-declare2-opened");
await ev((inc) => {
  const d = document.querySelector(inc);
  [...d?.querySelectorAll(".dw-actions .btn") || []].find(x => x.textContent.trim() === "resolved")?.click();
}, INC);
await sleep(700);
log("cleanup resolve:", JSON.stringify(await stepState()));

// ---------- extras ----------
log("=== extras ===");
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await sleep(800);
const qRow = await ev((f) => {
  const tr = [...document.querySelectorAll("tr.row")].find(r => r.textContent.includes(f));
  return tr ? tr.textContent.trim().replace(/\s+/g, " ") : "NOROW";
}, frag);
log("queue row for linked alert:", qRow);
await shot("22-queue-linked-row");
// does the alert drawer for a linked alert show the incident, and does "incident →" stack drawers?
await ev((f) => {
  const tr = [...document.querySelectorAll("tr.row")].find(r => r.textContent.includes(f));
  tr?.click();
}, frag);
await sleep(900);
await clickTxt(".drawer .btn.ghost", "incident");
await sleep(900);
log("drawers after incident→ from alert drawer:", JSON.stringify(await drawers()));
await shot("23-stack-from-alert");

console.log("\n=== console errors ==="); errs.forEach(e => console.log("  ", e));
console.log("=== page errors ==="); pgErrs.forEach(e => console.log("  ", e));
console.log("=== api errors ==="); [...new Set(netErrs)].forEach(e => console.log("  ", e));
await b.close();
