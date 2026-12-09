# Primary-Checked Note: YourSkatingCoach (`arXiv:2410.20427v2`)

- **Citation:** Wei-Yi Chen, Yi-Ling Lin, Yu-An Su, Wei-Hsin Yeh, and Lun-Wei Ku (Institute of Information Science, Academia Sinica, Taipei, Taiwan), *"YourSkatingCoach: A Figure Skating Video Benchmark for Fine-Grained Element Analysis"*, `arXiv:2410.20427v2` [cs.CV], 30 Oct 2024 (CC BY 4.0).
- **Primary source verified:** `https://arxiv.org/html/2410.20427v2` (read in full on 2026-12-08).
- **Confidence:** High on all paper details below (read directly from primary HTML). No public GitHub repository, Hugging Face dataset, or Zenodo archive is linked in the paper or indexed online; dataset access requires contacting the first author (`wyc0223@iis.sinica.edu.tw`).

---

## 1. What the paper introduces

### Task: jump air-time detection as BIOES sequence labeling (§3)
Each video frame is labeled with one of four tags (`O`, `B`, `I`, `E`), enforced in order `O -> B -> I -> E -> O`:
- **`B`** — takeoff frame (precisely the frame in which the skate leaves the ice).
- **`I`** — continuous in-air frame.
- **`E`** — landing frame.
- **`O`** — outside jump (on ice).

The paper computes jump air time as `count(I) / fps`.

### Model architecture (§3.1)
1. **2D pose extraction:** AlphaPose COCO-17 (`17 x 2`) skeletons per frame, tracked to the skater via highest-confidence initialization on frame 1 followed by frame-to-frame minimum Euclidean distance nearest-neighbor matching.
2. **Pose embedding:** Compares frozen pretrained **Pr-VIPE** (Human3.6M, 16-d) against a trainable **ST-GCN** spatial configuration graph CNN over the 17 joints.
3. **Sequence model:** 2-layer **Transformer Encoder** with positional embeddings → linear projection to `K = 4` label logits `C[t, k]` → linear-chain **CRF** with transition matrix `A` (Eq. 1–2) decoded by **Viterbi** at inference time.

### Dataset (`Table 1` & `Table 2`, §4)
- **454 practice videos** (408 train / 46 test; 1920×1080, 30 fps, 1.3–10 s) of a **single 9-year-old female skater** across 6 jump types (Axel 47, Loop 173, Flip 120, Lutz 83, plus Toe Loop/Salchow inside `all_jump`; 371 single-jump, 83 multi-jump combinations).
- The paper also documents two useful dataset warnings for prior benchmarks (§1–§2):
  - **FSD-10** is unavailable due to web service restrictions.
  - **MCFS** start/end labels are too coarse for air-time measurement (average 56.96 frames off actual takeoff and 83.6 frames — >2 s — off actual landing; 14 of 50 inspected OpenPose skeletons were missing elbows/wrists).

### Evaluation metrics & reported baseline results (§5.1, `Table 4`)
Equation (3) defines **Mean Error Percentage** over all `N` predicted flight spans that overlap a ground-truth flight span:

$$\text{Mean Error Percentage} = \frac{1}{N} \sum_{i=1}^{N} \frac{|\mathrm{len}(\mathit{pred}_i) - \mathrm{len}(\mathrm{ans}(\mathit{pred}_i))|}{\mathrm{len}(\mathrm{ans}(\mathit{pred}_i))}$$

Reported `all_jump` test performance (`Table 4`):

| Method | Accuracy (%) | F1-score | Mean Error Percentage (%) | Edit Distance |
| --- | ---: | ---: | ---: | ---: |
| Pr-VIPE + Encoder-CRF | 95.3 | 0.564 | 27.17 | 5.674 |
| GCN + Encoder-CRF | 96.3 | 0.671 | 25.05 | 4.435 |

Key failure modes noted in §5.3:
- Training on `single_jump` and testing on `multiple_jump` degrades Mean Error Percentage to **61.84%**.
- **Axel** is the hardest cross-action jump due to its unique forward takeoff.
- Some models confuse **spins** with jump air time.

---

## 2. Role in EDGEWORK (and what this paper does *not* provide)

1. **Not a fidelity-gate evidence source:**
   - The paper publishes no physical air-time summary tables for `data/validation/cases/` (only one illustrative record in Table 1: Axel `start_flight_1=31`, `end_flight_1=40`).
   - EDGEWORK's O5 jump rotation gate is already met (`4 / 3` from Koga 2025 + Bruening 2018); remaining gate gaps are O1, O2, O3, O4, O6, and O7.
   - At 30 fps, the paper's 25.05% mean error (~2–4 frames) and spin-vs-jump confusion reinforce EDGEWORK's rule in `docs/fidelity-gate.md` and `tools/edgework-video/README.md`: automated sequence predictions may only produce **unreviewed draft pre-annotations**, never human-signed evidence.
2. **Explicit air-time boundary convention bridge:**
   - **YourSkatingCoach §3:** `B` = takeoff frame, `I` = strictly in-air frames, `E` = landing frame; `yourskatingcoachAirTimeSec = count(I) / fps`.
   - **EDGEWORK O5 (`docs/fidelity-gate.md` §4.3, `edgework_video/metrics.py`):** `blade_off` = last contact frame, `touchdown` = first contact frame; `air_time_s = t_sec[touchdown] - t_sec[blade_off]` (`(E - B)` frame intervals = `count(I) + 1` intervals at constant FPS).
   - `tools/edgework-video/edgework_video/bioes.py` reports both quantities explicitly (`inAirFrames` / `yourskatingcoachAirTimeSec` and `boundarySpanFrames` / `boundaryAirTimeSec` / `ptsAirTimeSec`) so conversions never introduce a silent 1-frame bias.

---

## 3. What EDGEWORK implements from this paper

Implemented in pure Python standard library inside [`tools/edgework-video/edgework_video/bioes.py`](../tools/edgework-video/edgework_video/bioes.py) and [`tools/edgework-video/edgework_video/bioes_review.py`](../tools/edgework-video/edgework_video/bioes_review.py) (tested in [`tools/edgework-video/tests/test_bioes.py`](../tools/edgework-video/tests/test_bioes.py)):
- **Multi-person AlphaPose / COCO-17 skater tracker (`bioes-track`, §3.1):** extracts the target skater from raw flat-51 AlphaPose lists or grouped multi-person JSON using confidence-weighted Euclidean joint matching, occlusion resilience, and optional `max_step_px` gap detection so background coaches do not hijack the track.
- **Constrained CRF scoring & Viterbi decoding (Eq. 1–2):** enforces `O -> B -> I+ -> E -> O` (plus `E -> B` for back-to-back combination jumps), with exact forward log-partition `p(y | X)` verification.
- **CSV ↔ BIOES bridge (`bioes-convert`):** lossless conversion between EDGEWORK `blade_off`/`touchdown` CSVs and `edgework-bioes/1` JSON (preserving `frameStart` offsets).
- **Benchmark evaluator & context augmentation (`bioes-eval` single-clip & `--dataset`, `augment_context_windows` §4):** computes Eq. 3 Mean Error Percentage (`None` when zero overlaps exist), frame accuracy, macro and per-label F1, binary flight F1, frame-level Levenshtein edit distance, run-length segment edit distance, and deterministic 30-frame context-margin trimming windows.
- **Draft-only 2D-pose pre-annotator (`bioes-draft`):** accepts `edgework-pose2d/1` or COCO-17 2D skeletons, removes camera roll and perspective drift via a rolling lower-quantile ice baseline, requires blade elevation + launch/landing velocity to reject upright spins, decodes with Viterbi, and writes strictly unreviewed drafts (`status: "draft-unreviewed"`, `promotable: false`, refusing git worktrees and `annotations/` directories).
- **Offline HTML timeline review (`bioes-review`):** renders a zero-script, zero-network HTML page with an inline SVG blade-elevation + `B/I/E` jump timeline, dual air-time convention table, copy-ready draft CSV preview, optional Eq. 3 evaluation summary, and SHA-256 provenance.
