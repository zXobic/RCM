// transfer.js – Transfer-Fenster (SFTP), Aufbau wie WinSCP
// Schritt 1: beide Seiten anzeigen und navigieren.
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
  function createPane(root, { title, listFn, join, showPerms, startDir }) {
    root.innerHTML = `
      <div class="tr-pane-head">${esc(title)}</div>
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
      render();
    });
    tbody.addEventListener("dblclick", (ev) => {
      const row = ev.target.closest("tr");
      if (!row) return;
      if (row.dataset.up) goUp(); else open(Number(row.dataset.i));
    });

    // Tastatur: Rücktaste = höher, Enter = markierten Ordner öffnen
    wrap.addEventListener("keydown", (ev) => {
      if (ev.key === "Backspace") { ev.preventDefault(); goUp(); }
      else if (ev.key === "Enter" && state.selected.size === 1) open([...state.selected][0]);
    });

    root.querySelector('[data-act="up"]').addEventListener("click", goUp);
    root.querySelector('[data-act="refresh"]').addEventListener("click", () => load(state.dir ?? startDir));
    pathIn.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") load(pathIn.value.trim() || startDir);
      if (ev.key === "Escape") pathIn.value = state.dir === DRIVES ? t("transferDrives") : (state.dir ?? "");
    });

    return { load, root };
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
  });
  const remote = createPane(document.getElementById("pane-remote"), {
    title: t("transferRemote"),
    listFn: (dir) => window.transfer.remoteList(dir),
    join: joinRemote,
    showPerms: true,
    startDir: info?.remoteHome || "/",
  });

  local.load(info?.localHome || DRIVES);
  if (info?.ok) {
    remote.load(info.remoteHome || "/");
    status.textContent = t("transferConnectedTo", info.title);
  } else {
    status.textContent = t("transferListError", info?.error || "?");
    status.classList.add("is-error");
  }

  window.transfer.onDisconnected(() => {
    status.textContent = t("transferDisconnected");
    status.classList.add("is-error");
    document.body.classList.add("is-disconnected");
  });
})();