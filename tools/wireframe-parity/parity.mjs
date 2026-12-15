// Cross-language parity for the three edgework-wireframe/1 readers on main (2026-11-27):
//   TS      tools/ice-lab/game/motion/wireframe.ts        translateWireframeFrames
//   VP      tools/video-pose/reader.py                     translate_wireframe_frames
//   EW      tools/edgework-video/edgework_video/wireframe.py translate_wireframe
// Each case is a deterministic sequence built from the canonical shared fixture's baseFrame
// (tools/ice-lab/test/fixtures/wireframe-parity-v1.json). The same sequence and options go to all
// three; their poses are compared frame by frame: which segments each emits, how far the segment
// directions differ, pelvis and twist, and which frames each rejects. Measurement only: no reader
// is changed. Prints a table and writes the JSON beside the report.
//
//   node tools/wireframe-parity/parity.mjs [--json <out.json>]
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { translateWireframeFrames } from "../ice-lab/game/motion/wireframe.ts";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const PARITY = JSON.parse(readFileSync(new URL("../ice-lab/test/fixtures/wireframe-parity-v1.json", import.meta.url), "utf8"));
const FPS = 30;
const BASE = PARITY.baseFrame;
const clone = v => JSON.parse(JSON.stringify(v));
const swapName = k => k.endsWith("L") ? `${k.slice(0, -1)}R` : k.endsWith("R") ? `${k.slice(0, -1)}L` : k;

/** Rotate the given joints of a frame about a pivot: yaw about +Y, or pitch about +X. */
function rotate(frame, deg, axis = "y", pivot = BASE.joints.pelvis, only = null) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), f = clone(frame);
  for (const [k, v] of Object.entries(f.joints)) {
    if (only && !only.includes(k)) continue;
    const x = v[0] - pivot[0], y = v[1] - pivot[1], z = v[2] - pivot[2];
    f.joints[k] = axis === "y" ? [pivot[0] + c * x + s * z, pivot[1] + y, pivot[2] - s * x + c * z]
      : [pivot[0] + x, pivot[1] + c * y - s * z, pivot[2] + s * y + c * z];
  }
  return f;
}
const swapLabels = f => ({ ...f, joints: Object.fromEntries(Object.entries(f.joints).map(([k, v]) => [swapName(k), v])),
  confidence: Object.fromEntries(Object.entries(f.confidence).map(([k, v]) => [swapName(k), v])) });
const mirrorRaw = f => { const s = swapLabels(f); s.joints = Object.fromEntries(Object.entries(s.joints).map(([k, v]) => [k, [-v[0], v[1], v[2]]])); return s; };
const at = (frames) => frames.map((f, i) => ({ ...clone(f), t: +(i / FPS).toFixed(6) }));

function sequence(id, frames, mirrored = false) {
  // A superset of every reader's required meta: TS/VP read the core fields; EW also checks the
  // edgework-export/1 writer profile (tools/edgework-video/edgework_video/schemas.py).
  return { schema: "edgework-wireframe/1", id, name: id, category: "expression", loop: false, frames: at(frames),
    meta: { fps: FPS, coordSpace: "world-yup", extractor: "parity-harness", cameraCompensated: true,
      provenance: "synthetic", note: "tools/wireframe-parity/parity.mjs",
      ext: { profile: "edgework-export/1", scale: { status: "model", source: "fixture" }, scoreKind: "fixture",
        mirrored, worldGrounding: { method: "fixture", validated: false }, sidecar: `${id}.evidence.json` } } };
}

const UPPER = ["chest", "neck", "crown", "shoulderL", "shoulderR", "elbowL", "elbowR", "wristL", "wristR"];
const degenerate = f => { const g = clone(f); g.joints.hipR = [...g.joints.hipL]; g.joints.shoulderR = [...g.joints.shoulderL]; return g; };
const lowWrist = f => { const g = clone(f); g.confidence.wristL = 0.3; return g; };
/** The schema's optional per-frame ratio removed, so each reader derives pelvis height itself. */
const noRatio = f => { const g = clone(f); delete g.ext; return g; };
/** The whole skater raised: world y = 0 is not the ice (an ungrounded camera solve). */
const lifted = (f, dy) => { const g = noRatio(f); for (const k of Object.keys(g.joints)) g.joints[k] = [g.joints[k][0], g.joints[k][1] + dy, g.joints[k][2]]; return g; };
/** Knees bent: pelvis and upper body drop by `drop` m, knees pushed forward to keep the leg lengths. */
function crouch(f, drop) {
  const g = noRatio(f), thigh = 0.42, shin = 0.40, hipY = g.joints.pelvis[1] - drop, ankleY = g.joints.ankleL[1];
  // Knee placed so both segments keep their lengths: solve the forward offset of the knee.
  const h = hipY - ankleY, a = (h * h + thigh * thigh - shin * shin) / (2 * h), z = -Math.sqrt(Math.max(0, thigh * thigh - a * a));
  for (const k of [...UPPER, "pelvis", "hipL", "hipR"]) g.joints[k] = [g.joints[k][0], g.joints[k][1] - drop, g.joints[k][2]];
  for (const s of ["L", "R"]) g.joints[`knee${s}`] = [g.joints[`hip${s}`][0], hipY - a, z];
  return g;
}

/** Explicit sub-STAND pelvis ratio so legs must settle onto the ice when settleOnIce is enabled. */
const lowPelvis = (f, ratio) => ({ ...clone(f), ext: { pelvisHeightRatio: ratio } });
/** Left toe driven below the ice plane so footL crosses its 0.02 m clearance floor. */
function footThroughIce(f) {
  const g = noRatio(f), a = g.joints.ankleL;
  g.joints.toeL = [a[0], a[1] - 0.22, a[2] - 0.10];
  g.confidence.toeL = 0.95;
  return g;
}

export const CASES = [
  { id: "still-full", frames: [BASE, BASE, BASE], mask: "full" },
  { id: "still-arms-head", frames: [BASE, BASE, BASE], mask: "arms-head" },
  { id: "yaw-sweep", frames: Array.from({ length: 10 }, (_, i) => rotate(BASE, 10 * i)), mask: "full" },
  { id: "arm-swing", frames: Array.from({ length: 8 }, (_, i) => rotate(BASE, -10 * i, "x", BASE.joints.shoulderR, ["elbowR", "wristR"])), mask: "arms-head" },
  { id: "lr-flip", frames: [BASE, swapLabels(BASE), BASE], mask: "full" },
  { id: "mirrored", frames: [mirrorRaw(BASE), mirrorRaw(rotate(BASE, 10)), mirrorRaw(rotate(BASE, 20))], mask: "full", mirrored: true },
  { id: "degenerate-hold", frames: [BASE, BASE, degenerate(BASE), degenerate(BASE), degenerate(BASE), BASE], mask: "full" },
  { id: "low-confidence-wrist", frames: [lowWrist(BASE), lowWrist(BASE)], mask: "arms-head" },
  { id: "lean-forward-15", frames: [rotate(BASE, 15, "x", BASE.joints.pelvis, UPPER), rotate(BASE, 15, "x", BASE.joints.pelvis, UPPER)], mask: "full" },
  { id: "no-explicit-ratio", frames: [noRatio(BASE), noRatio(BASE)], mask: "full" },
  { id: "lifted-origin-0.5m", frames: [lifted(BASE, 0.5), lifted(BASE, 0.5)], mask: "full" },
  { id: "crouch-0.15m", frames: [noRatio(BASE), crouch(BASE, 0.15), crouch(BASE, 0.15)], mask: "full" },
  { id: "heading-jump-100", frames: [BASE, rotate(BASE, 100), rotate(BASE, 100)], mask: "full" },
  { id: "settle-crouch", frames: [noRatio(BASE), crouch(BASE, 0.25), crouch(BASE, 0.25)], mask: "full", settleOnIce: true },
  { id: "settle-lean-forward", frames: [rotate(crouch(BASE, 0.35), 110, "x", [0, 0.55, 0], UPPER), rotate(crouch(BASE, 0.35), 135, "x", [0, 0.55, 0], UPPER)], mask: "full", settleOnIce: true },
  { id: "settle-low-pelvis", frames: [lowPelvis(BASE, 0.45), lowPelvis(BASE, 0.45)], mask: "full", settleOnIce: true },
  { id: "settle-foot-through", frames: [footThroughIce(BASE), footThroughIce(BASE)], mask: "full", settleOnIce: true },
];

const maxAbs = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
/** One reader's output as frame index → {pose} | {rejected}. */
function byFrame(reader, out, n) {
  if (out.error) return { error: out.error };
  const frames = Array(n).fill(null);
  if (reader === "EW") {
    for (const k of out.keys ?? []) frames[Math.round(k.t * FPS)] = { pose: k.pose };
    for (let i = 0; i < n; i++) frames[i] ??= { rejected: "dropped" };
  } else {
    out.frames.forEach((f, i) => { frames[i] = f.rejected ? { rejected: f.rejected } : { pose: f.pose }; });
  }
  return { frames };
}
function compare(a, b, n) {
  if (a.error || b.error) return { error: a.error ?? b.error };
  let maxSeg = 0, segOnlyA = new Set(), segOnlyB = new Set(), rejectDiff = [], pelvis = 0, twist = 0;
  for (let i = 0; i < n; i++) {
    const fa = a.frames[i], fb = b.frames[i];
    if (!!fa.rejected !== !!fb.rejected) { rejectDiff.push(i); continue; }
    if (fa.rejected) continue;
    const sa = fa.pose.seg ?? {}, sb = fb.pose.seg ?? {};
    for (const k of Object.keys(sa)) if (!(k in sb)) segOnlyA.add(k);
    for (const k of Object.keys(sb)) if (!(k in sa)) segOnlyB.add(k);
    for (const k of Object.keys(sa)) if (k in sb) maxSeg = Math.max(maxSeg, maxAbs(sa[k], sb[k]));
    if (fa.pose.pelvis !== undefined && fb.pose.pelvis !== undefined) pelvis = Math.max(pelvis, Math.abs(fa.pose.pelvis - fb.pose.pelvis));
    if (fa.pose.twist !== undefined && fb.pose.twist !== undefined) twist = Math.max(twist, Math.abs(fa.pose.twist - fb.pose.twist));
  }
  return { maxSeg, onlyFirst: [...segOnlyA], onlySecond: [...segOnlyB], rejectDiff, pelvis, twist };
}

/** Runs every case through all three readers; null when python3 is not on PATH. */
export function runParity() {
const inputs = CASES.map(c => ({ id: c.id, seq: sequence(c.id, c.frames, c.mirrored ?? false),
  opts: { mask: c.mask, mirrored: c.mirrored ?? false, strictConfidence: false, ...(c.settleOnIce ? { settleOnIce: true } : {}) } }));
const ts = Object.fromEntries(inputs.map(c => {
  try { return [c.id, { frames: translateWireframeFrames(c.seq, c.opts) }]; } catch (e) { return [c.id, { error: String(e.message ?? e) }]; }
}));
const py = spawnSync("python3", ["-I", `${HERE}run_py.py`], { input: JSON.stringify(inputs), encoding: "utf8", maxBuffer: 64 << 20 });
if (py.error?.code === "ENOENT") return null;
if (py.status !== 0) throw new Error(`run_py.py failed: ${py.stderr}`);
const pyOut = JSON.parse(py.stdout);

const rows = inputs.map(c => {
  const n = c.seq.frames.length;
  const T = byFrame("TS", ts[c.id], n), V = byFrame("VP", pyOut[c.id]["video-pose"], n), E = byFrame("EW", pyOut[c.id]["edgework-video"], n);
  const rej = r => r.error ? `error` : r.frames.map(f => f.rejected ? "x" : ".").join("");
  return { id: c.id, mask: c.opts.mask, settleOnIce: c.opts.settleOnIce === true, frames: n, accepted: { TS: rej(T), VP: rej(V), EW: rej(E) },
    errors: { TS: T.error, VP: V.error, EW: E.error }, tsVsVp: compare(T, V, n), tsVsEw: compare(T, E, n), vpVsEw: compare(V, E, n) };
});
return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
const rows = runParity();
if (!rows) { console.error("python3 not found"); process.exit(2); }

const fmt = x => x === undefined ? "-" : x < 1e-12 ? "0" : x.toExponential(1);
const cell = r => r.error ? "error" : `${fmt(r.maxSeg)}${r.onlyFirst.length || r.onlySecond.length ? ` keys≠` : ""}${r.rejectDiff.length ? ` rej≠${r.rejectDiff.join(",")}` : ""}`;
const mm = x => x === undefined ? "-" : `${(x * 1000).toFixed(1)} mm`;
console.log("case".padEnd(22), "mask".padEnd(10), "accepted TS / VP / EW".padEnd(30), "seg TS-VP".padEnd(10), "seg TS-EW".padEnd(10), "pelvis TS-VP".padEnd(13), "pelvis TS-EW");
for (const r of rows) console.log(r.id.padEnd(22), r.mask.padEnd(10), `${r.accepted.TS} / ${r.accepted.VP} / ${r.accepted.EW}`.padEnd(30),
  cell(r.tsVsVp).padEnd(10), cell(r.tsVsEw).padEnd(10), mm(r.tsVsVp.pelvis).padEnd(13), mm(r.tsVsEw.pelvis));
const out = process.argv.indexOf("--json");
if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify(rows, null, 1) + "\n");
}
