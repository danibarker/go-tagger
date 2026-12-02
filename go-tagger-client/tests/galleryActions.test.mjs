import { test } from "node:test";
import assert from "node:assert/strict";
import { metadataUndoChanges, photoRangeIds, savedSelectionOnPage } from "../src/galleryActions.ts";

test("range selection includes the clicked photo in gallery order and skips pending deletes", () => {
  const photos = [10, 20, 30, 40].map((ID) => ({ ID }));
  assert.deepEqual(photoRangeIds(photos, 2, true, new Set([20])), [10, 30]);
  assert.deepEqual(photoRangeIds(photos, 2, false, new Set()), [30, 40]);
  assert.deepEqual(photoRangeIds(photos, 0, true, new Set()), [10]);
  assert.deepEqual(photoRangeIds(photos, 3, false, new Set()), [40]);
});

test("restore selection uses IDs that remain on the current page", () => {
  assert.deepEqual([...savedSelectionOnPage(new Set([10, 30, 50]), [30, 40, 10])], [10, 30]);
  assert.deepEqual([...savedSelectionOnPage(new Set(), [10])], []);
});

test("metadata undo restores each photo's original names, including mixed membership", () => {
  const previous = [
    { photo_id: 1, names: ["old", "shared"] },
    { photo_id: 2, names: ["new", "shared"] },
    { photo_id: 3, names: [] },
  ];
  assert.deepEqual(metadataUndoChanges(previous, ["new", "shared"], ["old"]), [
    { id: 1, add: ["old"], remove: ["new"] },
    { id: 3, add: [], remove: ["new", "shared"] },
  ]);
  assert.deepEqual(metadataUndoChanges(previous, ["old"], ["old"]), [
    { id: 1, add: ["old"], remove: [] },
  ]);
});
