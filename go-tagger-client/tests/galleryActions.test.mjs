import { test } from "node:test";
import assert from "node:assert/strict";
import { formatVideoDuration, metadataUndoChanges, photoRangeIds, photoThumbnailInfo, savedSelectionOnPage } from "../src/galleryActions.ts";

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

test("video duration displays minutes and hours and distinguishes missing values", () => {
  assert.equal(formatVideoDuration(0), "0:00");
  assert.equal(formatVideoDuration(65.9), "1:05");
  assert.equal(formatVideoDuration(3661), "1:01:01");
  assert.equal(formatVideoDuration(null), "Length unavailable");
  assert.equal(formatVideoDuration(-1), "Length unavailable");
});

test("thumbnail metadata shows dimensions for images and duration for videos", () => {
  assert.equal(photoThumbnailInfo({ file_type: "image", width: 1200, height: 800 }), "1200 × 800");
  assert.equal(photoThumbnailInfo({ file_type: "image", width: 0, height: 0 }), "Dimensions unavailable");
  assert.equal(photoThumbnailInfo({ file_type: "video", width: 1920, height: 1080, video_duration: 65 }), "1:05");
});
