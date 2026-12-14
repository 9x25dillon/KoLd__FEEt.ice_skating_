// The Milestone C 1080p benchmark (docs/performance-visual-review.md), runnable from any checkout:
//   node games/ice-run-godot/tools/bench_1080p.mjs [tag] [seconds] [extra godot args...]
// Results (JSON, per-frame CSV, PNGs, log) go to $BENCH_OUT or <os tmp>/edgework-bench/<tag>.
// Every run uses a brand-new XDG_DATA_HOME, so the player's save and Godot's caches are never touched
// (and every run is a cold-cache run unless BENCH_XDG names a folder to reuse).
// Measure on an idle GPU: the runner prints nvidia-smi before and after; anything else on the GPU
// (a model loaded in ollama, another game) contaminates the frame times.
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const GAME = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = 'res://tools/bench_1080p.gd';

const tag = process.argv[2] || 'baseline';
const seconds = process.argv[3] || '300';
const extraArgs = process.argv.slice(4);
const OUT_DIR = process.env.BENCH_OUT || join(tmpdir(), 'edgework-bench', tag);
const ISOLATED_XDG = process.env.BENCH_XDG || mkdtempSync(join(tmpdir(), 'edgework-bench-xdg-'));

mkdirSync(OUT_DIR, {recursive: true});
mkdirSync(ISOLATED_XDG, {recursive: true});
console.log('OUT_DIR:', OUT_DIR, 'XDG_DATA_HOME:', ISOLATED_XDG);

const gpuBefore = spawnSync('nvidia-smi', ['--query-gpu=name,driver_version,temperature.gpu,utilization.gpu,memory.used,memory.total', '--format=csv,noheader'], {encoding: 'utf8'});
console.log('GPU_BEFORE:', (gpuBefore.stdout ?? '').trim());

const godotBin = process.env.GODOT_BIN || 'godot4';
const args = [
  '--path', GAME,
  '--fullscreen',
  '--resolution', '1920x1080',
  ...extraArgs,
  '--script', SCRIPT,
  '--',
  '--no-relaunch',
  `--bench-out=${OUT_DIR}`,
  `--bench-tag=${tag}`,
  `--bench-seconds=${seconds}`,
];

const t0 = Date.now();
const r = spawnSync(godotBin, args, {
  cwd: GAME,
  env: {...process.env, XDG_DATA_HOME: ISOLATED_XDG},
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  timeout: (Number(seconds) + 180) * 1000,
});
const ms = Date.now() - t0;

const gpuAfter = spawnSync('nvidia-smi', ['--query-gpu=name,driver_version,temperature.gpu,utilization.gpu,memory.used,memory.total', '--format=csv,noheader'], {encoding: 'utf8'});
console.log('GPU_AFTER:', (gpuAfter.stdout ?? '').trim());

const logPath = join(OUT_DIR, `bench-${tag}.log`);
writeFileSync(logPath, `CMD: ${godotBin} ${args.join(' ')}\nEXIT: ${r.status} SIGNAL: ${r.signal} ERROR: ${r.error ?? 'none'}\nTIME_MS: ${ms}\nGPU_BEFORE: ${(gpuBefore.stdout ?? '').trim()}\nGPU_AFTER: ${(gpuAfter.stdout ?? '').trim()}\n--- STDOUT ---\n${r.stdout ?? ''}\n--- STDERR ---\n${r.stderr ?? ''}\n`);
console.log(`LOG: ${logPath} (exit=${r.status}, ${ms} ms)`);

const jsonPath = join(OUT_DIR, `bench-${tag}.json`);
if (existsSync(jsonPath)) {
  const report = JSON.parse(readFileSync(jsonPath, 'utf8'));
  console.log('ENVIRONMENT:', JSON.stringify(report.environment));
  console.log('STARTUP:', JSON.stringify(report.startup));
  console.log('WARMUP:', JSON.stringify(report.warmup_summary));
  console.log('MENU_STEADY:', JSON.stringify(report.menu_steady_summary));
  console.log('MENU_TRANSITIONS:', JSON.stringify(report.menu_transition_summary));
  console.log('STEADY_WALL_DT:', JSON.stringify(report.steady_gameplay.wall_dt_ms));
  console.log('STEADY_GPU:', JSON.stringify(report.steady_gameplay.render_gpu_ms));
  console.log('STEADY_CPU:', JSON.stringify(report.steady_gameplay.render_cpu_ms));
  console.log('BY_CAMERA:', JSON.stringify(report.steady_gameplay.by_camera));
  console.log('BY_BLOCK:', JSON.stringify(report.steady_gameplay.by_block));
  console.log('BY_VENUE:', JSON.stringify(report.steady_gameplay.by_venue));
  console.log('STALLS_OVER_33_3_MS:', report.steady_gameplay.stalls_over_33_3_ms_total, 'TICK_DEBT_DROPPED:', report.steady_gameplay.tick_debt_dropped);
}
process.exitCode = r.status ?? 1;
