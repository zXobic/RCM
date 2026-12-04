// transfer.js – Transfer-Fenster (SFTP), Aufbau wie WinSCP
// Schritt 1: beide Seiten anzeigen und navigieren.
// Schritt 2: Hoch-/Herunterladen mit Fortschritt, Abbrechen und Überschreiben-Abfrage.
"use strict";

(async () => {
  // ── Übersetzung (gleiche Logik wie im Hauptfenster) ──────────────────
  let tr = {};
  let lang = "de";
  const t = (key, ...args) => {
    let s = tr[key] ?? key;
    args.forEach((a, i) => { s = s.replace(`{${i}}`, () => String(a)); });
    return s;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const DRIVES = "::drives"; // muss zu LOCAL_DRIVES in main.js passen

  function fmtSize(n) {
    if (n == null) return "";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0, v = n;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    const digits = (i === 0 || v >= 10) ? 0 : 1;   // 48 MB, aber 4,2 KB
    return v.toLocaleString(lang === "en" ? "en-GB" : "de-DE", { maximumFractionDigits: digits }) + " " + units[i];
  }
  function fmtDate(ms) {
    if (!ms) return "";
    return new Date(ms).toLocaleString(lang === "en" ? "en-GB" : "de-DE", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
  }
  // Ordner zuerst, dann Name (natürlich sortiert: datei2 vor datei10)
  function sortEntries(list) {
    return [...list].sort((a, b) =>
      (b.isDir - a.isDir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  }

  // Pfade zusammensetzen: lokal mit "\", auf dem Server mit "/"
  const joinLocal  = (dir, name) => dir === DRIVES ? name + "\\" : (dir.endsWith("\\") ? dir + name : dir + "\\" + name);
  const joinRemote = (dir, name) => dir === "/" ? "/" + name : dir + "/" + name;

  // ── Eine Seite (links oder rechts) ───────────────────────────────────
  function createPane(root, { title, listFn, join, showPerms, startDir, goLabel, onGo }) {
    root.innerHTML = `
      <div class="tr-pane-head">
        <span>${esc(title)}</span>
        <button class="tr-go" data-act="go" title="${esc(t("transferGoHint"))}">${esc(goLabel)}</button>
      </div>
      <div class="tr-pathbar">
        <button class="tr-btn" data-act="up" title="${esc(t("transferUp"))}">↑</button>
        <input class="tr-path" type="text" spellcheck="false">
        <button class="tr-btn" data-act="refresh" title="${esc(t("transferRefresh"))}">⟳</button>
      </div>
      <div class="tr-list-wrap" tabindex="0">
        <table class="tr-list">
          <thead><tr>
            <th class="c-name">${esc(t("transferColName"))}</th>
            <th class="c-size">${esc(t("transferColSize"))}</th>
            <th class="c-date">${esc(t("transferColDate"))}</th>
            ${showPerms ? `<th class="c-perm">${esc(t("transferColPerms"))}</th>` : ""}
          </tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <div class="tr-pane-msg"></div>`;

    const pathIn = root.querySelector(".tr-path");
    const wrap   = root.querySelector(".tr-list-wrap");
    const tbody  = root.querySelector("tbody");
    const msg    = root.querySelector(".tr-pane-msg");
    const state  = { dir: null, parent: null, entries: [], selected: new Set() };

    const setMsg = (text, isError = false) => {
      msg.textContent = text;
      msg.classList.toggle("is-error", isError);
    };

    async function load(dir) {
      setMsg(t("transferLoading"));
      const r = await listFn(dir);
      if (!r?.ok) {
        // Alte Ansicht stehen lassen, nur Fehler zeigen
        setMsg(t("transferListError", r?.error || "?"), true);
        pathIn.value = state.dir === DRIVES ? t("transferDrives") : (state.dir ?? "");
        return false;
      }
      state.dir = r.dir;
      state.parent = r.parent;
      state.entries = sortEntries(r.entries || []);
      state.selected.clear();
      pathIn.value = r.dir === DRIVES ? t("transferDrives") : r.dir;
      setMsg(t("transferItemCount", state.entries.length));
      render();
      wrap.scrollTop = 0;
      return true;
    }

    function render() {
      const cols = showPerms ? 4 : 3;
      let html = "";
      if (state.parent != null) {
        html += `<tr data-up="1"><td class="c-name"><span class="tr-icon">📁</span>..</td>${"<td></td>".repeat(cols - 1)}</tr>`;
      }
      state.entries.forEach((e, i) => {
        const icon = e.isDrive ? "💽" : e.isDir ? "📁" : e.isLink ? "🔗" : "📄";
        html += `<tr data-i="${i}" class="${state.selected.has(i) ? "selected" : ""}">
          <td class="c-name" title="${esc(e.name)}"><span class="tr-icon">${icon}</span>${esc(e.name)}</td>
          <td class="c-size">${esc(fmtSize(e.size))}</td>
          <td class="c-date">${esc(fmtDate(e.mtime))}</td>
          ${showPerms ? `<td class="c-perm">${esc(e.perms || "")}</td>` : ""}
        </tr>`;
      });
      tbody.innerHTML = html;
    }

    const goUp = () => { if (state.parent != null) load(state.parent); };
    const open = (i) => {
      const e = state.entries[i];
      if (e?.isDir) load(join(state.dir, e.name));
    };

    // Klick = auswählen (Strg = mehrere), Doppelklick = Ordner öffnen
    tbody.addEventListener("click", (ev) => {
      const row = ev.target.closest("tr");
      if (!row || row.dataset.up) return;
      const i = Number(row.dataset.i);
      if (ev.ctrlKey) { state.selected.has(i) ? state.selected.delete(i) : state.selected.add(i); }
      else { state.selected.clear(); state.selected.add(i); }
      updateSelection();
    });

    // Nur die Markierung umfärben, die Zeilen selbst bleiben dieselben.
    // (Ein komplettes render() würde die Zeilen neu erzeugen – dann erkennt
    //  Chromium den zweiten Klick nicht mehr als Doppelklick.)
    function updateSelection() {
      tbody.querySelectorAll("tr[data-i]").forEach((row) => {
        row.classList.toggle("selected", state.selected.has(Number(row.dataset.i)));
      });
    }
    tbody.addEventListener("dblclick", (ev) => {
      const row = ev.target.closest("tr");
      if (!row) return;
      if (row.dataset.up) goUp(); else open(Number(row.dataset.i));
    });

    // Tastatur: Rücktaste = höher, Enter = markierten Ordner öffnen, F5 = übertragen (wie WinSCP)
    wrap.addEventListener("keydown", (ev) => {
      if (ev.key === "Backspace") { ev.preventDefault(); goUp(); }
      else if (ev.key === "Enter" && state.selected.size === 1) open([...state.selected][0]);
      else if (ev.key === "F5") { ev.preventDefault(); onGo(); }
    });
    root.querySelector('[data-act="go"]').addEventListener("click", () => onGo());

    root.querySelector('[data-act="up"]').addEventListener("click", goUp);
    root.querySelector('[data-act="refresh"]').addEventListener("click", () => load(state.dir ?? startDir));
    pathIn.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") load(pathIn.value.trim() || startDir);
      if (ev.key === "Escape") pathIn.value = state.dir === DRIVES ? t("transferDrives") : (state.dir ?? "");
    });

    // Namen der markierten Einträge (Laufwerke zählen nicht)
    const selectedNames = () => [...state.selected]
      .map((i) => state.entries[i])
      .filter((e) => e && !e.isDrive)
      .map((e) => e.name);
    const refresh = () => load(state.dir ?? startDir);

    return { load, refresh, selectedNames, state, root };
  }

  // ── Start ────────────────────────────────────────────────────────────
  const status = document.getElementById("tr-status");
  const info = await window.transfer.init();
  tr = info?.translations || {};
  lang = info?.lang || "de";
  document.documentElement.setAttribute("data-theme", info?.theme || "dark");
  document.documentElement.lang = lang;

  const local = createPane(document.getElementById("pane-local"), {
    title: t("transferLocal"),
    listFn: (dir) => window.transfer.localList(dir),
    join: joinLocal,
    showPerms: false,
    startDir: info?.localHome || DRIVES,
    goLabel: t("transferUpload") + " →",
    onGo: () => startTransfer("up"),
  });
  const remote = createPane(document.getElementById("pane-remote"), {
    title: t("transferRemote"),
    listFn: (dir) => window.transfer.remoteList(dir),
    join: joinRemote,
    showPerms: true,
    startDir: info?.remoteHome || "/",
    goLabel: "← " + t("transferDownload"),
    onGo: () => startTransfer("down"),
  });

  // ── Übertragen ───────────────────────────────────────────────────────
  // Fortschrittsbereich über der Statusleiste (nur sichtbar, solange etwas läuft)
  const queueEl = document.createElement("div");
  queueEl.className = "tr-queue";
  queueEl.hidden = true;
  queueEl.innerHTML = `
    <div class="tr-queue-top">
      <span class="tr-queue-label"></span>
      <span class="tr-queue-info"></span>
      <button class="tr-queue-cancel">${esc(t("transferCancel"))}</button>
    </div>
    <div class="tr-queue-track"><div class="tr-queue-bar"></div></div>`;
  status.before(queueEl);
  const qLabel = queueEl.querySelector(".tr-queue-label");
  const qInfo  = queueEl.querySelector(".tr-queue-info");
  const qBar   = queueEl.querySelector(".tr-queue-bar");
  queueEl.querySelector(".tr-queue-cancel").addEventListener("click", () => window.transfer.cancel());

  const activeJobs = new Set(); // Aufträge, die noch laufen oder warten
  const fmtTime = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
                   : `${m}:${String(s).padStart(2, "0")}`;
  };

  async function startTransfer(direction) {
    if (document.body.classList.contains("is-disconnected")) return;
    const src = direction === "up" ? local : remote;
    const dst = direction === "up" ? remote : local;
    const names = src.selectedNames();
    if (!names.length) { setStatus(t("transferNothingSelected"), true); return; }
    if (local.state.dir === DRIVES) { setStatus(t("transferNoDrivesTarget"), true); return; }

    // Gibt es gleichnamige Einträge im Ziel? Windows unterscheidet keine Groß-/Kleinschreibung.
    const norm = (n) => direction === "down" ? n.toLowerCase() : n;
    const existing = new Set(dst.state.entries.map((e) => norm(e.name)));
    const conflicts = names.filter((n) => existing.has(norm(n)));
    if (conflicts.length) {
      const preview = conflicts.slice(0, 8).join("\n") + (conflicts.length > 8 ? "\n…" : "");
      if (!confirm(t("transferOverwriteConfirm", conflicts.length, preview))) return;
    }

    const r = await window.transfer.start({ direction, names, srcDir: src.state.dir, dstDir: dst.state.dir });
    if (!r?.ok) { setStatus(t("transferFailed", r?.error || "?"), true); return; }
    activeJobs.add(r.jobId);
    queueEl.hidden = false;
    if (activeJobs.size > 1) qInfo.textContent = t("transferQueued", activeJobs.size - 1);
    else { qLabel.textContent = t("transferScanning"); qInfo.textContent = ""; qBar.style.width = "0%"; }
  }

  window.transfer.onProgress((p) => {
    queueEl.hidden = false;
    if (p.phase === "scan") {
      qLabel.textContent = t("transferScanning");
      qInfo.textContent = "";
      qBar.style.width = "0%";
      return;
    }
    const pct = p.totalBytes ? Math.min(100, (p.bytes / p.totalBytes) * 100) : 100;
    qBar.style.width = pct.toFixed(1) + "%";
    qLabel.textContent = t(p.direction === "up" ? "transferProgressUp" : "transferProgressDown",
      p.file, p.fileIndex, p.fileCount);
    const parts = [Math.floor(pct) + " %", fmtSize(p.speed) + "/s"];
    if (p.speed > 0 && p.totalBytes > p.bytes) parts.push(t("transferEta", fmtTime((p.totalBytes - p.bytes) / p.speed)));
    if (activeJobs.size > 1) parts.push(t("transferQueued", activeJobs.size - 1));
    qInfo.textContent = parts.join("  ·  ");
  });

  window.transfer.onDone((d) => {
    activeJobs.delete(d.jobId);
    if (d.ok) {
      setStatus(t(d.direction === "up" ? "transferDoneUp" : "transferDoneDown", d.count, fmtSize(d.bytes)), false);
    } else {
      setStatus(d.cancelled ? t("transferCancelled") : t("transferFailed", d.error || "?"), !d.cancelled);
    }
    // Zielseite neu laden, damit die neuen Dateien zu sehen sind (auch bei Abbruch/Fehler)
    (d.direction === "up" ? remote : local).refresh();
    if (!activeJobs.size) queueEl.hidden = true;
  });

  function setStatus(text, isError) {
    status.textContent = text;
    status.classList.toggle("is-error", !!isError);
  }

  local.load(info?.localHome || DRIVES);
  if (info?.ok) {
    remote.load(info.remoteHome || "/");
    status.textContent = t("transferConnectedTo", info.title);
  } else {
    status.textContent = t("transferListError", info?.error || "?");
    status.classList.add("is-error");
  }

  window.transfer.onDisconnected(() => {
    setStatus(t("transferDisconnected"), true);
    document.body.classList.add("is-disconnected");
  });
})();