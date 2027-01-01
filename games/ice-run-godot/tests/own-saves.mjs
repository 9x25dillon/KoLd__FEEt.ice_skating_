// Import this in every test that starts the game. Godot keeps user:// under XDG_DATA_HOME, which is the player's own save
// folder unless it is set: on 2026-12-31 a suite run rewrote a real career. Each test file gets a folder of its own, which
// every process it starts inherits, and which goes when the file is done.
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const base=mkdtempSync(join(tmpdir(),'edgework-saves-'));
export const SAVES=join(base,'.local','share');
mkdirSync(SAVES,{recursive:true});
process.env.XDG_DATA_HOME=SAVES;
process.on('exit',()=>{try{rmSync(base,{recursive:true,force:true});}catch{}});
