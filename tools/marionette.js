// Minimaler Marionette-Client (Firefox' eingebautes WebDriver-Protokoll), ohne npm/geckodriver.
// Pakete im Format "<bytes>:<json>", Befehle als [0, id, "Name", {params}], Antworten [1, id, error, result].
"use strict";
const net = require("net");
const crypto = require("crypto");
const fs = require("fs");

const DEFAULT_PORT = 2829;
const ELEMENT_KEY = "element-6066-11e4-a52e-4f735466cecf";
const Keys = { enter: "", esc: "", shift: "", ctrl: "", alt: "", down: "" };

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Feste moz-extension-UUID pro Add-on-ID (wird im Testprofil per Pref gesetzt). Gleiche Byte-Reihenfolge
// wie .NET new Guid(md5), damit die UUID zu früheren Testprofilen passt.
function extUuid(id) {
  const b = crypto.createHash("md5").update(id, "utf8").digest();
  const h = [...b].map(x => x.toString(16).padStart(2, "0"));
  return [h.slice(0, 4).reverse(), h.slice(4, 6).reverse(), h.slice(6, 8).reverse(), h.slice(8, 10), h.slice(10)]
    .map(p => p.join("")).join("-");
}

class Marionette {
  constructor() { this.buf = Buffer.alloc(0); this.waiters = []; this.packets = []; this.msgId = 0; }

  async connect(port = DEFAULT_PORT, timeoutSec = 30) {
    const deadline = Date.now() + timeoutSec * 1000;
    for (;;) {
      try {
        this.sock = await new Promise((res, rej) => {
          const s = net.connect(port, "127.0.0.1", () => res(s));
          s.once("error", rej);
        });
        break;
      } catch {
        if (Date.now() > deadline) throw new Error(`Marionette-Port ${port} nicht erreichbar (Testfirefox gestartet?)`);
        await sleep(500);
      }
    }
    this.sock.on("data", d => { this.buf = Buffer.concat([this.buf, d]); this.parse(); });
    this.sock.on("close", () => { this.closed = true; this.waiters.splice(0).forEach(w => w.rej(new Error("Marionette-Verbindung geschlossen"))); });
    await this.readPacket();                                   // Begrüßung {"marionetteProtocol":3,...}
    await this.cmd("WebDriver:NewSession", { capabilities: {} });
  }

  parse() {
    for (;;) {
      const colon = this.buf.indexOf(58);                      // ':'
      if (colon < 0) return;
      const n = parseInt(this.buf.subarray(0, colon).toString("ascii"), 10);
      if (this.buf.length < colon + 1 + n) return;
      const p = JSON.parse(this.buf.subarray(colon + 1, colon + 1 + n).toString("utf8"));
      this.buf = this.buf.subarray(colon + 1 + n);
      const w = this.waiters.shift();
      if (w) w.res(p); else this.packets.push(p);
    }
  }

  readPacket() {
    if (this.packets.length) return Promise.resolve(this.packets.shift());
    if (this.closed) return Promise.reject(new Error("Marionette-Verbindung geschlossen"));
    return new Promise((res, rej) => this.waiters.push({ res, rej }));
  }

  async cmd(command, params = {}) {
    const id = ++this.msgId;
    const body = Buffer.from(JSON.stringify([0, id, command, params]), "utf8");
    this.sock.write(Buffer.concat([Buffer.from(`${body.length}:`, "ascii"), body]));
    for (;;) {
      const p = await this.readPacket();
      if (Array.isArray(p) && p[0] === 1 && p[1] === id) {
        if (p[2]) throw new Error(`${command} fehlgeschlagen: ${p[2].error}: ${p[2].message}`);
        return p[3];
      }
    }
  }

  async disconnect() {
    try { await this.cmd("WebDriver:DeleteSession"); } catch {}
    if (this.sock) this.sock.destroy();
  }

  // Temporäres Add-on aus einem entpackten Ordner installieren, gibt die Add-on-ID zurück
  async installAddon(path) { return (await this.cmd("Addon:Install", { path, temporary: true })).value; }
  async open(url) { await this.cmd("WebDriver:Navigate", { url }); }
  // JS im aktuellen Tab ausführen (Seitenkontext); Rückgabe per "return ..."
  async js(script, args = []) { return (await this.cmd("WebDriver:ExecuteScript", { script, args })).value; }

  // Echte (isTrusted) Tastendrücke an das fokussierte Element; Sondertasten aus Keys
  async keys(text) {
    const actions = [];
    for (const c of text) actions.push({ type: "keyDown", value: c }, { type: "keyUp", value: c });
    await this.perform(actions);
  }
  // Tastenkombination, z. B. chord([Keys.ctrl, "f"])  (Modifier zuerst)
  async chord(keys) {
    await this.perform([...keys.map(k => ({ type: "keyDown", value: k })), ...[...keys].reverse().map(k => ({ type: "keyUp", value: k }))]);
  }
  async perform(actions) {
    await this.cmd("WebDriver:PerformActions", { actions: [{ type: "key", id: "kb", actions }] });
    try { await this.cmd("WebDriver:ReleaseActions"); } catch {}   // Tab kann durch die Taste geschlossen sein
  }

  async click(selector) {
    const el = await this.cmd("WebDriver:FindElement", { using: "css selector", value: selector });
    await this.cmd("WebDriver:ElementClick", { id: el.value[ELEMENT_KEY] });
  }

  // Screenshot des aktuellen Tab-Inhalts als PNG
  async screenshot(path) {
    fs.writeFileSync(path, Buffer.from((await this.cmd("WebDriver:TakeScreenshot", {})).value, "base64"));
    return path;
  }
}

module.exports = { Marionette, Keys, extUuid, sleep, DEFAULT_PORT };
