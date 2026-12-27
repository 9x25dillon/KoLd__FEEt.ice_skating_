// game/pack-catalogue.ts — what the fx pack knows, as plain JSON: for the trick book, the character screen,
// and any engine that wants the same tables without running TypeScript (docs/next-gen-port.md).
//
//   shelf("tricks", { ledger })     every element, this player's record, and the clips that show them
//   shelf("cast", { character })    everyone's way of moving, their gestures and flourishes
//   shelf("lines")                  the historical lines and the jump shapes, for a pose viewer
//   routeFor(id)                    what game/route.ts lays for a trick
//
// Each shelf is one message on the bridge, so each stays well under the link's 1 MB: directions are sent to
// three decimals, a tenth of a degree or so.

import { flourishScript, OCCASION_LABEL } from "./embellish.ts";
import { CHARACTERS, CHARACTER_CLIPS } from "./characters.ts";
import type { TrickEntry, TrickRecord } from "./pack-types.ts";
import type { RouteWant } from "./route.ts";
import { TRICKBOOK, TRICK_BY_ID, TrickLedger } from "./trickbook.ts";
import { CLIP_BY_ID } from "./motion/library.ts";
import { HERITAGE } from "./motion/heritage.ts";
import { JUMP_CLIPS } from "./motion/jumps.ts";
import type { Clip, Vec3 } from "./motion/types.ts";

export type Shelf = "tricks" | "cast" | "lines";
export interface ShelfOptions { ledger?: unknown; character?: string | null }

const r3 = (v: number): number => Math.round(v * 1000) / 1000;
const v3 = (v: Vec3): number[] => [r3(v[0]), r3(v[1]), r3(v[2])];

/** A clip as a client reads it: the same fields as game/motion/types.ts, fewer digits. */
export function plainClip(c: Clip): object {
  return {
    id: c.id, name: c.name, category: c.category, duration: r3(c.duration), loop: c.loop, tags: c.tags, note: c.note,
    keys: c.keys.map(k => ({
      t: r3(k.t),
      ...(k.ease ? { ease: k.ease } : {}),
      pose: {
        ...(k.pose.pelvis !== undefined ? { pelvis: r3(k.pose.pelvis) } : {}),
        ...(k.pose.pelvisRight ? { pelvisRight: v3(k.pose.pelvisRight) } : {}),
        ...(k.pose.pelvisUp ? { pelvisUp: v3(k.pose.pelvisUp) } : {}),
        ...(k.pose.twist ? { twist: r3(k.pose.twist) } : {}),
        seg: Object.fromEntries(Object.entries(k.pose.seg ?? {}).map(([part, way]) => [part, v3(way)])),
      },
    })),
  };
}
const FIND: ReadonlyMap<string, Clip> = new Map([...CLIP_BY_ID, ...CHARACTER_CLIPS.map(c => [c.id, c] as const)]);
const clipsNamed = (ids: Iterable<string>): Record<string, object> => {
  const out: Record<string, object> = {};
  for (const id of ids) { const c = FIND.get(id); if (c && !out[id]) out[id] = plainClip(c); }
  return out;
};

function tricks(o: ShelfOptions): object {
  const book = TrickLedger.restore(o.ledger), records: Record<string, TrickRecord> = {};
  for (const t of TRICKBOOK) { const r = book.record(t.id); if (r) records[t.id] = r; }
  return { tricks: TRICKBOOK, records, clips: clipsNamed(TRICKBOOK.map((t: TrickEntry) => t.clip).filter(Boolean)) };
}

function cast(o: ShelfOptions): object {
  return {
    current: o.character ?? null,
    characters: CHARACTERS.map(c => ({ ...c, lines: c.lines.map(h => ({ id: h.id, name: h.name, era: h.era, on: h.on, arrive: h.arrive, hold: h.hold, clip: plainClip(h.clip) })) })),
    script: Object.fromEntries(CHARACTERS.map(c => [c.id, flourishScript(c).map(f => ({ on: f.on, label: OCCASION_LABEL[f.on], flourish: f.flourish }))])),
    clips: clipsNamed(["jump.air.tuck", "jump.air.tano", "jump.air.rippon", "jump.air.delayed", "jump.air.open", "SP_Upright_Basic", "SP_Camel_Basic", "move.spiral.forward"]),
  };
}

function lines(): object {
  return {
    lines: HERITAGE.map(h => ({ id: h.id, name: h.name, era: h.era, on: h.on, style: h.style, arrive: h.arrive, hold: h.hold, lead: v3(h.lead), clip: plainClip(h.clip) })),
    jumps: JUMP_CLIPS.map(plainClip),
  };
}

export function shelf(name: string, o: ShelfOptions = {}): object {
  switch (name) {
    case "tricks": return tricks(o);
    case "cast": return cast(o);
    case "lines": return lines();
    default: throw Error("Unknown shelf");
  }
}

export function characterExists(id: unknown): boolean { return typeof id === "string" && CHARACTERS.some(c => c.id === id); }

export function routeFor(id: unknown): RouteWant | null {
  return typeof id === "string" ? TRICK_BY_ID.get(id)?.route ?? null : null;
}
