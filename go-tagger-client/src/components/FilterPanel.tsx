import { createSignal, createEffect, onCleanup } from "solid-js";
import type { Setter, Accessor } from "solid-js";
import type { PhotoSort } from "../types";
import { useToast } from "./ToastProvider";
import { fetchPhotos } from "../api";
import { getTopTags, getTopPeople } from "../api";
import { getTagSuggestions, getPeopleSuggestions } from "../api";
import { AutocompleteInput } from "./AutocompleteInput";
import { TopItemPills } from "./TopItemPills";

interface FilterPanelProps {
  showFilterPanel: Accessor<boolean>;
  toggleFiltersPanel: () => void;
  limit: Accessor<number>;
  setLimit: Setter<number>;
  page: Accessor<number>;
  setPage: Setter<number>;
  setPhotos: Setter<any[]>;
  setPhotosLoading: Setter<boolean>;
  setTotalPages: Setter<number>;
  refreshPhotos: Accessor<boolean>;
  sorts: Accessor<PhotoSort[]>;
  onFilterChange?: (filters: {
    tags: string;
    tagsLogic: string;
    notTags: string;
    people: string;
    peopleLogic: string;
    notPeople: string;
    name: string;
    description: string;
    fileType: string;
    beforeDate: string;
    beforeTime: string;
    afterDate: string;
    afterTime: string;
    untagged: boolean;
  }) => void;
}

export function FilterPanel({
  showFilterPanel,
  toggleFiltersPanel,
  limit,
  setLimit,
  page,
  setPage,
  setPhotos,
  setPhotosLoading,
  setTotalPages,
  refreshPhotos,
  sorts,
  onFilterChange,
}: FilterPanelProps) {
  const { pushToast } = useToast();
  const reconcilePhotosById = (prev: any[], next: any[]): any[] => {
    if (!Array.isArray(prev) || prev.length === 0) return next;
    if (!Array.isArray(next) || next.length === 0) return [];

    const prevById = new Map<number, any>();
    for (const p of prev) {
      const id = Number(p?.ID);
      if (!Number.isNaN(id)) prevById.set(id, p);
    }

    return next.map((p) => {
      const id = Number(p?.ID);
      const existing = !Number.isNaN(id) ? prevById.get(id) : undefined;
      if (!existing) return p;
      // Keep object identity stable for Solid's <For>.
      Object.assign(existing, p);
      return existing;
    });
  };

  // Top tags/people state
  const [topTags, setTopTags] = createSignal<string[]>([]);
  const [topPeople, setTopPeople] = createSignal<string[]>([]);
  // Fetch top tags/people on mount
  createEffect(() => {
    getTopTags()
      .then(setTopTags)
      .catch(() => setTopTags([]));
    getTopPeople()
      .then(setTopPeople)
      .catch(() => setTopPeople([]));
  });
  // Internal filter state
  const [searchTags, setSearchTags] = createSignal("");
  const [tagsLogic, setTagsLogic] = createSignal("and");
  const [notTags, setNotTags] = createSignal("");
  const [searchPeople, setSearchPeople] = createSignal("");
  const [peopleLogic, setPeopleLogic] = createSignal("and");
  const [notPeople, setNotPeople] = createSignal("");
  const [searchName, setSearchName] = createSignal("");
  const [namePattern, setNamePattern] = createSignal("");
  const [nameError, setNameError] = createSignal("");
  const [searchDescription, setSearchDescription] = createSignal("");
  const [descriptionPattern, setDescriptionPattern] = createSignal("");
  const [descriptionError, setDescriptionError] = createSignal("");
  const [fileType, setFileType] = createSignal("any");
  const [beforeDate, setBeforeDate] = createSignal("");
  const [beforeTime, setBeforeTime] = createSignal("");
  const [afterDate, setAfterDate] = createSignal("");
  const [afterTime, setAfterTime] = createSignal("");
  const [showUntagged, setShowUntagged] = createSignal(false);

  createEffect(() => {
    const value = searchName();
    const timer = window.setTimeout(() => setNamePattern(value), 300);
    onCleanup(() => window.clearTimeout(timer));
  });

  createEffect(() => {
    const value = searchDescription();
    const timer = window.setTimeout(() => setDescriptionPattern(value), 300);
    onCleanup(() => window.clearTimeout(timer));
  });

  // Let the page know what filters are active (used for optimistic updates).
  createEffect(() => {
    onFilterChange?.({
      tags: searchTags(),
      tagsLogic: tagsLogic(),
      notTags: notTags(),
      people: searchPeople(),
      peopleLogic: peopleLogic(),
      notPeople: notPeople(),
      name: searchName(),
      description: searchDescription(),
      fileType: fileType(),
      beforeDate: beforeDate(),
      beforeTime: beforeTime(),
      afterDate: afterDate(),
      afterTime: afterTime(),
      untagged: showUntagged(),
    });
  });

  // Fetch photos when filters, page, limit, or refreshPhotos change
  createEffect(() => {
    // Access refreshPhotos to make this effect reactive to it
    refreshPhotos();
    const requestedName = namePattern();
    const requestedDescription = descriptionPattern();
    const controller = new AbortController();
    onCleanup(() => controller.abort());

    setPhotosLoading(true);
    fetchPhotos(page(), limit(), {
      tags: searchTags() || undefined,
      tagsOrAnd: tagsLogic(),
      notTags: notTags() || undefined,
      people: searchPeople() || undefined,
      peopleOrAnd: peopleLogic(),
      notPeople: notPeople() || undefined,
      name: requestedName || undefined,
      description: requestedDescription || undefined,
      fileType: fileType() !== "any" ? fileType() : undefined,
      beforeDate: beforeDate() || undefined,
      beforeTime: beforeTime() || undefined,
      afterDate: afterDate() || undefined,
      afterTime: afterTime() || undefined,
      untagged: showUntagged() || undefined,
    }, sorts(), controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setNameError("");
        setDescriptionError("");
        const total = result.total ?? 0;
        const pages = total > 0 ? Math.ceil(total / limit()) : 1;
        setTotalPages(pages);

        // If the page became invalid (e.g. deleted the last photo on the last
        // page), don't wipe the gallery with an empty result set. Instead,
        // clamp to the new last page; the effect will rerun and fetch again.
        if (page() > pages) {
          setPhotosLoading(false);
          setPage(pages);
          return;
        }

        setPhotos((prev) => reconcilePhotosById(prev, result.data ?? []));
        setPhotosLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        if (message.startsWith("Invalid filename regex:")) {
          setNameError(message);
          setPhotosLoading(false);
          return;
        }
        if (message.startsWith("Invalid description regex:")) {
          setDescriptionError(message);
          setPhotosLoading(false);
          return;
        }
        setPhotos([]);
        setTotalPages(1);
        setPhotosLoading(false);
        pushToast({ kind: "error", message: `Failed to load photos: ${message}` });
      });
  });

  const handleSearch = () => {
    setPage(1);
    setNamePattern(searchName());
    setDescriptionPattern(searchDescription());
  };
  const handleClear = () => {
    setSearchTags("");
    setTagsLogic("and");
    setNotTags("");
    setSearchPeople("");
    setPeopleLogic("and");
    setNotPeople("");
    setSearchName("");
    setNamePattern("");
    setNameError("");
    setSearchDescription("");
    setDescriptionPattern("");
    setDescriptionError("");
    setFileType("any");
    setBeforeDate("");
    setBeforeTime("");
    setAfterDate("");
    setAfterTime("");
    setShowUntagged(false);
    setPage(1);
  };

  const handleTagClick = (tag: string) => {
    const current = searchTags();
    const tagsArr = current ? current.split(",").map((t) => t.trim()) : [];
    if (!tagsArr.includes(tag)) {
      setSearchTags(tagsArr.concat(tag).filter(Boolean).join(", "));
    }
  };

  const handlePersonClick = (person: string) => {
    const current = searchPeople();
    const peopleArr = current ? current.split(",").map((p) => p.trim()) : [];
    if (!peopleArr.includes(person)) {
      setSearchPeople(peopleArr.concat(person).filter(Boolean).join(", "));
    }
  };

  return (
    <section class="panel" id="filters-panel">
      <div class="panel__header" onClick={toggleFiltersPanel}>
        <h3>Search Filters</h3>
        <div class="panel__header-actions">
          <button id="filters-panel-close-btn" aria-label="Close Filters Panel">
            {showFilterPanel() ? "▲" : "▼"}
          </button>
        </div>
      </div>
      <div class="tag-form">
        <div class="field-group">
          <label for="search-tags">Search by tags (comma-separated)</label>
          <div
            style={{ display: "flex", gap: "0.5rem", "align-items": "center" }}
          >
            <AutocompleteInput
              id="search-tags"
              placeholder="beach, sunset, vacation"
              value={searchTags}
              onValueChange={setSearchTags}
              getSuggestions={getTagSuggestions}
            />
            <select
              value={tagsLogic()}
              onChange={(e) => setTagsLogic(e.currentTarget.value)}
            >
              <option value="and">AND</option>
              <option value="or">OR</option>
            </select>
          </div>
          <TopItemPills items={topTags()} onItemClick={handleTagClick} />
        </div>
        <div class="field-group">
          <label for="not-tags">Exclude tags — NOT (comma-separated)</label>
          <AutocompleteInput
            id="not-tags"
            placeholder="vacation, christmas"
            value={notTags}
            onValueChange={setNotTags}
            getSuggestions={getTagSuggestions}
          />
        </div>
        <div class="field-group">
          <label for="search-people">Search by people (comma-separated)</label>
          <div
            style={{ display: "flex", gap: "0.5rem", "align-items": "center" }}
          >
            <AutocompleteInput
              id="search-people"
              placeholder="John, Mary"
              value={searchPeople}
              onValueChange={setSearchPeople}
              getSuggestions={getPeopleSuggestions}
            />
            <select
              value={peopleLogic()}
              onChange={(e) => setPeopleLogic(e.currentTarget.value)}
            >
              <option value="and">AND</option>
              <option value="or">OR</option>
            </select>
          </div>
          <TopItemPills items={topPeople()} onItemClick={handlePersonClick} />
        </div>
        <div class="field-group">
          <label for="not-people">Exclude people — NOT (comma-separated)</label>
          <AutocompleteInput
            id="not-people"
            placeholder="John, Mary"
            value={notPeople}
            onValueChange={setNotPeople}
            getSuggestions={getPeopleSuggestions}
          />
        </div>
        <div class="field-group">
          <label for="search-name">Search filename (regex)</label>
          <input
            id="search-name"
            type="text"
            placeholder={"vacation.*\\.jpg$"}
            value={searchName()}
            aria-invalid={!!nameError()}
            aria-describedby={nameError() ? "search-name-error" : undefined}
            onInput={(event) => {
              setSearchName(event.currentTarget.value);
              setNameError("");
            }}
          />
          {nameError() && <span id="search-name-error" role="alert">{nameError()}</span>}
        </div>
        <div class="field-group">
          <label for="search-description">Search description (regex)</label>
          <input
            id="search-description"
            type="text"
            placeholder={"birthday|party"}
            value={searchDescription()}
            aria-invalid={!!descriptionError()}
            aria-describedby={descriptionError() ? "search-description-error" : undefined}
            onInput={(event) => {
              setSearchDescription(event.currentTarget.value);
              setDescriptionError("");
            }}
          />
          {descriptionError() && <span id="search-description-error" role="alert">{descriptionError()}</span>}
        </div>
        <div class="field-group">
          <label for="file-type">File type</label>
          <select
            id="file-type"
            value={fileType()}
            onChange={(e) => setFileType(e.currentTarget.value)}
          >
            <option value="any">Any</option>
            <option value="image">Images Only</option>
            <option value="video">Videos Only</option>
          </select>
        </div>
        <div class="field-group">
          <label
            style={{
              display: "flex",
              "align-items": "center",
              gap: "0.5rem",
              cursor: "pointer",
            }}
          >
            <input
              id="untagged-filter"
              type="checkbox"
              checked={showUntagged()}
              onChange={(e) => setShowUntagged(e.currentTarget.checked)}
            />
            <span>Show only untagged photos</span>
          </label>
        </div>
        <div
          style={{
            display: "grid",
            "grid-template-columns": "1fr 1fr",
            gap: "1rem",
            "grid-column": "span 2",
          }}
        >
          <div class="field-group">
            <label for="after-date">Taken after</label>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input
                id="after-date"
                type="date"
                value={afterDate()}
                onInput={(event) => setAfterDate(event.currentTarget.value)}
                style={{ flex: 1 }}
              />
              <input
                type="time"
                value={afterTime()}
                onInput={(event) => setAfterTime(event.currentTarget.value)}
                style={{ flex: 1 }}
              />
            </div>
          </div>
          <div class="field-group">
            <label for="before-date">Taken before</label>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input
                id="before-date"
                type="date"
                value={beforeDate()}
                onInput={(event) => setBeforeDate(event.currentTarget.value)}
                style={{ flex: 1 }}
              />
              <input
                type="time"
                value={beforeTime()}
                onInput={(event) => setBeforeTime(event.currentTarget.value)}
                style={{ flex: 1 }}
              />
            </div>
          </div>
        </div>
        <div
          style={{
            display: "grid",
            "grid-template-columns": "1fr 1fr",
            gap: "1rem",
            "grid-column": "span 2",
          }}
        >
          <div class="field-group">
            <label for="limit">Photos per page</label>
            <input
              id="limit"
              type="range"
              min="10"
              max="1000"
              value={limit()}
              onInput={(e) => setLimit(Number(e.currentTarget.value))}
            />
          </div>
          <p class="limit">Current limit: {limit()}</p>
        </div>
        <div
          style={{
            display: "flex",
            gap: "1rem",
            "flex-wrap": "wrap",
            "grid-column": "span 2",
          }}
        >
          <button type="button" class="primary" onClick={handleSearch}>
            Search
          </button>
          <button type="button" class="ghost" onClick={handleClear}>
            Clear Filters
          </button>
        </div>
      </div>
    </section>
  );
}
