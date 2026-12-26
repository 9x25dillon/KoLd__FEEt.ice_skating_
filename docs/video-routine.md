# A routine skated from video

Home → **Skated from video**. A real skater's routine, measured from every frame of a video, skated on the black ice:
first by the character in wireframe, with both arms marked, then by the rendered skater, or by both side by side.

| Key | Pad | |
| --- | --- | --- |
| Space | A | pause |
| Left / Right | D-pad | one frame |
| Tab | Y | wireframe, rendered, side by side |
| S | X | speed |
| C | View | the video camera's angle, or one that drifts |
| Esc | B | back |

The first pass plays in wireframe and the next is rendered.

## What is on the shelf

`games/ice-run-godot/fx/routines/two-spins.json`: 413 frames at 29.97 a second. A catch-foot spin, the steps out of
it, a layback, a Biellmann and the way out; about 25 turns.

Motion measured from [a video](https://commons.wikimedia.org/?curid=165077760) by FloweringDagwood, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: only body angles, a path and which hand holds which
skate are kept, no picture or sound. The video itself is not in this repository, and neither is the skater's name.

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
2. `camera_pan.py` measures how the camera moved.
3. `lift3d.py` fits one body, with one set of bone lengths, to all of it at once. A camera cannot see depth, so what it
   cannot see is settled by what a body can do. It also finds when a hand is holding a skate.
4. `ride.py` puts the body on the ice and writes an `edgework-wireframe/1` file (`docs/wireframe-format.md`).
5. `games/ice-run-godot/tools/routine.mjs` turns that into a routine through the same reader every other wireframe uses.
   Nothing is resampled: frame 120 in the game is frame 120 in the video.

The commands behind this one: `lift3d.py ... --spin --ccw --exchange legs:0-2` (the tracker had the legs the wrong way
round in the first three frames).

## Holding a skate

The game's skater has a straight back and limbs of her own length, so a hand that held the skate in the video would stop
short of it. The arms are what was measured best, so they keep their angles: the free leg brings the
skate to the hand, up to 30 cm. The arm closes only what the leg and the fingers cannot reach. The held leg is therefore
a little off the video's (`bring_skate` in `fx/routine/routine_body.gd`).

## The arms against the video, in every frame

```bash
godot4 --path games/ice-run-godot --script tools/routine_check.gd -- --capture --fx --dir DIR
```

```bash
python3 tools/video-pose/routine/check_arms.py DIR/bones.json FIT.npz --sheets FRAMES_DIR DIR OUT_PREFIX
```

The first plays the routine and writes a picture and the model's own arm bones for each frame, from the video camera's
angle. The second compares those bones with the points the tracker read in the picture. Its sheets show every frame:
the video with the model's arms drawn on it, the wireframe, the rendered skater.

Measured on 2026-12-25, the rendered skater as she comes out in play. The wireframe is the same body and measures the
same.

| | seen by the tracker in | median | 90% of those frames within |
| --- | --- | --- | --- |
| left upper arm | | 2.3° | 9.0° |
| left forearm | | 1.2° | 6.7° |
| right upper arm | | 2.5° | 8.6° |
| right forearm | | 1.9° | 10.2° |
| left elbow | 93% of frames | 3.4 cm | 7.2 cm |
| left wrist | 88% | 4.2 cm | 8.0 cm |
| right elbow | 87% | 3.7 cm | 7.2 cm |
| right wrist | 84% | 4.2 cm | 8.8 cm |

The distances include the difference between two people's proportions. All 413 frames were also looked at. The least
certain are the right arm near frames 230 (across the skirt), 269 to 271, 282 and 283 (behind the body) and 317 to 326
(hidden on the way into the Biellmann): there it is placed by the frames around it.

## What is estimated

- **Depth.** One camera. An arm's angle in the picture is measured; how far it reaches toward the camera is inferred.
- **Feet, toes, hands and fingers.** The 17 joints stop at the ankle and the wrist.
- **The path toward and away from the camera**, told from how high the skate stands in the picture.
- **The camera's tilt**, taken as 9° down.
- **The back.** The skater in the video arches it; the game's bends at the hips and neck only.

## Adding another

Only footage whose licence allows it goes on the shelf, with its author, licence and address in the file:
`tests/routine.test.mjs` refuses a routine without them. Anything else stays off the public repository, its measurements
included, until the owner says otherwise. The stage plays the first file on the shelf; choosing between several is not
built.
