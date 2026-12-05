// The three edgework-wireframe/1 readers on main must give the same poses: TS (game/motion/wireframe.ts),
// video-pose (tools/video-pose/reader.py) and edgework-video (tools/edgework-video/edgework_video/
// wireframe.py). tools/wireframe-parity/parity.mjs runs the same 13 synthetic sequences through all three.
// Found on 2026-11-27: the readers' pelvis heights differed by up to 556 mm and none matched the rig's own
// standing pelvis; the Python lanes are not otherwise run in CI, so this is where their drift shows.
import { strict as assert } from "node:assert";
import { test } from "node:test";
// @ts-expect-error — a plain .mjs harness, no types
import { runParity } from "../../wireframe-parity/parity.mjs";

const rows = runParity();
const SEG = 1e-6;    // edgework-video rounds unit directions to 6 decimals (5e-7 at most)
const PELVIS = 1e-5; // and pelvis to 5 decimals

for (const pair of ["tsVsVp", "tsVsEw", "vpVsEw"] as const) {
  test(`readers agree: ${pair}`, { skip: rows === null ? "python3 not on PATH" : false }, () => {
    for (const r of rows) {
      const c = r[pair];
      assert.equal(c.error, undefined, `${r.id}: ${c.error}`);
      assert.deepEqual(c.rejectDiff, [], `${r.id}: rejected frames differ`);
      assert.ok(c.pelvis <= PELVIS, `${r.id}: pelvis differs by ${c.pelvis} m`);
      assert.ok(c.twist <= 1e-3, `${r.id}: twist differs by ${c.twist} deg`);
      // edgework-video's export profile deliberately leaves poses unsettled; TS and VP must still match.
      if (r.settleOnIce && pair !== "tsVsVp") continue;
      assert.deepEqual([c.onlyFirst, c.onlySecond], [[], []], `${r.id}: segment sets differ`);
      assert.ok(c.maxSeg <= SEG, `${r.id}: segment directions differ by ${c.maxSeg}`);
    }
  });
}
