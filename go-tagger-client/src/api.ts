import type { Photo, PhotosResponse, PhotoSort } from "./types";
import { galleryFetch as fetch } from "./galleryState";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

// Triggers a browser download for each photo's original file. Downloads are
// staggered slightly because browsers block/throttle multiple file downloads
// fired synchronously from a single click.
export const downloadPhotos = (
  photos: Pick<Photo, "file_hash" | "file_path">[],
): void => {
  photos.forEach((photo, index) => {
    window.setTimeout(() => {
      const link = document.createElement("a");
      link.href = `${API_BASE}/media/photos/${photo.file_hash}`;
      link.download = photo.file_path.split("/").pop() || photo.file_hash;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }, index * 300);
  });
};

export const fetchPhotos = async (
  page: number,
  limit: number,
  filters?: {
    tags?: string;
    tagsOrAnd?: string;
    notTags?: string;
    people?: string;
    peopleOrAnd?: string;
    notPeople?: string;
    name?: string;
    description?: string;
    fileType?: string;
    beforeDate?: string;
    beforeTime?: string;
    afterDate?: string;
    afterTime?: string;
    untagged?: boolean;
  },
  sorts: PhotoSort[] = [],
  signal?: AbortSignal,
): Promise<PhotosResponse> => {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  if (filters?.tags) params.append("tags", filters.tags);
  if (filters?.tagsOrAnd) params.append("tags_or_and", filters.tagsOrAnd);
  if (filters?.notTags) params.append("not_tags", filters.notTags);
  if (filters?.people) params.append("people", filters.people);
  if (filters?.peopleOrAnd) params.append("people_or_and", filters.peopleOrAnd);
  if (filters?.notPeople) params.append("not_people", filters.notPeople);
  if (filters?.name) params.append("name", filters.name);
  if (filters?.description) params.append("description", filters.description);
  if (filters?.fileType) params.append("file_type", filters.fileType);
  if (filters?.beforeDate) params.append("before_date", filters.beforeDate);
  if (filters?.beforeTime) params.append("before_time", filters.beforeTime);
  if (filters?.afterDate) params.append("after_date", filters.afterDate);
  if (filters?.afterTime) params.append("after_time", filters.afterTime);
  if (filters?.untagged) params.append("untagged", "true");
  if (sorts.length) params.set("sort", sorts.map(({ field, direction }) => `${field}:${direction}`).join(","));

  const res = await fetch(`${API_BASE}/api/photos?${params.toString()}`, { signal });
  if (!res.ok) {
    let message = "Failed to fetch photos";
    try {
      const body = await res.json();
      message = body.error ?? message;
    } catch {
      // ignore JSON parse errors and bubble default message
    }
    throw new Error(message);
  }

  return (await res.json()) as PhotosResponse;
};

export type VideoDurationStatus = { running: boolean; error?: string };

export const getVideoDurationStatus = async (): Promise<VideoDurationStatus> => {
  const res = await fetch(`${API_BASE}/api/video-durations`);
  if (!res.ok) throw new Error("Failed to check video duration scan");
  return res.json() as Promise<VideoDurationStatus>;
};

export const retryVideoDurationScan = async (): Promise<VideoDurationStatus> => {
  const res = await fetch(`${API_BASE}/api/video-durations`, { method: "POST" });
  if (!res.ok) throw new Error("Failed to start video duration scan");
  return res.json() as Promise<VideoDurationStatus>;
};

export const renamePhoto = async (hash: string, filename: string): Promise<string> => {
  const res = await fetch(`${API_BASE}/api/photos/${encodeURIComponent(hash)}/filename`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to rename photo");
  }
  const body: { file_path: string } = await res.json();
  return body.file_path;
};

export const updatePhotoDescription = async (hash: string, description: string): Promise<string> => {
  const res = await fetch(`${API_BASE}/api/photos/${encodeURIComponent(hash)}/description`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ description }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to update description");
  }
  const body: { description: string } = await res.json();
  return body.description;
};

export const triggerIndexing = async (): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/index`, { method: "POST" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to start indexing");
  }
};

export const triggerUpdateIndex = async (): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/index`, { method: "PATCH" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to update index");
  }
};

export const resetAndReindex = async (): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/index`, { method: "DELETE" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to reset and reindex");
  }
};

export const batchTagPhotos = async (
  photoIds: number[],
  tags: string[],
): Promise<void> => {
  await batchUpdatePhotoTags(photoIds, { add: tags });
};

export const batchTagPeople = async (
  photoIds: number[],
  people: string[],
): Promise<void> => {
  await batchUpdatePhotoPeople(photoIds, { add: people });
};

export const batchUpdatePhotoTags = async (
  photoIds: number[],
  changes: { add?: string[]; remove?: string[] },
): Promise<MetadataSnapshot[]> => {
  const add = (changes.add ?? []).map((t) => t.trim()).filter(Boolean);
  const remove = (changes.remove ?? []).map((t) => t.trim()).filter(Boolean);

  const res = await fetch(`${API_BASE}/api/photos/batch/tags`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      photo_ids: photoIds,
      add_tags: add,
      remove_tags: remove,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to batch update photo tags");
  }
  const body: { previous: MetadataSnapshot[] } = await res.json();
  return body.previous;
};

export type MetadataSnapshot = { photo_id: number; names: string[] };

export const batchUpdatePhotoPeople = async (
  photoIds: number[],
  changes: { add?: string[]; remove?: string[] },
): Promise<MetadataSnapshot[]> => {
  const add = (changes.add ?? []).map((p) => p.trim()).filter(Boolean);
  const remove = (changes.remove ?? []).map((p) => p.trim()).filter(Boolean);

  const res = await fetch(`${API_BASE}/api/photos/batch/people`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      photo_ids: photoIds,
      add_people: add,
      remove_people: remove,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to batch update photo people");
  }
  const body: { previous: MetadataSnapshot[] } = await res.json();
  return body.previous;
};

export const getTagSuggestions = async (query: string): Promise<string[]> => {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(
    `${API_BASE}/api/tags/autocomplete?${params.toString()}`,
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to fetch tag suggestions");
  }
  return (await res.json()) as string[];
};

export const getTopTags = async (): Promise<string[]> => {
  const res = await fetch(`${API_BASE}/api/tags`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to fetch top tags");
  }
  return (await res.json()) as string[];
};

export const getPeopleSuggestions = async (
  query: string,
): Promise<string[]> => {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(
    `${API_BASE}/api/people/autocomplete?${params.toString()}`,
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to fetch people suggestions");
  }
  return (await res.json()) as string[];
};

export const getTopPeople = async (): Promise<string[]> => {
  const res = await fetch(`${API_BASE}/api/people`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to fetch top people");
  }
  return (await res.json()) as string[];
};

export const deletePhotos = async (photoIds: number[]): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/photos`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo_ids: photoIds }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to delete photos");
  }
};

export const fetchTrashPhotos = async (
  page: number,
  limit: number,
): Promise<PhotosResponse> => {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  const res = await fetch(`${API_BASE}/api/photos/trash?${params.toString()}`);
  if (!res.ok) {
    let message = "Failed to fetch trash";
    try {
      const body = await res.json();
      message = body.error ?? message;
    } catch {
      // ignore JSON parse errors and bubble default message
    }
    throw new Error(message);
  }

  return (await res.json()) as PhotosResponse;
};

export const restorePhotos = async (photoIds: number[]): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/photos/trash/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo_ids: photoIds }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to restore photos");
  }
};

export const permanentlyDeletePhotos = async (
  photoIds: number[],
): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/photos/trash`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo_ids: photoIds }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to permanently delete photos");
  }
};

export const emptyTrash = async (): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/photos/trash/empty`, {
    method: "DELETE",
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to empty trash");
  }
};

export const getPerfMonitoring = async (): Promise<{ enabled: boolean }> => {
  const res = await fetch(`${API_BASE}/api/perf-monitoring`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.error ?? "Failed to fetch performance monitoring status",
    );
  }
  return (await res.json()) as { enabled: boolean };
};

export const setPerfMonitoring = async (enabled: boolean): Promise<void> => {
  const res = await fetch(`${API_BASE}/api/perf-monitoring`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to set performance monitoring");
  }
};

export const syncMetadataToFiles = async (): Promise<{
  message: string;
  photos_to_sync: number;
}> => {
  const res = await fetch(`${API_BASE}/api/sync-metadata`, {
    method: "POST",
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to sync metadata to files");
  }

  return (await res.json()) as { message: string; photos_to_sync: number };
};

export const importMetadataFromFiles = async (): Promise<{
  message: string;
  photos_scanned: number;
  photos_with_metadata: number;
}> => {
  const res = await fetch(`${API_BASE}/api/import-metadata`, {
    method: "POST",
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to import metadata from files");
  }

  return (await res.json()) as {
    message: string;
    photos_scanned: number;
    photos_with_metadata: number;
  };
};

export const uploadPhotos = async (payload: {
  files: File[];
  folder: string;
  tags?: string;
  people?: string;
}): Promise<{
  uploaded: number;
  skipped: number;
  errors: string[];
}> => {
  const formData = new FormData();
  formData.append("folder", payload.folder);
  if (payload.tags) formData.append("tags", payload.tags);
  if (payload.people) formData.append("people", payload.people);
  payload.files.forEach((file) => formData.append("files", file));

  const res = await fetch(`${API_BASE}/api/photos/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Failed to upload files");
  }

  return (await res.json()) as {
    uploaded: number;
    skipped: number;
    errors: string[];
  };
};



