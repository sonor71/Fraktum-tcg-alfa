import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Scene, Variant } from "./model";

export function useHomeLayoutBindings(scene: Scene) {
  const root = useRef<HTMLElement>(null);
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  useLayoutEffect(() => {
    if (!root.current) return;
    const nodes = [...root.current.querySelectorAll<HTMLElement>("[data-home-id]:not([data-home-decoration])")];
    const measure = () => {
      const next = Object.fromEntries(nodes.map(el => [el.dataset.homeId, { width: el.offsetWidth, height: el.offsetHeight }]));
      setSizes(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    const observer = new ResizeObserver(measure);
    nodes.forEach(el => observer.observe(el));
    measure();
    return () => observer.disconnect();
  }, []);
  function bind(id: string) {
    const item = scene[id];
    const size = sizes[id];
    const style: CSSProperties | undefined = item && size ? {
      position: "relative",
      translate: `${item.x}px ${item.y}px`,
      rotate: `${item.rotation}deg`,
      scale: `${item.width / Math.max(1, size.width)} ${item.height / Math.max(1, size.height)}`,
      transformOrigin: "top left",
      zIndex: item.layer,
      opacity: item.opacity / 100,
    } : undefined;
    return { "data-home-id": id, style };
  }
  return { root, bind };
}

const compactQuery = "(max-width: 1050px)";
export function useLayoutVariant() {
  const [variant, setVariant] = useState<Variant>(() => matchMedia(compactQuery).matches ? "compact" : "desktop");
  useEffect(() => {
    const query = matchMedia(compactQuery);
    const update = () => setVariant(query.matches ? "compact" : "desktop");
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return variant;
}

