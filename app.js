(function () {
  "use strict";
  const { normTime, parseScenes, buildGroups, formatTime, formatDate, sanitizeState, newId, encodeState, decodeState } = window.CallSheetCore;
  const KEY = "callsheet.v1";
  const els = Object.fromEntries(
    ("editor editBtn shareBtn printBtn viewBadge sheetTitle sheetDate sheetLocation sheetCall entryCount emptySheet " +
      "sheetColumns sheetSceneList sheetCastList sheetSceneCount sheetCastCount sheetSceneEmpty sheetCastEmpty " +
      "shootTitle shootDate shootLocation shootCall sceneForm sceneNumber sceneDescription sceneTime sceneList sceneCount " +
      "castForm castName castCharacter castTime castList castCount pasteScenes importBtn toast")
      .split(" ")
      .map((id) => [id, document.getElementById(id)])
  );
  let state, viewer = false, editing = false, toastTimer;

  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
  const clip = (v, max) => String(v ?? "").trim().slice(0, max);
  const hasContent = (s) => Boolean(s.shoot.productionTitle || s.shoot.date || s.shoot.location || s.shoot.callTime || s.scenes.length || s.cast.length);
  const sceneNumberKey = (number) => String(number ?? "")
    .replace(/^scene\s*#?\s*/i, "")
    .trim()
    .toLowerCase();
  const hasSceneNumber = (number) => state.scenes.some((scene) => sceneNumberKey(scene.number) === sceneNumberKey(number));

  function save() {
    if (viewer) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Storage may be unavailable. */ }
  }

  function load() {
    try { return sanitizeState(JSON.parse(localStorage.getItem(KEY))); }
    catch { return sanitizeState(null); }
  }

  function shareUrl() {
    return location.href.split("#")[0] + "#s=" + encodeState(state);
  }

  function show(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3600);
  }

  function revealApp() {
    const splash = document.getElementById("splashScreen");
    const shell = document.getElementById("appShell");
    window.setTimeout(() => {
      shell.hidden = false;
      splash.classList.add("is-exiting");
      window.setTimeout(() => { splash.hidden = true; }, 420);
    }, 1000);
  }

  function setEditing(next) {
    if (viewer) return;
    editing = next;
    els.editor.hidden = !next;
    els.editBtn.textContent = next ? "Done" : "Edit";
    els.editBtn.setAttribute("aria-expanded", String(next));
    document.body.classList.toggle("editing", next);
  }

  function syncForm() {
    els.shootTitle.value = state.shoot.productionTitle;
    els.shootDate.value = state.shoot.date;
    els.shootLocation.value = state.shoot.location;
    els.shootCall.value = state.shoot.callTime;
  }

  function editRow(title, details, action, id, label) {
    return `<li class="edit-row"><div class="edit-row-main"><span class="edit-title">${esc(title)}</span>` +
      `<span class="edit-sub">${details.map(esc).join(" · ")}</span></div><button class="icon-btn" type="button" ` +
      `data-action="${action}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">×</button></li>`;
  }

  function renderLists() {
    els.sceneList.innerHTML = state.scenes.length
      ? state.scenes.map((s) => editRow(`Scene ${s.number}`, [s.description || "No description", s.time ? formatTime(s.time) : "Time TBC"], "delete-scene", s.id, `Delete scene ${s.number}`)).join("")
      : '<li class="edit-empty">No scenes yet.</li>';
    els.castList.innerHTML = state.cast.length
      ? state.cast.map((p) => editRow(p.name, [p.character ? "as " + p.character : "Character TBC", p.time ? formatTime(p.time) : "Time TBC"], "delete-cast", p.id, `Delete ${p.name}`)).join("")
      : '<li class="edit-empty">No cast yet.</li>';
    els.sceneCount.textContent = state.scenes.length;
    els.castCount.textContent = state.cast.length;
  }

  function groupRow(entry) {
    const time = entry.time
      ? `<time class="group-time" datetime="${esc(entry.time)}">${esc(formatTime(entry.time))}</time>`
      : '<span class="group-time is-tbc">TBC</span>';
    return `<li class="group-entry group-entry-${entry.type}">${time}<div class="group-entry-body">` +
      `<h4 class="group-entry-title">${esc(entry.title)}</h4>` +
      `${entry.detail ? `<p class="group-entry-detail">${esc(entry.detail)}</p>` : ""}</div></li>`;
  }

  function fillGroup(list, empty, count, entries) {
    list.innerHTML = entries.map(groupRow).join("");
    list.hidden = !entries.length;
    empty.hidden = Boolean(entries.length);
    count.textContent = entries.length;
  }

  function renderSheet() {
    const filled = hasContent(state), groups = buildGroups(state);
    els.sheetTitle.textContent = state.shoot.productionTitle || "Shoot day";
    els.sheetDate.textContent = formatDate(state.shoot.date);
    els.sheetLocation.textContent = state.shoot.location || "Location TBC";
    els.sheetCall.textContent = state.shoot.callTime ? formatTime(state.shoot.callTime) : "TBC";
    els.sheetColumns.hidden = !filled;
    els.emptySheet.hidden = filled;
    fillGroup(els.sheetSceneList, els.sheetSceneEmpty, els.sheetSceneCount, groups.scenes);
    fillGroup(els.sheetCastList, els.sheetCastEmpty, els.sheetCastCount, groups.cast);
    const parts = [];
    if (groups.scenes.length) parts.push(`${groups.scenes.length} scene${groups.scenes.length === 1 ? "" : "s"}`);
    if (groups.cast.length) parts.push(`${groups.cast.length} cast`);
    els.entryCount.textContent = filled ? parts.join(" · ") || "Details only" : "Nothing scheduled";
  }

  function refresh() {
    save();
    renderLists();
    renderSheet();
  }

  function validTime(raw) {
    if (!raw.trim()) return "";
    const time = normTime(raw);
    if (time) return time;
    show("Use a time like 9:30am, 14:05 or 930.");
    return null;
  }

  function addScene(event) {
    event.preventDefault();
    const number = clip(els.sceneNumber.value, 24), time = validTime(els.sceneTime.value);
    if (!number) return show("Add a scene number."), els.sceneNumber.focus();
    if (hasSceneNumber(number)) {
      show(`Scene ${number} is already on the sheet.`);
      els.sceneNumber.focus();
      return;
    }
    if (time === null) return els.sceneTime.focus();
    state.scenes.push({ id: newId("scene"), number, description: clip(els.sceneDescription.value, 160), time });
    els.sceneForm.reset();
    refresh();
    els.sceneNumber.focus();
  }

  function addCast(event) {
    event.preventDefault();
    const name = clip(els.castName.value, 80), time = validTime(els.castTime.value);
    if (!name) return show("Add a cast member’s name."), els.castName.focus();
    if (time === null) return els.castTime.focus();
    state.cast.push({ id: newId("cast"), name, character: clip(els.castCharacter.value, 80), time });
    els.castForm.reset();
    refresh();
    els.castName.focus();
  }

  function updateCallTime() {
    const raw = els.shootCall.value, time = normTime(raw);
    if (raw.trim() && !time) {
      els.shootCall.setAttribute("aria-invalid", "true");
      show("Use a time like 9:30am, 14:05 or 930.");
      return;
    }
    els.shootCall.removeAttribute("aria-invalid");
    state.shoot.callTime = time;
    els.shootCall.value = time;
    save();
    renderSheet();
  }

  function deleteItem(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "delete-scene") state.scenes = state.scenes.filter((s) => s.id !== button.dataset.id);
    else state.cast = state.cast.filter((p) => p.id !== button.dataset.id);
    refresh();
  }

  function importSceneList() {
    const rows = parseScenes(els.pasteScenes.value);
    if (!rows.length) return show("No scenes found. Try 12 | Kitchen | 9:30am.");
    const seen = new Set(state.scenes.map((scene) => sceneNumberKey(scene.number)));
    const uniqueRows = rows.filter((row) => {
      const key = sceneNumberKey(row.number);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!uniqueRows.length) return show("Those scene numbers are already on the sheet.");
    uniqueRows.forEach((row) => state.scenes.push({ ...row, id: newId("scene") }));
    els.pasteScenes.value = "";
    refresh();
    const skipped = rows.length - uniqueRows.length;
    show(`${uniqueRows.length} scene${uniqueRows.length === 1 ? "" : "s"} imported${skipped ? `; ${skipped} duplicate${skipped === 1 ? "" : "s"} skipped.` : "."}`);
  }

  async function share() {
    const url = shareUrl();
    const title = state.shoot.productionTitle
      ? state.shoot.productionTitle + " — Call sheet"
      : "takeiteasy — Call sheet";
    if (navigator.share) {
      try {
        await navigator.share({ title, text: "A takeiteasy call sheet", url });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      show("Share link copied to clipboard.");
    } catch {
      window.prompt("Copy this share link:", url);
    }
  }

  function bind() {
    window.addEventListener("hashchange", () => { if (location.hash.startsWith("#s=")) location.reload(); });
    els.editBtn.onclick = () => setEditing(!editing);
    els.shareBtn.onclick = share;
    els.printBtn.onclick = () => window.print();
    els.shootTitle.oninput = () => { state.shoot.productionTitle = clip(els.shootTitle.value, 120); save(); renderSheet(); };
    const updateShootDate = () => { state.shoot.date = els.shootDate.value; save(); renderSheet(); };
    els.shootDate.oninput = updateShootDate;
    els.shootDate.onchange = updateShootDate;
    els.shootLocation.oninput = () => { state.shoot.location = clip(els.shootLocation.value, 120); save(); renderSheet(); };
    els.shootCall.oninput = () => {
      const time = normTime(els.shootCall.value);
      if (time || !els.shootCall.value.trim()) {
        els.shootCall.removeAttribute("aria-invalid");
        state.shoot.callTime = time;
        save();
        renderSheet();
      }
    };
    els.shootCall.onchange = updateCallTime;
    els.sceneForm.onsubmit = addScene;
    els.castForm.onsubmit = addCast;
    els.importBtn.onclick = importSceneList;
    els.editor.onclick = deleteItem;
  }

  function init() {
    const hasHash = location.hash.startsWith("#s="), shared = hasHash ? decodeState(location.hash.slice(3)) : null;
    if (shared) {
      state = shared;
      viewer = true;
      document.body.classList.remove("editing");
      document.body.classList.add("viewer");
      els.viewBadge.hidden = false;
      els.editor.hidden = true;
      els.editBtn.hidden = true;
      els.shareBtn.hidden = true;
    } else {
      state = load();
      setEditing(!hasContent(state));
    }
    syncForm();
    renderLists();
    renderSheet();
    bind();
    if (hasHash && !shared) {
      show("That share link is invalid. Showing your saved sheet.");
      try { history.replaceState(null, "", location.pathname + location.search); } catch { /* file:// */ }
    }
    revealApp();
  }

  init();
})();
