// Selbsttest für Vim Keys. Voraussetzung: node tools/start-test-firefox.js
// Die Parser-/Regel-Logik testet zusätzlich: node test/unit-vim-keys.js
"use strict";
const os = require("os");
const path = require("path");
const { Marionette, Keys, sleep } = require("../tools/marionette");

const base = "http://localhost:8765";
const { esc, enter, ctrl, alt, shift } = Keys;
const fail = [];
const ff = new Marionette();

function check(ok, msg) { if (!ok) { fail.push(msg); console.log(`  x ${msg}`); } else console.log(`  ok ${msg}`); }
const section = s => console.log(s);
const js = code => ff.js(code);
const keys = k => ff.keys(k);
const open = async (url, ms = 300) => { await ff.open(url); await sleep(ms); };
const scrollY = async () => Math.round(await js("return Math.round(scrollY)"));
async function settle() { // wartet, bis sanftes Scrollen fertig ist, gibt scrollY zurück
  let last = "";
  for (let i = 0; i < 20; i++) {
    await sleep(100);
    const pos = await js('return Math.round(scrollX) + "," + Math.round(scrollY)');
    if (pos === last) break;
    last = pos;
  }
  return +last.split(",")[1];
}
const handles = async () => await ff.cmd("WebDriver:GetWindowHandles");
const switchTo = h => ff.cmd("WebDriver:SwitchToWindow", { handle: h, focus: true });
const url = async () => (await ff.cmd("WebDriver:GetCurrentURL")).value;
const closeWin = () => ff.cmd("WebDriver:CloseWindow");
async function waitFor(code, ms = 3000) {
  for (let t = 0; t < ms; t += 100) { if (await js(code)) return true; await sleep(100); }
  return false;
}
async function newestOther(main) { const hs = (await handles()).filter(h => h !== main); return hs.at(-1); }
// Neuesten Tab außer main ansehen, URL (und optional scrollY) holen, schließen, zurück zu main
async function peekNewTab(main, withY = false) {
  const h = await newestOther(main);
  if (!h) return {};
  await switchTo(h); await sleep(300);
  const u = await url(); const y = withY ? await scrollY() : undefined;
  await closeWin(); await switchTo(main);
  return { u, y };
}

(async () => {
  await ff.connect();
  let shot;
  try {
    const main = (await ff.cmd("WebDriver:GetWindowHandle")).value;
    await open(`${base}/long.html`);

    section("Scrollen");
    await keys("j"); check(await settle() === 100, "j scrollt 100px");
    await keys("3j"); check(await settle() === 400, "3j scrollt 300px");
    await keys("k"); check(await settle() === 300, "k scrollt zurück");
    await keys("G"); const bottom = await settle(); check(bottom > 3000, `G zum Ende (${bottom})`);
    await keys("gg"); check(await settle() === 0, "gg zum Anfang");
    const half = await js("return Math.round(innerHeight / 2)");
    await keys("d"); check(Math.abs(await settle() - half) <= 1, "d halbe Seite");
    await keys("gg"); await settle();
    await keys("l"); await settle(); check(await js("return Math.round(scrollX)") === 100, "l scrollt nach rechts");
    await keys("zH"); await settle();
    // Klick über Marionette (isTrusted), damit der innere Container das Scrollziel wird
    await ff.click("#inner");
    const in0 = await js('return document.getElementById("inner").scrollTop'); const y0 = await scrollY();
    await keys("j"); await sleep(600);
    check(await js('return document.getElementById("inner").scrollTop') - in0 === 100 && await scrollY() === y0, "j scrollt den angeklickten Container");
    await open(`${base}/long.html`);

    section("Eingabefelder und Modi");
    await ff.click("#i");
    await keys("jk");
    check(await js('return document.getElementById("i").value') === "jk" && await scrollY() === 0, "Tippen im Eingabefeld");
    await keys(esc);
    check(await js("return document.activeElement.id") !== "i", "Esc verlässt das Eingabefeld");
    await keys("i"); await keys("j"); await sleep(300);
    check(await scrollY() === 0 && await js("return t.at(-1)") === "j", "Einfügemodus reicht j durch");
    await keys(esc); await keys("j");
    check(await settle() === 100, "nach Esc scrollt j wieder");
    await keys("\\j"); await sleep(300);
    check(await scrollY() === 100 && await js("return t.at(-1)") === "j", "\\ reicht nächste Taste durch");
    await keys("q"); check(await js("return t.at(-1)") === "q", "unbelegte Taste q geht an die Seite");

    section("Navigation");
    await open(`${base}/long.html`);
    await keys("]]"); check(await waitFor('return location.hash === "#seite3"'), "]] folgt Weiter-Link");
    await keys("[["); check(await waitFor('return location.hash === "#seite1"'), "[[ folgt Zurück-Link");
    await keys("H"); check(await waitFor('return location.hash === "#seite3"'), "H geht zurück");
    await keys("L"); check(await waitFor('return location.hash === "#seite1"'), "L geht vor");
    await open(`${base}/sub/deep.html?x=1`);
    await keys("gu"); check(await waitFor(`return location.href === "${base}/sub/deep.html"`), "gu entfernt Query");
    await keys("gu"); await sleep(500); check(await url() === `${base}/sub/`, "gu geht eine Ebene hoch");
    await open(`${base}/sub/deep.html`);
    await keys("gU"); await sleep(500); check(await url() === `${base}/`, "gU zur Startseite");

    section("grabBackFocus und gi");
    await open(`${base}/autofocus.html`, 500);
    check(await js("return document.activeElement.id") !== "q", "Autofocus wird zurückgeholt");
    await keys("gi"); check(await js("return document.activeElement.id") === "q", "gi fokussiert Eingabefeld");

    await open(`${base}/refocus.html`, 500);
    check(await js("return document.activeElement.id") === "code" && await js("return blurs") <= 5, "Seite, die den Fokus zurückholt, hängt nicht und behält ihn");

    section("Tabs");
    const vis = () => js("return document.visibilityState");
    await open(`${base}/long.html`);
    let n0 = (await handles()).length;
    await keys("yt"); await sleep(800);
    const dup = await newestOther(main);
    check((await handles()).length === n0 + 1, "yt dupliziert Tab");
    check(await vis() === "hidden", "Duplikat ist aktiv");
    await keys("^"); await sleep(500); check(await vis() === "visible", "^ wechselt zum vorherigen Tab");
    await keys("K"); await sleep(500); check(await vis() === "hidden", "K wechselt zum nächsten Tab");
    await keys("g0"); await sleep(500); check(await vis() === "visible", "g0 wechselt zum ersten Tab");
    await keys("J"); await sleep(500); check(await vis() === "hidden", "J vom ersten Tab springt zum letzten");
    await keys("g0"); await sleep(500);
    await switchTo(dup); await sleep(300);
    await keys("x"); await sleep(800);
    check((await handles()).length === n0, "x schließt Tab");
    await switchTo(main);
    await keys("X"); await sleep(1000);
    check((await handles()).length === n0 + 1, "X stellt Tab wieder her");
    await switchTo(await newestOther(main)); await closeWin(); await switchTo(main);

    section("Zwischenablage");
    await keys("yy"); await sleep(300);
    await keys("P"); await sleep(1000);
    let { u } = await peekNewTab(main);
    check(u === `${base}/long.html`, `yy + P öffnet kopierte URL in neuem Tab (${u})`);

    section("Link-Hints");
    const labels = () => js('const h = document.querySelector("vim-keys-hints"); return h && h.isConnected ? [...h.shadowRoot.children].filter(m => m.style.display !== "none").map(m => m.dataset.label).join(",") : ""');
    const log = () => js('return log.join("|")');
    await open(`${base}/hints.html`);
    await keys("f"); await sleep(200);
    let l = await labels(); check(l === "s,a,d,j,k,l,e,w,c", `f markiert 9 sichtbare Elemente, verdeckter Link fehlt (${l})`);
    await keys(esc); check(await labels() === "", "Esc beendet Hints");
    await keys("ff"); check(await labels() === "", "f f beendet Hints");
    await keys("F"); await keys("F"); check(await labels() === "", "F F beendet Hints");
    await js('window.pageKeys = 0; addEventListener("keydown", e => { if (e.ctrlKey && e.code === "BracketLeft") pageKeys++ }); return 1');
    await keys("f"); await ff.chord([ctrl, "["]); await sleep(200);
    check(await labels() === "", "<c-[> beendet Hints wie Esc");
    await ff.chord([ctrl, "["]); await sleep(100);
    check(await js("return pageKeys") === 0, "<c-[> erreicht die Seite nie");
    await keys("fd"); await sleep(200); check(await log() === "click:b", "f d klickt Knopf");
    await keys("fl"); await sleep(200); check((await log()).endsWith("click:ptr"), "f l klickt Element mit Zeiger-Cursor");
    await keys("fe"); await sleep(200); check(await js("return document.activeElement.id") === "inp", "f e fokussiert Eingabefeld");
    await keys(esc);
    await keys("fw"); await sleep(200); check((await log()).endsWith("click:abtn"), "f w klickt <a role=button> ohne href (Gmail-Zahnrad)");
    await keys("fc"); await sleep(200); check((await log()).endsWith("click:drow"), "f c klickt ziehbare Zeile (Slack-DM), Avatar darin ohne eigenen Hint");
    await ff.chord([ctrl, shift, "F"]); await keys("k"); await sleep(200);
    l = await log(); check(l.includes("hover"), `<c-s-f> k löst Hover aus (${l})`);
    await ff.chord([ctrl, alt, "f"]); await keys("j"); await sleep(200);
    l = await log(); check(l.includes("ctx:2"), `<a-c-f> j öffnet Kontextmenü der Seite (${l})`);
    await keys("fs"); check(await waitFor('return location.hash === "#ziel"'), "f s folgt Link");
    n0 = (await handles()).length;
    await keys("Fa"); await sleep(800);
    check((await handles()).length === n0 + 1 && await vis() === "hidden", "F a öffnet Link im Vordergrund-Tab");
    await keys("g0"); await sleep(300);
    await ff.chord([alt, "f"]); await keys("a"); await sleep(600);
    check((await handles()).length === n0 + 2 && await labels() !== "" && await vis() === "visible", "<a-f> a öffnet Hintergrund-Tab und bleibt im Hint-Modus");
    await keys(esc);
    for (const h of await handles()) if (h !== main) { await switchTo(h); await closeWin(); }
    await switchTo(main);
    await keys("yfa"); await sleep(300); await keys("P"); await sleep(1000);
    ({ u } = await peekNewTab(main));
    check(u === `${base}/long.html`, `yf a kopiert Link-URL (${u})`);

    await open(`${base}/tree.html`);
    await keys("f"); await sleep(200); l = await labels();
    await keys("a"); await sleep(200);
    check(await log() === "chan:2", `f a klickt inneres Element mit Handler (Slack-Kanalliste) (${l} -> ${await log()})`);
    await sleep(300);
    check(await js("return document.activeElement.id") !== "composer", "nach Hint-Klick holt die Seite den Fokus nicht ins Eingabefeld");
    await keys("gi"); check(await js("return document.activeElement.id") === "composer", "gi fokussiert das Eingabefeld danach trotzdem");
    await keys(esc);

    await open(`${base}/corner.html`);
    await keys("f"); await sleep(200); l = await labels();
    check(l === "s", `f markiert Knopf unter der Statuszeile unten rechts (${l})`);
    await keys("s"); await sleep(200); check(await log() === "close", "f s klickt ihn");

    await open(`${base}/table.html`);
    await keys("f"); await sleep(200); l = await labels();
    const pos = await js('const m = [...document.querySelector("vim-keys-hints").shadowRoot.children]; return m.map(x => x.dataset.label + "@" + parseInt(x.style.left)).join(" ")');
    check(l === "s,a" && parseInt(pos.split(" ")[0].split("@")[1]) > 40, `Tabellenzeile: Marker neben der Checkbox, nicht darauf (${pos})`);
    await keys("s"); await sleep(200);
    check(await log() === "row", `f s öffnet die Zeile statt die Checkbox-Zelle zu treffen (${await log()})`);
    await keys("fa"); await sleep(200);
    check(await log() === "row|cb:true", `f a schaltet die Checkbox (${await log()})`);

    section("Hints rotieren");
    const topHint = () => js('const m = [...document.querySelector("vim-keys-hints").shadowRoot.children]; return m.reduce((a, b) => +b.style.zIndex > +a.style.zIndex ? b : a).dataset.label');
    await open(`${base}/overlap.html`);
    await keys("f"); await sleep(300);
    const t0 = await topHint(); await keys(" "); await sleep(200); const t1 = await topHint();
    check(t0 && t1 && t0 !== t1, `Leertaste rotiert überlappende Hints (${t0} -> ${t1})`);
    await keys(esc); await sleep(200);

    section("Geschlossenes Shadow-DOM");
    await open(`${base}/shadow.html`);
    await keys("f"); await sleep(200);
    l = await labels(); check(l === "s,a,d", `f findet Knopf, Zeiger-Element und Eingabefeld (${l})`);
    await keys("s"); await sleep(200); l = await log(); check(l === "click:b", `f s klickt Knopf (${l})`);
    await keys("fa"); await sleep(200); l = await log(); check(l.endsWith("click:ptr"), `f a klickt Zeiger-Element (${l})`);
    await keys("fd"); await sleep(200); await keys("jk"); await sleep(100);
    check(await js("return closedInput.value") === "jk", "Tippen im Eingabefeld erreicht das Feld");
    await keys(esc);

    section("Scrollbereiche per f");
    const scrollers = () => js('const h = document.querySelector("vim-keys-hints"); return h && h.isConnected ? [...h.shadowRoot.children].filter(m => "scroller" in m.dataset).map(m => m.dataset.label).join(",") : ""');
    await open(`${base}/panes.html`);
    await keys("f"); await sleep(200);
    l = await scrollers(); check(l === "s,a", `f markiert Chatliste und Verlauf (${l})`);
    await keys("s"); await sleep(200); await keys("jj"); await sleep(500);
    check(await js("return list.scrollTop") > 0 && Math.trunc(await js("return chat.scrollTop")) === 0, "f s, j j scrollt die Chatliste");
    await keys("fa"); await sleep(200); await keys("kk"); await sleep(500);
    check(await js("return chat.scrollTop") < 0, "f a, k k scrollt den Verlauf (column-reverse)");
    const l0 = Math.round(await js("return list.scrollTop"));
    await keys("G"); await sleep(800); await keys("d"); await sleep(500);
    check(await js("return chat.scrollTop") >= -1 && Math.round(await js("return list.scrollTop")) === l0, "G, d am unteren Rand: Verlauf bleibt Ziel, Chatliste unbewegt");
    await keys("gg"); await sleep(800);
    check(await js("return chat.scrollTop + chat.scrollHeight - chat.clientHeight") <= 1, "gg im Verlauf (column-reverse) geht nach oben");
    await keys("F"); await sleep(200); check(await scrollers() === "", "F zeigt keine Scrollbereiche");
    await keys(esc);

    section("Scrollen ohne Auswahl leakt nicht");
    await open(`${base}/panes.html`);
    await keys("j"); await sleep(500);
    check(await js("return list.scrollTop") === 0 && Math.round(await js("return chat.scrollTop")) === 0, "j mit Verlauf am unteren Rand scrollt nicht die Chatliste");
    await keys("k"); await sleep(500);
    check(await js("return chat.scrollTop") < 0, "k scrollt den Verlauf (größter Bereich)");
    await open(`${base}/panes.html`);
    await ff.click("#list p:nth-child(3)");
    await js("list.children[2].replaceWith(Object.assign(document.createElement('p'), { textContent: 'neu' })); return 1");   // wie Slack: angeklicktes Element neu gerendert
    await keys("k"); await sleep(500);
    check(Math.round(await js("return chat.scrollTop")) === 0 && await js("return list.scrollTop") === 0, "k mit Chatliste oben scrollt nicht den Verlauf, auch wenn das angeklickte Element neu gerendert wurde");
    await keys("j"); await sleep(500);
    check(await js("return list.scrollTop") > 0, "j scrollt dann die Chatliste");

    section("Hints über Frames");
    await open(`${base}/frames.html`, 800);
    await keys("f"); await sleep(400);
    l = await labels(); check(l === "s", `f: Link oben bekommt s, Checkbox im fremden Frame das zweite Label (${l})`);
    await keys("a"); await sleep(400);
    l = await log(); check(l === "cb:true", `f a klickt Checkbox im Cross-Origin-Frame (${l})`);
    check(await labels() === "", "danach Hints in allen Frames weg");
    await keys("f"); await sleep(300); await keys(esc); await sleep(200); await keys("a"); await sleep(300);
    check(await log() === "cb:true" && await labels() === "", "Esc beendet Hints auch im Frame");

    section("Suche");
    const sel = () => js('const s = getSelection(); return s.rangeCount ? s.anchorNode.parentElement.closest("p").id + ":" + s.toString() : ""');
    const findOpen = () => js('const h = document.querySelector("vim-keys-find"); return !!(h && h.isConnected)');
    await open(`${base}/find.html`);
    await keys("/apfel"); await sleep(200);
    let s = await sel(); check(await findOpen() && s === "p1:Apfel", `/apfel markiert ersten Treffer live (${s})`);
    check(await js('return t.join("")') === "", "Eingabe in der Suchzeile erreicht die Seite nicht");
    await keys(enter); await sleep(200);
    check(!await findOpen(), "Enter schließt Suchzeile");
    await keys("n"); s = await sel(); check(s === "p2:apfel", `n: nächster Treffer, Groß/Klein egal (${s})`);
    await keys("nn"); await sleep(200);
    check(await sel() === "p4:Apfel" && await scrollY() > 1000, "nn springt nach unten und scrollt");
    await keys("n"); check(await sel() === "p1:Apfel", "n am Ende fängt von vorn an");
    await keys("N"); check(await sel() === "p4:Apfel", "N geht rückwärts");
    await keys("gg"); await settle();
    await keys(`/Apfel${enter}`); await keys("n"); check(await sel() === "p3:Apfel", "Großbuchstabe = exakte Schreibweise");
    await keys("gg"); await settle();
    await keys(`/u.ten${enter}`); s = await sel(); check(s === "p4:unten", `Eingabe ist Regex (${s})`);
    await keys("gg"); await settle();
    await keys(`/einsein${enter}`); check(await sel() === "", "kein Treffer über Absatzgrenzen");
    await keys("/kl"); await keys(esc); await sleep(200);
    check(!await findOpen() && await sel() === "", "Esc bricht Suche ab");
    await keys(`/linkziel${enter}`); await sleep(200);
    check(await js("return document.activeElement.id") === "lk", "Treffer im Link fokussiert den Link");
    await keys(enter); check(await waitFor('return location.hash === "#x"'), "Enter folgt dann dem Link");

    section("Visual-Modus");
    const selText = () => js("return getSelection().toString()");
    await open(`${base}/visual.html`);
    await keys("v"); let st = await selText(); check(st === "H", `v ohne Auswahl beginnt am ersten Text (${st})`);
    await keys("4l"); st = await selText(); check(st === "Hallo", `4l erweitert um 4 Zeichen (${st})`);
    await keys("w"); st = await selText(); check(st.startsWith("Hallo "), `w erweitert wortweise (${st})`);
    check(await js('return t.join("")') === "", "Tasten im Visual-Modus erreichen die Seite nicht");
    await keys("V"); st = await selText(); check(st.trim() === "Hallo Welt eins", `V markiert ganze Zeile (${st})`);
    await keys("j"); st = await selText(); check(st.includes("Zweite Zeile hier"), "j im Zeilenmodus nimmt nächste Zeile dazu");
    await keys(esc); check(await selText() === "", "Esc beendet Visual-Modus");
    await keys("j"); check(await settle() === 100, "danach wieder Normalmodus");
    await keys("gg"); await settle();
    await keys(`/localhost${enter}`); await keys("v$"); st = await selText();
    check(st === "localhost:8765/long.html", `v nach Suche erweitert die Fundstelle, $ bis Zeilenende (${st})`);
    await keys("y"); await sleep(300); await keys("P"); await sleep(1000);
    ({ u } = await peekNewTab(main));
    check(u === `${base}/long.html`, `y kopiert Auswahl (${u})`);

    section("Marken");
    await open(`${base}/long.html`);
    await keys("5j"); await settle(); await keys("ma"); await sleep(200);
    await keys("gg"); await settle();
    await keys("`a"); await sleep(300); check(await scrollY() === 500, "ma / `a springt zur Marke");
    await keys("``"); await sleep(300); check(await scrollY() === 0, "`` springt zurück");
    await open(`${base}/long.html`);
    await keys("`a"); await sleep(300); check(await scrollY() === 500, "lokale Marke bleibt nach Neuladen");
    await keys("`b"); await sleep(300); check(await scrollY() === 500, "unbekannte Marke bewegt nichts");
    await keys("gg"); await settle(); await keys("3j"); await settle(); await keys("mB"); await sleep(200);
    await open(`${base}/visual.html`);
    await keys("`B"); await sleep(1500);
    let y; ({ u, y } = await peekNewTab(main, true));
    check(u === `${base}/long.html` && y === 300, `globale Marke \`B öffnet Seite in neuem Tab an Position (${u}, ${y})`);

    section("Vomnibar");
    const vb = 'const r = document.querySelector("vim-keys-vomnibar")?.shadowRoot;';
    await open(`${base}/long.html`);
    await keys("o"); await sleep(300);
    check(await js(`${vb} return !!r && r.activeElement?.localName === 'input'`), "o öffnet Vomnibar mit Fokus");
    await keys("deep"); await sleep(600);
    const rows = await js(`${vb} return [...r.querySelectorAll('input + div > div')].map(d => d.textContent).join(' | ')`);
    check(rows.includes("sub/deep.html"), `Verlauf liefert deep.html (${rows})`);
    check(await scrollY() === 0, "Tippen in der Vomnibar scrollt nicht");
    await keys(Keys.down); await keys(enter);   // Pfeil runter: erster Vorschlag nach "Suchen: deep"
    check(await waitFor('return location.pathname === "/sub/deep.html"'), "Enter öffnet gewählten Vorschlag");
    await keys("ge"); await sleep(300);
    check(await js(`${vb} return r.querySelector('input').value`) === await url(), "ge zeigt aktuelle URL");
    await keys(esc); await sleep(200);
    check(!await js('return !!document.querySelector("vim-keys-vomnibar")?.isConnected'), "Esc schließt Vomnibar");
    n0 = (await handles()).length;
    await keys("O"); await sleep(300); await keys(`localhost:8765/visual.html${enter}`); await sleep(1200);
    const nw = await newestOther(main); u = undefined;
    if (nw) { await switchTo(nw); await sleep(300); u = await url(); }
    check((await handles()).length === n0 + 1 && u === `${base}/visual.html`, `O öffnet getippte URL in neuem Tab (${u})`);
    if (nw) {
      await keys("T"); await sleep(300); await keys("deep"); await sleep(600); await keys(enter);
      await sleep(500);
      check(await vis() === "hidden", "T wechselt zum gesuchten Tab");
      await closeWin(); await switchTo(main);
    }

    for (const p of ["long.html?eins", "long.html?zwei", "long.html?drei"]) await open(`${base}/${p}`);
    await open(`${base}/find.html`);
    await keys("o"); await sleep(300); await keys("localh"); await sleep(600);
    const urls = await js(`${vb} return [...r.querySelectorAll('input + div > div')].map(d => d.lastChild.textContent).join(' ')`);
    check(/^\s*http:\/\/localhost:8765\/ .*long\.html\?drei .*long\.html\?zwei .*long\.html\?eins/.test(urls), `Domain-Treffer: Startseite, dann zuletzt besuchte (${urls})`);
    await keys(esc); await sleep(200);

    section("Modaler Dialog (Top-Layer)");
    await open(`${base}/modal.html`);
    await keys("f"); await sleep(300);
    const info = await js(`
const h = document.querySelector("vim-keys-hints"), ms = [...h.shadowRoot.children];
const top = [h.matches(":popover-open")];  // Top-Layer, nach dem Dialog geöffnet
return ms.length + "|" + ms.filter(m => "scroller" in m.dataset).length + "|" + top.every(Boolean);`);
    check(info === "2|1|true", `f im modalen Dialog: nur Close-Knopf und Dialog-Scroller, Scroller nur im Dialog, Hints obenauf (${info})`);
    await keys(esc); await sleep(200);

    section("Hilfe");
    await keys("?"); await sleep(300);
    check(await js('return !!document.querySelector("vim-keys-help")'), "? zeigt Hilfe");
    shot = await ff.screenshot(path.join(os.tmpdir(), "ff-test-vim-keys-help.png"));
    await keys(esc); await sleep(200);
    check(!await js('return !!document.querySelector("vim-keys-help")'), "Esc schließt Hilfe");
  } finally { await ff.disconnect(); }

  if (fail.length) { for (const f of fail) console.log(`FEHLER: ${f}`); process.exit(1); }
  console.log(`OK  (Screenshot Hilfe: ${shot})`);
})().catch(e => { console.error(e); process.exit(1); });
