import { createSignal } from "solid-js";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export type GalleryInfo = {
  name: string;
  photo_root: string;
  thumbnail_root: string;
};

const [activeGallery, setActiveGallery] = createSignal<string | null>(null);
let revision = 0;
let initialized = false;
export { activeGallery };

export async function galleryFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const active = activeGallery();
  if (active) headers.set("X-Gallery-Name", encodeURIComponent(active));
  const response = await window.fetch(input, { ...init, headers });
  if (response.status === 409) {
    const body = await response.clone().json().catch(() => null);
    if (body?.gallery_changed) window.dispatchEvent(new Event("gallery-changed"));
  }
  return response;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await window.fetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || `Request failed (${response.status})`);
  }
  return response;
}

export async function listGalleries(): Promise<GalleryInfo[]> {
  const currentRevision = ++revision;
  const response = await request("/api/galleries");
  const data: { galleries: GalleryInfo[]; active: string | null } = await response.json();
  if (revision === currentRevision) {
    const active = data.active || null;
    if (initialized && active !== activeGallery()) {
      window.location.reload();
    } else {
      initialized = true;
      setActiveGallery(active);
    }
  }
  return data.galleries ?? [];
}

export async function createGallery(gallery: GalleryInfo): Promise<void> {
  await request("/api/galleries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(gallery),
  });
}

export async function loadGallery(name: string): Promise<void> {
  ++revision;
  await request("/api/galleries/load", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  ++revision;
  setActiveGallery(name);
}

export async function unloadGallery(): Promise<void> {
  ++revision;
  await request("/api/galleries/unload", {
    method: "POST",
    headers: { "X-Gallery-Name": encodeURIComponent(activeGallery() ?? "") },
  });
  ++revision;
  setActiveGallery(null);
}
