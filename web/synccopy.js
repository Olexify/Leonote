// A second copy of a note that a sync tool made when the same note changed on two devices before they synced.
// Leonote cannot merge them for you, but it can say so instead of letting the copy sit unnoticed in the tree.
const MARKS = [
  /\(.*conflicted copy.*\)/i, // Dropbox, Nextcloud, ownCloud
  /\.sync-conflict-\d{8}-\d{6}/i, // Syncthing
  /-(DESKTOP|LAPTOP)-[A-Z0-9]{7}(\.[^/.]+)?$/, // OneDrive: the computer's name after the note's
  /\(from Drive \d{4}-\d\d-\d\d \d{4}( \d+)?\)/, // Leonote's own Drive sync (both sides kept)
];

/** True when `path` looks like a sync tool's conflict copy. */
export function syncCopy(path) {
  const name = String(path).split("/").pop();
  return MARKS.some((m) => m.test(name));
}
