// Logiktests für ext-vim-keys/shared/keys.js (ohne Browser):  node ext-vim-keys/test/unit-vim-keys.js
const fs = require("fs");
eval(fs.readFileSync(require("path").join(__dirname, "../shared/keys.js"), "utf8") + ";globalThis.VK=VK");
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? "ok   " : "FAIL ") + m + (ok ? "" : `  got ${JSON.stringify(a)} want ${JSON.stringify(b)}`)); if (!ok) process.exitCode = 1; };
eq(VK.parseKeySeq("g<c-a>x"), ["g","<c-a>","x"], "seq");
eq(VK.parseKeySeq("<<"), ["<","<"], "<<");
eq(VK.parseKeySeq("<a-s-c>"), ["<a-s-c>"], "a-s-c");
eq(VK.parseKeySeq("<c-F>"), ["<c-s-f>"], "c-F");
eq(VK.parseKeySeq("<s-f>"), ["F"], "s-f");
eq(VK.parseKeySeq("<Esc>"), ["<esc>"], "Esc");
const ev = (key, code, o = {}) => ({ key, code, shiftKey: !!o.s, ctrlKey: !!o.c, altKey: !!o.a, metaKey: false, getModifierState: m => m === "AltGraph" && !!o.g });
eq(VK.keyName(ev("j","KeyJ")), "j", "j");
eq(VK.keyName(ev("F","KeyF",{s:1})), "F", "F");
eq(VK.keyName(ev("F","KeyF",{s:1,c:1})), "<c-s-f>", "c-s-f");
eq(VK.keyName(ev("f","KeyF",{a:1,c:1,g:1})), "<a-c-f>", "a-c-f mit AltGraph-Status");
eq(VK.keyName(ev("F","KeyF",{a:1,c:1,s:1})), "<a-c-s-f>", "a-c-s-f");
eq(VK.keyName(ev("\\","Minus",{a:1,c:1,g:1})), "\\", "AltGr+ß = \\");
eq(VK.keyName(ev("]","Digit9",{a:1,c:1})), "]", "AltGr+9 = ]");
eq(VK.keyName(ev("ü","BracketLeft")), "[", "ü -> [");
eq(VK.keyName(ev("Dead","Backquote")), "`", "^ (dead) -> `");
eq(VK.keyName(ev("Escape","Escape")), "<esc>", "esc");
eq(VK.keyName(ev(" ","Space")), "<space>", "space");
eq(VK.keyName(ev("Shift","ShiftLeft",{s:1})), null, "shift allein");
eq(VK.keyName(ev("$","Digit4",{s:1})), "$", "$");
const p = VK.parseMappings(VK.DEFAULT_MAPPINGS);
eq(p.errors, [], "Default-Mappings fehlerfrei");
eq(p.map.get("F").cmd, "LinkHints.activateOpenInNewForegroundTab", "F überschrieben");
eq(p.map.get("\\").cmd, "passNextKey", "\ passNextKey");
eq(p.map.get("g g").cmd, "scrollToTop", "gg");
eq(p.prefixes.has("g"), true, "g ist Präfix");
eq(p.map.get("<a-s-c>").cmd, "nextTab", "<a-s-c>");
const p2 = VK.parseMappings("unmapAll\nmap x foo\nmap j scrollDown count=2 name=\"a b\"\nrun y z");
eq([...p2.map.keys()], ["j"], "unmapAll + map");
eq(p2.map.get("j").opts, {count:2,name:"a b"}, "opts");
eq(p2.errors.length, 2, "2 Fehler");
const rules = VK.compileRules([{pattern:"reddit.com",passKeys:"jk"},{pattern:"*.google.com",passKeys:"<c-j> 1"},{pattern:"^https://x\.de/",passKeys:""},{pattern:"https://a.de/p*/q",passKeys:"z"},{pattern:"^(",passKeys:""}]);
const m = u => { const r = VK.matchRules(rules, u); return r === null ? null : r.disabled ? "off" : ["j","k","x","<c-j>","1","z"].filter(r.passes).join(","); };
eq(m("https://reddit.com/r/x"), "j,k", "reddit host");
eq(m("https://old.reddit.com/"), null, "subdomain ohne *.");
eq(m("https://calendar.google.com/x"), "<c-j>,1", "*.google.com");
eq(m("https://google.com"), "<c-j>,1", "*.google.com bare");
eq(m("https://x.de/a"), "off", "regex aus");
eq(m("https://a.de/pxx/q1"), "z", "glob");
eq(m("https://evilreddit.com/"), null, "kein suffix-match");
const hr = (q, u) => VK.hostRank(q.split(" "), u);
eq(hr("klein", "https://www.kleinanzeigen.de/s-x"), 2, "hostRank: Domain-Anfang");
eq(hr("kleinanzeigen.de", "https://www.kleinanzeigen.de/"), 2, "hostRank: ganze Domain");
eq(hr("https://www.kleinanzeigen.de/s-x", "https://www.kleinanzeigen.de/s-x"), 2, "hostRank: ganze URL");
eq(hr("mail", "https://mail.google.com/"), 2, "hostRank: Subdomain");
eq(hr("anzeigen", "https://www.kleinanzeigen.de/"), 1, "hostRank: mitten in der Domain");
eq(hr("klein", "https://www.google.com/search?q=klein"), 0, "hostRank: nur im Pfad");
eq(hr("de", "https://www.heise.de/"), 0, "hostRank: TLD zählt nicht");
eq(hr("fahrrad klein", "https://www.kleinanzeigen.de/fahrrad"), 2, "hostRank: ein Wort genügt");
eq(hr("local", "http://localhost:8765/"), 2, "hostRank: Host ohne TLD");
eq(rules[4].error ? "err" : "none", "err", "kaputte regex gemeldet");

// Vomnibar-Reihenfolge: echtes background.js mit nachgebildeter browser-API
(async () => {
  const stub = new Proxy(function () {}, { get: (_, k) => k === "then" ? undefined : stub, apply: () => stub });
  const ka = "https://www.kleinanzeigen.de/";
  const visited = [   // wie Firefox: neueste zuerst
    { url: "https://www.google.com/search?q=klein", title: "klein klein", lastVisitTime: 90 },
    { url: ka + "s-anzeige/3", title: "Fahrrad", lastVisitTime: 80 },
    { url: ka + "s-anzeige/2", title: "Kleinanzeigen: Sofa", lastVisitTime: 70 },
    { url: "https://example.com/klein", title: "Klein", lastVisitTime: 60 },
    { url: ka, title: "Kleinanzeigen", lastVisitTime: 50 },
  ];
  const api = {
    history: { search: async () => visited },
    tabs: { query: async () => [{ id: 1, url: "https://a.de/" }, { id: 2, url: ka + "s-anzeige/2", title: "Sofa", lastAccessed: 99 }] },
    bookmarks: { search: async () => [{ url: ka, title: "Kleinanzeigen" }, { url: "https://www.kleinwalsertal.com/", title: "Nie besucht" }] },
  };
  const browser = new Proxy(api, { get: (o, k) => o[k] ? new Proxy(o[k], { get: (p, q) => p[q] || stub }) : stub });
  const suggest = new Function("browser", "VK", fs.readFileSync(require("path").join(__dirname, "../background.js"), "utf8") + ";return vomnibarSuggest")(browser, VK);
  const r = await suggest("omni", "klein", { id: 1 });
  eq(r.map(x => x.url || x.kind), [ka, ka + "s-anzeige/3", ka + "s-anzeige/2", "https://www.kleinwalsertal.com/",
    "https://www.google.com/search?q=klein", "https://example.com/klein", "typed"], "Vomnibar: Startseite, dann Verlauf chronologisch, Suche unten");
  eq(r[2].kind, "tab", "Vomnibar: offener Tab bleibt Tab, sortiert nach Besuch");
  eq((await suggest("omni", "", { id: 1 })).map(x => x.url), visited.map(x => x.url), "Vomnibar: ohne Eingabe rein chronologisch");
  const first = async (q, ...urls) => {
    visited.splice(0, Infinity, ...urls.map((url, i) => ({ url, title: "", lastVisitTime: 100 - i })));
    const f = (await suggest("omni", q, { id: 1 }))[0];
    return f.url || f.kind;
  };
  const gm = "https://mail.google.com/mail/u/0/", g = "https://www.google.com/search?q=x";
  eq(await first("mail", gm), "https://mail.google.com/", "Startseite nie besucht, trotzdem zuerst");
  eq(await first("google", gm, g), "https://www.google.com/", "google -> google.com vor mail.google.com");
  eq(await first("google.com", gm), "typed", "getippte Domain wird nicht durch Subdomain ersetzt");
  eq(await first("mail.goo", gm), "https://mail.google.com/", "angefangene Domain mit Punkt");
  eq(await first("google.com/search", g), "typed", "Eingabe mit Pfad bleibt oben");
  eq(await first("search", g), "typed", "ohne Domain-Treffer bleibt die Suche oben");
})();
