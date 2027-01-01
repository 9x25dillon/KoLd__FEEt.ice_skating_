// No test may start the game on the player's own save folder (tests/own-saves.mjs says why).
import {SAVES} from './own-saves.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';

test('every test that starts Godot has a save folder of its own',()=>{
 const here=new URL('.',import.meta.url);
 // These two make their own: a folder for each harness, and one the pad pilot is told of.
 const own={'review-controller.test.mjs':/XDG_DATA_HOME: dataHome/,'pad-acceptance.test.mjs':/'--save-dir', save/};
 let starts=0;
 for(const name of readdirSync(here).filter(f=>f.endsWith('.test.mjs')&&f!=='own-saves.test.mjs')){
  const text=readFileSync(new URL(name,here),'utf8');
  if(!/GODOT_BIN|godot4/.test(text))continue;
  starts++;
  assert.match(text,own[name]??/^import ['"]\.\/own-saves\.mjs['"];/m,`${name} starts Godot on the player's saves`);
 }
 assert.ok(starts>=8,`${starts}`);
});

test('a process a test starts is given that folder',()=>{
 const seen=spawnSync(process.execPath,['-p','process.env.XDG_DATA_HOME'],{encoding:'utf8'}).stdout.trim();
 assert.equal(seen,SAVES);assert.ok(seen.startsWith(tmpdir()));
});
