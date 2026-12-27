import { StepArmBlend } from './motion/stepclips.ts';
import type { MotionFrame } from './motion/player.ts';
import { fallSide } from "./wear.ts";
import { animeHead } from "./anime.ts";
import { performancePose, SKINS } from "./appearance.ts";
import type { Skin } from "./appearance.ts";
import { IceEffects } from "./effects.ts";
import { REWARD_LABELS } from "./rewards.ts";
import type { V3 } from "../app/draw.ts";
import type { SkaterState } from "../sim/types.ts";
import { MOVE } from "../sim/types.ts";
import type { Params } from "../sim/params.ts";
import { perpLeft } from "../sim/math.ts";
import { LIGHTS, LIGHT_RADIUS } from "./run.ts";
import { SNOWFLAKES, TARGETS } from "./playground.ts";
import type { Playground } from "./playground.ts";
import { ROOKIE_GATES } from "./rookie.ts";
import type { TutorialTarget } from "./tutorial.ts";
import type { RookieCourse } from "./rookie.ts";
import { BEACONS, REACH, FLOATING_TILT } from "./floating.ts";
import type { FloatingCourse } from "./floating.ts";
import { Camera, VIEW } from "../app/camera.ts";
import type { Ghost } from "./ghost.ts";
import type { Stone } from "./venues.ts";
import { AURORA_GATES } from "./aurora.ts";
import type { AuroraCourse } from "./aurora.ts";
import { CIRCUIT_NODES } from "./circuit.ts";
import type { CircuitCourse } from "./circuit.ts";
import { GLACIER_GATES, GLACIER_HAZARDS, GLACIER_ZONES } from "./glacier.ts";
import type { GlacierCourse } from "./glacier.ts";
import { CARVE_CENTRES, CARVE_RADIUS } from "./carvefeel.ts";
import type { DrillSnapshot } from "./carvefeel-drill.ts";

/** The ghost's costume: pale, so it reads as a guide and not a second player.
 *  Skin is the three wardrobe costumes' literal type; the drawing only reads
 *  colour strings, so a palette outside the wardrobe is cast into it. */
const GHOST_SKIN = { ...SKINS[0], bodice: "#cfeaff", highlight: "#ffffff", trim: "#8fd0ff", sleeve: "#dff2ff",
  sleeveShade: "#b4d6ea", skirt: "#e8f7ff", skirtShade: "#bcdcee", tights: "#a9c8de", tightsShade: "#8fb0c8", skin: "#f1f9ff", hair: "#cde4f3" } as unknown as Skin;

/** game/glacier.ts on the ice, in metres: patches, cracks, crevasses, the line and its gates. Its iceberg is the venue's. */
function drawGlacier(ctx: CanvasRenderingContext2D, glacier: GlacierCourse): void {
  ctx.save();
  for (const zone of GLACIER_ZONES) {
    const electric = zone.kind === "electric";
    ctx.beginPath(); ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.fillStyle = electric ? "#20eaff48" : zone.kind === "soft" ? "#8fbcd855" : "#ffffff3a"; ctx.fill();
    ctx.strokeStyle = electric ? "#12c9e8" : zone.kind === "soft" ? "#6aa9c8" : "#ffffffaa"; ctx.lineWidth = electric ? .12 : .06; ctx.stroke();
  }
  for (const hazard of GLACIER_HAZARDS) {
    if (hazard.kind === "boulder") continue;
    const l = hazard.length, w = hazard.width;
    ctx.save(); ctx.translate(hazard.x, hazard.y); ctx.rotate(hazard.angle);
    if (hazard.kind === "crack") {
      ctx.strokeStyle = "#285076"; ctx.lineWidth = w; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-l / 2, 0); ctx.lineTo(-l * .22, -.35); ctx.lineTo(l * .02, .26); ctx.lineTo(l * .25, -.3); ctx.lineTo(l / 2, .08); ctx.stroke();
    } else {
      ctx.fillStyle = hazard.kind === "ledge" ? "#bfe9f7" : "#071a3cdd"; ctx.fillRect(-l / 2, -w / 2, l, w);
      ctx.strokeStyle = "#1fb8e0"; ctx.lineWidth = .1;
      ctx.beginPath(); ctx.moveTo(-l / 2, -w / 2); ctx.lineTo(l / 2, -w / 2); ctx.moveTo(-l / 2, w / 2); ctx.lineTo(l / 2, w / 2); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.setLineDash([.45, .7]); ctx.lineWidth = .11; ctx.strokeStyle = "#1c7fc4aa";
  ctx.beginPath(); ctx.moveTo(0, 0); for (const gate of GLACIER_GATES) ctx.lineTo(gate.x, gate.y); ctx.stroke();
  ctx.setLineDash([]);
  GLACIER_GATES.forEach((gate, i) => {
    const passed = i < glacier.index, active = i === glacier.index;
    ctx.strokeStyle = passed ? "#4fae85" : gate.jump ? "#a56fd0" : "#1c7fc4"; ctx.lineWidth = active ? .18 : .09;
    ctx.beginPath(); ctx.arc(gate.x, gate.y, active ? 2 : 1.5, 0, Math.PI * 2);
    if (active) { ctx.fillStyle = gate.jump ? "#e8c4ff66" : "#9df4ff66"; ctx.fill(); }
    ctx.stroke();
    // The snow markers she must not clip, 2.4 m either side.
    ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#5c8aa6"; ctx.lineWidth = .05;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(gate.x - Math.sin(gate.angle) * 2.4 * side, gate.y + Math.cos(gate.angle) * 2.4 * side, .24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  });
  ctx.restore();
}

export class SkateScene {
  stepMotion: MotionFrame | null = null;
  private stepArms = new StepArmBlend();
  /** Which hip each fallen skater is on, read once as the fall begins. */
  private fallSides = new WeakMap<object, number>();
  skin: Skin = SKINS[0];
  readonly effects = new IceEffects();
  overview = false;
  zoom = 1;
  readonly camera = new Camera();
  private map = new Camera();
  constructor() { this.camera.view = VIEW.Chase; this.camera.chaseElevation = 36; }
  reset(s: SkaterState) { this.stepMotion = null; this.stepArms.reset(); this.camera.snap(s); this.effects.reset(s); }
  update(s: SkaterState, dt: number) { this.camera.update(s, dt); this.effects.update(s, dt); }
  /** A screen-space stick must rotate with the camera, not the spinning body. */
  worldAim(x: number, y: number) {
    const yaw = this.overview ? Math.PI / 2 : this.camera.yaw;
    return { x: x * Math.sin(yaw) + y * Math.cos(yaw), y: -x * Math.cos(yaw) + y * Math.sin(yaw) };
  }
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, s: SkaterState, p: Params,
    trail: Array<Array<{x:number; y:number; contact:boolean}>>, low: boolean, target: number | null, playground: Playground | null = null, rookie: RookieCourse | null = null,
    ghost: Ghost | null = null, lesson: { targets: TutorialTarget[]; next: TutorialTarget | null } | null = null,
    venue: { tarn?: boolean; circuit?: boolean; stones?: readonly Stone[] } | null = null,
    aurora: AuroraCourse | null = null, circuit: CircuitCourse | null = null, carve: DrillSnapshot | null = null, floating: FloatingCourse | null = null, glacier: GlacierCourse | null = null) {
    const isTarn = Boolean(venue?.tarn);
    const isCircuit = Boolean(venue?.circuit || circuit);
    const isAurora = Boolean(aurora);
    const scale = this.overview ? Math.max(5, Math.min(w / 67, h / 45)) : Math.min(94, Math.max(48, h / 9)) * this.zoom;
    const cam = this.overview ? this.map : this.camera;
    if(this.overview) { cam.cx=0; cam.cy=18; }
    cam.zoom = scale / 26;
    const matrix = cam.groundMatrix(w,h);
    const cx = cam.cx, cy = cam.cy;
    const project = (v: V3): [number, number] => cam.project(v.x,v.y,v.z);
    const ice = ctx.createLinearGradient(0, 0, 0, h);
    if (floating) {
      // The floating rink hangs in a dusk void: nothing below the sheet but its shadow.
      ice.addColorStop(0, "#0b1020"); ice.addColorStop(0.6, "#1c2944"); ice.addColorStop(1, "#27375a");
    } else if (isAurora) {
      ice.addColorStop(0, "#050b19"); ice.addColorStop(0.45, "#0d2438"); ice.addColorStop(1, "#0b1a2d");
    } else if (isCircuit) {
      ice.addColorStop(0, "#030d0b"); ice.addColorStop(0.55, "#092720"); ice.addColorStop(1, "#041411");
    } else if (glacier) {
      ice.addColorStop(0, "#071a3a"); ice.addColorStop(0.48, "#477da9"); ice.addColorStop(1, "#b9def0");
    } else if (isTarn) {
      ice.addColorStop(0, "#1c3152"); ice.addColorStop(0.55, "#c58d60"); ice.addColorStop(1, "#2a3b4c");
    } else {
      ice.addColorStop(0, "#122038"); ice.addColorStop(0.52, "#1c3252"); ice.addColorStop(1, "#0d1b30");
    }
    ctx.fillStyle = ice; ctx.fillRect(0, 0, w, h);
    if (isAurora) {
      ctx.save();
      for (let i = 0; i < 64; i++) {
        const sx2 = ((i * 197.3) % 1000) / 1000 * w, sy2 = ((i * 89.7) % 1000) / 1000 * h * .44;
        ctx.fillStyle = i % 5 === 0 ? "#d9f4ffcc" : "#b8dcff88";
        ctx.beginPath(); ctx.arc(sx2, sy2, i % 7 === 0 ? 1.6 : 1, 0, Math.PI * 2); ctx.fill();
      }
      const phase = this.effects.reducedMotion ? 0 : s.tick * .018;
      for (let r = 0; r < 2; r++) {
        const grad = ctx.createLinearGradient(0, h * .04, w, h * .34);
        grad.addColorStop(0, r === 0 ? "#3df5c400" : "#8a7cff00");
        grad.addColorStop(.5, r === 0 ? "#4affc842" : "#9c88ff36");
        grad.addColorStop(1, "#3df5c400");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, h * (.14 + r * .07));
        for (let x = 0; x <= w; x += Math.max(40, w / 12)) {
          ctx.lineTo(x, h * (.12 + r * .06) + Math.sin(x * .005 + phase + r * 1.6) * h * .045);
        }
        ctx.lineTo(w, h * (.30 + r * .06)); ctx.lineTo(0, h * (.30 + r * .06)); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.save(); ctx.transform(...matrix);
    if (floating) {
      // Its shadow on the void slides toward the low side as the sheet tips and swells.
      const k = 120 * floating.angle;
      ctx.fillStyle = "#00000066"; ctx.beginPath();
      ctx.roundRect(-32 + Math.cos(floating.downhill) * k, -14 + Math.sin(floating.downhill) * k + 2.5, 64, 64, 12); ctx.fill();
    }
    // A dark apron (or snowbank on the alpine tarn) frames the sheet; all surface details stay in world space.
    ctx.beginPath(); ctx.roundRect(-32, -14, 64, 64, 12);
    ctx.fillStyle = isCircuit ? "#0b221a" : isAurora ? "#101b32" : isTarn ? "#d8d3cc" : "#16243a"; ctx.fill();
    ctx.strokeStyle = isCircuit ? "#e6b84c" : isAurora ? "#68f2d888" : isTarn ? "#e7c59d" : "#2f649c"; ctx.lineWidth = .24; ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(-28, -10, 56, 56, 9); ctx.clip();
    const surface = ctx.createLinearGradient(-28, -10, 28, 46);
    if (isCircuit) {
      surface.addColorStop(0, "#051a13"); surface.addColorStop(.5, "#08291e");
      surface.addColorStop(1, "#041610");
    } else if (isAurora) {
      surface.addColorStop(0, "#0d2238"); surface.addColorStop(.5, "#15364f");
      surface.addColorStop(1, "#11243f");
    } else if (isTarn) {
      surface.addColorStop(0, "#081726"); surface.addColorStop(.48, "#0e283c");
      surface.addColorStop(.82, "#163547"); surface.addColorStop(1, "#0a1c2d");
    } else {
      // Reference-grounded pale translucent slab: cool neutral ice blue-white (less lilac wash).
      surface.addColorStop(0, "#dce8f2"); surface.addColorStop(.45, "#c5d9ea");
      surface.addColorStop(.78, "#d2e2ef"); surface.addColorStop(1, "#b4cde1");
    }
    ctx.fillStyle = surface; ctx.fillRect(-28, -10, 56, 56);
    if (isCircuit) {
      // Emerald PCB gold trace grid & differential lanes.
      ctx.strokeStyle = "#e6b84c55"; ctx.lineWidth = .09;
      for (let gx = -24; gx <= 24; gx += 4) { ctx.beginPath(); ctx.moveTo(gx, -10); ctx.lineTo(gx, 46); ctx.stroke(); }
      for (let gy = -8; gy <= 44; gy += 4) { ctx.beginPath(); ctx.moveTo(-28, gy); ctx.lineTo(28, gy); ctx.stroke(); }
      ctx.strokeStyle = "#3ef2ff55"; ctx.lineWidth = .14;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 46); ctx.moveTo(-28, 18); ctx.lineTo(28, 18); ctx.stroke();
    } else if (isAurora) {
      const auraGlow = ctx.createRadialGradient(0, 18, 2, 0, 18, 34);
      auraGlow.addColorStop(0, "#4affc82a"); auraGlow.addColorStop(.6, "#9c88ff1e"); auraGlow.addColorStop(1, "#0d223800");
      ctx.fillStyle = auraGlow; ctx.fillRect(-28, -10, 56, 56);
    } else if (isTarn) {
      // Golden-hour horizon sheen, deep crystalline pressure cracks, and trapped methane bubbles.
      const sheen = ctx.createRadialGradient(-8, 30, 2, -4, 24, 38);
      sheen.addColorStop(0, "#f2c18a2b"); sheen.addColorStop(1, "#0a1c2a00");
      ctx.fillStyle = sheen; ctx.fillRect(-28, -10, 56, 56);
      ctx.strokeStyle = "#8bc2e028"; ctx.lineWidth = .06;
      for (let i = 0; i < 6; i++) {
        const y0 = -6 + i * 9.5;
        ctx.beginPath(); ctx.moveTo(-28, y0);
        ctx.lineTo(-10 + (i % 3) * 6, y0 + (i % 2 === 0 ? 3.5 : -2.8));
        ctx.lineTo(12 - (i % 2) * 5, y0 + (i % 3 === 0 ? -4.2 : 3.1));
        ctx.lineTo(28, y0 + (i % 2 === 0 ? -1.5 : 2.4));
        ctx.stroke();
      }
      ctx.fillStyle = "#cfe7f338";
      for (let i = 0; i < 48; i++) {
        const bx = ((i * 19.37) % 52) - 26, by = ((i * 13.71) % 52) - 8;
        ctx.beginPath(); ctx.arc(bx, by, .12 + (i % 4) * .06, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // Subtle rinkside LED perimeter bounce reflecting onto the pale translucent slab.
      if (!floating) {
        ctx.strokeStyle = "#2278d82a"; ctx.lineWidth = 5.5;
        ctx.beginPath(); ctx.roundRect(-28, -10, 56, 56, 9); ctx.stroke();
        ctx.strokeStyle = "#3aa6ff22"; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.roundRect(-28, -10, 56, 56, 9); ctx.stroke();
      }
      for (const x of [-19, 0, 19]) {
        const glow = ctx.createRadialGradient(x, 18, 0, x, 18, 22);
        glow.addColorStop(0, "#ffffff62"); glow.addColorStop(1, "#ffffff00");
        ctx.fillStyle = glow; ctx.fillRect(x - 22, -4, 44, 44);
        ctx.save(); ctx.translate(x, 18); ctx.rotate(-.22);
        ctx.fillStyle = "#ffffff20"; ctx.fillRect(-.3, -26, .6, 52);
        ctx.fillStyle = "#ffffff0e"; ctx.fillRect(-1.2, -26, 2.4, 52); ctx.restore();
      }
      // Subtle overhead follow-spot pool tracking the skater on the indoor sheet.
      if (!floating) {
        const spot = ctx.createRadialGradient(s.pos.x, s.pos.y, .4, s.pos.x, s.pos.y, 11.5);
        spot.addColorStop(0, "#ffffff2e"); spot.addColorStop(.55, "#e6f4ff12"); spot.addColorStop(1, "#b8dcff00");
        ctx.fillStyle = spot; ctx.fillRect(s.pos.x - 12, s.pos.y - 12, 24, 24);
      }
      // Fixed resurfacing arcs avoid random shimmer as the camera moves.
      ctx.lineWidth = .018; ctx.strokeStyle = "#527f9722";
      for (let i = 0; i < 84; i++) {
        const x = ((i * 17.31) % 56) - 28, y = ((i * 11.73) % 56) - 10;
        ctx.beginPath(); ctx.ellipse(x, y, 2 + i % 5, .5 + i % 3, i * .7, .2, 2.5); ctx.stroke();
      }
      // Ice etchings, centre circle and boards establish scale and direction.
      ctx.lineWidth = 0.015; ctx.strokeStyle = "#739daa25";
      const radius = Math.max(w, h * 2) / scale;
      for (let x = Math.floor(cx - radius); x < cx + radius; x += 2) {
        ctx.beginPath(); ctx.moveTo(x, cy - radius); ctx.lineTo(x + 8, cy + radius); ctx.stroke();
      }
      ctx.strokeStyle = "#618d9c35"; ctx.lineWidth = 0.08;
      ctx.beginPath(); ctx.arc(0, 18, 18, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([0.3, 0.8]); ctx.lineWidth = 0.025;
      ctx.beginPath(); ctx.arc(0, 18, 22, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = "#839ab34a"; ctx.lineWidth = 0.12;
      for (const y of [0, 18, 36]) { ctx.beginPath(); ctx.moveTo(-26, y); ctx.lineTo(26, y); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 18, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(0, 18); ctx.scale(1, -1);
      ctx.fillStyle = "#476c8a40"; ctx.textAlign = "center";
      ctx.font = "700 1.15px system-ui"; ctx.fillText("E D G E W O R K", 0, .3);
      ctx.font = "500 .35px system-ui"; ctx.fillText("T H E   I C E   R E M E M B E R S", 0, 1.2);
      ctx.restore();
    }
    ctx.restore(); // Ice clipping; objects and blade trails keep their own bounds.
    ctx.strokeStyle = isTarn ? "#e7c59d77" : isCircuit ? "#e6b84c88" : isAurora ? "#68f2d866" : "#1d5fa888"; ctx.lineWidth = 0.52;
    ctx.beginPath(); ctx.roundRect(-28, -10, 56, 56, 9); ctx.stroke();
    ctx.strokeStyle = isTarn ? "#f3ebe2" : "#e8f4ff"; ctx.lineWidth = 0.16; ctx.stroke();
    if (floating) {
      // Downhill darkens the sheet, more as the tilt swells (sim/blade.ts rinkTiltAt).
      const dx = Math.cos(floating.downhill), dy = Math.sin(floating.downhill);
      const depth = Math.min(1, floating.angle / (FLOATING_TILT.rinkTilt * (1 + FLOATING_TILT.rinkTiltNod)));
      ctx.save(); ctx.beginPath(); ctx.roundRect(-28, -10, 56, 56, 9); ctx.clip();
      const slope = ctx.createLinearGradient(-dx * 28, 18 - dy * 28, dx * 28, 18 + dy * 28);
      slope.addColorStop(0, "#ffffff00"); slope.addColorStop(1, `rgba(20,34,84,${(.45 * depth).toFixed(3)})`);
      ctx.fillStyle = slope; ctx.fillRect(-28, -10, 56, 56); ctx.restore();
      BEACONS.forEach((b, i) => {
        const now = i === floating.index, done = i < floating.index;
        const r = now ? REACH + Math.sin(s.tick * .05) * .3 : REACH * .6;
        ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
        ctx.fillStyle = done ? "#8fd6b844" : now ? "#ffd27a40" : "#ffffff10"; ctx.fill();
        ctx.strokeStyle = done ? "#8fd6b8" : now ? "#ffc85a" : "#ffffff40"; ctx.lineWidth = now ? .12 : .05; ctx.stroke();
      });
      // The way down, from the skater: longer as the tilt swells.
      const len = 1.4 + 2.4 * depth, ax = s.pos.x + dx * len, ay = s.pos.y + dy * len;
      ctx.beginPath(); ctx.moveTo(s.pos.x, s.pos.y); ctx.lineTo(ax, ay);
      ctx.moveTo(ax, ay); ctx.lineTo(ax - dx * .6 + dy * .35, ay - dy * .6 - dx * .35);
      ctx.moveTo(ax, ay); ctx.lineTo(ax - dx * .6 - dy * .35, ay - dy * .6 + dx * .35);
      ctx.strokeStyle = "#7fb4ffcc"; ctx.lineWidth = .1; ctx.stroke();
    }
    if(rookie) {
      ctx.beginPath();ctx.arc(0,18,18,-Math.PI/2,Math.PI/6);ctx.strokeStyle="#9f7acc20";ctx.lineWidth=7.2;ctx.stroke();
      ctx.setLineDash([.4,.6]);ctx.strokeStyle="#85659a88";ctx.lineWidth=.045;ctx.stroke();ctx.setLineDash([]);
      if(!rookie.done){
        const g=rookie.target, pulse=3.3+Math.sin(s.tick*.045)*.45, jump=!!g.jump;
        ctx.beginPath();ctx.arc(g.x,g.y,pulse,0,Math.PI*2);ctx.fillStyle=jump?"#d9a5f330":"#62bf8b28";ctx.fill();ctx.strokeStyle=jump?"#b48ed3":"#4a987b";ctx.lineWidth=.06;ctx.stroke();
        ctx.beginPath();ctx.arc(g.x,g.y,pulse+1.1,0,Math.PI*2);ctx.strokeStyle=jump?"#e7c8ff55":"#b8f0ce44";ctx.lineWidth=.035;ctx.stroke();
      }
    }
    if (glacier) drawGlacier(ctx, glacier);
    if(playground) for(const goal of TARGETS){
      ctx.beginPath();ctx.arc(goal.x,goal.y,2.4,0,Math.PI*2);ctx.fillStyle="#f4c45c25";ctx.fill();ctx.strokeStyle="#b78735";ctx.lineWidth=.1;ctx.stroke();
      ctx.beginPath();ctx.arc(goal.x,goal.y,1.8,0,Math.PI*2);ctx.lineWidth=.025;ctx.stroke();
    }
    for (const blade of trail) {
      let touching = false;
      ctx.beginPath();
      for (const v of blade) {
        if (v.contact && touching) ctx.lineTo(v.x,v.y); else ctx.moveTo(v.x,v.y);
        touching = v.contact;
      }
      // Crisp incised groove hollow flanked by bright crystalline frost edges (matching trace.gdshader).
      ctx.strokeStyle = isTarn ? "#c8e6f688" : "#224a725c"; ctx.lineWidth = isTarn ? 0.068 : 0.048; ctx.stroke();
      ctx.strokeStyle = isTarn ? "#f2fbffe6" : "#ffffffc4"; ctx.lineWidth = isTarn ? 0.022 : 0.015; ctx.stroke();
    }
    // Natural-ice granite erratics (Venue.stones): radial rime halo, wet dark rim, shaded granite body, and snow cap.
    if (venue?.stones?.length) {
      for (const st of venue.stones) {
        const halo = ctx.createRadialGradient(st.x, st.y, st.r * .9, st.x, st.y, st.r * 1.48);
        halo.addColorStop(0, "#d9ebf540"); halo.addColorStop(1, "#d9ebf500");
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(st.x, st.y, st.r * 1.48, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r * 1.24, 0, Math.PI * 2);
        ctx.strokeStyle = "#d4e6f248"; ctx.lineWidth = 0.045; ctx.setLineDash([0.18, 0.32]); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(st.x + st.r * .08, st.y - st.r * .08, st.r * 1.03, 0, Math.PI * 2);
        ctx.fillStyle = "#08131d55"; ctx.fill();
        const rockGrad = ctx.createRadialGradient(st.x - st.r * .28, st.y + st.r * .26, st.r * .1, st.x, st.y, st.r);
        // The fjord's stones are icebergs.
        if (glacier) { rockGrad.addColorStop(0, "#d3f1fb"); rockGrad.addColorStop(.72, "#62b4dc"); rockGrad.addColorStop(1, "#2b78b8"); }
        else { rockGrad.addColorStop(0, "#6d747c"); rockGrad.addColorStop(.72, "#3f464e"); rockGrad.addColorStop(1, "#232a33"); }
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fillStyle = rockGrad; ctx.fill();
        ctx.strokeStyle = "#d8e5eeaa"; ctx.lineWidth = 0.09; ctx.stroke();
        ctx.beginPath(); ctx.arc(st.x - st.r * 0.18, st.y + st.r * 0.18, st.r * 0.50, 0, Math.PI * 2);
        ctx.fillStyle = "#eef2f6a6"; ctx.fill();
      }
    }
    // Figure-eight guide: luminous ice paths, edge-direction arrows, and a
    // single pulsing target keep the two-foot pattern legible at a glance.
    if (carve) {
      ctx.save();
      CARVE_CENTRES.forEach((c, i) => {
        const active = !carve.done && i === carve.lobe;
        const dir = i === 0 ? 1 : -1;
        const accent = i === 0 ? "#4fd0ff" : "#b38cff";
        const glow = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, CARVE_RADIUS * 1.35);
        glow.addColorStop(0, active ? "#77d9ff22" : "#77d9ff0d");
        glow.addColorStop(1, "#77d9ff00");
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c.x, c.y, CARVE_RADIUS * 1.35, 0, Math.PI * 2); ctx.fill();

        // Every mark draws twice, a navy under-stroke then its colour, so it reads on the pale ice (owner, 2026-12-21).
        const halo = active ? "#0b1f36cc" : "#0b1f3666";
        const twice = (width: number, colour: string) => {
          ctx.strokeStyle = halo; ctx.lineWidth = width * 2.1; ctx.stroke();
          ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke();
        };
        ctx.beginPath(); ctx.arc(c.x, c.y, CARVE_RADIUS, 0, Math.PI * 2);
        ctx.setLineDash(active ? [] : [.24, .22]);
        twice(active ? .17 : .09, active ? accent : (i === 0 ? "#2a86b8dd" : "#7d5cc7dd")); ctx.setLineDash([]);

        const arcStart = dir > 0 ? -.9 : Math.PI + .9;
        const arcEnd = arcStart + dir * 1.35;
        const tx = c.x + Math.cos(arcEnd) * (CARVE_RADIUS + .38);
        const ty = c.y + Math.sin(arcEnd) * (CARVE_RADIUS + .38);
        const tangent = arcEnd + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        ctx.beginPath(); ctx.arc(c.x, c.y, CARVE_RADIUS + .38, arcStart, arcEnd, dir < 0);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - Math.cos(tangent - .55) * .42, ty - Math.sin(tangent - .55) * .42);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - Math.cos(tangent + .55) * .42, ty - Math.sin(tangent + .55) * .42);
        twice(.11, active ? (i === 0 ? "#bdf2ff" : "#eadbff") : (i === 0 ? "#2a86b8dd" : "#7d5cc7dd"));

        // The label sits beside its lobe, 2.5 m toward the crossing: outside the arrows, and clear of the key dock
        // and the hint line below the rink in rink view.
        ctx.save(); ctx.translate(c.x - CARVE_RADIUS - 1.1, c.y + (i === 0 ? 2.5 : -2.5)); ctx.scale(1, -1);
        ctx.font = "700 .72px system-ui"; ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
        ctx.strokeStyle = halo; ctx.lineWidth = .2;
        const label = i === 0 ? "LFO  ·  left outside" : "RFO  ·  right outside";
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = active ? "#f5fbff" : (i === 0 ? "#d9f4ff" : "#ece2ff");
        ctx.fillText(label, 0, 0);
        ctx.restore();
      });
      if (!carve.done) {
        const calm = this.effects.reducedMotion, pulse = calm ? .285 : .25 + (Math.sin(s.tick * .16) + 1) * .035;
        ctx.beginPath(); ctx.arc(carve.guide.x, carve.guide.y, .48, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff28"; ctx.fill();
        ctx.beginPath(); ctx.arc(carve.guide.x, carve.guide.y, pulse, 0, Math.PI * 2);
        ctx.fillStyle = carve.lobe === 0 ? "#8ce6ff" : "#d1b6ff"; ctx.fill();
        ctx.beginPath(); ctx.arc(carve.guide.x, carve.guide.y, pulse + .23, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffffcc"; ctx.lineWidth = .045; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(carve.guide.x, carve.guide.y);
        const sweep = calm ? Math.PI / 2 : s.tick * .03;
        ctx.lineTo(carve.guide.x - Math.cos(sweep) * .75, carve.guide.y - Math.sin(sweep) * .75);
        ctx.strokeStyle = "#ffffff88"; ctx.lineWidth = .06; ctx.stroke();
      }
      ctx.restore();
    }
    if (aurora) {
      AURORA_GATES.forEach((g, i) => {
        const active = i === aurora.index && !aurora.done;
        ctx.beginPath(); ctx.arc(g.x, g.y, active ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fillStyle = i < aurora.index ? "#5bf2c835" : active ? "#74ffe455" : "#9c88ff24"; ctx.fill();
        ctx.strokeStyle = i < aurora.index ? "#5bf2c8" : active ? "#a8fff0" : "#a898ff88"; ctx.lineWidth = active ? .18 : .09; ctx.stroke();
      });
    }
    if (circuit) {
      CIRCUIT_NODES.forEach((n, i) => {
        const active = i === circuit.index && !circuit.done;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = i < circuit.index ? "#f0c25033" : active ? "#3ef2ff40" : "#227a6c22"; ctx.fill();
        ctx.strokeStyle = i < circuit.index ? "#f0c250" : active ? (n.kind === "jump" ? "#ffbe42" : "#44f5ff") : "#368a7a88";
        ctx.lineWidth = active ? .20 : .10; ctx.stroke();
      });
    }
    if (lesson) lesson.targets.forEach(t => {
      const next = t === lesson.next, cone = t.kind === "cone", bubble = t.kind === "bubble";
      if (bubble) {
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.setLineDash([0.22, 0.34]);
        ctx.strokeStyle = next ? "#f5d49acc" : "#cfe6f480"; ctx.lineWidth = next ? 0.14 : 0.08; ctx.stroke();
        ctx.setLineDash([]);
        const count = Math.max(10, Math.round(t.r * 5));
        ctx.fillStyle = next ? "#fff0d6cc" : "#d9edf888";
        for (let bi = 0; bi < count; bi++) {
          const a = (bi / count) * Math.PI * 2 + (bi % 3) * 0.04;
          const dr = t.r + ((bi % 3) - 1) * 0.16;
          ctx.beginPath(); ctx.arc(t.x + Math.cos(a) * dr, t.y + Math.sin(a) * dr, 0.08 + (bi % 3) * 0.04, 0, Math.PI * 2); ctx.fill();
        }
        return;
      }
      ctx.beginPath(); ctx.arc(t.x, t.y, cone ? 0.35 : t.r, 0, Math.PI * 2);
      ctx.fillStyle = cone ? "#e3934ecc" : next ? "#e8ab4433" : "#7085a740"; ctx.fill();
      ctx.strokeStyle = cone ? "#a85a20" : next ? "#b77b28" : "#5d7390"; ctx.lineWidth = 0.08; ctx.stroke();
    });
    if (target !== null) LIGHTS.forEach((v, i) => {
      ctx.beginPath(); ctx.arc(v.x, v.y, i === target ? LIGHT_RADIUS : 0.2, 0, Math.PI * 2);
      ctx.fillStyle = i === target ? "#e8ab4433" : "#7085a780"; ctx.fill();
      if (i === target) { ctx.strokeStyle = "#b77b28"; ctx.lineWidth = 0.08; ctx.stroke(); }
    });
    const landing = this.effects.landing;
    for (const reward of this.effects.rewards) {
      if (reward.kind !== "goal" && reward.kind !== "light") continue;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - reward.age / 1.4);
      const radius = reward.kind === "goal" ? 2.4 : LIGHT_RADIUS;
      ctx.beginPath(); ctx.arc(reward.x, reward.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#ffe3a02b"; ctx.fill();
      ctx.lineWidth = .1; ctx.strokeStyle = "#e8b752"; ctx.stroke();
      if (!this.effects.reducedMotion) {
        ctx.beginPath(); ctx.arc(reward.x, reward.y, radius + reward.age * 1.5, 0, Math.PI * 2);
        ctx.lineWidth = .035; ctx.stroke();
      }
      ctx.restore();
    }
    if (landing && landing.age < .7 && !this.effects.reducedMotion) {
      ctx.save(); ctx.globalAlpha = (1 - landing.age / .7) * .65;
      ctx.beginPath(); ctx.arc(landing.x, landing.y, .3 + landing.age * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = landing.clean ? this.skin.trim : "#b17a64";
      ctx.lineWidth = .055; ctx.stroke(); ctx.restore();
    }
    ctx.restore();
    const line = (points: V3[], color: string, thickness: number) => {
      ctx.beginPath(); points.forEach((v, i) => { const [x,y] = project(v); if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y); });
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, thickness * scale); ctx.stroke();
    };
    const dot=(v:V3,r:number,color:string)=>{const [x,y]=project(v);ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r*scale,0,Math.PI*2);ctx.fill();};
    const polygon=(points:V3[],color:string)=>{ctx.beginPath();points.forEach((v,i)=>{const [x,y]=project(v);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.closePath();ctx.fillStyle=color;ctx.fill();};
    // Lit boards, benches and little spectators make the rink a place with a scale.
    for(const side of [-1,1]) {
      for(let y=-5;y<=40;y+=5){
        polygon([{x:side*28,y,z:0},{x:side*28,y:y+5,z:0},{x:side*28,y:y+5,z:1.05},{x:side*28,y,z:1.05}],"#f1f3ec");
        line([{x:side*28,y,z:1.08},{x:side*28,y:y+5,z:1.08}],"#557386",.09);
        line([{x:side*28,y,z:.15},{x:side*28,y:y+5,z:.15}],"#d4a361",.12);
        line([{x:side*28,y,z:1.1},{x:side*28,y,z:2.2}],"#7cabb766",.035);
      }
      for(const y of [2,18,34]) {
        line([{x:side*30,y:y-1.5,z:.5},{x:side*30,y:y+1.5,z:.5}],"#97734e",.4);
        for(const dy of [-.8,.8]) {const x=side*30;line([{x,y:y+dy,z:.6},{x,y:y+dy,z:1.2}],side<0?"#ac7370":"#6f82a3",.3);dot({x,y:y+dy,z:1.46},.13,"#debda3");}
      }
      for(const y of [-5,42]){
        const x=side*25;
        line([{x,y,z:0},{x,y,z:.9}],"#766446",.15);
        for(let layer=0;layer<3;layer++){
          const z=.6+layer*.45,size=.75-layer*.15;
          polygon([{x:x-size,y,z},{x:x+size,y,z},{x,y,z:z+1.1}],layer%2?"#477c73":"#3d6e68");
        }
      }
    }
    // Low, soft cones and foam bars can be missed without ending the session.
    if(rookie) ROOKIE_GATES.forEach((g,i)=>{
      for(let side=0;side<2;side++){
        const offset=side?3.8:-3.8,x=g.x+Math.sin(g.angle)*offset,y=g.y-Math.cos(g.angle)*offset;
        const tipped=rookie.knocked[i*2+side]>0;
        polygon([{x:x-.3,y:y-.3,z:.02},{x:x+.3,y:y-.3,z:.02},{x:x+.3,y:y+.3,z:.02},{x:x-.3,y:y+.3,z:.02}],"#715f58");
        polygon([{x:x-.23,y,z:.06},{x:x+.23,y,z:.06},{x:x+(tipped?.5:0),y,z:tipped?.18:.65}],"#e3934e");
        line([{x:x-.1,y,z:.3},{x:x+.1,y,z:.3}],"#fff4d6",.08);
      }
      if(g.jump) {
        line([{x:g.x-Math.sin(g.angle)*2.7,y:g.y+Math.cos(g.angle)*2.7,z:.17},{x:g.x+Math.sin(g.angle)*2.7,y:g.y-Math.cos(g.angle)*2.7,z:.17}],rookie.results[i]?"#7bad91":"#b48ed3",.22);
      }
    });
    if(playground){
      SNOWFLAKES.forEach((flake,i)=>{
        if(playground.flakes[i]>0)return;
        const z=.6+Math.sin(s.tick/30+i)*.1, q={...flake,z};
        const [x,y]=project(q);ctx.save();ctx.translate(x,y);ctx.rotate(s.tick/180+i);ctx.shadowColor="#50b5d6";ctx.shadowBlur=14;
        ctx.strokeStyle="#ffffff";ctx.lineWidth=2;
        for(let j=0;j<3;j++){ctx.rotate(Math.PI/3);ctx.beginPath();ctx.moveTo(-10,0);ctx.lineTo(10,0);ctx.moveTo(5,-3);ctx.lineTo(8,0);ctx.lineTo(5,3);ctx.stroke();}
        ctx.restore();
      });
      for(const puck of playground.pucks){if(puck.cooldown>0)continue;
        const [x,y]=project({...puck,z:.06});ctx.fillStyle="#1c30485c";ctx.beginPath();ctx.ellipse(x+3,y+3,.3*scale,.14*scale,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="#283f58";ctx.beginPath();ctx.ellipse(x,y,.27*scale,.14*scale,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#87b6c4";ctx.lineWidth=2;ctx.stroke();
      }
    }
    // The figure, for the player and for the ghost (game/ghost.ts) alike.
    const figure = (s: SkaterState, skin: Skin, low: boolean) => {
      const rendered = performancePose(s, p, this.effects.reducedMotion);
      if (skin === this.skin) this.stepArms.apply(rendered, s, this.stepMotion);
      const { body: b, elbows } = rendered;
      if (low) {
        // Keep the closing pose upright so the shoulders stay connected to the
        // torso; the old cantilever put the shoulder line almost at hip height.
        b.shoulder = { x:b.hip.x - s.heading.x * 0.16, y:b.hip.y - s.heading.y * 0.16, z:b.hip.z + 0.44 };
        b.head = { x:b.shoulder.x - s.heading.x * 0.07, y:b.shoulder.y - s.heading.y * 0.07, z:b.shoulder.z + 0.23 };
        for (let i = 0; i < 2; i++) {
          const side = i ? -1 : 1;
          b.shoulders[i] = { x:b.shoulder.x - s.heading.y * side * 0.18, y:b.shoulder.y + s.heading.x * side * 0.18, z:b.shoulder.z };
          b.hands[i] = { x:b.shoulders[i].x - s.heading.y * side * 0.43, y:b.shoulders[i].y + s.heading.x * side * 0.43, z:b.shoulder.z + 0.04 };
        }
      }
      if (!s.fallen) this.fallSides.delete(s);
      else {
        // Over onto one hip and outer thigh, not forward onto her front (game/wear.ts).
        if (!this.fallSides.has(s)) this.fallSides.set(s, fallSide(s));
        const side = this.fallSides.get(s)!;
        const flatten = (v: V3) => { v.x -= s.heading.y * side * v.z * 0.6; v.y += s.heading.x * side * v.z * 0.6; v.z *= 0.12; };
        for (const v of [b.hip,b.shoulder,b.head,...b.hips,...b.shoulders,...b.hands,...b.knees,...elbows]) flatten(v);
      }
      const [sx,sy] = project({ ...s.pos, z: 0 });
      ctx.save(); ctx.translate(sx, sy); ctx.scale(1, .28);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, scale * .7);
      shadow.addColorStop(0, "#26385155"); shadow.addColorStop(1, "#26385100");
      ctx.fillStyle = shadow; ctx.fillRect(-scale, -scale, scale * 2, scale * 2); ctx.restore();
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      const far = cam.depth(b.feet[0].x,b.feet[0].y) > cam.depth(b.feet[1].x,b.feet[1].y) ? 0 : 1;
      const inkLine = (points: V3[], color: string, thickness: number) => {
        line(points, "#172039", thickness + .035);
        line(points, color, thickness);
      };
      const cel = (points: V3[], color: string) => {
        polygon(points, color); line([...points, points[0]], "#172039", .018);
      };
      const leg = (i: number) => {
        inkLine([b.hips[i], b.knees[i], b.feet[i]], i === far ? skin.tightsShade : skin.tights, 0.13);
        line([b.knees[i], b.feet[i]], i === far ? "#48516f" : "#7185a3", .025);
        const f = b.feet[i], t = s.blade[i].tangent;
        inkLine([{x:f.x-t.x*0.13,y:f.y-t.y*0.13,z:f.z+0.045},{x:f.x+t.x*0.18,y:f.y+t.y*0.18,z:f.z+0.045}], "#f9fbff", 0.11);
        line([{x:f.x-t.x*0.17,y:f.y-t.y*0.17,z:f.z},{x:f.x+t.x*0.22,y:f.y+t.y*0.22,z:f.z}], "#5a6c83", 0.026);
      };
      const arm = (i: number) => inkLine(low ? [b.shoulders[i], b.hands[i]] : [b.shoulders[i], elbows[i], b.hands[i]], i === far ? skin.sleeveShade : skin.sleeve, .09);
      leg(far); arm(far);
      inkLine([b.shoulder, b.head], skin.skin, .075);
      const waist = b.hips.map(v => ({...v, z:v.z+.035}));
      cel([b.shoulders[0], b.shoulders[1], waist[1], waist[0]], skin.bodice);
      cel([b.shoulder, b.shoulders[1], waist[1], b.hip], skin.sleeveShade);
      polygon([b.shoulders[0], b.shoulder, b.hip, waist[0]], skin.highlight);
      const chest = { ...b.shoulder, z:b.shoulder.z-.18 };
      line([b.shoulders[0], chest, b.shoulders[1]], skin.trim, .033);
      line([chest,b.hip], skin.trim, .022);
      line([b.hips[0],b.hips[1]], skin.skirtShade, 0.18);
      leg(1-far);
      // Fabric hangs from the hips, opens with angular speed, and ripples at the hem.
      if (!s.fallen) {
        const speed = Math.hypot(s.vel.x, s.vel.y);
        const spin = s.move === MOVE.Spin ? Math.min(1, Math.abs(s.spin.omega) / 12) : 0;
        const flare = .22 + Math.min(.1, speed * .012) + spin * .22;
        const [hipX, hipY] = project(b.hip);
        const [, hemY] = project({ ...b.hip, z: b.hip.z - .28 + spin * .12 });
        const hem: Array<[number, number]> = [];
        for (let i = 0; i <= 24; i++) {
          const angle = i / 24 * Math.PI;
          const ripple = this.effects.reducedMotion ? 0 : Math.sin(i * 1.8 + s.tick / 10) * .014 * Math.min(1, speed / 3 + spin);
          hem.push([hipX - Math.cos(angle) * flare * scale,
            hemY + Math.sin(angle) * flare * scale * .25 + ripple * scale]);
        }
        const fabric = ctx.createLinearGradient(hipX - flare * scale, hipY, hipX + flare * scale, hemY);
        fabric.addColorStop(0, skin.skirtShade); fabric.addColorStop(.32, skin.skirtShade); fabric.addColorStop(.32, skin.skirt); fabric.addColorStop(.8, skin.skirt); fabric.addColorStop(.8, skin.skirtShade); fabric.addColorStop(1, skin.skirtShade);
        ctx.beginPath(); ctx.moveTo(hipX - scale * .13, hipY);
        for (const [x, y] of hem) ctx.lineTo(x, y);
        ctx.lineTo(hipX + scale * .13, hipY); ctx.closePath(); ctx.fillStyle = fabric; ctx.fill(); ctx.strokeStyle="#172039"; ctx.lineWidth=Math.max(1,scale*.018); ctx.stroke();
        ctx.strokeStyle = skin.trim; ctx.lineWidth = Math.max(1, scale * .018);
        ctx.beginPath(); hem.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.stroke();
        ctx.save(); ctx.globalAlpha = .3;
        for (const i of [4, 8, 12, 16, 20]) {
          ctx.beginPath(); ctx.moveTo(hipX + (hem[i][0] - hipX) * .28, hipY + 2);
          ctx.lineTo(...hem[i]); ctx.stroke();
        }
        ctx.restore();
        line([b.hips[0], b.hips[1]], skin.trim, .035);
      }
      arm(1-far);
      for (const hand of b.hands) { const [x,y] = project(hand); ctx.fillStyle=skin.skin;ctx.beginPath();ctx.arc(x,y,scale*.044,0,Math.PI*2);ctx.fill(); }
      // A ponytail: trails behind the direction of travel, and sways with lean
      // rather than heading, so it reads as the body's own motion rather than
      // just retracing the skate line.
      if (!s.fallen && !skin.bun) {
        const side = perpLeft(s.heading);
        const sway = (this.effects.reducedMotion ? 0 : Math.sin(s.tick / 22) * Math.min(.09, Math.hypot(s.vel.x, s.vel.y) * .012)) + s.lean * 0.14;
        const base = { x: b.head.x - s.heading.x * 0.06, y: b.head.y - s.heading.y * 0.06, z: b.head.z + 0.06 };
        const mid = { x: b.head.x - s.heading.x * 0.22 + side.x * sway, y: b.head.y - s.heading.y * 0.22 + side.y * sway, z: b.head.z - 0.05 };
        const tip = { x: b.head.x - s.heading.x * 0.38 + side.x * sway * 1.6, y: b.head.y - s.heading.y * 0.38 + side.y * sway * 1.6, z: b.head.z - 0.22 };
        const [bx,by] = project(base), [mx,my] = project(mid), [tx2,ty2] = project(tip);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, tx2, ty2);
        ctx.strokeStyle = "#172039"; ctx.lineWidth = Math.max(1, .15 * scale); ctx.lineCap = "round"; ctx.stroke();
        ctx.strokeStyle = skin.hair; ctx.lineWidth = Math.max(1, .11 * scale); ctx.stroke();
        ctx.strokeStyle = "#776a99"; ctx.lineWidth = Math.max(1, .025 * scale); ctx.stroke();
      }
      const [hx,hy] = project(b.head);
      const facing = -(s.heading.x * Math.cos(cam.yaw) + s.heading.y * Math.sin(cam.yaw));
      const turn = s.heading.x * Math.sin(cam.yaw) - s.heading.y * Math.cos(cam.yaw);
      animeHead(ctx, hx, hy, scale, skin, facing, turn);
    };
    if (ghost && ghost.alpha > 0.02) {
      ctx.save(); ctx.globalAlpha = 0.5 * ghost.alpha;
      figure(ghost.s, GHOST_SKIN, false);
      ctx.restore();
      const [gx, gy] = project({ ...ghost.s.pos, z: 2.25 });
      ctx.save(); ctx.globalAlpha = ghost.alpha; ctx.textAlign = "center"; ctx.font = "700 12px system-ui";
      ctx.fillStyle = "#173149cc"; const label = `GHOST · ${ghost.trick.name}`, wl = ctx.measureText(label).width + 16;
      ctx.beginPath(); ctx.roundRect(gx - wl / 2, gy - 18, wl, 22, 8); ctx.fill();
      ctx.fillStyle = "#dff4ff"; ctx.fillText(label, gx, gy - 3); ctx.restore();
    }
    figure(s, this.skin, low);
    if (aurora) {
      // Translucent Aurora constellation hologram companion beside the skater.
      const c = aurora.companion;
      const dir = { x: Math.cos(c.heading), y: Math.sin(c.heading) };
      const side = { x: -dir.y, y: dir.x };
      const pt = (x: number, y: number, z: number): [number, number] => project({ x, y, z: z + c.z });
      const leanOff = Math.max(-1.2, Math.min(1.2, c.lean)) * .22;
      const head = pt(c.x + side.x * leanOff, c.y + side.y * leanOff, 1.55);
      const chest = pt(c.x + side.x * leanOff * .45, c.y + side.y * leanOff * .45, .98);
      const hips = pt(c.x, c.y, .62);
      const lFoot = pt(c.x + side.x * .23 + dir.x * .28, c.y + side.y * .23 + dir.y * .28, .08);
      const rFoot = pt(c.x - side.x * .23 - dir.x * .16, c.y - side.y * .23 - dir.y * .16, .08);
      const reach = .35 + Math.max(0, Math.min(1.2, c.arms)) * .38;
      const lHand = pt(c.x + side.x * reach + dir.x * .08, c.y + side.y * reach + dir.y * .08, 1.06);
      const rHand = pt(c.x - side.x * reach + dir.x * .08, c.y - side.y * reach + dir.y * .08, 1.06);
      ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = .62;
      const stroke = (a: [number, number], b: [number, number], col: string, w0: number) => {
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, w0 * scale); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      };
      stroke(chest, hips, "#a9fff0", .12); stroke(chest, lHand, "#b5eaff", .08); stroke(chest, rHand, "#b5eaff", .08);
      stroke(hips, lFoot, "#8fffe4", .1); stroke(hips, rFoot, "#8fffe4", .1);
      ctx.fillStyle = "#d8ffff"; ctx.beginPath(); ctx.arc(head[0], head[1], Math.max(2, scale * .12), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    const [sx, sy] = project({ ...s.pos, z: 0 });
    ctx.save();
    for (const particle of this.effects.particles) {
      const [x, y] = project(particle);
      if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
      ctx.globalAlpha = Math.min(1, (1 - particle.age / particle.life) * 1.4);
      const radius = Math.max(.7, particle.size * scale);
      const [tailX, tailY] = project({ x: particle.x - particle.vx * .018,
        y: particle.y - particle.vy * .018, z: Math.max(0, particle.z - particle.vz * .018) });
      ctx.strokeStyle = "#83b4cbb0"; ctx.lineWidth = Math.max(.7, radius * .6);
      ctx.beginPath(); ctx.moveTo(tailX, tailY + 1); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = "#f4ffff"; ctx.beginPath();
      ctx.moveTo(x, y - radius); ctx.lineTo(x + radius * .7, y);
      ctx.lineTo(x, y + radius); ctx.lineTo(x - radius * .5, y); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    const lessonDest = carve && !carve.done ? carve.guide : lesson?.next && lesson.next.kind !== "cone" ? lesson.next : null;
    if (target !== null || (rookie && !rookie.done) || (aurora && !aurora.done) || (circuit && !circuit.done) || (glacier && !glacier.done) || lessonDest) {
      const dest=lessonDest ?? (aurora && !aurora.done ? aurora.target : circuit && !circuit.done ? circuit.target : glacier && !glacier.done ? glacier.target : rookie && !rookie.done ? rookie.target : LIGHTS[target!]), [tx,ty]=project({...dest,z:.4});
      const ax=Math.max(35,Math.min(w-35,tx)), ay=Math.max(140,Math.min(h-160,ty));
      ctx.fillStyle="#95601b";ctx.textAlign="center";ctx.font="700 13px system-ui";
      ctx.fillText(`◆ ${Math.round(Math.hypot(dest.x-s.pos.x,dest.y-s.pos.y))} m`,ax,ay);
    }
    // Short, world-anchored celebrations show the exact points the rules awarded.
    ctx.save();
    const rewardLabels: Array<{ x: number; y: number }> = [];
    for (const reward of this.effects.rewards) {
      const gold = reward.kind === "goal" || reward.kind === "light";
      const color = gold ? "#ffe0a0" : "#cdfaff";
      const [x, y] = project({ ...reward, z: .65 });
      if (x < -100 || x > w + 100 || y < -100 || y > h + 100) continue;
      ctx.globalAlpha = Math.min(1, (1.4 - reward.age) / .4);
      if (!this.effects.reducedMotion && reward.age < .75) {
        ctx.save(); ctx.globalAlpha *= 1 - reward.age / .75;
        for (let i = 0; i < (gold ? 16 : 10); i++) {
          const angle = i * Math.PI * 2 / (gold ? 16 : 10);
          const radius = .12 + reward.age * (gold ? 3 : 1.6);
          const [px, py] = project({ x: reward.x + Math.cos(angle) * radius,
            y: reward.y + Math.sin(angle) * radius, z: .65 + Math.sin(reward.age * Math.PI) * .4 });
          const size = Math.max(1.5, Math.min(4, scale * .04));
          ctx.strokeStyle = gold ? "#b4832e" : "#4e9ab8"; ctx.lineWidth = 1;
          ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(px, py - size);
          ctx.lineTo(px + size * .6, py); ctx.lineTo(px, py + size);
          ctx.lineTo(px - size * .6, py); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
      const lift = this.effects.reducedMotion ? 0 : reward.age * 26;
      let labelY = y - 34 - lift;
      // Keep the athlete's silhouette visible during a landing or nearby pickup.
      const labelX = Math.abs(x - sx) < 100 && Math.abs(labelY - sy) < scale * 2.2
        ? sx + (sx < w / 2 + 1 ? 128 : -128) : x;
      while (rewardLabels.some(label => Math.abs(label.x - labelX) < 122 && Math.abs(label.y - labelY) < 50)) labelY -= 50;
      rewardLabels.push({ x: labelX, y: labelY });
      ctx.fillStyle = "#173149ed"; ctx.beginPath(); ctx.roundRect(labelX - 58, labelY - 23, 116, 46, 10); ctx.fill();
      ctx.textAlign = "center"; ctx.fillStyle = color; ctx.font = "750 20px system-ui";
      ctx.fillText(`+${reward.points}`, labelX, labelY - 2);
      ctx.fillStyle = "#d5e4ed"; ctx.font = "600 8px system-ui";
      ctx.fillText(REWARD_LABELS[reward.kind], labelX, labelY + 13);
    }
    ctx.restore();
    // Sparse action strokes at the screen edge, only at speed; never shake the camera.
    const rush = Math.min(1, Math.max(0, (Math.hypot(s.vel.x, s.vel.y) - 6) / 5));
    if (rush > 0 && !s.fallen && !this.overview && !this.effects.reducedMotion) {
      ctx.save(); ctx.strokeStyle = "#f1f6ff"; ctx.globalAlpha = rush * .24; ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const side = i % 2 ? 1 : -1;
        const y = h * (.22 + (i / 12) * .65);
        const x = w / 2 + side * w * .46;
        const length = 18 + ((s.tick + i * 19) % 70);
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.lineTo(x + side * length, y + (y - h * .45) * .09); ctx.stroke();
      }
      ctx.restore();
    }
    // Fixed rink map keeps bearings while the close camera follows the skater.
    const mx=w-104,my=h-190;
    if(w>700){
      ctx.fillStyle="#13243bdb";ctx.beginPath();ctx.roundRect(mx-74,my-66,148,132,16);ctx.fill();
      ctx.strokeStyle="#91b4c266";ctx.lineWidth=1;ctx.beginPath();ctx.arc(mx,my,42,0,Math.PI*2);ctx.stroke();
      if(playground){for(let i=0;i<SNOWFLAKES.length;i++){if(playground.flakes[i]>0)continue;const t=SNOWFLAKES[i];ctx.fillStyle="#a8edfa";ctx.fillRect(mx+t.x*2-1,my-(t.y-18)*2-1,3,3);}}
      if(rookie){ROOKIE_GATES.forEach((g,i)=>{ctx.fillStyle=i<rookie.index?"#7bccaa":g.jump?"#d9a5f3":"#9cadc4";ctx.beginPath();ctx.arc(mx+g.x*2,my-(g.y-18)*2,3,0,Math.PI*2);ctx.fill();});}
      if(aurora){AURORA_GATES.forEach((g,i)=>{ctx.fillStyle=i<aurora.index?"#8effdc":"#c4b5ff";ctx.beginPath();ctx.arc(mx+g.x*2,my-(g.y-18)*2,3,0,Math.PI*2);ctx.fill();});}
      if(glacier){GLACIER_GATES.forEach((g,i)=>{ctx.fillStyle=i<glacier.index?"#86d6b0":g.jump?"#e8c4ff":"#9df4ff";ctx.beginPath();ctx.arc(mx+g.x*2,my-(g.y-18)*2,3,0,Math.PI*2);ctx.fill();});}
      if(circuit){CIRCUIT_NODES.forEach((n,i)=>{ctx.fillStyle=i<circuit.index?"#f0c250":"#44f5ff";ctx.beginPath();ctx.arc(mx+n.x*2,my-(n.y-18)*2,3,0,Math.PI*2);ctx.fill();});}
      if(target!==null){const t=LIGHTS[target];ctx.fillStyle="#ffd082";ctx.beginPath();ctx.arc(mx+t.x*2,my-(t.y-18)*2,4,0,Math.PI*2);ctx.fill();}
      if(ghost&&ghost.alpha>.02){ctx.fillStyle="#dff4ffaa";ctx.beginPath();ctx.arc(mx+Math.max(-65,Math.min(65,ghost.s.pos.x*2)),my-Math.max(-53,Math.min(53,(ghost.s.pos.y-18)*2)),3.5,0,Math.PI*2);ctx.fill();}
      ctx.fillStyle="#d4c3ff";ctx.beginPath();ctx.arc(mx+Math.max(-65,Math.min(65,s.pos.x*2)),my-Math.max(-53,Math.min(53,(s.pos.y-18)*2)),4,0,Math.PI*2);ctx.fill();
    }
  }
}
