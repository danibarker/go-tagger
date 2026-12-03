import { onCleanup, onMount } from "solid-js";
import type { JSX } from "solid-js";

export function FloatingSurface(props: {
  x: number;
  y: number;
  class: string;
  role?: "menu";
  ariaLabel?: string;
  focusFirst?: boolean;
  onKeyDown?: JSX.EventHandler<HTMLDivElement, KeyboardEvent>;
  children: JSX.Element;
}) {
  let element!: HTMLDivElement;

  onMount(() => {
    const reposition = () => {
      const rect = element.getBoundingClientRect();
      element.style.left = `${Math.max(8, Math.min(props.x, window.innerWidth - rect.width - 8))}px`;
      element.style.top = `${Math.max(8, Math.min(props.y, window.innerHeight - rect.height - 8))}px`;
    };
    const observer = new ResizeObserver(reposition);
    observer.observe(element);
    window.addEventListener("resize", reposition);
    reposition();
    if (props.focusFirst) element.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener("resize", reposition);
    });
  });

  return (
    <div ref={element} class={props.class} role={props.role} aria-label={props.ariaLabel} onKeyDown={props.onKeyDown}>
      {props.children}
    </div>
  );
}
