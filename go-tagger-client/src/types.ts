export type Photo = {
  ID: number;
  CreatedAt: string;
  UpdatedAt: string;
  DeletedAt: string | null;
  file_path: string;
  file_hash: string;
  thumbnail_path: string | null;
  width: number;
  height: number;
  file_size: number;
  video_duration?: number | null;
  file_type: string;
  taken_at?: string;
  description?: string;
  tags?: Array<{ ID: number; name: string }>;
  people?: Array<{ ID: number; name: string }>;
};

export type PhotoSortField =
  | "added" | "taken" | "people" | "tags" | "dimensions"
  | "size" | "duration" | "tag_count" | "filename";

export type PhotoSort = { field: PhotoSortField; direction: "asc" | "desc" };

export type PhotosResponse = {
  data: Photo[];
  total: number;
  page: number;
  limit: number;
};
