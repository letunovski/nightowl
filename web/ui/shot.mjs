import puppeteer from "puppeteer-core";
import { mkdirSync } from "fs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const BASE = "http://localhost:8080";
mkdirSync("shots", { recursive: true });

const b = await puppeteer.launch({
  executablePath: EDGE, headless: "new",
  args: ["--window-size=1600,1000", "--force-device-scale-factor=1", "--disable-gpu"],
});
const p = await b.newPage();
await p.setViewport({ width: 1600, height: 1000 });

// login
await p.goto(BASE + "/login", { waitUntil: "networkidle0" });
await p.type('input[placeholder="username"]', "admin");
await p.type('input[placeholder="password"]', "nightowl");
await p.click('button[type="submit"]');
await p.waitForSelector(".tblwrap", { timeout: 8000 }).catch(() => {});
await new Promise(r => setTimeout(r, 1200));

const shots = process.argv[2] ? process.argv[2].split(",") :
  ["queue", "incidents", "oncall", "schedules", "policies", "users", "teams", "silences", "integrations", "deliveries", "reports", "import", "me"];
for (const v of shots) {
  await p.goto(`${BASE}/${v}`, { waitUntil: "networkidle0" });
  await new Promise(r => setTimeout(r, 900));
  await p.screenshot({ path: `shots/${v}.png` });
  console.log("shot", v);
}
// drawer + palette
await p.goto(BASE + "/queue", { waitUntil: "networkidle0" });
await new Promise(r => setTimeout(r, 800));
const row = await p.$("tr.row");
if (row) { await row.click(); await new Promise(r => setTimeout(r, 700)); await p.screenshot({ path: "shots/drawer.png" }); console.log("shot drawer"); }
await p.keyboard.press("Escape");
await p.keyboard.down("Control"); await p.keyboard.press("k"); await p.keyboard.up("Control");
await new Promise(r => setTimeout(r, 500));
await p.screenshot({ path: "shots/palette.png" });
console.log("shot palette");
await b.close();
