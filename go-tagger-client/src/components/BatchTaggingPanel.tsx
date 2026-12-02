import { createSignal, createEffect, createMemo } from "solid-js";
import type { Photo } from "../types";
import {
  getTopTags,
  getTopPeople,
  getTagSuggestions,
  getPeopleSuggestions,
  batchUpdatePhotoTags,
  batchUpdatePhotoPeople,
} from "../api";
import { AutocompleteInput } from "./AutocompleteInput";

import type { Setter } from "solid-js";
import type { MetadataSnapshot } from "../api";
import { useToast } from "./ToastProvider";

interface BatchTaggingPanelProps {
  toggleBatchPanel: () => void;
  showBatchPanel: () => boolean;
  selectedPhotoIds: () => number[];
  selectedPhotos: () => Photo[];
  onApplyChanges: (change: {
    entity: "tags" | "people";
    photoIds: number[];
    add: string[];
    remove: string[];
    restoreSelectionOnUndo?: boolean;
  }) => { rollback: () => void; commit: (previous: MetadataSnapshot[]) => void };
  tagInput: () => string;
  setTagInput: Setter<string>;
  peopleInput: () => string;
  setPeopleInput: Setter<string>;
  onClearSelection: () => void;
  floating?: boolean;
  title?: string;
  busy?: () => boolean;
  onBusyChange?: (busy: boolean) => void;
  children?: any;
}

type TriState = "none" | "some" | "all";
type OverrideState = "none" | "all";

export function BatchTaggingPanel(props: BatchTaggingPanelProps) {
  const { pushToast } = useToast();

  // Top tags/people state
  const [topTags, setTopTags] = createSignal<string[]>([]);
  const [topPeople, setTopPeople] = createSignal<string[]>([]);

  const [tagOverrides, setTagOverrides] = createSignal<
    Map<string, OverrideState>
  >(new Map());
  const [peopleOverrides, setPeopleOverrides] = createSignal<
    Map<string, OverrideState>
  >(new Map());

  const parseCsv = (value: string): string[] =>
    value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const selectedTotal = createMemo(() => props.selectedPhotos().length);

  const tagCounts = createMemo(() => {
    const counts = new Map<string, number>();
    for (const photo of props.selectedPhotos()) {
      const unique = new Set((photo.tags ?? []).map((t) => t.name));
      for (const name of unique) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return counts;
  });

  const selectedTagNames = createMemo(() => {
    const names = Array.from(tagCounts().keys());
    names.sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" }),
    );
    return names;
  });

  const peopleCounts = createMemo(() => {
    const counts = new Map<string, number>();
    for (const photo of props.selectedPhotos()) {
      const unique = new Set((photo.people ?? []).map((p) => p.name));
      for (const name of unique) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return counts;
  });

  const selectedPeopleNames = createMemo(() => {
    const names = Array.from(peopleCounts().keys());
    names.sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" }),
    );
    return names;
  });

  const baseStateFor = (
    counts: Map<string, number>,
    name: string,
    total: number,
  ): TriState => {
    if (total <= 0) return "none";
    const count = counts.get(name) ?? 0;
    if (count <= 0) return "none";
    if (count >= total) return "all";
    return "some";
  };

  const visualStateFor = (
    base: TriState,
    override: OverrideState | undefined,
  ): TriState => {
    if (override === "all") return "all";
    if (override === "none") return "none";
    return base;
  };

  const pillClassFor = (state: TriState): string => {
    if (state === "all") return "pill pill--all";
    if (state === "some") return "pill pill--some";
    return "pill";
  };

  const toggleOverride = (
    name: string,
    currentVisual: TriState,
    setOverrides: (next: Map<string, OverrideState>) => void,
    overrides: Map<string, OverrideState>,
  ) => {
    const next = new Map(overrides);
    if (currentVisual === "all") {
      next.set(name, "none");
    } else {
      next.set(name, "all");
    }
    setOverrides(next);
  };

  // Fetch top tags/people on mount
  createEffect(() => {
    getTopTags()
      .then(setTopTags)
      .catch(() => setTopTags([]));
    getTopPeople()
      .then(setTopPeople)
      .catch(() => setTopPeople([]));
  });

  // Reset explicit overrides when selection changes
  createEffect(() => {
    const key = props
      .selectedPhotoIds()
      .slice()
      .sort((a, b) => a - b)
      .join(",");
    void key;
    setTagOverrides(new Map());
    setPeopleOverrides(new Map());
  });

  const handleUpdateTags = async () => {
    const ids = props.selectedPhotoIds();
    if (!ids.length) {
      pushToast({ kind: "info", message: "No photos selected" });
      return;
    }

    const typedAdds = parseCsv(props.tagInput());
    const overrides = tagOverrides();
    const add = Array.from(
      new Set([
        ...typedAdds,
        ...Array.from(overrides.entries())
          .filter(([, v]) => v === "all")
          .map(([k]) => k),
      ]),
    );
    const remove = Array.from(
      new Set(
        Array.from(overrides.entries())
          .filter(([, v]) => v === "none")
          .map(([k]) => k),
      ),
    );

    if (!add.length && !remove.length) {
      pushToast({ kind: "info", message: "No tag changes selected" });
      return;
    }

    props.onBusyChange?.(true);
    const { rollback, commit } = props.onApplyChanges({
      entity: "tags",
      photoIds: ids,
      add,
      remove,
      restoreSelectionOnUndo: !props.floating,
    });

    try {
      const previous = await batchUpdatePhotoTags(ids, { add, remove });
      commit(previous);
      props.setTagInput("");
      setTagOverrides(new Map());
      props.onClearSelection();
    } catch (error) {
      rollback();
      const msg = error instanceof Error ? error.message : String(error);
      pushToast({ kind: "error", message: `Failed to update tags: ${msg}` });
    } finally {
      props.onBusyChange?.(false);
    }
  };

  const handleUpdatePeople = async () => {
    const ids = props.selectedPhotoIds();
    if (!ids.length) {
      pushToast({ kind: "info", message: "No photos selected" });
      return;
    }

    const typedAdds = parseCsv(props.peopleInput());
    const overrides = peopleOverrides();
    const add = Array.from(
      new Set([
        ...typedAdds,
        ...Array.from(overrides.entries())
          .filter(([, v]) => v === "all")
          .map(([k]) => k),
      ]),
    );
    const remove = Array.from(
      new Set(
        Array.from(overrides.entries())
          .filter(([, v]) => v === "none")
          .map(([k]) => k),
      ),
    );

    if (!add.length && !remove.length) {
      pushToast({ kind: "info", message: "No people changes selected" });
      return;
    }

    props.onBusyChange?.(true);
    const { rollback, commit } = props.onApplyChanges({
      entity: "people",
      photoIds: ids,
      add,
      remove,
      restoreSelectionOnUndo: !props.floating,
    });

    try {
      const previous = await batchUpdatePhotoPeople(ids, { add, remove });
      commit(previous);
      props.setPeopleInput("");
      setPeopleOverrides(new Map());
      props.onClearSelection();
    } catch (error) {
      rollback();
      const msg = error instanceof Error ? error.message : String(error);
      pushToast({ kind: "error", message: `Failed to update people: ${msg}` });
    } finally {
      props.onBusyChange?.(false);
    }
  };
  // All props are signals or handlers from GalleryPage
  return (
    <section class={props.floating ? "floating-tag-panel" : "panel"} id={props.floating ? undefined : "batch-tagging-panel"}>
      <div class="panel__header" onClick={props.floating ? undefined : props.toggleBatchPanel}>
        <h3>{props.title ?? "Batch Tagging"}</h3>
        <div class="panel__header-actions">
          <button
            id={props.floating ? undefined : "batch-panel-close-btn"}
            aria-label="Close Batch Tagging Panel"
            type="button"
            onClick={props.floating ? props.toggleBatchPanel : undefined}
          >
            {props.floating ? "×" : props.showBatchPanel() ? "▲" : "▼"}
          </button>
        </div>
      </div>
      <div class="tag-form">
        <div class="field-group">
          <label for={props.floating ? "floating-tag-input" : "batch-tag-input"}>Tags (comma-separated)</label>
          <AutocompleteInput
            id={props.floating ? "floating-tag-input" : "batch-tag-input"}
            placeholder="beach, sunset, vacation"
            value={props.tagInput}
            onValueChange={props.setTagInput}
            getSuggestions={getTagSuggestions}
          />
          <div
            style={{
              display: "flex",
              gap: "0.5rem",
              "flex-wrap": "wrap",
              margin: "0.5rem 0",
            }}
          >
            {topTags().map((tag: string) => {
              const base = baseStateFor(tagCounts(), tag, selectedTotal());
              const override = tagOverrides().get(tag);
              const visual = visualStateFor(base, override);

              return (
                <button
                  type="button"
                  class={pillClassFor(visual)}
                  onClick={() => {
                    toggleOverride(
                      tag,
                      visual,
                      setTagOverrides,
                      tagOverrides(),
                    );
                  }}
                  title={
                    base === "all"
                      ? "On all selected"
                      : base === "some"
                        ? "On some selected"
                        : "Not on selected"
                  }
                >
                  {tag}
                </button>
              );
            })}
          </div>

          {selectedTotal() > 0 && selectedTagNames().length > 0 && (
            <div>
              <label style={{ "margin-top": "0.5rem" }}>
                Tags on selected photos (click to untag)
              </label>
              <div
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  "flex-wrap": "wrap",
                  margin: "0.5rem 0",
                }}
              >
                {selectedTagNames().map((tag) => {
                  const base = baseStateFor(tagCounts(), tag, selectedTotal());
                  const overrides = tagOverrides();
                  const override = overrides.get(tag);
                  const visual = visualStateFor(base, override);

                  return (
                    <button
                      type="button"
                      class={pillClassFor(visual)}
                      onClick={() => {
                        const next = new Map(overrides);
                        if (override === "none") {
                          next.delete(tag);
                        } else {
                          next.set(tag, "none");
                        }
                        setTagOverrides(next);
                      }}
                      title={
                        override === "none"
                          ? "Will be removed (click to undo)"
                          : base === "all"
                            ? "On all selected"
                            : "On some selected"
                      }
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div class="field-group">
          <label for={props.floating ? "floating-people-input" : "batch-people-input"}>People (comma-separated)</label>
          <AutocompleteInput
            id={props.floating ? "floating-people-input" : "batch-people-input"}
            placeholder="John, Mary"
            value={props.peopleInput}
            onValueChange={props.setPeopleInput}
            getSuggestions={getPeopleSuggestions}
          />
          <div
            style={{
              display: "flex",
              gap: "0.5rem",
              "flex-wrap": "wrap",
              margin: "0.5rem 0",
            }}
          >
            {topPeople().map((person: string) => {
              const base = baseStateFor(
                peopleCounts(),
                person,
                selectedTotal(),
              );
              const override = peopleOverrides().get(person);
              const visual = visualStateFor(base, override);

              return (
                <button
                  type="button"
                  class={pillClassFor(visual)}
                  onClick={() => {
                    toggleOverride(
                      person,
                      visual,
                      setPeopleOverrides,
                      peopleOverrides(),
                    );
                  }}
                  title={
                    base === "all"
                      ? "On all selected"
                      : base === "some"
                        ? "On some selected"
                        : "Not on selected"
                  }
                >
                  {person}
                </button>
              );
            })}
          </div>

          {selectedTotal() > 0 && selectedPeopleNames().length > 0 && (
            <div>
              <label style={{ "margin-top": "0.5rem" }}>
                People on selected photos (click to remove)
              </label>
              <div
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  "flex-wrap": "wrap",
                  margin: "0.5rem 0",
                }}
              >
                {selectedPeopleNames().map((person) => {
                  const base = baseStateFor(
                    peopleCounts(),
                    person,
                    selectedTotal(),
                  );
                  const overrides = peopleOverrides();
                  const override = overrides.get(person);
                  const visual = visualStateFor(base, override);

                  return (
                    <button
                      type="button"
                      class={pillClassFor(visual)}
                      onClick={() => {
                        const next = new Map(overrides);
                        if (override === "none") {
                          next.delete(person);
                        } else {
                          next.set(person, "none");
                        }
                        setPeopleOverrides(next);
                      }}
                      title={
                        override === "none"
                          ? "Will be removed (click to undo)"
                          : base === "all"
                            ? "On all selected"
                            : "On some selected"
                      }
                    >
                      {person}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div class="batch-actions">
          <button
            type="button"
            class="primary"
            onClick={handleUpdateTags}
            disabled={props.selectedPhotoIds().length === 0 || props.busy?.()}
          >
            Update Tags of Selected ({props.selectedPhotoIds().length})
          </button>
          <button
            type="button"
            class="primary"
            onClick={handleUpdatePeople}
            disabled={props.selectedPhotoIds().length === 0 || props.busy?.()}
          >
            Update People of Selected ({props.selectedPhotoIds().length})
          </button>
        </div>
        {props.children}
      </div>
    </section>
  );
}
