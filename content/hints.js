// Link-Hints über alle Frames eines Tabs: background.js fragt jeden sichtbaren Frame nach seinen anklickbaren
// Elementen, vergibt die Labels gemeinsam und verteilt die getippten Buchstaben. Jeder Frame zeichnet seine
// Marker selbst (keine Koordinaten über Frame-Grenzen), der Frame mit dem gewählten Element führt die Aktion aus.
// Shadow-DOM bewusst "open", damit test-vim-keys.js die Marker lesen kann (enthält nur die Buchstaben).
"use strict";

const hints = (() => {
  const o = vkOverlay("vim-keys-hints", "inset:0;pointer-events:none;", "open");
  let found = [], items = [], typing = false;   // typing: dieser Frame hat den Fokus und leitet Tasten weiter

  const ROLES = /^(button|link|checkbox|radio|tab|menuitem|menuitemcheckbox|menuitemradio|option|switch|treeitem|combobox|textbox|searchbox)$/;

  function isClickable(el) {
    switch (el.localName) {
      // <a> ohne href zählt über role/tabindex weiter unten (Gmail: Zahnrad und Support als <a role=button>)
      case "a": if (el.hasAttribute("href")) return true; break;
      case "button": case "select": case "textarea": return !el.disabled;
      case "input": return el.type !== "hidden" && !el.disabled;
      case "summary": case "video": case "audio": return true;
    }
    if (el.isContentEditable) return !el.parentElement?.isContentEditable;
    if (el.hasAttribute("onclick") || ROLES.test(el.getAttribute("role") || "")) return true;
    const ti = el.getAttribute("tabindex");
    if (ti !== null && +ti >= 0) return true;
    // ziehbare Listeneinträge (Slack: DM-Liste, Zeile ohne Rolle/Zeiger-Cursor); keine Hülle um einen Knopf, der sie füllt
    if (el.getAttribute("draggable") === "true" && !fillingControl(el)) return true;
    // Web-Apps mit JS-Klickhandlern: Zeiger-Cursor, aber nur das äußerste Element
    const parent = el.parentElement || el.getRootNode().host;
    if (getComputedStyle(el).cursor !== "pointer" || !parent || getComputedStyle(parent).cursor === "pointer") return false;
    // nicht noch einmal im ziehbaren Listeneintrag (Slack-DM: Avatar), der hat schon einen Hint
    const row = parent.closest?.('[draggable="true"]');
    return !(row && !row.matches(CONTROL) && !fillingControl(row));
  }

  function fillingControl(el) {
    const r = el.getBoundingClientRect(), area = r.width * r.height;
    for (const c of el.querySelectorAll(CONTROL)) {
      const cr = c.getBoundingClientRect();
      if (cr.width * cr.height >= area / 2) return true;
    }
    return false;
  }

  const hitAt = (el, x, y) => (el.getRootNode().elementFromPoint || document.elementFromPoint).call(el.getRootNode(), x, y);

  // Liegt am Punkt ein eigenes Bedienelement innerhalb von el (z. B. Checkbox-Zelle in einer klickbaren Tabellenzeile)?
  const CONTROL = "a[href],button,input,select,textarea,label,[role=checkbox],[role=button],[role=link],[role=switch]";
  // Nur der Treffer selbst darf ein Bedienelement enthalten (Zelle um die Checkbox); bei Vorfahren zählt das nicht,
  // sonst gilt jede Stelle als Bedienelement, sobald ein Wrapper eins enthält (Confluence: Chevron im Seitenbaum-Link).
  function nestedControl(el, hit) {
    if (hit.nodeType === 1 && hit !== el && hit.querySelector(CONTROL)) return true;
    for (let n = hit; n && n !== el; n = n.parentElement || n.getRootNode().host)
      if (n.nodeType === 1 && n.matches(CONTROL)) return true;
    return false;
  }

  // sichtbares Rechteck für den Marker; der Klickpunkt landet in vkPoints. Trifft der Standardpunkt (links,
  // mittig) ein verschachteltes Bedienelement, weiter rechts eine freie Stelle suchen (Zeile statt Checkbox).
  function hitRect(el) {
    for (const r of el.getClientRects()) {
      if (r.width < 3 || r.height < 3 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
      const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 8), 0), innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const hit = hitAt(el, x, y);
      const inside = hit && (hit === el || el.contains(hit) || el.contains(hit.getRootNode().host));
      if (!inside && !(hit && hit.contains(el) && hit.localName === "label")) continue;
      vkPoints.delete(el);
      if (inside && hit !== el && nestedControl(el, hit)) {
        // bevorzugt eine Stelle mit Text: leere Spalten (Napta: Aufklapp-Spalte) ignorieren Zeilenklicks oft
        const right = Math.min(r.right, innerWidth) - 1;
        let free = null;
        for (let x2 = x + 24; x2 < right; x2 += 24) {
          const h2 = hitAt(el, x2, y);
          if (!h2 || !(h2 === el || el.contains(h2)) || nestedControl(el, h2)) continue;
          if (h2.innerText?.trim()) { free = x2; break; }
          free ??= x2;
        }
        if (free !== null) {
          vkPoints.set(el, { x: free, y });
          return { left: free - 4, top: r.top, right: r.right, bottom: r.bottom, width: r.right - free + 4, height: r.height };
        }
      }
      return r;
    }
    return null;
  }

  // scrollbarer Bereich (z. B. Chatliste und Nachrichtenverlauf), groß genug, um ihn gezielt anzuwählen
  function isScroller(el) {
    if (el === document.documentElement || el === document.body || el.clientHeight < 50 || el.clientWidth < 50) return false;
    return canScroll(el, "y", 1) || canScroll(el, "y", -1) || canScroll(el, "x", 1) || canScroll(el, "x", -1);
  }

  // sichtbarer Teil eines Scrollbereichs: der Marker sitzt oben links im sichtbaren Ausschnitt
  function visibleRect(el) {
    const r = el.getBoundingClientRect();
    const left = Math.max(r.left, 0), top = Math.max(r.top, 0);
    const right = Math.min(r.right, innerWidth), bottom = Math.min(r.bottom, innerHeight);
    return right - left >= 20 && bottom - top >= 20 ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
  }

  // sichtbare anklickbare Elemente nach out, sichtbare Unterframes (frameId) nach frames;
  // scroll: zusätzlich scrollbare Bereiche (nur bei f), Auswahl macht sie zum Ziel von j/k
  function collect(root, out, frames, scroll) {
    for (const el of root.querySelectorAll("*")) {
      const shadow = vkShadow(el);
      if (shadow) collect(shadow, out, frames, scroll);
      if (el.localName === "iframe" || el.localName === "frame") {
        if (hitRect(el)) { const id = browser.runtime.getFrameId(el); if (id >= 0) frames.push(id); }
        continue;
      }
      if (el.localName.startsWith("vim-keys-")) continue;
      if (isClickable(el)) { const r = hitRect(el); if (r) out.push({ el, r }); }
      // hinter einem modalen <dialog> ist die Seite inert: dort keine Scrollbereiche anbieten
      else if (scroll && isScroller(el) && (!document.querySelector(":modal") || document.querySelector(":modal").contains(el))) { const r = visibleRect(el); if (r) out.push({ el, r, scroller: true }); }
    }
    return out;
  }

  function render(typed) {
    for (const it of items) {
      it.marker.style.display = it.label.startsWith(typed) ? "" : "none";
      it.marker.firstChild.textContent = it.label.slice(0, typed.length);
      it.marker.lastChild.textContent = it.label.slice(typed.length);
    }
  }

  function show(labels) {
    items = found.slice(0, labels.length).map(({ el, r, scroller }, i) => {
      const m = vkEl("div", `position:fixed;left:${Math.max(0, r.left)}px;top:${Math.max(0, r.top)}px;` +
        `font:bold 11px/1.2 ui-monospace,Consolas,monospace;color:${scroller ? "#d0021b" : "#302505"};` +
        "background:linear-gradient(#fff785,#ffc542);border:1px solid #c38a22;border-radius:3px;padding:0 3px;box-shadow:0 1px 3px #0005;text-transform:uppercase;white-space:nowrap");
      m.append(vkEl("span", "color:#d4ac3a"), vkEl("span"));
      m.dataset.label = labels[i];
      m.style.zIndex = i;
      if (scroller) m.dataset.scroller = "";
      return { el, label: labels[i], marker: m, scroller };
    });
    found = [];
    o.root.replaceChildren(...items.map(it => it.marker));
    render("");
    o.attach();
  }

  // Leertaste: in jeder Gruppe sich überlappender Marker kommt der unterste nach vorn
  function rotate() {
    const vis = items.filter(it => it.marker.style.display !== "none");
    const rs = vis.map(it => it.marker.getBoundingClientRect());
    const parent = vis.map((_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    for (let i = 0; i < vis.length; i++)
      for (let j = i + 1; j < vis.length; j++)
        if (rs[i].left < rs[j].right && rs[j].left < rs[i].right && rs[i].top < rs[j].bottom && rs[j].top < rs[i].bottom)
          parent[find(i)] = find(j);
    const groups = new Map();
    vis.forEach((it, i) => { const g = find(i); groups.set(g, [...(groups.get(g) || []), it]); });
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      g.sort((a, b) => a.marker.style.zIndex - b.marker.style.zIndex);
      const zs = g.map(it => it.marker.style.zIndex);
      g.forEach((it, i) => { it.marker.style.zIndex = zs[(i - 1 + g.length) % g.length]; });
    }
  }

  function clear() { items = []; found = []; o.host.remove(); }

  // im fokussierten Frame: Hint-Modus beginnen, Sammeln und Labelvergabe macht background.js
  function start(cmd, opts) {
    typing = true;
    hud.show(HINT_ACTIONS[cmd](opts).title);
    browser.runtime.sendMessage({ type: "hintsStart", cmd, opts }).then(msg => {
      if (msg) { typing = false; hud.flash(msg); }
    });
  }

  // true = Taste verarbeitet (im Hint-Modus werden alle Tasten verschluckt)
  function onKey(key) {
    let k = null;
    if (key === "<esc>" || key === "f" || key === "F") k = "<stop>";
    else if (key === "<backspace>") k = "<back>";
    else if (key === "<space>") k = "<rotate>";
    else if (key.length === 1 && VK.HINT_CHARS.includes(key.toLowerCase())) k = key.toLowerCase();
    if (k) browser.runtime.sendMessage({ type: "hintsKey", key: k });
    return true;
  }

  browser.runtime.onMessage.addListener(msg => {
    switch (msg.type) {
      case "hintsCollect": {
        const frames = [];
        found = collect(document, [], frames, msg.scroll);
        return Promise.resolve({ count: found.length, frames });
      }
      case "hintsShow": show(msg.labels); return;
      case "hintsFilter": render(msg.typed); return;
      case "hintsRotate": rotate(); return;
      case "hintsHit": {
        const it = items.find(i => i.label === msg.label);
        clear();
        if (it?.scroller) vkFocusScroller(it.el);
        else if (it) HINT_ACTIONS[msg.cmd](msg.opts).run(it.el);
        return Promise.resolve(true);
      }
      case "hintsStop":
        clear();
        if (typing && !msg.restart) { typing = false; hud.hide(); }
        return;
    }
  });

  return { start, onKey, get active() { return typing; } };
})();

// --- Aktionen auf dem gewählten Element ------------------------------------------------------------

// Klickpunkt pro Element, falls hitRect ihn vom Standard (links, mittig) weg verschoben hat
const vkPoints = new WeakMap();

function vkMouse(el, type, button = 0) {
  const r = el.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, composed: true, view: window, button, buttons: button === 2 ? 2 : type.endsWith("down") ? 1 : 0,
    clientX: r.left + Math.min(r.width / 2, 8), clientY: r.top + r.height / 2 };
  const C = type.startsWith("pointer") ? PointerEvent : MouseEvent;
  return el.dispatchEvent(new C(type, type.startsWith("pointer") ? { ...init, pointerType: "mouse", isPrimary: true } : init));
}

// Wie eine echte Maus: das innerste Element am Klickpunkt treffen (auch in Shadow-DOM), solange es in el liegt.
// Web-Apps hängen Handler oft an ein inneres Element (Slack: Kanal-div im role=treeitem), die ein Event am
// äußeren Element nie erreichen würde.
function vkTarget(el) {
  const r = el.getBoundingClientRect();
  const { x, y } = vkPoints.get(el) ?? { x: r.left + Math.min(r.width / 2, 8), y: r.top + r.height / 2 };
  let hit = (el.getRootNode().elementFromPoint || document.elementFromPoint).call(el.getRootNode(), x, y);
  while (hit && vkShadow(hit)) { const inner = vkShadow(hit).elementFromPoint(x, y); if (!inner || inner === hit) break; hit = inner; }
  if (!hit || hit === el) return el;
  for (let n = hit; n; n = n.parentElement || n.getRootNode().host) if (n === el) return hit;
  return el;
}

function linkUrl(el) {
  const a = el.closest("a[href]");
  return a && !/^javascript:/i.test(a.getAttribute("href")) ? a.href : null;
}

function vkClick(el) {
  if (isEditable(el) || el.localName === "select") { el.focus(); if (el.localName === "select") try { el.showPicker(); } catch {} return; }
  const t = vkTarget(el);
  guardFocus();
  vkMouse(t, "pointerdown"); vkMouse(t, "mousedown");
  if (el.focus && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
  vkMouse(t, "pointerup"); vkMouse(t, "mouseup");
  if (t.click) t.click(); else vkMouse(t, "click");   // SVG-Elemente (Icons in Knöpfen) haben kein click()
}

// Scrollbereich als Ziel für j/k/d/u/gg/G merken (wie ein Klick hinein) und kurz umranden
function vkFocusScroller(el) {
  lastClicked = el; clickPath = [el];
  window.focus();
  const r = el.getBoundingClientRect();
  const box = vkEl("div", `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;` +
    "box-sizing:border-box;border:3px solid #d0021b;border-radius:4px;pointer-events:none;z-index:2147483647;transition:opacity .4s");
  const o = vkOverlay("vim-keys-scrollmark", "inset:0;pointer-events:none;");
  o.root.append(box); o.attach();
  setTimeout(() => { box.style.opacity = "0"; setTimeout(() => o.host.remove(), 450); }, 500);
}

function vkOpenInTab(el, active) {
  const url = linkUrl(el);
  if (!url) return vkClick(el);
  browser.runtime.sendMessage({ type: "openTab", url, active });
}

function vkHover(el) {
  el = vkTarget(el);
  for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) vkMouse(el, t);
}

function vkContextMenu(el) {
  el = vkTarget(el);
  vkMouse(el, "pointerdown", 2); vkMouse(el, "mousedown", 2);
  vkMouse(el, "pointerup", 2); vkMouse(el, "mouseup", 2);
  vkMouse(el, "contextmenu", 2);
}

function vkCopy(text, what) {
  if (!text) return hud.flash("Nichts zu kopieren");
  browser.runtime.sendMessage({ type: "copy", text }).then(() => hud.flash(`Kopiert (${what}): ${text}`));
}

const HINT_ACTIONS = {
  "LinkHints.activate": o => o.button === "right"
    ? { title: "Rechtsklick auf …", run: vkContextMenu }
    : { title: "Öffnen …", run: vkClick },
  "LinkHints.activateOpenInNewTab": () => ({ title: "Neuer Hintergrund-Tab …", run: el => vkOpenInTab(el, false) }),
  "LinkHints.activateOpenInNewForegroundTab": () => ({ title: "Neuer Tab …", run: el => vkOpenInTab(el, true) }),
  "LinkHints.activateWithQueue": () => ({ title: "Mehrere öffnen (Esc beendet) …", run: el => vkOpenInTab(el, false), repeat: true }),
  "LinkHints.activateCopyLinkUrl": () => ({ title: "Link-URL kopieren …", run: el => vkCopy(linkUrl(el), "URL") }),
  "LinkHints.activateCopyLinkText": () => ({ title: "Linktext kopieren …", run: el => vkCopy((el.innerText || el.value || "").trim(), "Text") }),
  "LinkHints.activateHover": () => ({ title: "Hover …", run: vkHover }),
  "LinkHints.activateSelect": () => ({
    title: "Markieren …",
    run: el => { if (isEditable(el) && el.select) { el.focus(); el.select(); return; }
      const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); },
  }),
};
