import { createContext, useCallback, useContext, useLayoutEffect, useState } from "react";
import type { LayoutItem, Scene } from "./model";
import { naturalSize, scanTree, type EditableElement, type TreeNode } from "./tree";

export const SurfaceContext = createContext<{ scene: Scene; images: Record<string, string>; editor?: boolean; preview?: boolean } | null>(null);
export const useLayoutSurface = () => useContext(SurfaceContext);

const isPaint = (kind?: TreeNode["kind"]) => kind === "background" || kind === "border" || kind === "before" || kind === "after";
const sizing = { stretch: "100% 100%", cover: "cover", contain: "contain", repeat: "auto" } as const;

export function useLayoutRoot() {
  const surface = useLayoutSurface();
  const scene = surface?.scene;
  const images = surface?.images;
  const selecting = surface?.editor && !surface.preview;
  const active = Boolean(scene && Object.keys(scene).length);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const ref = useCallback((element: HTMLElement | null) => { setHost(element); }, []);
  useLayoutEffect(() => {
    if (!host || !scene || !images || !active) return;
    let frame = 0;
    const cleanup: (() => void)[] = [];
    function apply(node: EditableElement, values: Record<string, string>) {
      for (const [key, value] of Object.entries(values)) {
        const previous = node.style.getPropertyValue(key);
        const priority = node.style.getPropertyPriority(key);
        node.style.setProperty(key, value, "important");
        cleanup.push(() => previous ? node.style.setProperty(key, previous, priority) : node.style.removeProperty(key));
      }
    }
    function mark(el: EditableElement, name: string) {
      el.setAttribute(name, "");
      cleanup.push(() => el.removeAttribute(name));
    }
    function clear() { while (cleanup.length) cleanup.pop()?.(); }
    function sync() {
      if (!host || !scene || !images) return;
      clear();
      const textureOwners = new Set<string>();
      for (const [id, item] of Object.entries(scene)) {
        const owner = /^tx-(?:background|border|before|after)-(.+)$/.exec(item.source ?? id)?.[1];
        if (owner) textureOwners.add(owner);
      }
      const nodes = new Map(scanTree(host, textureOwners).map(node => [node.id, node]));
      // Published coordinates from earlier menu layouts must not move or scale grid cells.
      // Keep other screens and decorations editable and retain the original layout document.
      const fixed = host.querySelector(".coreMenuRightColumn");
      const inMenuGrid = (node: TreeNode) => fixed && (fixed.contains(node.element) || node.element.contains(fixed));
      const origin = host.getBoundingClientRect();
      const zoom = origin.width / (host.offsetWidth || 1) || 1;
      const overlays = new Map<string, HTMLElement>();
      const generated = new Set<string>();
      const layer = document.createElement("div");
      layer.dataset.uiGenerated = "";
      layer.className = "uiVisualLayer";
      function rect(el: EditableElement) {
        const box = el.getBoundingClientRect();
        return { x: (box.left - origin.left) / zoom, y: (box.top - origin.top) / zoom };
      }
      function paint(source: TreeNode, target: HTMLElement, item: LayoutItem) {
        const fit = item.fit;
        const el = source.element;
        const css = getComputedStyle(el, source.kind === "before" || source.kind === "after" ? "::" + source.kind : null);
        if (source.kind === "image" && el instanceof HTMLImageElement) {
          target.style.backgroundImage = `url(${JSON.stringify(el.currentSrc || el.src)})`;
          target.style.backgroundSize = fit ? sizing[fit] : css.objectFit === "fill" ? "100% 100%" : css.objectFit;
          target.style.backgroundRepeat = fit === "repeat" ? "repeat" : "no-repeat";
          target.style.backgroundPosition = css.objectPosition;
        } else if (source.kind === "border") {
          target.style.border = [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].join(" ");
          target.style.borderStyle = "solid";
          target.style.borderColor = "transparent";
          target.style.borderImage = css.borderImage;
          if (fit) target.style.borderImageRepeat = fit === "repeat" ? "repeat" : "stretch";
        } else {
          target.style.backgroundImage = css.backgroundImage;
          target.style.backgroundSize = fit ? sizing[fit] : css.backgroundSize;
          target.style.backgroundRepeat = fit ? fit === "repeat" ? "repeat" : "no-repeat" : css.backgroundRepeat;
          target.style.backgroundPosition = css.backgroundPosition;
          target.style.backgroundOrigin = css.backgroundOrigin;
          target.style.backgroundClip = css.backgroundClip;
          target.style.borderRadius = css.borderRadius;
          target.style.borderWidth = css.borderWidth;
          target.style.borderStyle = css.borderStyle;
          target.style.borderColor = "transparent";
          const pixels = /^(-?[\d.]+)px (-?[\d.]+)px$/;
          const atlasSize = pixels.exec(css.backgroundSize);
          const atlasPosition = pixels.exec(css.backgroundPosition);
          const size = naturalSize(el);
          if (atlasSize && atlasPosition && size.width && size.height) {
            const tile = document.createElement("span");
            const x = item.width / size.width, y = item.height / size.height;
            const ratio = fit === "cover" ? Math.max(x, y) : fit === "contain" ? Math.min(x, y) : null;
            Object.assign(tile.style, {
              position: "absolute", left: ratio ? (item.width - size.width * ratio) / 2 + "px" : "0",
              top: ratio ? (item.height - size.height * ratio) / 2 + "px" : "0",
              width: size.width + "px", height: size.height + "px",
              backgroundImage: css.backgroundImage, backgroundSize: css.backgroundSize,
              backgroundPosition: css.backgroundPosition, backgroundRepeat: css.backgroundRepeat,
              transformOrigin: "top left", scale: `${ratio ?? x} ${ratio ?? y}`,
            });
            target.style.backgroundImage = "none";
            target.style.overflow = "hidden";
            target.append(tile);
          }
        }
      }
      const anchored = new Map<string, { el: EditableElement; item: LayoutItem }>();
      for (const [id, item] of Object.entries(scene)) {
        const node = nodes.get(id);
        if (!node || inMenuGrid(node) || isPaint(node.kind) || (node.kind === "image" && ("parent" in item || item.fit === "repeat"))) continue;
        const el = node.element;
        const values: Record<string, string> = {
          translate: "parent" in item ? "none" : `${item.x}px ${item.y}px`, rotate: item.rotation + "deg", "transform-origin": "top left",
          "z-index": String(item.layer), opacity: String(item.opacity / 100),
        };
        const style = getComputedStyle(el);
        if (style.position === "static") values.position = "relative";
        if (style.display === "inline" && el instanceof HTMLElement && node.kind !== "image") values.display = "inline-block";
        if (item.padding !== undefined) values.padding = item.padding + "px";
        if (item.margin !== undefined) values.margin = item.margin + "px";
        if (item.hidden) { values.visibility = "hidden"; values["pointer-events"] = "none"; }
        if (item.fit && node.kind === "image") values["object-fit"] = item.fit === "stretch" || item.fit === "repeat" ? "fill" : item.fit;
        apply(el, values);
        if ("parent" in item) anchored.set(id, { el, item });
        const size = naturalSize(el);
        apply(el, { scale: `${item.width / Math.max(1, size.width)} ${item.height / Math.max(1, size.height)}` });
      }
      const positioned = new Set<string>();
      function anchor(id: string) {
        const binding = anchored.get(id);
        if (!binding || positioned.has(id)) return;
        positioned.add(id);
        const { item, el } = binding;
        if (item.parent) anchor(item.parent);
        const parent = item.parent ? nodes.get(item.parent)?.element : host;
        if (!parent || !el.parentElement) return;
        const target = rect(parent);
        const start = rect(el);
        const parentBox = el.parentElement.getBoundingClientRect();
        const scaleX = parentBox.width / (el.parentElement.offsetWidth || 1) / zoom || 1;
        const scaleY = parentBox.height / (el.parentElement.offsetHeight || 1) / zoom || 1;
        apply(el, { translate: `${(target.x + item.x - start.x) / scaleX}px ${(target.y + item.y - start.y) / scaleY}px` });
      }
      anchored.forEach((_, id) => anchor(id));
      const suppress: (() => void)[] = [];
      function visual(id: string): HTMLElement | undefined {
        if (!scene || !host || !images) return undefined;
        if (generated.has(id)) return overlays.get(id);
        generated.add(id);
        const item = scene[id];
        const node = nodes.get(id);
        const source = item.source ? nodes.get(item.source) : node;
        if (node && inMenuGrid(node)) return undefined;
        if (!item.group && !item.asset && !source) return undefined;
        if (item.asset && !images[item.asset] && !selecting) return undefined;
        const el = document.createElement("span");
        const parent = item.parent;
        const parentOverlay = parent && scene[parent]?.group ? visual(parent) : undefined;
        const parentNode = parent ? nodes.get(parent)?.element : undefined;
        const ownPaint = !("parent" in item) && node && isPaint(node.kind) && node.element !== host;
        const legacyHome = item.asset && !("parent" in item) ? host.querySelector<HTMLElement>(".coreMenuLayout") : null;
        const p = ownPaint || parentOverlay ? { x: 0, y: 0 } :
          parentNode ? rect(parentNode) : node?.kind === "image" && !("parent" in item) ? rect(node.element) : legacyHome ? rect(legacyHome) : { x: 0, y: 0 };
        const clone = !item.group && (item.source || node?.kind === "image" || isPaint(node?.kind));
        if (clone && source) paint(source, el, item);
        if (item.asset && images[item.asset]) {
          el.dataset.homeDecoration = "";
          if (item.fit === "repeat") {
            el.style.backgroundImage = `url(${JSON.stringify(images[item.asset])})`;
            el.style.backgroundRepeat = "repeat";
          } else {
            const img = document.createElement("img");
            img.src = images[item.asset];
            img.alt = "";
            img.draggable = false;
            img.style.objectFit = item.fit === "cover" || item.fit === "contain" ? item.fit : "fill";
            el.append(img);
          }
        }
        el.dataset.uiVisual = id;
        el.className = "uiVisual";
        el.setAttribute("aria-hidden", "true");
        Object.assign(el.style, {
          left: p.x + item.x + "px", top: p.y + item.y + "px", width: item.width + "px", height: item.height + "px",
          rotate: item.rotation + "deg", zIndex: String(ownPaint && item.layer === 0 ? -1 : item.layer), opacity: String(item.opacity / 100),
          padding: (item.padding ?? 0) + "px", margin: (item.margin ?? 0) + "px",
          visibility: item.hidden ? "hidden" : "inherit",
          pointerEvents: selecting ? "auto" : "none",
          outline: selecting && item.group ? "1px dashed #a5b8ce" : "",
        });
        if (ownPaint) {
          const owner = node.element;
          if (getComputedStyle(owner).position === "static") apply(owner, { position: "relative" });
          apply(owner, { isolation: "isolate" });
          owner.prepend(el);
          el.dataset.uiGenerated = "";
          cleanup.push(() => el.remove());
        } else (parentOverlay ?? layer).append(el);
        overlays.set(id, el);
        if (node?.kind === "background") suppress.push(() => { mark(node.element, "data-ui-paint-background"); apply(node.element, { "background-image": "none" }); });
        if (node?.kind === "border") suppress.push(() => { mark(node.element, "data-ui-paint-border"); apply(node.element, { "border-image-source": "none", "border-color": "transparent" }); });
        if (node?.kind === "before" || node?.kind === "after") suppress.push(() => mark(node.element, "data-ui-paint-" + node.kind));
        if (node?.kind === "image" && ("parent" in item || item.fit === "repeat")) suppress.push(() => apply(node.element, { opacity: "0" }));
        return el;
      }
      for (const [id, item] of Object.entries(scene)) {
        const kind = nodes.get(id)?.kind;
        if (item.asset || item.source || item.group || isPaint(kind) || (kind === "image" && ("parent" in item || item.fit === "repeat"))) visual(id);
      }
      if (layer.childElementCount) {
        if (getComputedStyle(host).position === "static") apply(host, { position: "relative" });
        host.append(layer);
        cleanup.push(() => layer.remove());
      }
      suppress.forEach(fn => fn());
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    }
    const observer = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element && record.target.closest("[data-ui-generated]")) &&
        [...record.addedNodes, ...record.removedNodes].some(node => !(node instanceof Element && node.hasAttribute("data-ui-generated"))))) schedule();
    });
    observer.observe(host, { childList: true, subtree: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(host);
    window.addEventListener("resize", schedule);
    const imageLoaded = (event: Event) => { if (!(event.target instanceof Element && event.target.closest("[data-ui-generated]"))) schedule(); };
    host.addEventListener("load", imageLoaded, true);
    sync();
    return () => {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", schedule);
      host.removeEventListener("load", imageLoaded, true);
      cancelAnimationFrame(frame);
      clear();
    };
  }, [host, scene, images, active, selecting]);
  return active ? ref : undefined;
}
