const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normTime,
  parseScenes,
  sortEntries,
  buildGroups,
  buildEntries,
  sanitizeState,
  encodeState,
  decodeState,
} = require("../core.js");

test("normTime accepts the formats from the brief", () => {
  const cases = {
    "9:30am": "09:30",
    "9:30 AM": "09:30",
    "14.05": "14:05",
    "930": "09:30",
    "12am": "00:00",
    "12pm": "12:00",
    "12:00am": "00:00",
    "12:00pm": "12:00",
    "7pm": "19:00",
    "7:05p": "19:05",
    "930pm": "21:30",
    "0:30": "00:30",
  };
  for (const [input, expected] of Object.entries(cases)) {
    assert.equal(normTime(input), expected, input);
  }
  assert.equal(normTime(930), "09:30");
});

test("normTime returns empty for empty or invalid input", () => {
  for (const input of ["", "   ", "24:00", "9:60", "13pm", "0am", "noon", "9.3.0", "abc", "12:30:00", null, undefined, {}]) {
    assert.equal(normTime(input), "", String(input));
  }
});

test("parseScenes handles pipes, tabs, commas and missing fields", () => {
  const input = [
    "12 | Kitchen argument | 9:30am",
    "13\tHallway push\t14.05",
    "14, Rooftop, 12pm",
    "15 | | 7am",
    "16 | No time scene",
    "17 | 930",
    "18 | Bad time | eventually",
    " | Missing number | 9am",
    "19",
    "",
  ].join("\n");

  assert.deepEqual(parseScenes(input), [
    { number: "12", description: "Kitchen argument", time: "09:30" },
    { number: "13", description: "Hallway push", time: "14:05" },
    { number: "14", description: "Rooftop", time: "12:00" },
    { number: "15", description: "", time: "07:00" },
    { number: "16", description: "No time scene", time: "" },
    { number: "17", description: "", time: "09:30" },
    { number: "18", description: "Bad time", time: "" },
    { number: "19", description: "", time: "" },
  ]);
});

test("parseScenes keeps commas that belong to a description", () => {
  assert.deepEqual(parseScenes("20, Kitchen, argument, 9:30am"), [
    { number: "20", description: "Kitchen, argument", time: "09:30" },
  ]);
  assert.deepEqual(parseScenes("Scene 21 | Scene prefix stripped"), [
    { number: "21", description: "Scene prefix stripped", time: "" },
  ]);
  assert.deepEqual(parseScenes("Scene 02 | Second scene"), [
    { number: "02", description: "Second scene", time: "" },
  ]);
  assert.deepEqual(parseScenes(""), []);
});

test("time sorting puts untimed entries last and keeps ties stable", () => {
  const entries = [
    { id: "untimed", time: "" },
    { id: "late", time: "14:05" },
    { id: "morning", time: "09:30" },
    { id: "noon", time: "12:00" },
    { id: "tie", time: "09:30" },
    { id: "midnight", time: "00:00" },
    { id: "invalid", time: "not a time" },
  ];
  assert.deepEqual(
    sortEntries(entries).map((entry) => entry.id),
    ["midnight", "morning", "tie", "noon", "late", "untimed", "invalid"]
  );
});

test("buildEntries merges general call, scenes and cast in time order", () => {
  const state = sanitizeState({
    shoot: { date: "2026-12-12", location: "Stage 4", callTime: "7am" },
    scenes: [
      { id: "scene-a", number: "12", description: "Kitchen", time: "9:30am" },
      { id: "scene-b", number: "13", description: "Night exterior", time: "" },
    ],
    cast: [{ id: "cast-a", name: "Mara Voss", character: "Lin", time: "8:15am" }],
  });

  const entries = buildEntries(state);
  assert.deepEqual(
    entries.map((entry) => entry.type + ":" + entry.title),
    ["call:General call", "cast:Mara Voss", "scene:Scene 12", "scene:Scene 13"]
  );
  assert.deepEqual(
    entries.map((entry) => entry.time),
    ["07:00", "08:15", "09:30", ""]
  );
});

test("buildGroups keeps scenes and cast separate, each sorted chronologically", () => {
  const state = sanitizeState({
    shoot: { date: "2026-12-12", location: "Stage 4", callTime: "7am" },
    scenes: [
      { id: "scene-a", number: "13", description: "Rooftop", time: "11:15am" },
      { id: "scene-b", number: "12", description: "Kitchen", time: "9:30am" },
      { id: "scene-c", number: "14", description: "Night exterior", time: "" },
    ],
    cast: [
      { id: "cast-a", name: "Nadia Bell", character: "Witness", time: "" },
      { id: "cast-b", name: "Mara Voss", character: "Lin", time: "8am" },
    ],
  });

  const groups = buildGroups(state);
  assert.deepEqual(groups.scenes.map((entry) => entry.title), ["Scene 12", "Scene 13", "Scene 14"]);
  assert.deepEqual(groups.cast.map((entry) => entry.title), ["Mara Voss", "Nadia Bell"]);
  assert.deepEqual(groups.scenes.map((entry) => entry.time), ["09:30", "11:15", ""]);
  assert.deepEqual(groups.cast.map((entry) => entry.time), ["08:00", ""]);
});

test("sanitizeState checks types, ignores unknown fields and keeps valid ids", () => {
  const clean = sanitizeState({
    shoot: {
      productionTitle: "  The   Last Take ",
      date: "2026-02-31",
      location: "  Unit   base ",
      callTime: "9:30am",
      extra: "drop"
    },
    scenes: [
      { id: "scene-keep", number: "12", description: "  Kitchen  ", time: "bad", extra: "drop" },
      { id: "scene-keep", number: "13", description: "Duplicate id", time: "10am" },
      { id: "bad id", number: "", description: "No number", time: "10am" },
      null,
    ],
    cast: [{ id: "cast-keep", name: "  Zoë  ", character: "Rin", time: "11.05", extra: "drop" }],
    unknown: true,
  });

  assert.equal(clean.shoot.date, "");
  assert.equal(clean.shoot.productionTitle, "The Last Take");
  assert.equal(clean.shoot.location, "Unit base");
  assert.equal(clean.shoot.callTime, "09:30");
  assert.equal(clean.scenes.length, 2);
  assert.equal(clean.scenes[0].id, "scene-keep");
  assert.notEqual(clean.scenes[1].id, "scene-keep");
  assert.equal(clean.scenes[0].time, "");
  assert.equal(clean.scenes[0].description, "Kitchen");
  assert.equal(clean.cast[0].time, "11:05");
  assert.equal(clean.unknown, undefined);
  assert.equal(clean.scenes[0].extra, undefined);
});

test("sanitizeState removes duplicate scene numbers case-insensitively", () => {
  const clean = sanitizeState({
    scenes: [
      { id: "scene-a", number: "12", description: "First version" },
      { id: "scene-b", number: " Scene #012 ", description: "Duplicate version" },
      { id: "scene-c", number: "12A", description: "Different scene" },
    ],
    cast: [],
  });

  assert.deepEqual(clean.scenes.map((scene) => scene.number), ["12", "12A"]);
});

test("share encoding round-trips UTF-8 state and rejects junk", () => {
  const state = sanitizeState({
    shoot: {
      productionTitle: "  Café de la Paix  ",
      date: "2026-10-05",
      location: "Café de la Paix, 東京",
      callTime: "9am"
    },
    scenes: [{ id: "scene-a", number: "12A", description: "Héllo — 🎬", time: "9:30am" }],
    cast: [{ id: "cast-a", name: "Zoë", character: "Rin", time: "10am" }],
  });

  const encoded = encodeState(state);
  assert.match(encoded, /^[a-z0-9_-]+$/i);
  assert.ok(!encoded.includes("="));
  assert.deepEqual(decodeState(encoded), state);
  assert.equal(decodeState("not base64!!"), null);
  assert.equal(decodeState(Buffer.from("not json").toString("base64url")), null);
  assert.equal(decodeState(encodeState({})), null);
});
