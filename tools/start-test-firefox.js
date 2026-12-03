// Startet Firefox mit einem separaten Wegwerf-Profil (berührt die echten Profile nicht)
// und lädt Vim Keys als temporäres Add-on (über Marionette).
//   node tools/start-test-firefox.js [--reset] [--headless]     --reset löscht das Testprofil vorher.
// Firefox-Binary über FIREFOX=/pfad/zu/firefox überschreibbar, Profil-Ordner über VIM_KEYS_TEST_PROFILE.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const net = require("net");
const { spawn, execFileSync } = require("child_process");
const { Marionette, extUuid, sleep, DEFAULT_PORT } = require("./marionette");

const reset = process.argv.includes("--reset");
const headless = process.argv.includes("--headless");
const extDir = path.resolve(__dirname, "..");
const profileDir = process.env.VIM_KEYS_TEST_PROFILE || path.join(os.tmpdir(), "ff-vim-keys-test-profile");
const firefox = process.env.FIREFOX || "firefox";

const id = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8")).browser_specific_settings.gecko.id;
const uuid = extUuid(id);

const portOpen = port => new Promise(res => {
  const s = net.connect(port, "127.0.0.1", () => { s.destroy(); res(true); });
  s.once("error", () => res(false));
});

(async () => {
  // Laufende Test-Instanz beenden (nur die mit diesem Profil, nicht den normalen Firefox)
  let pids = [];
  try { pids = execFileSync("pgrep", ["-f", "--", `-profile ${profileDir}`], { encoding: "utf8" }).split("\n").filter(Boolean); } catch {}
  if (pids.length) {
    for (const pid of pids) try { process.kill(+pid, "SIGTERM"); } catch {}
    for (let i = 0; i < 20 && await portOpen(DEFAULT_PORT); i++) await sleep(250);
    await sleep(500);
  }

  // Testseiten-Server (test/pages -> http://localhost:8765/) einmalig im Hintergrund starten
  if (!await portOpen(8765)) {
    spawn(process.execPath, [path.join(__dirname, "serve.js")], { detached: true, stdio: "ignore" }).unref();
  }

  if (reset) fs.rmSync(profileDir, { recursive: true, force: true });
  fs.mkdirSync(profileDir, { recursive: true });

  // Marionette-Port, feste Extension-UUID, Erststart-Dialoge unterdrücken
  const uuidMap = JSON.stringify({ [id]: uuid }).replace(/"/g, '\\"');
  fs.writeFileSync(path.join(profileDir, "user.js"), [
    `user_pref("marionette.port", ${DEFAULT_PORT});`,
    `user_pref("extensions.webextensions.uuids", "${uuidMap}");`,
    `user_pref("browser.shell.checkDefaultBrowser", false);`,
    `user_pref("browser.aboutwelcome.enabled", false);`,
    `user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);`,
    "",
  ].join("\n"));

  const args = ["-profile", profileDir, "-no-remote", "-marionette"];
  if (headless) args.push("-headless");
  args.push("about:debugging#/runtime/this-firefox");            // about:-Seiten kann Marionette nicht ansteuern
  spawn(firefox, args, { detached: true, stdio: "ignore" }).unref();

  const ff = new Marionette();
  await ff.connect();
  try {
    await ff.installAddon(extDir);
    console.log(`Geladen: ${id}  ->  moz-extension://${uuid}/`);
  } finally { await ff.disconnect(); }
})().catch(e => { console.error(e.message); process.exit(1); });
