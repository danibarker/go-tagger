import { For, Show, createSignal } from "solid-js";
import type { Accessor } from "solid-js";
import type { PhotoSort, PhotoSortField } from "../types";
import type { VideoDurationStatus } from "../api";

const fields: { value: PhotoSortField; label: string }[] = [
  { value: "taken", label: "Date taken" },
  { value: "added", label: "Date added" },
  { value: "people", label: "People" },
  { value: "tags", label: "Tags / subject" },
  { value: "dimensions", label: "Image dimensions (pixel area)" },
  { value: "size", label: "File size" },
  { value: "duration", label: "Video length" },
  { value: "tag_count", label: "Number of tags" },
  { value: "filename", label: "Filename" },
];

export function SortingPanel(props: {
  sorts: Accessor<PhotoSort[]>;
  onChange: (sorts: PhotoSort[]) => void;
  durationStatus: Accessor<VideoDurationStatus>;
  onRetryDuration: () => void;
}) {
  const [open, setOpen] = createSignal(false);
  const [field, setField] = createSignal<PhotoSortField>("taken");
  const [direction, setDirection] = createSignal<"asc" | "desc">("asc");
  const durationUnavailable = () => props.durationStatus().running;

  return (
    <section class="panel" classList={{ "panel--open": open() }}>
      <div class="panel__header" onClick={() => setOpen(!open())}>
        <h3>Sorting</h3>
        <div class="panel__header-actions">
          <button type="button" aria-label="Toggle sorting panel" aria-expanded={open()}>
            {open() ? "▲" : "▼"}
          </button>
        </div>
      </div>
      <div class="sorting-panel">
        <p>Sort the entire filtered gallery. Earlier criteria take priority.</p>
        <div class="sorting-panel__add">
          <label>
            Sort by
            <select value={field()} onChange={(event) => setField(event.currentTarget.value as PhotoSortField)}>
              <For each={fields}>
                {(item) => <option value={item.value}>{item.label}</option>}
              </For>
            </select>
          </label>
          <label>
            Direction
            <select value={direction()} onChange={(event) => setDirection(event.currentTarget.value === "desc" ? "desc" : "asc")}>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </label>
          <button
            type="button"
            class="primary"
            disabled={props.sorts().some((sort) => sort.field === field()) || (field() === "duration" && durationUnavailable())}
            onClick={() => props.onChange([...props.sorts(), { field: field(), direction: direction() }])}
          >Add sort</button>
          <button type="button" class="ghost" disabled={!props.sorts().length} onClick={() => props.onChange([])}>
            Clear all sorting
          </button>
        </div>
        <Show when={props.durationStatus().running}>
          <p role="status">Reading video lengths; video-length sorting will be available when finished.</p>
        </Show>
        <Show when={props.durationStatus().error}>
          <p role="alert">
            Some video lengths could not be read and will sort last: {props.durationStatus().error}{" "}
            <button type="button" class="ghost" onClick={props.onRetryDuration}>Retry</button>
          </p>
        </Show>
        <Show when={props.sorts().length > 0}>
          <ol class="sorting-panel__list">
            <For each={props.sorts()}>
              {(sort, index) => (
                <li>
                  <span>{index() + 1}.</span>
                  <span>{fields.find((item) => item.value === sort.field)?.label}</span>
                  <button type="button" class="ghost" onClick={() => props.onChange(props.sorts().map((item) =>
                    item.field === sort.field ? { ...item, direction: item.direction === "asc" ? "desc" : "asc" } : item,
                  ))}>{sort.direction === "asc" ? "Ascending" : "Descending"}</button>
                  <button type="button" class="ghost" aria-label={`Remove ${fields.find((item) => item.value === sort.field)?.label} sort`} onClick={() => props.onChange(props.sorts().filter((item) => item.field !== sort.field))}>Remove</button>
                </li>
              )}
            </For>
          </ol>
        </Show>
      </div>
    </section>
  );
}
