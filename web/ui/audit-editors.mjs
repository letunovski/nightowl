// editor-drawer flow audit: every create/edit lives in the right-side drawer
import puppeteer from "puppeteer-core";
const CHROME = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errs = [];
p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 140)); });
p.on("pageerror", e => errs.push(String(e).slice(0, 140)));
const shot = n => p.screenshot({ path: `shots/ed-${n}.png` });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (name, cond) => console.log((cond ? " ok " : "FAIL") + " " + name);
const count = s => p.evaluate(x => document.querySelectorAll(x).length, s);
const vis = s => p.evaluate(x => { const e = document.querySelector(x); return e ? e.offsetHeight > 0 : false; }, s);
const click = s => p.evaluate(x => { const e = document.querySelector(x); if (!e) return false; e.click(); return true; }, s);
const wait = async s => { try { await p.waitForSelector(s, { timeout: 6000 }); return true; } catch { return false; } };

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.waitForSelector("#login-user");
await p.type('#login-user', "admin");
await p.type('#login-pass', "nightowl");
await p.click("button.btn.accent");
await p.waitForSelector(".side", { timeout: 8000 });

// 1. schedules: row click → drawer, list stays
await p.goto("http://127.0.0.1:47820/schedules", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr");
await click(".tblwrap tbody tr td");
await wait(".edit-dw");
ok("sched row → edit-dw", await vis(".edit-dw"));
ok("list still rendered", (await count(".tblwrap tbody tr")) > 0);
ok("deep-link url", p.url().includes("/schedules/"));
await shot("sched-dw");
// rename via drawer
const firstInput = '.edit-dw .tb input.in';
await p.evaluate(s => { const i = document.querySelector(s); i.value = ""; }, firstInput);
await p.type(firstInput, "primary-renamed");
await click(".edit-dw .tb .btn.accent");
await sleep(500);
ok("dw closed after save", (await count(".edit-dw")) === 0);
ok("name persisted", (await p.evaluate(() => document.querySelector(".tblwrap").innerText)).includes("primary-renamed"));
// rename back
await click(".tblwrap tbody tr td");
await wait(".edit-dw");
await p.evaluate(s => { const i = document.querySelector(s); i.value = ""; }, firstInput);
await p.type(firstInput, "primary");
await click(".edit-dw .tb .btn.accent");
await sleep(400);
// new schedule via drawer
await click(".tb .btn.accent");
await wait(".edit-dw");
ok("new-sched dw + list url", p.url().endsWith("/schedules"));
await p.keyboard.press("Escape");
await sleep(300);
ok("esc closes", (await count(".edit-dw")) === 0);

// 2. policies: row → drawer, add step inside
await p.goto("http://127.0.0.1:47820/policies", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr");
await click(".tblwrap tbody tr td");
await wait(".edit-dw");
ok("policy row → edit-dw", await vis(".edit-dw"));
await shot("pol-dw");
const steps0 = await count(".edit-dw .steped");
await p.evaluate(() => {
  const btns = [...document.querySelectorAll(".edit-dw .edit-body > button.btn")];
  btns[btns.length - 1]?.click();
});
await sleep(300);
ok("add-step in dw", (await count(".edit-dw .steped")) === steps0 + 1);
await p.keyboard.press("Escape");
await sleep(300);

// 3. users: + new → drawer
await p.goto("http://127.0.0.1:47820/users", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr");
await click(".tb .btn.accent");
await wait(".edit-dw");
ok("new-user dw", await vis(".edit-dw"));
await shot("user-dw");
await p.keyboard.press("Escape");
await sleep(300);
ok("esc closes user dw", (await count(".edit-dw")) === 0);

// 4. teams / silences / integrations create drawers
for (const [path, label] of [["/teams", "team"], ["/silences", "silence"], ["/integrations", "integ"]]) {
  await p.goto("http://127.0.0.1:47820" + path, { waitUntil: "networkidle0" });
  await click(".tb .btn.accent");
  await wait(".edit-dw");
  ok(label + " dw", await vis(".edit-dw"));
  await p.keyboard.press("Escape");
  await sleep(250);
}

// 5. deep link opens drawer directly
const sid = await p.evaluate(async () => {
  const r = await fetch("/api/v0/schedules", { credentials: "include" });
  return (await r.json())[0].id;
});
await p.goto("http://127.0.0.1:47820/schedules/" + sid, { waitUntil: "networkidle0" });
ok("deep-link dw", await wait(".edit-dw"));

// 6. alert drawer still works + stacks fine
await p.goto("http://127.0.0.1:47820/queue", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr", { timeout: 8000 });
await click(".tblwrap tbody tr td");
await sleep(500);
ok("alert drawer opens", (await count(".drawer")) > 0);

console.log("console errors:", errs.length, errs.slice(0, 6));
await b.close();
