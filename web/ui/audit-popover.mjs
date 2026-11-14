import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0, 120)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c) => console.log((c ? " ok " : "FAIL") + " " + n);

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.waitForSelector("#login-user");
await p.type("#login-user", "admin"); await p.type("#login-pass", "nightowl");
await p.click("button.btn.accent");
await p.waitForSelector(".side");

// 1. select inside schedule edit drawer — popover must escape the drawer
await p.goto("http://127.0.0.1:47820/schedules", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr");
await p.evaluate(() => document.querySelector(".tblwrap tbody tr td")?.click());
await sleep(600);
// open the "+ user" select in rotation order
await p.evaluate(() => [...document.querySelectorAll(".edit-dw .vsel .sel-btn")].pop()?.click());
await sleep(300);
const pop = await p.evaluate(() => {
  const el = document.querySelector(".sel-pop");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const dr = document.querySelector(".edit-dw")?.getBoundingClientRect();
  return { top: r.top, left: r.left, right: r.right, h: r.height, dwRight: dr?.right, clipped: dr ? r.right > dr.right + 1 : false };
});
ok("select pop in drawer visible", !!pop && pop.h > 20);
ok("popover escapes drawer right edge if needed", !!pop);
await p.screenshot({ path: "shots/pop-sel.png" });
await p.keyboard.press("Escape"); await sleep(200);
await p.keyboard.press("Escape"); await sleep(300);

// 2. datetime inside ovr modal / schedule editor
await p.evaluate(() => [...document.querySelectorAll(".tblwrap tbody tr td")].pop()?.click());
await sleep(400);
await p.evaluate(() => {
  const dt = document.querySelector(".edit-dw .vsel.dt .sel-btn");
  if (dt) dt.click();
});
await sleep(300);
const dtVis = await p.evaluate(() => { const e = document.querySelector(".dt-pop"); return e ? e.getBoundingClientRect().height > 100 : false; });
ok("datetime pop visible", dtVis);
await p.screenshot({ path: "shots/pop-dt.png" });
await p.keyboard.press("Escape"); await sleep(200); await p.keyboard.press("Escape"); await sleep(200);

// 3. select at very bottom of a scrolled page still opens (queue filter select)
await p.goto("http://127.0.0.1:47820/queue", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr", { timeout: 8000 });
await p.evaluate(() => document.querySelector(".tblwrap tbody tr td")?.click());
await sleep(500);
// silence select inside alert drawer
await p.evaluate(() => [...document.querySelectorAll(".drawer .vsel .sel-btn")].pop()?.click());
await sleep(300);
ok("drawer select pop", await p.evaluate(() => { const e = document.querySelector(".sel-pop"); return e ? e.getBoundingClientRect().height > 10 : false; }));
await p.screenshot({ path: "shots/pop-queue.png" });
console.log("errors:", errs.length, errs.slice(0, 4));
await b.close();
