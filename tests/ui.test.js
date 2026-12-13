// Runs tests/ui.html in headless Edge/Chrome against the real rx.html, served locally. Needs internet.
// Skips when no browser is found or RX_OFFLINE=1. Set RX_BROWSER to a browser path to override.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const BROWSERS = [
  process.env.RX_BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
].filter(Boolean);
const browser = BROWSERS.find((p) => fs.existsSync(p));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" };

function runInBrowser() {
  return new Promise((resolve, reject) => {
    let proc, timer;
    const server = http.createServer((req, res) => {
      if (req.method === "POST" && req.url === "/__results") {
        let body = ""; req.on("data", (c) => (body += c));
        req.on("end", () => { res.end("ok"); finish(null, JSON.parse(body)); });
        return;
      }
      const file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end(); }
      res.setHeader("content-type", TYPES[path.extname(file)] || "application/octet-stream");
      fs.createReadStream(file).pipe(res);
    });
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "rx-ui-"));
    function finish(err, results) {
      clearTimeout(timer);
      try { proc && proc.kill(); } catch {}
      server.close();
      setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 1500);
      err ? reject(err) : resolve(results);
    }
    server.listen(0, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${server.address().port}/tests/ui.html`;
      proc = spawn(browser, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile}`, "--window-size=1400,1000", url], { stdio: "ignore" });
      proc.on("error", (e) => finish(e));
      timer = setTimeout(() => finish(new Error("browser test timed out after 4 minutes")), 240000);
    });
  });
}

test("Rx Desk in a real browser", { skip: (!browser && "no Edge/Chrome found") || (process.env.RX_OFFLINE && "RX_OFFLINE"), timeout: 260000 }, async (t) => {
  const results = await runInBrowser();
  assert.ok(results.length > 10, "the browser test didn't run");
  for (const r of results) await t.test(r.name, () => assert.ok(r.pass, r.error));
});
