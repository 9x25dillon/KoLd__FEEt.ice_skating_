# Downhill Cross Skate Courses — Concept Pack

> **Status:** Design only (**zero code, shader, or `sim/` changes**). Sibling to [`serac-descent-design.md`](serac-descent-design.md).
> **Shared envelope (no new physics):** Every course reuses `The Serac Descent`'s exact **`1,400 m`** length, **`210 m`** vertical drop, **`18.0 m/s`** soft drag wall, **`75–95 s`** target window, `Corridor` spline evaluator, `downhillParams` overlay, `Venue.stones`, and existing shader set.

---

## Course Summary Matrix

| # | Course | Tag | Acts | Signature Feature | Risk Level | Primary Visual Hook |
| --- | --- | --- | :---: | --- | :---: | --- |
| **1** | **Fjordspire Rush** | **STARTER (Easy)** | 4 | Wide banked S-chute + single clean roller | Low–Med | Sunlit aqua curtains over clear river ice |
| **2** | **The Viaduct Plunge** | Broadcast | 4 | `14°` opening **Bomb-Drop** into `24°` bowl | High | Dusk sodium lamps & stone arches |
| **3** | **Basalt Organ** | Technical | 4 | **Narrow Obsidian Ridge** between fissure pools | High | Black hexagonal cliffs & polar twilight |
| **4** | **The Alpenglow Quarterpipe** | Flow | 4 | **`±28°` sculpted glacier Wall-Ride** bowl | Med–High | Golden-hour cloud inversion |
| **5** | **The Double Serac Gap** | Pro Showcase | 5 | Back-to-back **Double Gap** canyon jumps | Extreme | Overhead backlit spires & twilight flares |

---

## 1 · Fjordspire Rush *(**STARTER** — Easy-Mode Recommended)*

- **One-line hook:** *Carve sunlit stadium-wide S-curves down a glowing blue fjord chute — pure flow, zero blind drops, built to learn edge speed.*
- **Tag:** **`STARTER` (Recommended Easy-mode debut course)**. Uses `BRIDGE_SHOULDER_EASY` (`+1.5 m/side` soft snow aprons), wide `18–28 m` corridors throughout, and **zero** crevasse fall-voids.
- **Acts (4):**
  1. **Terrace Start (`0–300 m`, `6°–7°`, `26–28 m` wide):** Open dawn launching pad with wide snow pillows framing clear river ice.
  2. **Aqua S-Bend (`300–720 m`, `8°–10°`, `20–24 m` wide):** Three rhythmic sweeping `±16°` banked bends lined with vertical fluted blue-ice curtains and forgiving powder runouts.
  3. **The Twin Roller (`720–1080 m`, `9°–11°`, `18–22 m` wide):** Two smooth, sightline-clean glacial compression rollers that teach tuck-and-absorb speed retention (optional tiny air on peak, safe roll-over on Easy).
  4. **Fjord Promenade (`1080–1400 m`, `7° → 0°`, `22–48 m` wide):** Sweeping twilight runout opening onto mirror sea-ice and finish arches.
- **Signature feature:** **Wide rhythm roller & banked S-curves** — teaches racers immediately why holding a clean edge beats panic-skidding without punishing first-timers with resets.
- **Danger / beauty contrast:** Soft billowing white powder pillows and crisp sunlit cyan walls hide fast tightening exits where a flat skid silently concedes two full seconds to a clean carver.
- **Elevation & speed profile:**
```mermaid
flowchart LR
    A["0–300 m | 210→175 m<br/>6°–7° | 0→12.5 m/s"] --> B["300–720 m | 175→108 m<br/>8°–10° | 12.5→15.5 m/s"]
    B --> C["720–1080 m | 108→46 m<br/>9°–11° | 14.5→16.8 m/s"]
    C --> D["1080–1400 m | 46→0 m<br/>7°→0° | 16.0→11.0 m/s"]
```
- **Target time:** `82–94 s` (Normal clean) · `88–102 s` (Easy forgiving).
- **Reused assets:** `glacier_serac`, `ice` (`river_mode` / `fjord_mode`), `snow`, `rock`, `trace`, `speed_fx`.

---

## 2 · The Viaduct Plunge

- **One-line hook:** *A heart-stopping `14°` floodlit Bomb-Drop off a mountain stone viaduct straight into a roaring banked canyon bowl.*
- **Acts (4):**
  1. **The Bomb-Drop (`0–220 m`, `14°` plunging chute, `12–16 m` wide):** Instant vertical launch past steel viaduct arches and warm amber sodium masts (`treatment_works.gd` visual language). Racers hit `16 m/s` inside the first `12 s`.
  2. **Masonry Hairpins (`220–640 m`, `8°–10°`, `14–18 m` wide):** Two brutal concrete-and-ice banked bowls (`±24°` bank) swinging beneath roaring spectator bridges.
  3. **Gorge Straight (`640–1060 m`, `9°–11°`, `11–15 m` wide):** High-speed split around two iced bridge piers (`Venue.stones`, `kind: "pier"`) glowing under cold blue mist.
  4. **Lower Mill Basin (`1060–1400 m`, `6° → 0°`, `18–44 m` wide):** Fast dusk chicane dropping onto a floodlit industrial settling-basin finish sheet.
- **Signature feature:** **The Bomb-Drop opening** — maximum broadcast drama in the very first 5 seconds; whoever nails their first edge entry out of the plunge owns the inside line.
- **Danger / beauty contrast:** Warm amber sodium floodlights haloing swirling ice dust against towering dark wet masonry and freezing steel viaduct arches in deep blue dusk.
- **Elevation & speed profile:**
```mermaid
flowchart LR
    A["0–220 m | 210→155 m<br/>14° Bomb-Drop | 0→16.8 m/s"] --> B["220–640 m | 155→88 m<br/>8°–10° | 14.0→16.5 m/s"]
    B --> C["640–1060 m | 88→22 m<br/>9°–11° | 15.5→17.6 m/s"]
    C --> D["1060–1400 m | 22→0 m<br/>6°→0° | 17.0→11.5 m/s"]
```
- **Target time:** `76–88 s`.
- **Reused assets:** `works_concrete`, `works_water`, `ice`, `volumetric_beam`, `trace`, `speed_fx`, `Venue.stones`.

---

## 3 · Basalt Organ

- **One-line hook:** *Thread a razor-narrow obsidian ice spine between hexagonal basalt cliffs and glowing polar fissure pools.*
- **Acts (4):**
  1. **Caldera Rim (`0–280 m`, `7°–9°`, `16–20 m` wide):** High twilight launch overlooking smoking amber steam vents far below.
  2. **The Narrow Ridge (`280–680 m`, `9°–12°`, `9–12 m` wide):** Exposed obsidian ice causeway flanked by dark hexagonal basalt columns (`rock.gdshader`) and warm backlit mist voids (`reset` volumes identical to Act III crevasses).
  3. **Basalt Wall-Chutes (`680–1080 m`, `10°–11°`, `12–16 m` wide):** Rapid left-right chicane banking high up glossy black stone walls lit by faint ember horizon glow.
  4. **Mirror Crater Floor (`1080–1400 m`, `6° → 0°`, `20–48 m` wide):** Eerie black-glass caldera lake runout under violet polar twilight.
- **Signature feature:** **The Narrow Obsidian Ridge** — tightest lateral discipline in the pack; two racers side-by-side barely fit, creating unforgettable overtake tension.
- **Danger / beauty contrast:** Razor-slick black mirror ice glowing with subtle warm amber horizon reflection, perched directly above bottomless dark basalt fissures.
- **Elevation & speed profile:**
```mermaid
flowchart LR
    A["0–280 m | 210→170 m<br/>7°–9° | 0→14.2 m/s"] --> B["280–680 m | 170→98 m<br/>9°–12° | 14.2→17.2 m/s"]
    B --> C["680–1080 m | 98→30 m<br/>10°–11° | 15.0→17.4 m/s"]
    C --> D["1080–1400 m | 30→0 m<br/>6°→0° | 16.8→10.8 m/s"]
```
- **Target time:** `78–90 s`.
- **Reused assets:** `ice` (`caldera_mode` / `tarn_mode`), `rock`, `crevasse_mist`, `trace`, `speed_fx`.

---

## 4 · The Alpenglow Quarterpipe

- **One-line hook:** *Carry full speed up and around a soaring `±28°` glacier ice amphitheatre suspended above a golden sea of clouds.*
- **Acts (4):**
  1. **Cloud-Line Start (`0–320 m`, `6°–8°`, `20–24 m` wide):** Sunlit ridge crest gliding parallel to a glowing peach-gold cloud inversion.
  2. **The Amphitheatre Wall-Ride (`320–760 m`, `8°–10°`, `14–22 m` wide):** Massive sweeping 220° glacial wall-ride (`±28°` outer cant, strictly within banked grip envelope) where high-line carvers rocket past low-line traffic.
  3. **Shatter Traverse (`760–1100 m`, `11°–12°`, `13–17 m` wide):** Fast diagonal pitch across shadowed blue ice dotted with frosted granite erratics (`Venue.stones`).
  4. **Golden Tarn Finish (`1100–1400 m`, `6° → 0°`, `22–46 m` wide):** Mirror alpine tarn lake glowing amber-gold across frozen methane bubble columns.
- **Signature feature:** **The `±28°` Glacier Wall-Ride** — pure centripetal joy: higher speed lets you climb higher up the luminous turquoise wall and dive out cleanly ahead of the pack.
- **Danger / beauty contrast:** Serene sunlit cloud-sea horizon outside the wall vs. fierce high-G edge commitment where one slipped blade drops you hard off the canted face.
- **Elevation & speed profile:**
```mermaid
flowchart LR
    A["0–320 m | 210→170 m<br/>6°–8° | 0→14.0 m/s"] --> B["320–760 m | 170→104 m<br/>8°–10° Wall-Ride | 14.0→17.0 m/s"]
    B --> C["760–1100 m | 104→38 m<br/>11°–12° | 15.8→17.8 m/s"]
    C --> D["1100–1400 m | 38→0 m<br/>6°→0° | 17.2→11.2 m/s"]
```
- **Target time:** `79–91 s`.
- **Reused assets:** `glacier_serac`, `ice` (`tarn_mode`), `snow`, `rock`, `volumetric_beam`, `speed_fx`.

---

## 5 · The Double Serac Gap *(Pro Elimination Showcase)*

- **One-line hook:** *Two consecutive `3.5–4.5 m` crevasse gap-jumps framed by backlit cathedral ice — peak TV spectacle, zero margin for hesitation.*
- **Acts (5):**
  1. **Sprint Gate (`0–240 m`, `8°`, `18–22 m` wide):** Short explosive acceleration straight into the narrow canyon mouth.
  2. **First Rhythm Split (`240–520 m`, `9°–11°`, `12–16 m` wide):** Fast chicane separating high-rail jumpers from conservative floor carvers.
  3. **The Double Gap (`520–840 m`, `12°–14°` → `4°`, `10–14 m` wide):** Signature back-to-back jump lips (`GAP_JUMP_VZ = 3.2 m/s`, ~`9 m` arcs) crossing two glowing cobalt crevasses (`+2.5 s` upstream reset on miss; safe bypass bridge runs below, `~2.0 s` slower).
  4. **Calving Chute (`840–1140 m`, `12°`, `13–15 m` wide):** Twin telegraphed avalanche plumes (`calving_plume`, `2.0 s` crack + dust cue, `≥ 7 m` open lane guaranteed).
  5. **Aurora Stadium Basin (`1140–1400 m`, `7° → 0°`, `24–48 m` wide):** Night aurora-lit fjord finish ringed by soft stadium floodlights and non-strobing cyan/gold finish flares.
- **Signature feature:** **The Double Gap** — hit gap #1 off-balance and you can't gather your edge in time for gap #2; land both clean and the crowd camera catches a breathtaking twin airborne overtake.
- **Danger / beauty contrast:** Towering backlit cyan ice spires and diagonal sun-shafts suspended over glowing bottomless indigo voids.
- **Elevation & speed profile:**
```mermaid
flowchart LR
    A["0–240 m | 210→176 m<br/>8° | 0→14.8 m/s"] --> B["240–520 m | 176→124 m<br/>9°–11° | 14.8→16.8 m/s"]
    B --> C["520–840 m | 124→64 m<br/>12°–14° Double Gap | 14.0→17.8 m/s"]
    C --> D["840–1140 m | 64→12 m<br/>12° Calving | 16.0→17.6 m/s"]
    D --> E["1140–1400 m | 12→0 m<br/>7°→0° | 17.0→11.5 m/s"]
```
- **Target time:** `75–87 s` (clean double gap) · `82–94 s` (bypass bridges).
- **Reused assets:** `glacier_serac`, `crevasse_mist`, `calving_plume`, `ice` (`aurora_mode` / `fjord_mode`), `volumetric_beam`, `speed_fx`.

---

## Build-First Recommendation

**Build *Fjordspire Rush* (#1, `STARTER`) first, immediately alongside `The Serac Descent` core corridor.** It exercises every foundational Phase 1 system — `Corridor` spline sampling, banked centripetal edge retention, `downhillParams`, `18 m/s` soft drag wall, clean-carve vs. skid timing spread, and `ReplayPlayer` ghost racing — **without** forcing crevasse resets, jump-lip gating, or calving triggers to be tuned on day one. Its wide forgiving S-bends let us isolate and verify real downhill physics against the `75–95 s` target window cleanly, give Easy-mode and first-time players an exhilarating introduction to downhill cross racing, and showcase our new fluted `glacier_serac` curtains + natural `river_mode`/`fjord_mode` ice right out of the gate. Follow immediately with **#2 (*The Viaduct Plunge*)** for maximum visual contrast (urban amber dusk + Bomb-Drop) and reuse the existing `works_concrete`/`works_water` shaders.
