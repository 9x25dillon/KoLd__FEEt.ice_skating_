// Capture both builds with the same pose_lab.gd, clip, camera and resolution. Example from the repo root
//   godot4 --path games/ice-run-godot --fixed-fps 60 --script tools/pose_lab.gd -- --clip=/tmp/strokes.json --view=side --shots=/tmp/old-side --sequence
//   node games/ice-run-godot/tools/compare_poses.mjs /tmp/old-side /tmp/new-side /tmp/side
// Encode the same pictures twice. Changing playback rate here leaves the recorded physics and pose timing intact.
import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';

const [before, after, output] = process.argv.slice(2);
if (!before || !after || !output) throw new Error('Usage: node compare_poses.mjs <before-dir> <after-dir> <output-prefix>');

function frames(dir) {
  const names = readdirSync(dir).filter(name => name.endsWith('.png')).sort();
  if (!names.length || names.some((name, i) => name !== String(i * 2).padStart(5, '0') + '.png')) {
    throw new Error(`Expected a complete 60 Hz pose_lab --sequence (ticks 0, 2, 4, …) in ${dir}`);
  }
  return names.length;
}
if (frames(before) !== frames(after)) throw new Error('The captures have different lengths');

// FFmpeg reads the zero-padded ticks in order. Escape metacharacters in the directory name itself.
const input = (dir, fps) => ['-framerate', String(fps), '-pattern_type', 'glob', '-i',
  join(resolve(dir).replace(/[\\*?\[]/g, '\\$&'), '*.png')];
const label = text => `drawtext=text=${text}:fontsize=h/26:x=w/32:y=h/22:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=8`;
const pair = `[0:v]${label('Before')}[a];[1:v]${label('After')}[b];[a][b]hstack=inputs=2`;
for (const [speed, fps] of [['1x', 60], ['0.25x', 15]]) {
  const file = resolve(`${output}-${speed}.mp4`);
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', ...input(before, fps), ...input(after, fps),
    '-filter_complex', pair, '-an', '-c:v', 'libx264', '-threads', '4', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file],
  {stdio: 'inherit'});
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`Could not encode ${file}`);
  console.log(file);
}
