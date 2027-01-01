import { invoke } from "@tauri-apps/api/core";

/** `roves check-media --json`: the MP4 files of the game the desktop player cannot play. */
export interface MediaCheck {
  files: { path: string; codecs: string[] }[];
  /** The ffmpeg that converts them; `null` when it has to be installed first. */
  ffmpeg: string | null;
  /** Size of that download in bytes; `null` when there is none for this computer. */
  downloadSize: number | null;
}

export function checkMedia(contentDir: string): Promise<MediaCheck> {
  return invoke("check_media", { contentDir });
}
