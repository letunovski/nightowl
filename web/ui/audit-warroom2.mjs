import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: "new" });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900 });
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0, 120)));
p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 120)); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c) => console.log((c ? " ok " : "FAIL") + " " + n);

await p.goto("http://127.0.0.1:47820/login", { waitUntil: "networkidle0" });
await p.waitForSelector("#login-user");
await p.type("#login-user", "admin"); await p.type("#login-pass", "nightowl");
await p.click("button.btn.accent");
await p.waitForSelector(".side");

// incidents list → click row → url becomes deep link
await p.goto("http://127.0.0.1:47820/incidents", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr");
await p.evaluate(() => document.querySelector(".tblwrap tbody tr td")?.click());
await sleep(600);
ok("row click → deep link url", p.url().includes("/incidents/"));
ok("drawer open", await p.evaluate(() => !!document.querySelector(".drawer")));
await p.screenshot({ path: "shots/fin-inc.png" });
// esc closes + url back to /incidents
await p.keyboard.press("Escape");
await sleep(400);
ok("esc → back to list", p.url().endsWith("/incidents"));

// chat input works, attach btn exists
await p.evaluate(() => document.querySelector(".tblwrap tbody tr td")?.click());
await sleep(500);
ok("chat input", await p.evaluate(() => !!document.querySelector(".chat-input input")));
ok("file input hidden exists", await p.evaluate(() => !!document.querySelector(".chat-box input[type=file]")));

// queue → alert drawer → incident link path still works
await p.goto("http://127.0.0.1:47820/queue", { waitUntil: "networkidle0" });
await p.waitForSelector(".tblwrap tbody tr", { timeout: 8000 });
await p.evaluate(() => document.querySelector(".tblwrap tbody tr td")?.click());
await sleep(500);
ok("alert drawer opens", await p.evaluate(() => document.querySelectorAll(".drawer").length > 0));
await p.screenshot({ path: "shots/fin-queue.png" });
console.log("errors:", errs.length, errs.slice(0, 4));
await b.close();
