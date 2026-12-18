// Easy mode in the bridge (game/easy.ts; the owner, 2026-12-17): configure({easy}) lays the easy
// params over whatever the setup, tier and mode chose, sets the firm hand unless the player picked
// one, and Blade Explorer's lean assist at its top. Never the computer's showcase.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IceEngine} from '../bridge/engine.mjs';

test('off by default: nobody who never turns it on sees a change', () => {
  const e = new IceEngine();
  assert.equal(e.easy, false);
  e.configure({setup: 'simulation'});
  e.start({mode: 'free'});
  assert.equal(e.params.slipMode, 1);
  assert.equal(e.params.boardsAssistMode, 0);
  assert.equal(e.steadyLevel(), 'off');
});

test('on: the run skates with the assisted balance, no blade catches, the boards assist and the firm hand', () => {
  const e = new IceEngine();
  e.configure({setup: 'simulation', easy: true});
  e.start({mode: 'free'});
  assert.equal(e.params.slipMode, 0);
  assert.equal(e.params.torqueMode, 0);
  assert.equal(e.params.fallAuthorityCredit, 1);
  assert.equal(e.params.jumpAssist, 0.8);
  assert.equal(e.params.boardsAssistMode, 1);
  assert.equal(e.steadyLevel(), 'firm');
  assert.equal(e.hand.strength, 1);
  e.configure({steady: 'light'});
  assert.equal(e.steadyLevel(), 'light', 'a hand the player picks still wins');
  e.configure({steady: null, setup: 'explorer'});
  assert.equal(e.leanAssistance(), 1, "Explorer's lean assist at its top");
  e.configure({easy: false});
  assert.equal(e.leanAssistance(), 0.75, "the player's own assistance comes back");
});

test('never for the computer\'s showcase, and a bad value is refused', () => {
  const e = new IceEngine();
  e.configure({setup: 'explorer', easy: true});
  e.start({mode: 'showcase', character: 'career', program: ['glide']});
  assert.equal(e.params.slipMode, 1, 'the pilot skates Simulation as always');
  assert.throws(() => e.configure({easy: 'yes'}), /easy mode/);
});
