import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
const shot = n => p.screenshot({ path: `shots/audit-resp-${n}.png` });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const api = async path => p.evaluate(async u => {
  const r = await fetch("/api/v0" + u);
  return r.json();
}, path);

// in-page clicks only (handles go stale). sel-it uses onMouseDown!
const clickText = (sel, text) => p.evaluate((s, t) => {
  const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().toLowerCase() === t.toLowerCase());
  if (el) { el.click(); return true; } return false;
}, sel, text);
const clickContains = (sel, text) => p.evaluate((s, t) => {
  const el = [...document.querySelectorAll(s)].find(e => e.textContent.toLowerCase().includes(t.toLowerCase()));
  if (el) { el.click(); return true; } return false;
}, sel, text);
const mdownContains = (sel, text) => p.evaluate((s, t) => {
  const el = [...document.querySelectorAll(s)].find(e => e.textContent.toLowerCase().includes(t.toLowerCase()));
  if (el) { el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); return true; } return false;
}, sel, text);
const drawers = () => p.evaluate(() => [...document.querySelectorAll(".drawer")].map(d => d.innerText));
const pill = () => p.evaluate(() => document.querySelector(".ocpill")?.innerText || "NO PILL");
const rowsInfo = () => p.evaluate(() =>
  [...document.querySelectorAll("tr.row")].map((r, i) => ({
    i, id: r.dataset.id, sev: r.querySelector(".sev")?.textContent.trim(),
    cls: r.className, title: r.querySelector(".title")?.childNodes[0]?.textContent.trim(),
    esc: r.querySelector(".esc")?.textContent.trim(), sel: r.classList.contains("sel")
  })));

// ---------- 1. login -> queue ----------
await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.type("input", "admin");
await p.type('input[type="password"]', "nightowl");
await p.click('button[type="submit"], .btn.accent');
await p.waitForSelector(".side", { timeout: 8000 });
await p.waitForSelector("tr.row", { timeout: 8000 });
await sleep(1000);
await shot("01-queue");
const rows = await rowsInfo();
log("QUEUE ROWS (render order):");
rows.forEach(r => log(`  [${r.i}] ${r.sev} ${r.id.slice(0, 14)} ${r.title} | ${r.esc?.slice(0, 60)}`));
log("TOPBAR PILL:", JSON.stringify(await pill()));

// ---------- 2. top firing critical -> drawer -> who is being paged? ----------
const crit = rows.find(r => r.sev === "critical" && !/acked/.test(r.esc || ""));
log("\nOpening top firing critical:", crit.id, "|", crit.title);
await p.evaluate(id => document.querySelector(`tr.row[data-id="${id}"]`).click(), crit.id);
await p.waitForSelector(".drawer .stepper", { timeout: 6000 });
await sleep(1500);
await shot("02-drawer-critical");
const dt = (await drawers())[0] || "";
log("drawer mentions a human name (alice/bob/carol)?", /alice|bob|carol|dana|erin|frank/i.test(dt));
log("pill visible while drawer open:", JSON.stringify(await pill()));
const stepper = await p.evaluate(() => [...document.querySelectorAll(".stepper .step")].map(s => ({
  cls: s.className, text: s.innerText.replace(/\n/g, " ")
})));
log("STEPPER:", JSON.stringify(stepper));
const notif = await p.evaluate(() => {
  const els = [...document.querySelectorAll(".tlist .tl")];
  const bad = els.filter(e => /error|fail/i.test(e.textContent));
  return { entries: els.length, errors: bad.length, sample: bad[0]?.textContent.trim().slice(0, 130) };
});
log("TIMELINE:", JSON.stringify(notif));
await p.evaluate(() => { document.querySelector(".drawer").scrollTop = 99999; });
await sleep(400);
await shot("02b-drawer-timeline");
await p.evaluate(() => { document.querySelector(".drawer").scrollTop = 0; });
await sleep(300);

// ---------- 4. ack ----------
await clickText(".dw-actions .btn", "ack");
await sleep(300); // catch toast before it fades
await shot("03-acked");
await sleep(1300);
const post = await p.evaluate(() => ({
  headDot: document.querySelector(".dw-head .dot")?.className,
  steps: [...document.querySelectorAll(".stepper .step")].map(s => s.className + " | " + s.innerText.replace(/\n/g, " ")),
  exhaustedNote: document.querySelector(".step-exh")?.innerText || null,
  kv: [...document.querySelectorAll(".drawer .kv")].map(k => k.innerText.replace(/\n/g, ": ")).join(" | "),
  ackBtnGone: ![...document.querySelectorAll(".dw-actions .btn")].some(x => x.textContent.trim() === "ack"),
}));
log("\nPOST-ACK:", JSON.stringify(post, null, 1));
const gAfterAck = await api("/groups/" + crit.id);
log("API after ack:", gAfterAck.group.status, "| acked_by:", gAfterAck.group.acked_by);
await p.keyboard.press("Escape");
await sleep(600);
log("drawer closed by Esc?", !(await p.evaluate(() => !!document.querySelector(".drawer"))));

// ---------- 5. silence a warning alert via drawer select ----------
const warn = (await rowsInfo()).find(r => r.sev === "warning" && !/acked|silenced/.test(r.esc || "") && !/acked/.test(r.title || ""));
log("\nSilencing warning:", warn.id, "|", warn.title);
await p.evaluate(id => document.querySelector(`tr.row[data-id="${id}"]`).click(), warn.id);
await p.waitForSelector(".drawer .dw-sec", { timeout: 6000 });
await sleep(1200);
await p.evaluate(() => document.querySelector(".dw-actions .vsel .sel-btn")?.click());
await sleep(400);
await shot("04-silence-options");
log("silence options:", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".sel-pop .sel-it")].map(o => o.textContent.trim()))));
// while pop is open, test Esc behavior
await p.keyboard.press("Escape");
await sleep(500);
const escTest = await p.evaluate(() => ({ popOpen: !!document.querySelector(".sel-pop"), drawerOpen: !!document.querySelector(".drawer") }));
log("Esc while select open -> pop still open?", escTest.popOpen, "| drawer still open?", escTest.drawerOpen);
if (!escTest.drawerOpen) { // reopen drawer and select again
  await p.evaluate(id => document.querySelector(`tr.row[data-id="${id}"]`).click(), warn.id);
  await sleep(1000);
  await p.evaluate(() => document.querySelector(".dw-actions .vsel .sel-btn")?.click());
  await sleep(400);
}
await mdownContains(".sel-pop .sel-it", "1h");
await sleep(1500);
await shot("05-silenced");
const postSil = await p.evaluate(() => ({
  toast: document.querySelector(".toast")?.textContent || "NO TOAST",
  kv: [...document.querySelectorAll(".drawer .kv")].map(k => k.innerText.replace(/\n/g, ": ")).join(" | "),
  headDot: document.querySelector(".dw-head .dot")?.className,
}));
log("POST-SILENCE:", JSON.stringify(postSil));
const gSil = await api("/groups/" + warn.id);
log("API silenced_until:", gSil.group.silenced_until, "| status:", gSil.group.status);
await p.keyboard.press("Escape");
await sleep(500);
await shot("05b-queue-after-silence");
log("row still visible in open list?", (await rowsInfo()).some(r => r.id === warn.id));
log("chips:", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".chip")].map(c => c.textContent.trim()))));

// ---------- 6. incident-linked alert ----------
const incRow = (await rowsInfo()).find(r => /5xx|p99/.test(r.title || ""));
log("\nOpening incident-linked alert:", incRow.id, "|", incRow.title);
await p.evaluate(id => document.querySelector(`tr.row[data-id="${id}"]`).click(), incRow.id);
await p.waitForSelector(".drawer .dw-actions", { timeout: 6000 });
await sleep(1000);
await clickContains(".dw-actions .btn", "incident");
await sleep(1300);
log("drawers stacked:", await p.evaluate(() => document.querySelectorAll(".drawer").length));
await shot("06-incident");
const incD = await drawers();
log("--- TOP DRAWER (incident) ---\n" + (incD[0] || "").slice(0, 900));
await p.keyboard.press("Escape");
await sleep(600);
const nAfterEsc = await p.evaluate(() => document.querySelectorAll(".drawer").length);
log("drawers after Esc with incident on top:", nAfterEsc, "(2=inc ignores Esc, 1=it closed)");
await shot("06b-after-esc");
for (let i = 0; i < 4; i++) {
  const open = await p.evaluate(() => { const b = document.querySelector(".drawer .dw-head .btn:last-child"); if (b) { b.click(); return true; } return false; });
  if (!open) break;
  await sleep(500);
}
log("all drawers closed:", !(await p.evaluate(() => !!document.querySelector(".drawer"))));

// ---------- 7. keyboard nav ----------
await p.evaluate(() => document.body.click());
await sleep(300);
await p.keyboard.press("j"); await sleep(250);
const s1 = await p.evaluate(() => [...document.querySelectorAll("tr.row")].findIndex(r => r.classList.contains("sel")));
await p.keyboard.press("j"); await sleep(250);
const s2 = await p.evaluate(() => [...document.querySelectorAll("tr.row")].findIndex(r => r.classList.contains("sel")));
await p.keyboard.press("k"); await sleep(250);
const s3 = await p.evaluate(() => [...document.querySelectorAll("tr.row")].findIndex(r => r.classList.contains("sel")));
log(`\nKEYBOARD: j -> row ${s1}, j -> row ${s2}, k -> row ${s3}`);
await shot("07-keyboard-cursor");
const selTitle = await p.evaluate(() => document.querySelector("tr.row.sel .title")?.childNodes[0]?.textContent.trim());
await p.keyboard.press("Enter"); await sleep(1400);
const openTitle = await p.evaluate(() => document.querySelector(".drawer .dw-title")?.textContent.trim());
log(`Enter opened: "${openTitle}" | cursor row: "${selTitle}" | match: ${!!selTitle && selTitle.startsWith((openTitle || "").slice(0, 15))}`);

// ---------- 8. footgun: open a different row, press 'a' ----------
await p.keyboard.press("Escape"); await sleep(400);
const rowsNow = await rowsInfo();
const selIdx = rowsNow.findIndex(r => r.sel);
const selRow = rowsNow[selIdx];
const target = rowsNow.find(r => r.i !== selIdx && !/acked/.test(r.esc || ""));
log(`footgun: cursor on row ${selIdx} "${selRow?.title?.slice(0, 35)}" | clicking row ${target.i} "${target.title.slice(0, 35)}"`);
await p.evaluate(id => document.querySelector(`tr.row[data-id="${id}"]`).click(), target.id);
await sleep(1600);
const drawerTitle = await p.evaluate(() => document.querySelector(".drawer .dw-title")?.textContent.trim());
const selEsc = selRow?.esc;
log(`drawer now shows: "${drawerTitle}" | cursor row esc before: "${selEsc}"`);
await p.keyboard.press("a");
await sleep(1600);
await shot("08-footgun");
const toastNow = await p.evaluate(() => [...document.querySelectorAll(".toast")].map(t => t.textContent).join(" | ") || "NO TOAST");
const apiSel = selRow ? await api("/groups/" + selRow.id) : null;
const apiT = await api("/groups/" + target.id);
log(`FOOTGUN toast: "${toastNow}"`);
log(`  cursor-row [${selRow.id.slice(0, 12)}] now ${apiSel?.group?.status} | drawer alert [${target.id.slice(0, 12)}] now ${apiT.group.status}`);

log("\n=== console errors:", errs.length ? errs : "none");
await b.close();
