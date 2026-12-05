import { Show } from "solid-js";
import type { Accessor } from "solid-js";

interface GalleryControlsProps {
  photos: any[];
  selectedIds: Accessor<Set<number>>;
  onToggleSelectAll: () => void;
  onBatchDelete: () => void;
  onDownloadSelected: () => void;
  busy?: boolean;
}

export function GalleryControls(props: GalleryControlsProps) {
  const allSelected = () =>
    props.photos.length > 0 &&
    props.photos.every((p) => props.selectedIds().has(p.ID));

  return (
    <div
      style={{
        position: "absolute",
        top: "-2.5rem",
        right: 0,
        display: "flex",
        gap: "0.5rem",
        "z-index": 10,
      }}
    >
      <button type="button" class="ghost" onClick={props.onToggleSelectAll}>
        {allSelected() ? "Unselect All" : "Select All"}
      </button>
      <Show when={props.selectedIds().size > 0}>
        <button type="button" class="ghost" onClick={props.onDownloadSelected}>
          Download Selected
        </button>
        <button
          type="button"
          class="danger-outline"
          onClick={props.onBatchDelete}
          disabled={props.busy}
        >
          Delete Selected ×
        </button>
      </Show>
    </div>
  );
}
