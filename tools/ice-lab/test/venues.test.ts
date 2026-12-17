import { strict as assert } from "node:assert";
import { test } from "node:test";
import { DEFAULT_VENUE, EVENT_VENUE, MODE_VENUE, VENUES, venueById, venueFor } from "../game/venues.ts";
import { CAREER_EVENTS } from "../game/career.ts";
import { RINK } from "../game/rink.ts";

const HEX = /^[0-9a-f]{6}$/;

test("fifteen venues, unique ids, every field in range", () => {
  assert.equal(VENUES.length, 15);
  assert.equal(new Set(VENUES.map(v => v.id)).size, VENUES.length);
  for (const v of VENUES) {
    assert.ok(v.name && v.description, `${v.id} is named and described`);
    assert.ok(v.crowd >= 0 && v.crowd <= 1, `${v.id} crowd ${v.crowd}`);
    const l = v.light;
    for (const c of [l.sky, l.ambient, l.fog, l.key, l.fixtureColor, ...l.wash]) assert.match(c, HEX, `${v.id} colour ${c}`);
    for (const k of ["ambientScale", "fogScale", "keyScale", "fixtureScale", "exposure", "stringLights"] as const) {
      assert.ok(Number.isFinite(l[k]) && l[k] >= 0, `${v.id}.${k}`);
    }
    assert.ok(l.fixtures >= 0 && l.fixtures <= 1, `${v.id} fixtures`);
    // A column stands at the fascia's centre: indoors the text must split there (the Grand Prix's own halves differ by 5).
    if (!v.outdoor) {
      const [left, right] = v.fascia.split("     /     ");
      assert.ok(right !== undefined && Math.abs(left.length - right.length) <= 5, `${v.id} fascia "${v.fascia}" is not split evenly at the centre`);
    }
  }
});

test("the Grand Prix venue is today's arena exactly: every scale 1, the stands' 86%", () => {
  const gp = venueById(DEFAULT_VENUE)!;
  assert.equal(gp.name, "Northlight Arena");
  assert.equal(gp.crowd, 0.86);
  const l = gp.light;
  for (const k of ["ambientScale", "fogScale", "keyScale", "fixtureScale", "exposure"] as const) assert.equal(l[k], 1, k);
  assert.equal(l.fixtures, 1);
  assert.deepEqual(l.wash, []);
});

test("the set the brief asked for: dawn practice, club, Grand Prix, championship with Kiss & Cry, outdoor night, gala", () => {
  const lit = Object.fromEntries(VENUES.filter(v => !v.circuit && !v.tarn && !v.fjord && !v.aurora && !v.caldera && !v.circus && !v.aiSpecial).map(v => [v.lighting, v]));
  assert.equal(lit.dawn.crowd, 0, "empty stands at dawn");
  assert.ok(lit.club.crowd > 0 && lit.club.crowd < 0.3, "a club crowd is parents, not a house");
  assert.ok(lit.broadcast.kissAndCry && lit.broadcast.crowd > lit.arena.crowd, "a bigger house, Kiss & Cry dressed");
  assert.ok(lit.night.outdoor && lit.night.light.fixtures === 0 && lit.night.light.stringLights > 0, "no roof, no roof lights, bulbs");
  assert.equal(lit.night.crowd, 0, "no stands outdoors, so nobody seated");
  assert.ok(lit.gala.light.wash.length >= 2 && lit.gala.light.ambientScale < 0.5, "a dark room and a coloured wash");
  // Lakeside rink at night, frozen river, Glacial Tarn, Glacier Fjord, Alaskan Aurora Night Lake, Water Treatment Works, Silicon Bus, Obsidian Caldera, Big Top Circus, and AI on Ice Special.
  assert.equal(VENUES.filter(v => v.outdoor).length, 10);
});

test("the frozen river: outdoors by day, clear ice over a bed, one boulder on the sheet and clear of the boards", () => {
  const river = venueById("frozen-river")!;
  assert.ok(river.outdoor && river.lighting === "day" && river.crowd === 0 && !river.judges);
  assert.ok(river.river && river.river.depth > 0.3 && river.river.depth < 3, "a wadeable river, seen through");
  assert.equal(river.stones?.length, 1);
  const s = river.stones![0];
  assert.ok(s.r > 0.5 && s.height > 0.5, "a boulder, not a pebble");
  // Room to skate all the way round it: at least 4 m of ice between the stone and every board.
  assert.ok(s.x - s.r > RINK.minX + 4 && s.x + s.r < RINK.maxX - 4 && s.y - s.r > RINK.minY + 4 && s.y + s.r < RINK.maxY - 4);
  for (const v of VENUES) if (!["frozen-river", "alpine-tarn", "glacier-fjord", "water-treatment", "silicon-bus", "obsidian-caldera", "big-top-circus", "ai-on-ice"].includes(v.id)) assert.equal(v.stones, undefined, `${v.id} has no stones`);
  assert.equal(venueFor("free").id, "outdoor-night", "free skating still opens on the lakeside rink; the river is chosen");
});

test("the glacier fjord and alaskan aurora night lake: Arctic fjord icebergs and boreal northern lights", () => {
  const fjord = venueById("glacier-fjord")!;
  assert.ok(fjord.outdoor && fjord.fjord && fjord.lighting === "day" && fjord.crowd === 0 && !fjord.judges);
  assert.equal(fjord.stones?.length, 3);
  for (const s of fjord.stones!) {
    assert.ok(s.r > 1 && s.height > 1.5, "sculpted blue iceberg");
    assert.ok(s.x - s.r > RINK.minX + 4 && s.x + s.r < RINK.maxX - 4 && s.y - s.r > RINK.minY + 4 && s.y + s.r < RINK.maxY - 4);
    assert.ok(Math.hypot(s.x, s.y) > s.r + 10);
  }
  const aurora = venueById("aurora-lake")!;
  assert.ok(aurora.outdoor && aurora.aurora && aurora.lighting === "night" && aurora.crowd === 0 && !aurora.judges);
  assert.equal(aurora.stones, undefined);
  assert.equal(venueFor("aurora").id, "aurora-lake");
});

test("the obsidian caldera: polar-twilight volcanic crater ice with three hexagonal basalt spires clear of boards, spawn, and each other", () => {
  const caldera = venueById("obsidian-caldera")!;
  assert.ok(caldera.outdoor && caldera.caldera && caldera.lighting === "dusk" && caldera.crowd === 0 && !caldera.judges);
  assert.equal(caldera.stones?.length, 3);
  for (const s of caldera.stones!) {
    assert.ok(s.r > 1 && s.height > 1.8, "each basalt spire is a standing volcanic pillar");
    assert.ok(s.x - s.r > RINK.minX + 4 && s.x + s.r < RINK.maxX - 4 && s.y - s.r > RINK.minY + 4 && s.y + s.r < RINK.maxY - 4, "clear of boards");
    assert.ok(Math.hypot(s.x, s.y) > s.r + 10, "clear of spawn (0, 0)");
  }
  for (const [i, a] of caldera.stones!.entries()) for (const b of caldera.stones!.slice(i + 1)) {
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r >= 10, "wide skating corridors between basalt spires");
  }
});

test("the big top circus and ai on ice special: themed show stages with three sculpted props clear of boards, spawn, and each other", () => {
  const circus = venueById("big-top-circus")!;
  assert.ok(circus.outdoor && circus.circus && circus.lighting === "gala" && circus.crowd === 0 && !circus.judges);
  assert.equal(circus.stones?.length, 3);
  const ai = venueById("ai-on-ice")!;
  assert.ok(ai.outdoor && ai.aiSpecial && ai.lighting === "night" && ai.crowd === 0 && !ai.judges);
  assert.equal(ai.stones?.length, 3);
  for (const v of [circus, ai]) {
    for (const s of v.stones!) {
      assert.ok(s.r > 1 && s.height > 2, `${v.id} prop stands tall`);
      assert.ok(s.x - s.r > RINK.minX + 4 && s.x + s.r < RINK.maxX - 4 && s.y - s.r > RINK.minY + 4 && s.y + s.r < RINK.maxY - 4, `${v.id} prop clear of boards`);
      assert.ok(Math.hypot(s.x, s.y) > s.r + 10, `${v.id} prop clear of spawn (0, 0)`);
    }
    for (const [i, a] of v.stones!.entries()) for (const b of v.stones!.slice(i + 1)) {
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r >= 10, `${v.id} wide corridor between props`);
    }
  }
});

test("the glacial tarn: golden-hour alpine black ice over deep water, three granite erratics clear of boards and spawn", () => {
  const tarn = venueById("alpine-tarn")!;
  assert.ok(tarn.outdoor && tarn.tarn && tarn.lighting === "day" && tarn.crowd === 0 && !tarn.judges);
  assert.ok(tarn.river && tarn.river.depth >= 2 && tarn.river.depth < 5, "deep alpine glacial water");
  assert.equal(tarn.stones?.length, 3);
  for (const s of tarn.stones!) {
    assert.ok(s.r > 1 && s.height > 1, "each erratic is a standing granite boulder");
    assert.ok(s.x - s.r > RINK.minX + 4 && s.x + s.r < RINK.maxX - 4 && s.y - s.r > RINK.minY + 4 && s.y + s.r < RINK.maxY - 4, "clear of boards");
    assert.ok(Math.hypot(s.x, s.y) > s.r + 10, "clear of spawn (0, 0)");
  }
  const [west, east, north] = tarn.stones!;
  assert.ok(Math.hypot(west.x - east.x, west.y - east.y) > west.r + east.r + 10, "wide waist between West and East stones");
  assert.ok(Math.hypot(north.x - west.x, north.y - west.y) > north.r + west.r + 10, "clear north run");
});

test("the silicon bus: emerald-and-gold PCB venue with four IC/capacitor obstacles clear of boards and spawn", () => {
  const bus = venueById("silicon-bus")!;
  assert.ok(bus.outdoor && bus.circuit && bus.crowd === 0 && !bus.judges);
  assert.equal(bus.stones?.length, 4);
  for (const c of bus.stones!) {
    assert.ok(c.r > 1 && c.height > 1, "each PCB component is a standing IC or capacitor");
    assert.ok(c.x - c.r > RINK.minX + 4 && c.x + c.r < RINK.maxX - 4 && c.y - c.r > RINK.minY + 4 && c.y + c.r < RINK.maxY - 4, "clear of boards");
    assert.ok(Math.hypot(c.x, c.y) > c.r + 10, "clear of spawn (0, 0)");
  }
  assert.equal(venueFor("circuit").id, "silicon-bus");
});

test("the water treatment works: a dusk basin, four concrete obstacles clear of the walls and of each other, none a river boulder", () => {
  const w = venueById("water-treatment")!;
  assert.ok(w.outdoor && w.lighting === "dusk" && w.works && w.crowd === 0 && !w.judges && !w.river);
  assert.equal(venueFor("free").id, "outdoor-night", "free skating still opens on the lakeside rink; the works are chosen");
  const stones = w.stones!;
  assert.deepEqual(stones.map(s => s.kind).sort(), ["aerator", "mixer", "pier", "pier"]);
  for (const s of stones) {
    assert.ok(s.r >= 0.8 && s.height >= 1.5, `${s.kind} is a structure, not a pebble`);
    assert.ok(s.x - s.r > RINK.minX + 4 && s.x + s.r < RINK.maxX - 4 && s.y - s.r > RINK.minY + 4 && s.y + s.r < RINK.maxY - 4, `${s.kind} is too near a wall`);
  }
  for (const [i, a] of stones.entries()) for (const b of stones.slice(i + 1)) {
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r >= 5, `${a.kind} and ${b.kind} leave less than 5 m between them`);
  }
  const [p1, p2] = stones.filter(s => s.kind === "pier");
  assert.equal(p1.y, p2.y, "the catwalk's piers face each other across the basin");
});

test("every career event, and every arcade round through it, has a venue that exists", () => {
  for (const [i, ev] of CAREER_EVENTS.entries()) {
    assert.ok(EVENT_VENUE[ev.id], `${ev.id} has no venue`);
    assert.equal(venueFor("career", i).id, EVENT_VENUE[ev.id]);
    assert.equal(venueFor("arcade", i).id, EVENT_VENUE[ev.id]);
    assert.equal(venueFor("career", ev.id).id, EVENT_VENUE[ev.id], "by id as well as by index");
  }
  for (const id of Object.values(EVENT_VENUE)) assert.ok(venueById(id), id);
  assert.equal(venueFor("career", 0).id, "dawn-practice", "the career starts on practice ice");
  assert.equal(venueFor("career", CAREER_EVENTS.findIndex(e => e.id === "nationals")).id, "championship");
  assert.equal(venueFor("career", CAREER_EVENTS.findIndex(e => e.exhibition)).id, "gala", "the season's gala is a gala");
});

test("a judges' panel sits where a panel scores: every scored event past the first ice, never the gala or free skating", () => {
  for (const ev of CAREER_EVENTS) {
    const v = venueFor("career", ev.id);
    if (ev.exhibition) assert.equal(v.judges, false, `${ev.id}: an exhibition is not judged`);
    // First ice is skated on practice ice, with nobody in the stands to watch it.
    else if (ev.id !== "first-ice") assert.equal(v.judges, true, `${ev.id} at ${v.id} has no panel`);
  }
  assert.equal(venueFor("career", "first-ice").judges, false);
  for (const mode of ["free", "lesson", "exhibition", "showcase"]) assert.equal(venueFor(mode).judges, false, mode);
  assert.ok(venueById("gala")!.description.includes("nobody is judging"));
});

test("every other mode has its own venue, and anything unknown gets the arena", () => {
  for (const [mode, id] of Object.entries(MODE_VENUE)) {
    assert.ok(venueById(id), `${mode} -> ${id}`);
    assert.equal(venueFor(mode).id, id);
  }
  assert.equal(venueFor("no-such-mode").id, DEFAULT_VENUE);
  assert.equal(venueFor("career", 999).id, DEFAULT_VENUE, "an event out of range falls back, it does not throw");
  assert.equal(venueFor("career", null).id, DEFAULT_VENUE);
});
