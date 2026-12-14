// app/audio.ts — the blade as the lead instrument, crudely. Bible §5.3.
//
// "Everything the player needs to know about edge quality should be audible
// with the screen off." pre-production-plan.md §1 builds the crude version on
// purpose — "one filtered noise bed plus one resonant partial is three days" —
// because testing feel in silence is testing the wrong thing. This is that
// version, plus the three one-shots a jump needs:
//
//   glide bed   filtered noise per foot; centre tracks speed, gain tracks load
//   edge tone   a partial that emerges above 25 degrees of blade tilt and rises
//               with depth; it chokes when the edge lets go
//   skid        broadband noise, gain from the acceleration the edge could not hold
//   toe pick    a sharp click on the strike
//   takeoff     a low swell
//   landing     a "chk" — louder and dirtier the worse the landing, so quality
//               is taught by timbre rather than by a number
//
// Presentation only: reads state, never writes it. Browsers will not start
// audio without a user gesture, and a gamepad press does not count as one, so
// sound begins on the first key or click. No AudioContext (the test DOM stub)
// means silence, not an error.

import type { SkaterState, SkatingInput, EdgeEvent } from "../sim/types.ts";
import { EVENT, REGIME } from "../sim/types.ts";
import type { Params } from "../sim/params.ts";
import { len } from "../sim/math.ts";

const DEG = Math.PI / 180;
const TONE_ONSET = 25 * DEG;
const TONE_FULL = 40 * DEG;
const TC = 0.03;                  // s, parameter smoothing

interface Bed { filter: BiquadFilterNode; gain: GainNode }

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class EdgeAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private beds: Bed[] = [];
  private tone: OscillatorNode | null = null;
  private toneGain: GainNode | null = null;
  private skid: GainNode | null = null;
  private chatterFilter: BiquadFilterNode | null = null;
  private chatterGain: GainNode | null = null;
  private chatterLfo: OscillatorNode | null = null;
  private chatterDepth: GainNode | null = null;

  /** Call from a key or pointer handler. Idempotent. */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const g = globalThis as unknown as { AudioContext?: typeof AudioContext };
    if (!g.AudioContext) return;
    const ctx = new g.AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // Two seconds of white noise, looped by every noise voice at its own offset.
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    for (let i = 0; i < 2; i++) {
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass"; filter.Q.value = 1.4;
      const gain = ctx.createGain(); gain.gain.value = 0;
      this.loop(0.7 * i).connect(filter).connect(gain).connect(this.master);
      this.beds.push({ filter, gain });
    }

    this.tone = ctx.createOscillator();
    this.tone.type = "triangle";
    this.toneGain = ctx.createGain(); this.toneGain.gain.value = 0;
    this.tone.connect(this.toneGain).connect(this.master);
    this.tone.start();

    const hp = ctx.createBiquadFilter();
    hp.type = "highpass"; hp.frequency.value = 1200;
    this.skid = ctx.createGain(); this.skid.gain.value = 0;
    this.loop(1.3).connect(hp).connect(this.skid).connect(this.master);

    // Pre-skid blade chatter: amplitude-modulated ice-chip grit warning just before the edge breaks loose.
    this.chatterFilter = ctx.createBiquadFilter();
    this.chatterFilter.type = "bandpass";
    this.chatterFilter.frequency.value = 1900;
    this.chatterFilter.Q.value = 3.0;
    this.chatterGain = ctx.createGain();
    this.chatterGain.gain.value = 0;
    this.chatterLfo = ctx.createOscillator();
    this.chatterLfo.type = "sine";
    this.chatterLfo.frequency.value = 30;
    this.chatterDepth = ctx.createGain();
    this.chatterDepth.gain.value = 0;
    this.chatterLfo.connect(this.chatterDepth).connect(this.chatterGain.gain);
    this.chatterLfo.start();
    this.loop(0.35).connect(this.chatterFilter).connect(this.chatterGain).connect(this.master);
  }

  private loop(offset: number): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    src.start(0, offset);
    return src;
  }

  /** Once per frame: the continuous layers follow the state. */
  update(s: SkaterState, p: Params, on: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.tone || !this.toneGain || !this.skid) return;
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.05);
    const speed = len(s.vel);
    const moving = Math.min(1, speed / 3);

    for (let i = 0; i < 2; i++) {
      const b = s.blade[i];
      this.beds[i].filter.frequency.setTargetAtTime(250 + 160 * speed, t, TC);
      this.beds[i].gain.gain.setTargetAtTime(b.inContact ? 0.10 * b.weight * moving : 0, t, TC);
    }

    const b = s.blade[s.supportFoot];
    const tilt = b.inContact ? Math.abs(b.tilt) : 0;
    const skidding = b.regime === REGIME.Skid;
    // Rises an octave over thirty degrees of tilt past the onset.
    this.tone.frequency.setTargetAtTime(480 * Math.pow(2, Math.max(0, tilt - TONE_ONSET) / (30 * DEG)), t, TC);
    this.toneGain.gain.setTargetAtTime(
      0.09 * smooth(TONE_ONSET, TONE_FULL, tilt) * (skidding ? 0.15 : 1) * moving, t, TC);

    const slip = Math.max(s.blade[0].latSlipAccel, s.blade[1].latSlipAccel);
    this.skid.gain.setTargetAtTime(0.12 * Math.min(1, slip / 5), t, TC);

    // Pre-skid blade chatter emerges between 68% and 98% of blade bite capacity so the player hears edge slip approaching.
    if (this.chatterFilter && this.chatterGain && this.chatterLfo && this.chatterDepth) {
      const demand = Math.max(
        s.blade[0].inContact ? s.blade[0].demandRatio : 0,
        s.blade[1].inContact ? s.blade[1].demandRatio : 0,
      );
      const preSkid = !s.fallen ? smooth(0.68, 0.98, demand) * moving : 0;
      const chatter = Math.max(preSkid, skidding ? Math.min(1, 0.5 + slip / 5) * moving : 0);
      this.chatterFilter.frequency.setTargetAtTime(1600 + 1000 * chatter + 40 * speed, t, TC);
      this.chatterLfo.frequency.setTargetAtTime(24 + 16 * chatter, t, TC);
      this.chatterGain.gain.setTargetAtTime(0.085 * chatter, t, TC);
      this.chatterDepth.gain.setTargetAtTime(0.065 * chatter, t, TC);
    }
    void p;
  }

  /** Once per tick: the one-shots. */
  onTick(input: SkatingInput | null, events: readonly EdgeEvent[], s: SkaterState): void {
    if (!this.ctx) return;
    if (input?.toe) this.click();
    for (const e of events) {
      if (e.type === EVENT.Takeoff) this.swell();
      if (e.type === EVENT.Landing) this.chk(s.landed.landingQuality);
      // The rhythm layer's own feedback (sim/music.ts, bible §2.6): a
      // crossover push on tempo rings clean, off it it is "an audible chop";
      // an accent lands a small two-tone chime, brighter for phrase credit.
      if (e.type === EVENT.MusicHit) this.ding();
      if (e.type === EVENT.MusicMiss) this.chop();
      if (e.type === EVENT.MusicAccent) this.accent(e.value);
    }
  }

  /** Hit the boards hard enough to fall (game/rink.ts). The worst-quality "chk": dirty, on purpose. */
  crash(): void {
    if (!this.ctx) return;
    this.chk(0);
  }

  private envelope(peak: number, attack: number, decay: number, when = this.ctx!.currentTime): GainNode {
    const ctx = this.ctx!, g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.exponentialRampToValueAtTime(1e-4, when + attack + decay);
    g.connect(this.master!);
    return g;
  }

  private click(): void {
    const ctx = this.ctx!, o = ctx.createOscillator();
    o.type = "square"; o.frequency.value = 2100;
    o.connect(this.envelope(0.12, 0.002, 0.03));
    o.start(); o.stop(ctx.currentTime + 0.05);
  }

  private swell(): void {
    const ctx = this.ctx!, o = ctx.createOscillator();
    o.type = "sine"; o.frequency.value = 55;
    o.connect(this.envelope(0.16, 0.25, 0.35));
    o.start(); o.stop(ctx.currentTime + 0.65);
  }

  private chk(quality: number): void {
    const ctx = this.ctx!, src = ctx.createBufferSource(), lp = ctx.createBiquadFilter();
    src.buffer = this.noise;
    lp.type = "lowpass"; lp.frequency.value = 1800 + 4000 * (1 - quality);
    src.connect(lp).connect(this.envelope(0.12 + 0.3 * (1 - quality), 0.004, 0.10 + 0.15 * (1 - quality)));
    src.start(0, Math.random()); src.stop(ctx.currentTime + 0.3);
  }

  /** A crossover push that landed on tempo: clean, brief, and pitched — never loud enough to nag. */
  private ding(): void {
    const ctx = this.ctx!, o = ctx.createOscillator();
    o.type = "sine"; o.frequency.value = 880;
    o.connect(this.envelope(0.05, 0.002, 0.08));
    o.start(); o.stop(ctx.currentTime + 0.1);
  }

  /** A crossover push that missed the beat window: broadband and ugly, on purpose (bible §5.3's skid). */
  private chop(): void {
    const ctx = this.ctx!, src = ctx.createBufferSource(), hp = ctx.createBiquadFilter();
    src.buffer = this.noise;
    hp.type = "highpass"; hp.frequency.value = 900;
    src.connect(hp).connect(this.envelope(0.14, 0.001, 0.05));
    src.start(0, Math.random()); src.stop(ctx.currentTime + 0.08);
  }

  /** Musical credit landed: a short two-tone chime, brighter for a phrase's climax (bible §2.6). */
  private accent(credit: number): void {
    const ctx = this.ctx!, big = credit >= 2, t = ctx.currentTime;
    for (const [freq, delay] of [[1320, 0], [1760, 0.05]] as const) {
      const o = ctx.createOscillator();
      o.type = "sine"; o.frequency.value = big ? freq * 1.25 : freq;
      o.connect(this.envelope(big ? 0.1 : 0.06, 0.003, 0.12, t + delay));
      o.start(t + delay); o.stop(t + delay + 0.2);
    }
  }
}
