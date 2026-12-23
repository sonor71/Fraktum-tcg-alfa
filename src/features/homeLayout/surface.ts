import { createContext, useCallback, useContext, useLayoutEffect, useState } from "react";
import type { Scene } from "./model";

export const SurfaceContext = createContext<{ scene: Scene; images: Record<string, string>; editor?: boolean; preview?: boolean } | null>(null);
export const useLayoutSurface = () => useContext(SurfaceContext);

const properties = ["x", "y", "sx", "sy", "rotation", "opacity", "layer"] as const;

/** Only observe authored sections. React and CSS keep ownership of gameplay and animation. */
export function useLayoutRoot() {
  const surface = useLayoutSurface();
  const scene = surface?.scene;
  const geometry = scene && Object.values(scene).some(item => !item.asset);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const ref = useCallback((element: HTMLElement | null) => { setHost(element); }, []);
  useLayoutEffect(() => {
    if (!host || !geometry) return;
    let frame = 0;
    const active = new Set<HTMLElement>();
    function clear(node: HTMLElement) {
      node.removeAttribute("data-layout-applied");
      node.removeAttribute("data-layout-static");
      properties.forEach(name => node.style.removeProperty("--layout-" + name));
    }
    function sync() {
      if (!host) return;
      const next = new Set<HTMLElement>();
      for (const node of host.querySelectorAll<HTMLElement>("[data-layout-id]:not([data-home-decoration])")) {
        const item = scene?.[node.dataset.layoutId!];
        if (!item || item.asset) continue;
        next.add(node);
        if (!active.has(node)) {
          if (getComputedStyle(node).position === "static") node.setAttribute("data-layout-static", "");
          size.observe(node);
          active.add(node);
        }
        const values = {
          x: item.x + "px", y: item.y + "px", rotation: item.rotation + "deg", layer: String(item.layer),
          sx: String(item.width / Math.max(1, node.offsetWidth)), sy: String(item.height / Math.max(1, node.offsetHeight)),
          opacity: String(item.opacity / 100),
        };
        for (const name of properties) node.style.setProperty("--layout-" + name, values[name]);
        node.setAttribute("data-layout-applied", "");
      }
      for (const node of active) {
        if (next.has(node)) continue;
        size.unobserve(node);
        clear(node);
        active.delete(node);
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    }
    const size = new ResizeObserver(schedule);
    const mutations = new MutationObserver(schedule);
    mutations.observe(host, { childList: true, subtree: true });
    sync();
    return () => {
      mutations.disconnect();
      size.disconnect();
      cancelAnimationFrame(frame);
      active.forEach(clear);
    };
  }, [host, scene, geometry]);
  return geometry ? ref : undefined;
}
