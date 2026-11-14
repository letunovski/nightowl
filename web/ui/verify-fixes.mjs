import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1400, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
const shot = n => p.screenshot({ path: `shots/vf-${n}.png` });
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
await sleep(800);

// 1. severity sort: first firing row should be critical
const firstSev = await p.evaluate(() => document.querySelector(".q-tbl tbody tr .sev")?.textContent);
log("1 severity-first-row:", firstSev, firstSev === "critical" ? "OK" : "FAIL");

// 2. open drawer → Esc closes IT (topmost)
await p.evaluate(() => document.querySelector(".q-tbl tbody tr").click());
await p.waitForSelector(".drawer", { timeout: 5000 });
await p.keyboard.press("Escape");
await sleep(400);
log("2 esc-closes-drawer:", (await p.$$(".drawer")).length === 0 ? "OK" : "FAIL");

// 3. keys suppressed under drawer: reopen, press 'a', drawer group must NOT get acked via cursor row
await p.evaluate(() => document.querySelector(".q-tbl tbody tr").click());
await p.waitForSelector(".drawer");
const gid0 = await p.evaluate(() => document.querySelector(".q-tbl tbody tr")?.dataset.id);
await p.keyboard.press("j"); // should do nothing (drawer open)
await p.keyboard.press("a"); // should do nothing
await sleep(300);
const stillFiring = await p.evaluate(() => document.querySelector(".drawer")?.innerText.includes("firing"));
log("3 keys-suppressed:", stillFiring ? "OK" : "FAIL");

// 4. stacked drawers: incident → then Esc closes only incident
const incBtn = await p.evaluate(() => {
  const b = [...document.querySelectorAll(".drawer .btn")].find(x => x.textContent.includes("incident →") || x.textContent.includes("→"));
  return b?.textContent || "none";
});
log("4 inc-btn:", incBtn);
if (incBtn.includes("incident")) {
  await p.evaluate(() => [...document.querySelectorAll(".drawer .btn")].find(x => x.textContent.includes("incident →")).click());
  await sleep(800);
  log("4a two-drawers:", (await p.$$(".drawer")).length, "→ depth badge:", await p.evaluate(() => document.querySelector(".dw-depth")?.innerText || "none"));
  await p.keyboard.press("Escape");
  await sleep(500);
  const left = await p.evaluate(() => [...document.querySelectorAll(".drawer")].map(d => d.querySelector(".dw-title")?.textContent?.slice(0, 30)));
  log("4b esc-closes-top-only:", left.length === 1 ? "OK " + left : "FAIL " + left);
  await p.keyboard.press("Escape");
  await sleep(400);
}
await shot("queue");

// 5. link-steal guard via API
const stolen = await api("/incidents/inc_demo/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: "grp_1efe0f20" }) });
log("5 link-steal:", stolen.s, stolen.s === 409 || stolen.s === 200 ? (stolen.s === 409 ? "OK 409" : "linked-was-free") : "?");
await shot("steal");

// 6. member can't admin: create member session? — simulate via direct PUT with admin cookie is meaningless; check adminOnly exists server-side
// instead verify: non-admin user can't see it anyway; test 403 via making a member user then logging in
const mk = await api("/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "auditmember", password: "pw123456", role: "member" }) });
log("6 create-member:", mk.s);
const p2 = await b.newPage();
await p2.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle2" });
await p2.type("#login-user", "auditmember");
await p2.type("#login-pass", "pw123456");
await p2.evaluate(() => document.querySelector('button[type="submit"]').click());
await sleep(1200);
const esc = await p2.evaluate(async () => {
  const r = await fetch("/api/v0/users", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "hack", role: "admin", id: "usr_x" }) });
  return r.status;
});
log("6b member-putUser-other:", esc === 403 ? "OK 403" : "FAIL " + esc);
const selfEsc = await p2.evaluate(async () => {
  const me = await (await fetch("/api/v0/me")).json();
  const r = await fetch("/api/v0/users", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...me.user, role: "admin" }) });
  const j = await r.json();
  return { s: r.status, role: j.role };
});
log("6c member-self-escalate:", selfEsc.role === "member" ? "OK role-forced-member" : "FAIL " + JSON.stringify(selfEsc));
await p2.close();

// 7. oncall week cal: multi-day blocks — count .blk on primary row
await p.goto("http://127.0.0.1:47820/oncall", { waitUntil: "networkidle2" });
await sleep(800);
const blkCount = await p.evaluate(() => document.querySelectorAll(".week .blk").length);
const conts = await p.evaluate(() => [...document.querySelectorAll(".blk-t")].filter(x => x.textContent.includes("‹") || x.textContent.includes("›")).length);
log("7 week-blocks:", blkCount, "continuation-marked:", conts, blkCount > 7 ? "OK" : "check");
await shot("oncall");

// 8. zh queue
await p.evaluate(() => localStorage.setItem("lang", "zh"));
await p.goto("http://127.0.0.1:47820/", { waitUntil: "networkidle2" });
await sleep(600);
const zhHead = await p.evaluate(() => [...document.querySelectorAll(".q-tbl th")].map(x => x.textContent).join("|"));
const zhCrumb = await p.evaluate(() => document.querySelector(".crumbs")?.innerText);
log("8 zh:", zhHead, "|", zhCrumb);
await shot("zh-queue");

// 9. stepper who-paged + fail marks on the demo critical
await p.evaluate(() => localStorage.setItem("lang", "en"));
await p.goto("http://127.0.0.1:47820/", { waitUntil: "networkidle2" });
await sleep(800);
await p.evaluate(() => document.querySelector(".q-tbl tbody tr").click());
await p.waitForSelector(".stepper");
const stepTxt = await p.evaluate(() => document.querySelector(".stepper")?.innerText.replace(/\n/g, " | "));
log("9 stepper:", stepTxt?.slice(0, 160));
const failSteps = await p.$$(".step.fail");
log("9b failed-steps:", failSteps.length);
await shot("drawer");

log("console-errors:", errs.length ? errs.slice(0, 4) : "none");
await b.close();
