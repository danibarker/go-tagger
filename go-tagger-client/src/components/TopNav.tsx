import { A, useLocation } from "@solidjs/router";
import { activeGallery, unloadGallery } from "../galleryState";
import { useToast } from "./ToastProvider";

export function TopNav() {
  const location = useLocation();
  const { pushToast } = useToast();

  const unload = async () => {
    try {
      await unloadGallery();
      window.location.assign("/");
    } catch (error) {
      pushToast({ kind: "error", message: error instanceof Error ? error.message : "Could not unload gallery." });
    }
  };

  return (
    <nav class="top-nav">
      <div class="top-nav__brand">
        Go Tagger
        <span class="top-nav__gallery">{activeGallery()}</span>
      </div>
      <div class="top-nav__links">
        <button class="top-nav__unload" type="button" onClick={unload}>Unload Gallery</button>
        <A href="/" classList={{ "is-active": location.pathname === "/" }}>
          Gallery
        </A>
        <A
          href="/trash"
          classList={{ "is-active": location.pathname === "/trash" }}
        >
          Trash
        </A>
        <A
          href="/upload"
          classList={{ "is-active": location.pathname === "/upload" }}
        >
          Upload
        </A>
      </div>
    </nav>
  );
}
