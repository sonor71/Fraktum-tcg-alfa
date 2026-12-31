import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { PixelStrip } from "./PixelStrip";
import { foilShimmer } from "./sprites";

const imageLayouts = new WeakMap<Element, Set<() => void>>();
let resizeObserver: ResizeObserver | undefined;

function observeLayout(element: Element, update: () => void) {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  resizeObserver ??= new ResizeObserver(entries => {
    const updates = new Set(entries.flatMap(({ target }) => [...(imageLayouts.get(target) ?? [])]));
    updates.forEach(callback => callback());
  });
  let callbacks = imageLayouts.get(element);
  if (!callbacks) {
    callbacks = new Set();
    imageLayouts.set(element, callbacks);
    resizeObserver.observe(element);
  }
  callbacks.add(update);
  return () => {
    callbacks.delete(update);
    if (!callbacks.size) {
      resizeObserver?.unobserve(element);
      imageLayouts.delete(element);
    }
  };
}

/** Keeps the unaltered image element for existing layout rules and the UI editor. */
export default function FoilCardImage({ foil, ...props }: ComponentPropsWithoutRef<"img"> & { foil?: boolean }) {
  const art = useRef<HTMLImageElement>(null);
  const mask = useRef<HTMLSpanElement>(null);
  const synchronize = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    const img = art.current;
    const layer = mask.current;
    if (!img || !layer) return;
    const update = () => {
      const parent = layer.offsetParent;
      if (!img.complete || !img.naturalWidth || !parent || (img.offsetParent !== parent && img.parentElement !== parent)) {
        layer.style.visibility = "hidden";
        return;
      }
      const style = window.getComputedStyle(img);
      const horizontalInset = parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
      const verticalInset = parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
      const contentWidth = parseFloat(style.width) - (style.boxSizing === "border-box"
        ? horizontalInset + parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight) : 0);
      const contentHeight = parseFloat(style.height) - (style.boxSizing === "border-box"
        ? verticalInset + parseFloat(style.borderBottomWidth) + parseFloat(style.paddingBottom) : 0);
      const left = style.position === "absolute" && style.left !== "auto" ? parseFloat(style.left) : img.offsetLeft;
      const top = style.position === "absolute" && style.top !== "auto" ? parseFloat(style.top) : img.offsetTop;
      const spriteWidth = Math.max(contentWidth, contentHeight * foilShimmer.frameWidth / foilShimmer.frameHeight);
      layer.style.setProperty("--foil-width", `${spriteWidth}px`);
      layer.style.setProperty("--foil-height", `${spriteWidth * foilShimmer.frameHeight / foilShimmer.frameWidth}px`);
      Object.assign(layer.style, {
        left: `${left + horizontalInset}px`, top: `${top + verticalInset}px`,
        width: `${contentWidth}px`, height: `${contentHeight}px`, borderRadius: style.borderRadius,
        maskImage: `url(${JSON.stringify(img.currentSrc || img.src)})`,
        maskSize: style.objectFit === "contain" || style.objectFit === "cover" ? style.objectFit : "100% 100%",
        maskPosition: style.objectPosition,
        // A hidden face or tray must also hide an already measured Foil layer.
        visibility: "inherit",
        transform: style.transform, transformOrigin: style.transformOrigin,
        translate: style.translate, rotate: style.rotate, scale: style.scale,
        backfaceVisibility: style.backfaceVisibility, opacity: style.opacity,
        zIndex: style.zIndex === "auto" ? "" : style.zIndex,
      });
    };
    synchronize.current = update;
    update();
    img.addEventListener("load", update);
    img.addEventListener("error", update);
    const stopImage = observeLayout(img, update);
    const stopParent = img.parentElement ? observeLayout(img.parentElement, update) : undefined;
    return () => {
      img.removeEventListener("load", update);
      img.removeEventListener("error", update);
      stopImage();
      stopParent?.();
      synchronize.current = () => undefined;
    };
  }, [foil]);

  useLayoutEffect(() => { synchronize.current(); }, [props.src, props.style, props.className]);

  return <>
    <img {...props} ref={art} data-card-foil={Boolean(foil)} />
    {foil && <span ref={mask} className="frFoilMask" aria-hidden="true"><PixelStrip strip={foilShimmer} opacity={0.42} /></span>}
  </>;
}
