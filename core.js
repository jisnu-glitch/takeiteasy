(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CallSheetCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const txt = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const cleanSceneNumber = (value) => txt(value, 24).replace(/^scene\s*#?\s*/i, "");
  const formatSceneNumber = (value) => {
    const normalized = cleanSceneNumber(value);
    return /^\d+$/.test(normalized) ? String(Number(normalized)).padStart(2, "0") : normalized;
  };
  const sceneNumberKey = (value) => {
    const normalized = cleanSceneNumber(value).toLowerCase();
    return /^\d+$/.test(normalized) ? String(Number(normalized)) : normalized;
  };
  const pad = (n) => String(n).padStart(2, "0");
  const dateOk = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(v + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  };

  // Returns 24-hour HH:MM, or "" when the value cannot be understood.
  function normTime(value) {
    if (typeof value !== "string" && typeof value !== "number") return "";
    let raw = String(value).trim().toLowerCase().replace(/\s+/g, "");
    if (!raw) return "";
    let mer = "", match;
    if ((match = raw.match(/(am|pm|a|p)$/))) {
      mer = match[1][0];
      raw = raw.slice(0, -match[1].length);
    }
    let h, m;
    if (/^\d{3,4}$/.test(raw)) [h, m] = [Number(raw.slice(0, -2)), Number(raw.slice(-2))];
    else if ((match = raw.match(/^(\d{1,2})(?::|\.)(\d{1,2})$/))) [h, m] = [Number(match[1]), Number(match[2])];
    else if (/^\d{1,2}$/.test(raw)) [h, m] = [Number(raw), 0];
    else return "";
    if (m < 0 || m > 59) return "";
    if (mer) {
      if (h < 1 || h > 12) return "";
      h = (h % 12) + (mer === "p" ? 12 : 0);
    } else if (h > 23) return "";
    return pad(h) + ":" + pad(m);
  }

  function formatTime(value) {
    const time = normTime(value);
    if (!time) return "TBC";
    const [h, m] = time.split(":").map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "PM" : "AM"}`;
  }

  function formatDate(value) {
    if (typeof value !== "string" || !dateOk(value)) return "Date TBC";
    const opts = { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" };
    return new Intl.DateTimeFormat(undefined, opts).format(new Date(value + "T12:00:00Z"));
  }

  function parseScenes(input) {
    if (typeof input !== "string") return [];
    return input.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const sep = line.includes("\t") ? "\t" : line.includes("|") ? "|" : line.includes(",") ? "," : "";
      const parts = sep ? line.split(sep).map((part) => part.trim()) : [line];
      const number = txt(parts[0], 24).replace(/^scene\s*#?\s*/i, "");
      if (!number) return null;
      let description = "", time = "";
      if (sep === ",") {
        const tail = parts.length > 1 ? normTime(parts[parts.length - 1]) : "";
        if (tail) [time, description] = [tail, parts.slice(1, -1).join(", ")];
        else description = parts.slice(1).join(", ");
      } else if (parts.length === 2 && normTime(parts[1])) time = normTime(parts[1]);
      else [description, time] = [parts[1] || "", normTime(parts[2] || "")];
      return { number: formatSceneNumber(number), description: txt(description, 160), time };
    }).filter(Boolean);
  }

  function sortEntries(entries) {
    return entries.map((entry, index) => ({ entry, index })).sort((a, b) => {
      const x = normTime(a.entry.time), y = normTime(b.entry.time);
      if (!x && !y) return a.index - b.index;
      if (!x) return 1;
      if (!y) return -1;
      return x < y ? -1 : x > y ? 1 : a.index - b.index;
    }).map((item) => item.entry);
  }

  function emptyState() {
    return { version: 1, shoot: { productionTitle: "", date: "", location: "", callTime: "" }, scenes: [], cast: [] };
  }

  let idSeq = 0;
  function newId(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + (++idSeq).toString(36);
  }

  function buildGroups(state) {
    const s = state || emptyState();
    return {
      scenes: sortEntries(s.scenes.map((x) => ({ id: "scene-" + x.id, type: "scene", title: "Scene " + formatSceneNumber(x.number), detail: x.description, time: x.time }))),
      cast: sortEntries(s.cast.map((x) => ({ id: "cast-" + x.id, type: "cast", title: x.name, detail: x.character ? "as " + x.character : "", time: x.time }))),
    };
  }

  function buildEntries(state) {
    const s = state || emptyState();
    const groups = buildGroups(s);
    const entries = [{ id: "general-call", type: "call", tag: "Call", title: "General call", detail: "All crew and cast", time: s.shoot.callTime }];
    return sortEntries(entries.concat(groups.scenes, groups.cast));
  }

  // Builds a fresh object so unknown or malformed hash fields never reach the UI.
  function sanitizeState(raw) {
    const clean = emptyState();
    if (!obj(raw)) return clean;
    const shoot = obj(raw.shoot) ? raw.shoot : {};
    clean.shoot.productionTitle = txt(shoot.productionTitle, 120);
    if (typeof shoot.date === "string" && dateOk(shoot.date)) clean.shoot.date = shoot.date;
    clean.shoot.location = txt(shoot.location, 120);
    clean.shoot.callTime = normTime(shoot.callTime);
    const used = new Set();
    const sceneNumbers = new Set();
    const readId = (value, prefix) => {
      const base = typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/i.test(value) ? value : newId(prefix);
      const id = used.has(base) ? newId(prefix) : base;
      used.add(id);
      return id;
    };
    if (Array.isArray(raw.scenes)) raw.scenes.slice(0, 150).forEach((x) => {
      if (!obj(x)) return;
      const number = formatSceneNumber(x.number), numberKey = sceneNumberKey(number);
      if (!number || sceneNumbers.has(numberKey)) return;
      sceneNumbers.add(numberKey);
      clean.scenes.push({ id: readId(x.id, "scene"), number, description: txt(x.description, 160), time: normTime(x.time) });
    });
    if (Array.isArray(raw.cast)) raw.cast.slice(0, 150).forEach((x) => {
      if (!obj(x) || !txt(x.name, 80)) return;
      clean.cast.push({ id: readId(x.id, "cast"), name: txt(x.name, 80), character: txt(x.character, 80), time: normTime(x.time) });
    });
    return clean;
  }

  function encodeState(state) {
    const json = JSON.stringify(state);
    if (typeof btoa !== "function") return Buffer.from(json, "utf8").toString("base64url");
    let binary = "";
    for (const byte of new TextEncoder().encode(json)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodeState(encoded) {
    try {
      if (typeof encoded !== "string" || !/^[a-z0-9_-]+$/i.test(encoded)) return null;
      const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (encoded.length % 4)) % 4);
      const raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
      if (!obj(raw) || !obj(raw.shoot) || !Array.isArray(raw.scenes) || !Array.isArray(raw.cast)) return null;
      return sanitizeState(raw);
    } catch { return null; }
  }

  return { normTime, formatTime, formatDate, formatSceneNumber, parseScenes, sortEntries, buildGroups, buildEntries, sanitizeState, emptyState, newId, encodeState, decodeState, sceneNumberKey };
});
