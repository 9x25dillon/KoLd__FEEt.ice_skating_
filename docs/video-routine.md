# A routine skated from video

Learn & Books → **Skated from video**. A real skater's routine, measured from every frame of a video, skated on the black ice:
first by the character in wireframe, with both arms marked, then by the rendered skater, or by both side by side.

| Key | Pad | |
| --- | --- | --- |
| Space | A | pause |
| Left / Right | D-pad | one frame |
| Up / Down | D-pad | another routine |
| Tab | Y | wireframe, rendered, side by side |
| S | X | speed |
| C | View | the video camera's angle, or one that drifts |
| Esc | B | back |

The first pass plays in wireframe and the next is rendered.

## What is on the shelf

In `games/ice-run-godot/fx/routines/`, both at 29.97 frames a second:

- `triple-loop.json`, 106 frames, from [this video](https://commons.wikimedia.org/?curid=165077660). Steps in, a triple
  loop, the landing held. The skater is off the ice for 0.53 s and 34 cm up; the line at the foot of the screen marks
  it. The light winds once round the skater for each turn in the air, so the turns can be counted.
- `two-spins.json`, 413 frames, from [this video](https://commons.wikimedia.org/?curid=165077760). A catch-foot spin, the
  steps out of it, a layback, a Biellmann and the way out; about 25 turns.

Motion measured from videos by FloweringDagwood, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Changed: only body angles, a path, the height of a jump and which hand holds which skate are kept, no picture or sound.
The videos themselves are not in this repository, and neither are the skaters' names.

## How it is made

```
video → frames → track2d.py → lift3d.py → ride.py → routine.mjs → the stage
                 17 joints    one moving   wireframe  one pose
                 a frame      3D body      file       a frame
```

The Python steps are in `tools/video-pose/routine/` and need a CUDA card, torch, transformers and the ViTPose+ huge
weights (Apache 2.0, 3.6 GB; `EDGEWORK_VITPOSE` says where they are). Each script's first lines say how to run it.

1. `track2d.py` reads 17 joints in every frame. It looks at each frame six ways, turned and mirrored, because a layback
   is a pose the model has hardly seen upright.
2. `camera_pan.py` measures how the camera moved. With `--without POINTS.npz` it leaves the skater out of it, which a
   camera that follows a fast skater needs: it keeps the skater still and lets the rink run past.
3. `lift3d.py` fits one body, with one set of bone lengths, to all of it at once. A camera cannot see depth, so what it
   cannot see is settled by what a body can do. It also finds when a hand is holding a skate.
4. `ride.py` puts the body on the ice and writes an `edgework-wireframe/1` file (`docs/wireframe-format.md`).
5. `games/ice-run-godot/tools/routine.mjs` turns that into a routine through the same reader every other wireframe uses.
   Nothing is resampled: frame 120 in the game is frame 120 in the video.

The commands behind `two-spins`: `lift3d.py ... --spin --ccw --exchange legs:0-2` (the tracker had the legs the wrong
way round in the first three frames).

## A jump, and a skater who travels

`triple-loop` needed three things more:

```bash
camera_pan.py FRAMES PAN.npz --without POINTS.npz
lift3d.py POINTS.npz FIRST.npz --el 14 --spin --ccw
camera_tilt.py POINTS.npz FIRST.npz PAN.npz TILT.npz --air 64-78
lift3d.py POINTS.npz FIT.npz --tilt TILT.npz --spin --ccw --trust legs
ride.py FIT.npz PAN.npz OUT.json ID NAME CREDIT --tilt TILT.npz --air 64-78 --category transition
```

- **Where the camera stood.** The skater goes from 13 m away to 24 m. `camera_tilt.py` finds the camera's height, lens
  and tilt from how they shrink on the way and from how the picture turns as it pans: 3.5 m up, looking 12° down at
  first and 7° at the end.
- **The flight.** `--air` names the frames with no skate on the ice, read off the picture: the toe is still on it in
  frame 63 and touches its own shadow again in 79. In between nothing holds the body up, so `flight.py` puts it on the
  one falling curve that goes through all the camera's lines of sight.
- **Whether that can be right.** Asked for gravity instead of told it, the same frames give 9.9 m/s². It is 9.81.
- **Which leg is which.** Left to itself the fit crossed the legs through the steps. The tracker had them right, seen
  against the video, and `--trust legs` keeps its word; the body then also fits the points better.

In the file, `air` is how far the lower skate is off the ice in each frame, and `lens.track` the camera's two angles.
A routine that stays on the ice has neither.

## Holding a skate

The game's skater has a straight back and limbs of her own length, so a hand that held the skate in the video would stop
short of it. The arms are what was measured best, so they keep their angles: the free leg brings the
skate to the hand, up to 30 cm. The arm closes only what the leg and the fingers cannot reach. The held leg is therefore
a little off the video's (`bring_skate` in `fx/routine/routine_body.gd`).

## The arms against the video, in every frame

```bash
godot4 --path games/ice-run-godot --script tools/routine_check.gd -- --capture --fx --dir DIR --routine triple-loop
```

```bash
python3 tools/video-pose/routine/check_arms.py DIR/bones.json FIT.npz --sheets FRAMES_DIR DIR OUT_PREFIX
```

The first plays the routine and writes a picture and the model's own arm bones for each frame, from the video camera's
angle. The second compares those bones with the points the tracker read in the picture. Its sheets show every frame:
the video with the model's arms drawn on it, the wireframe, the rendered skater.

Measured on 2026-12-25, the rendered skater as she comes out in play. The wireframe is the same body and measures the
same.

| | `triple-loop`: median | 90% of frames within | `two-spins`: median | 90% of frames within |
| --- | --- | --- | --- | --- |
| left upper arm | 1.3° | 5.3° | 2.3° | 9.0° |
| left forearm | 0.9° | 5.7° | 1.2° | 6.7° |
| right upper arm | 1.6° | 6.0° | 2.5° | 8.6° |
| right forearm | 1.4° | 5.3° | 1.9° | 10.2° |
| left elbow | 2.4 cm | 3.5 cm | 3.4 cm | 7.2 cm |
| left wrist | 2.9 cm | 3.9 cm | 4.2 cm | 8.0 cm |
| right elbow | 2.7 cm | 5.5 cm | 3.7 cm | 7.2 cm |
| right wrist | 3.2 cm | 4.8 cm | 4.2 cm | 8.8 cm |

Only frames where the tracker saw the joint count: 93% to 96% of them in `triple-loop`, 84% to 93% in `two-spins`. The
distances include the difference between two people's proportions. Every frame of both was also looked at.

The least certain in `triple-loop`, by the tracker's own word, are the left arm in frames 20, 21, 43, 44, 60, 61, 69 and
76 and the right in 5, 30, 49, 64, 65, 72 and 80, mostly behind the body. In `two-spins`, the right arm near frames 230 (across the skirt), 269 to 271, 282 and 283
(behind the body) and 317 to 326 (hidden on the way into the Biellmann). There an arm is placed by the frames around it.

## The hair against the video

The ponytail is not measured: it swings by itself, from the way the head moves (`fx/hair.gd`). It is a chain of six
links with weight, a little spring at the tie, and air that turns with a spinning head. The strength of the air and
the springs were chosen by comparing it with the skater's own ponytail in `triple-loop`, read by eye in 18 frames.

In 11 of those 18 frames the game's ponytail points within 30° of the video's in the picture (median 19°). A tail
hanging straight down would manage 2. In the air the two agree best: seven of the eight frames read. The settings were chosen
on these same frames, so this says how well it can be made to fit, not how well it would do on another clip.

Where it does not agree: frames 20, 38 and 62, where hers flies higher; 56, where she dips her head and it stands straight
up; and 78, 81 and 82, where it is on the other side, as her head is turned further there than the 17 joints show.

`tools/routine_check.gd --dir` writes the tie and the tip of each frame under `hair` in `bones.json`.

## What is estimated

- **Depth.** One camera. An arm's angle in the picture is measured; how far it reaches toward the camera is inferred.
- **Feet, toes, hands and fingers.** The 17 joints stop at the ankle and the wrist.
- **The path toward and away from the camera**, told from how high the skate stands in the picture.
- **The camera's tilt** in `two-spins`, taken as 9° down. In `triple-loop` it is measured, taking the camera to have been
  held level.
- **The skater's size**, taken from a person of ordinary height. Speeds and the height of the jump go with it.
- **The back.** The skater in the video arches it; the game's bends at the hips and neck only.

## Adding another

Only footage whose licence allows it goes on the shelf, with its author, licence and address in the file:
`tests/routine.test.mjs` refuses a routine without them. Anything else stays off the public repository, its measurements
included, until the owner says otherwise. Any file on the shelf shows up in the
stage by its name, in the order of the file names.
