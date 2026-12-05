import { Router, Route } from "@solidjs/router";
import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { GalleryPage } from "./pages/GalleryPage";
import { TrashPage } from "./pages/TrashPage";
import { UploadPage } from "./pages/UploadPage";
import { activeGallery, createGallery, listGalleries, loadGallery } from "./galleryState";
import type { GalleryInfo } from "./galleryState";
import "./App.css";

function App() {
  const [galleries, setGalleries] = createSignal<GalleryInfo[]>([]);
  const [ready, setReady] = createSignal(false);
  const [creating, setCreating] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [connectionError, setConnectionError] = createSignal("");
  const [name, setName] = createSignal("");
  const [photoRoot, setPhotoRoot] = createSignal("");
  const [thumbnailRoot, setThumbnailRoot] = createSignal("");

  const refresh = async () => {
    try {
      setGalleries(await listGalleries());
      setConnectionError("");
      setReady(true);
    } catch (err) {
      setConnectionError(err instanceof Error ? err.message : "Could not load galleries.");
    }
  };

  onMount(() => {
    void refresh();
    const changed = () => { void refresh(); };
    window.addEventListener("gallery-changed", changed);
    const timer = window.setInterval(changed, 5000);
    onCleanup(() => {
      window.removeEventListener("gallery-changed", changed);
      window.clearInterval(timer);
    });
  });

  const load = async (galleryName: string) => {
    setBusy(true);
    setError("");
    try {
      window.history.replaceState(null, "", "/");
      await loadGallery(galleryName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load gallery.");
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: SubmitEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createGallery({ name: name(), photo_root: photoRoot(), thumbnail_root: thumbnailRoot() });
      setCreating(false);
      setName("");
      setPhotoRoot("");
      setThumbnailRoot("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create gallery.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={ready()} fallback={<main class="app-shell"><h1>Go Tagger</h1><p role="alert">{connectionError() || "Loading galleries..."}</p><Show when={connectionError()}><button onClick={refresh}>Retry</button></Show></main>}>
      <Show when={activeGallery()} keyed fallback={
        <main class="app-shell gallery-picker">
          <h1>Go Tagger</h1>
          <Show when={connectionError()}><p role="alert" class="gallery-picker__error">{connectionError()}</p></Show>
          <Show when={error()}><p role="alert" class="gallery-picker__error">{error()}</p></Show>
          <Show when={creating()} fallback={
            <section>
              <div class="gallery-picker__heading">
                <h2>Existing Galleries</h2>
                <button class="gallery-picker__new" type="button" onClick={() => setCreating(true)}>New Gallery</button>
              </div>
              <div class="gallery-picker__list">
                <Show when={galleries().length} fallback={<p>No galleries yet. Create one to get started.</p>}>
                  <For each={galleries()}>{(gallery) => (
                    <button class="gallery-picker__card" type="button" disabled={busy()} onClick={() => load(gallery.name)}>
                      <img src={`${import.meta.env.VITE_API_BASE ?? ""}/api/galleries/cover?name=${encodeURIComponent(gallery.name)}`} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />
                      <span>{gallery.name}</span>
                    </button>
                  )}</For>
                </Show>
              </div>
            </section>
          }>
            <section>
              <h2>New Gallery</h2>
              <form class="gallery-picker__form" onSubmit={create}>
                <label>Path to images<input type="text" required value={photoRoot()} onInput={(event) => setPhotoRoot(event.currentTarget.value)} placeholder="/absolute/path/to/photos" /></label>
                <label>Path to thumbnails<input type="text" required value={thumbnailRoot()} onInput={(event) => setThumbnailRoot(event.currentTarget.value)} placeholder="/absolute/path/to/thumbnails" /></label>
                <div class="gallery-picker__form-bottom">
                  <label>Gallery name (database name)<input type="text" required value={name()} onInput={(event) => setName(event.currentTarget.value)} /></label>
                  <div class="gallery-picker__actions">
                    <button class="cancel" type="button" disabled={busy()} onClick={() => { setCreating(false); setError(""); }}>Cancel</button>
                    <button class="success" type="submit" disabled={busy()}>{busy() ? "Creating..." : "Create Gallery"}</button>
                  </div>
                </div>
              </form>
            </section>
          </Show>
        </main>
      }>
        {(_gallery) => (
          <>
            <Show when={connectionError()}><p role="alert" class="app-shell gallery-picker__error">{connectionError()}</p></Show>
            <Router>
              <Route path="/" component={GalleryPage} />
              <Route path="/trash" component={TrashPage} />
              <Route path="/upload" component={UploadPage} />
            </Router>
          </>
        )}
      </Show>
    </Show>
  );
}

export default App;
