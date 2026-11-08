/* Mutable UI state shared by the screens. Objects, so every importer sees reassignments. */
export const layers = { profile: false, sheet: false };
export const ui = { appEl: null, viewEl: null };
export const introState = { active: true };
/** Filled in by initBanner; harmless no-ops until the video is wired. */
export const banner = { pause() {}, resume() {}, paint() {} };
