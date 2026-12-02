import type { MetadataSnapshot } from "./api";

export function metadataUndoChanges(
  previous: MetadataSnapshot[],
  add: string[],
  remove: string[],
) {
  return previous.map(({ photo_id, names }) => {
    const before = new Set(names);
    const after = new Set(names);
    add.forEach((name) => after.add(name));
    remove.forEach((name) => after.delete(name));
    return {
      id: photo_id,
      add: names.filter((name) => !after.has(name)),
      remove: Array.from(after).filter((name) => !before.has(name)),
    };
  }).filter((item) => item.add.length || item.remove.length);
}

export function savedSelectionOnPage(saved: Set<number>, available: number[]) {
  const ids = new Set(available);
  return new Set([...saved].filter((id) => ids.has(id)));
}

export function photoRangeIds(
  photos: { ID: number }[],
  index: number,
  above: boolean,
  pending: Set<number>,
) {
  const range = above ? photos.slice(0, index + 1) : photos.slice(index);
  return range.filter((photo) => !pending.has(photo.ID)).map((photo) => photo.ID);
}
