import { useLayoutSurface } from "./surface";

export default function Decorations() {
  const surface = useLayoutSurface();
  if (!surface) return null;
  const editing = surface.editor && !surface.preview;
  return Object.entries(surface.scene).map(([id, item]) => item.asset && (editing || surface.images[item.asset]) ? (
    <span key={id} data-layout-id={id} data-home-decoration="" aria-hidden="true"
      style={{ position: "absolute", left: item.x, top: item.y, width: item.width, height: item.height,
        rotate: `${item.rotation}deg`, transformOrigin: "top left", zIndex: item.layer,
        opacity: editing && !surface.images[item.asset] ? 1 : item.opacity / 100,
        pointerEvents: editing ? "auto" : "none" }}>
      {surface.images[item.asset] && <img src={surface.images[item.asset]} alt="" draggable={false} />}
    </span>
  ) : null);
}
