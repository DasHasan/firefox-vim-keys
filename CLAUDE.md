# firefox-vim-keys (Vim Keys)

Eigene Vim-Tastatursteuerung für Firefox als Ersatz für Vimium C (Supply-Chain-Risiko fremder Add-ons vermeiden).
Eigenständiges Repo (github.com/DasHasan/firefox-vim-keys, öffentlich), seit 28.10.2026 unabhängig vom Werkzeug-Repo
`firefox-extensions` (dort noch: Vimium-C-Quellen unter `upstream/vimium-c`, nur zum Lesen, und die genutzte Vimium-C-Konfiguration).

## Umfang (abgestimmt 26.10.2026)
- Standardumfang: Scrollen, Link-Hints, Tabs, Verlauf, Suche (Regex) – Tasten wie Vimium-C-Defaults
  (`firefox-extensions/upstream/vimium-c/background/key_mappings.ts` → `defaultKeyMappings_`)
- Zusätzlich: Kopieren (`yy`, `yf`, `p`/`P`), URL-Navigation (`gu`, `gU`, `[[`, `]]`), Visual-Modus (`v`, `V`),
  Marks (`m`, `` ` ``), Vomnibar (`o`, `O`, `b`, `B`, `T`, `ge`, `gE`)
- Mappings konfigurierbar: Vimium-Syntax `map`/`unmap`/`unmapAll` auf der Optionsseite, Defaults = eigene Belegung
- `<a-c-f>` = Rechtsklick per Hint, um das *seiteneigene* Kontextmenü zu öffnen; Bild-Befehle bewusst weggelassen
- Exclusion-Rules (URL-Muster + passKeys) über die Optionsseite, gespeichert in `browser.storage.local`
  (nicht `sync` – die alten Vimium-Regeln enthalten Zugangsdaten, nie in Code/Repo übernehmen)

## Aufbau
- `shared/keys.js` (Befehle, Tastennamen, Parser, Ausnahmeregeln; auch von der Optionsseite genutzt), `content/`
  (Tastenlogik, HUD/Hilfe, Hints, Suche, Visual, Marken, Vomnibar), `background.js` (Tabs, Zwischenablage,
  Vomnibar-Vorschläge; Rechte `bookmarks`, `history`, kein `tabs` – Host-Rechte reichen für Titel/URL), `options/`
- `tools/` – `start-test-firefox.js`, `serve.js`, `marionette.js` (Node, seit 03.12. statt der PowerShell-Skripte, laufen auch
  unter Linux), `pack.py`
- `dist/` – gepackte Zips und signierte xpi, nicht im Repo
- Gecko-ID `vim-keys@firefox-extensions.local` **nicht ändern** (AMO würde sonst ein neues Add-on anlegen)
- Overlays (`vkOverlay` in `content/hud.js`) sind `popover`s und gehen bei jedem `attach()` neu in den Top-Layer,
  damit sie über modalen `<dialog>`s/Vollbild liegen und nicht `inert` sind

## Testen
- `node test/unit-vim-keys.js`; Browser: `node tools/start-test-firefox.js && node test/test-vim-keys.js`
  (Optionen `--headless`, `--reset`; `FIREFOX=/pfad/firefox` wählt ein anderes Firefox). Wegwerf-Profil
  `ff-vim-keys-test-profile` im Temp-Ordner, Marionette-Port 2829, Testseiten `test/pages/` über `http://localhost:8765/`
  und `:8766` (zweite Origin für Frame-Tests, Server `tools/serve.js`)
- Danach Testinstanz und `tools/serve.js`-Prozess beenden
- Stolpersteine: Content-Scripts nicht auf `file://`; Marionette nicht auf `about:`/`moz-extension://`; nach Codeänderung
  Testfirefox neu starten, nach neuer Content-Script-Datei `--reset`; Fokus per Skript wird von grabBackFocus zurückgeholt →
  echt klicken (`WebDriver:ElementClick`); Optionsseite/Ausnahmeregeln (`storage`) nur per Unit-Test prüfbar
- Hints über Frames: background.js sammelt reihum aus allen sichtbaren Frames (`runtime.getFrameId`), vergibt Labels gemeinsam
- Echte Seiten mit Login (z. B. LinkedIn): Nutzer meldet sich im Test-Firefox an, das Wegwerf-Profil behält die Sitzung
- Dateien nie mit PowerShell 5.1 `Get-Content`/`Set-Content` umschreiben (liest ANSI, schreibt BOM → Mojibake, `pack.py`
  scheitert am BOM); Edit-Tool oder Bash/sed nehmen

## Veröffentlichen
`version` in `manifest.json` erhöhen → committen, pushen → `git tag v<v>; git push origin v<v>`. Die Action
`.github/workflows/amo.yml` packt mit `tools/pack.py`, reicht per `web-ext sign --channel=unlisted` bei AMO ein
(Slug `6188721ad8e7463f8fe4`; „Selbständig“ = unlisted, `listed` scheitert an fehlender Lizenz/Kategorie), wartet auf die
Signatur (0.1.2: ca. 5 Min.) und legt das GitHub-Release mit `vim-keys-<v>.xpi` an. Secrets `AMO_JWT_ISSUER`/`AMO_JWT_SECRET`
(AMO-API-Schlüssel; Secret nicht per PowerShell-Pipe setzen, sondern interaktiv `gh secret set`). Push von Workflow-Dateien
braucht `gh auth refresh -s workflow`. Fallback von Hand: AMO-Entwicklerecke → Neue Version, „Selbständig“, Quelltext „Nein“.

## Stand (17.12.2026)
- `CLAUDE.md` ist global per `~/.gitignore` ausgeschlossen, hier mit `git add -f` eingecheckt
- 0.1.12 (17.12.): Hints auf ziehbaren Listeneinträgen (`draggable`, Slack-DM-Liste), Avatar darin ohne eigenen Hint
- 0.1.11 (17.12.): Hints auf `<a>` ohne href mit role/tabindex (Gmail: Zahnrad, Support-„?“)
- 0.1.10 (16.12.): Vomnibar `o`/`O`: Startseite der getroffenen Domain zuerst (Enter öffnet sie), dann Verlauf chronologisch
  (Domain-Treffer vor Titel/Pfad, `VK.hostRank`), „Suchen: …“ dann ganz unten (Pfeil hoch)
- 0.1.9 (09.12.): Confluence-Seitenbaum-Links per Hint öffnen (Klick nicht auf das Chevron im Link)
- 0.1.8 (03.12.): Hints auf klickbaren Tabellenzeilen mit Checkbox-Zelle (Napta)
- 0.1.7 (03.12.): Slack-Fixes (2FA-Hänger, Kanalwechsel per Hint, Fokus, Banner-X, Scroll-Leak); Tests auf Node umgestellt
- 0.1.6 (26.11.): Hints/HUD/Suche/Vomnibar über modalen `<dialog>`s (LinkedIn-Profil), bei offenem Dialog keine Scrollbereiche
  dahinter. Erster Tag-Lauf scheiterte am BOM in manifest.json (Commit 1231fb3, nichts bei AMO), repariert in 26cd26a
- 0.1.5 (13.11.): `gg`/`G` in column-reverse-Verläufen richtig, gewählter Scrollbereich bleibt am Rand Ziel (springt nicht auf andere Scroller)
- 0.1.4 (13.11.): `f` markiert auch Scrollbereiche (rote Schrift, Auswahl = Ziel für j/k), `<c-[>` = Esc ohne die Seite zu erreichen,
  geschlossenes Shadow-DOM, column-reverse-Scroller
- 0.1.2 (31.10.: nur Packaging/Release-Automatik) per Action signiert und als GitHub-Release
- 0.1.3 (31.10.): `update_url` → `releases/latest/download/updates.json` (Action hängt sie an jedes Release); ab 0.1.3
  installierte Kopien aktualisieren sich selbst. Repo seit 31.10. öffentlich, Commit-Mails auf GitHub-Noreply umgeschrieben
- 0.1.0 (27.10.) und 0.1.1 (28.10.: fixierte Overlays/Cookie-Dialoge im Shadow-DOM scrollbar, Hints rotieren per Leertaste)
  signiert und als GitHub-Release; 0.1.1 im Profil `default-release` zur Installation geöffnet
- Noch nicht im Browser getestet: Optionsseite, Exclusions. Bekannt: im Visual-Modus ist `e` = `w`; Vomnibar öffnet im fokussierten Frame
- Offen: in beiden echten Profilen einsetzen, danach Vimium C deinstallieren
