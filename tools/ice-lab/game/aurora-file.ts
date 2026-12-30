// game/aurora-file.ts — a reference of the player's own for Aurora Night: a
// JSON file of pose keyframes the hologram skates, or a video to watch beside
// the rink. The file is read in the browser and goes nowhere else; it is not
// saved, so the next visit starts from the library again.
//
// A video is only shown. Nothing here estimates a pose from it: the hologram
// follows a clip only when its name matches a pose pass we authored by hand
// (aurora.ts, referenceForVideoName).

import { parseAuroraReference, referenceForVideoName } from "./aurora.ts";
import type { AuroraReference } from "./aurora.ts";

/** Hours of keyframes fit in this; a bigger file is not a pose pass. */
export const MAX_POSE_BYTES = 4 * 1024 * 1024;

export interface PickedReference {
  /** What the hologram skates, or null for the live echo partner. */
  reference: AuroraReference | null;
  /** The file is a video to show beside the rink. */
  video: boolean;
  /** One line telling the player what happened. */
  note: string;
}

/** Read a picked file, or throw an Error whose message is for the player. */
export async function readReferenceFile(file: Pick<File, "name" | "type" | "size" | "text">): Promise<PickedReference> {
  if (file.type.startsWith("video/")) {
    const reference = referenceForVideoName(file.name);
    return { reference, video: true, note: reference
      ? `${file.name} plays beside the rink; the hologram skates "${reference.name}".`
      : `${file.name} plays beside the rink. The hologram cannot copy a video, so it stays your live echo partner.` };
  }
  if (file.size > MAX_POSE_BYTES) throw new Error(`${file.name} is too big for a pose file (4 MiB at most).`);
  const text = await file.text();
  try { JSON.parse(text); }
  catch { throw new Error(`${file.name} is neither a video nor a JSON pose file.`); }
  const reference = parseAuroraReference(text, file.name);
  const count = reference.keyframes.length;
  return { reference, video: false, note: `${file.name} loaded: the hologram skates its ${count} keyframe${count === 1 ? "" : "s"}.` };
}
