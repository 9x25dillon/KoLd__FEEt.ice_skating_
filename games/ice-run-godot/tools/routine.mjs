// A wireframe file (docs/wireframe-format.md, edgework-wireframe/1) -> a routine the client can play
// (fx/routines/*.json, played by fx/routine/routine_stage.gd).
//
//   node games/ice-run-godot/tools/routine.mjs WIREFRAME.json OUT.json --id ID --name NAME --credit CREDIT
//     --source URL --license URL
//
// One pose per frame of the recording: nothing is resampled, so frame 120 in the game is frame 120 in the video.
// The poses come from tools/ice-lab/game/motion/wireframe.ts, as every other wireframe's do.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseWireframeJson, translateWireframeFrames } from '../../../tools/ice-lab/game/motion/wireframe.ts';

export const ROUTINE_SCHEMA = 'edgework-routine/1';
export const SEGMENTS = ['trunk', 'head', 'upperArmL', 'forearmL', 'upperArmR', 'forearmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
/** One frame, in order. `holds` adds 1 for left hand on left skate, 2 left on right, 4 right on left, 8 right on right. */
export const LAYOUT = ['x', 'z', 'yaw', 'pelvis', ...SEGMENTS.flatMap(s => [`${s}.x`, `${s}.y`, `${s}.z`]),
  'pelvisRight.x', 'pelvisRight.y', 'pelvisRight.z', 'twist', 'holds'];
const HOLDS = { 'L>L': 1, 'L>R': 2, 'R>L': 4, 'R>R': 8 };

const round = (x, places) => Number(x.toFixed(places)) + 0;

/**
 * A wireframe sequence -> { schema, id, name, credit, source, license, fps, lens, air?, layout, frames }.
 * `air`, where the skater jumps: metres from the ice to the lower skate in every frame, 0 on the ice.
 * `lens.track`, where the camera's tilt was measured: [down, round] in degrees in every frame.
 */
export function toRoutine(seq, { id = seq.id, name = seq.name, credit = seq.meta.provenance, source, license } = {}) {
  const poses = translateWireframeFrames(seq, { minConfidence: 0 });
  let last = null, turned = 0, was = null;
  const frames = poses.map((got, i) => {
    const root = seq.frames[i].rootWorld ?? [0, 0, 0];
    const pose = got.rejected ? last : got.pose;
    if (!pose) throw new Error(`frame ${i} cannot be used (${got.rejected}) and there is none before it to hold`);
    last = pose;
    // Kept unwound: a spin's turns add up, so nothing between two frames can go the long way round.
    if (was !== null) turned += Math.atan2(Math.sin(got.heading - was), Math.cos(got.heading - was));
    else turned = got.heading;
    was = got.heading;
    const row = [round(root[0], 3), round(root[2], 3), round(-turned, 4), round(pose.pelvis ?? 0.95, 3)];
    for (const s of SEGMENTS) row.push(...(pose.seg[s] ?? (s === 'trunk' || s === 'head' ? [0, 1, 0] : [0, -1, 0])).map(v => round(v, 3)));
    row.push(...(pose.pelvisRight ?? [1, 0, 0]).map(v => round(v, 3)), round(pose.twist ?? 0, 1));
    row.push((seq.frames[i].ext?.holds ?? []).reduce((sum, h) => sum | (HOLDS[h] ?? 0), 0));
    return row;
  });
  const air = seq.frames.map(f => round(f.ext?.air ?? 0, 3));
  const track = seq.frames.map(f => f.ext?.cameraDeg);
  return { schema: ROUTINE_SCHEMA, id, name, credit, ...(source && { source }), ...(license && { license }), fps: seq.meta.fps,
    lens: { down: seq.meta.ext?.cameraDownDeg ?? 9, ...(track.every(Boolean) && { track }) }, ...(air.some(h => h > 0) && { air }), layout: LAYOUT, frames };
}

export function write(routine) {
  // A line to a frame, so a change to one shows as one.
  const { frames, ...head } = routine;
  return `${JSON.stringify(head).slice(0, -1)},"frames":[\n${frames.map(f => JSON.stringify(f)).join(',\n')}\n]}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to, ...rest] = process.argv.slice(2);
  if (!from || !to) {
    console.error('node routine.mjs WIREFRAME.json OUT.json [--id ID] [--name NAME] [--credit CREDIT] [--source URL] [--license URL]');
    process.exit(2);
  }
  const option = flag => { const at = rest.indexOf(flag); return at >= 0 ? rest[at + 1] : undefined; };
  const said = Object.fromEntries(['id', 'name', 'credit', 'source', 'license'].map(k => [k, option(`--${k}`)]));
  const routine = toRoutine(parseWireframeJson(readFileSync(from, 'utf8')), said);
  const text = write(routine);
  writeFileSync(to, text);
  console.log(`${routine.id}: ${routine.frames.length} frames at ${routine.fps}, ${text.length} bytes`);
}
