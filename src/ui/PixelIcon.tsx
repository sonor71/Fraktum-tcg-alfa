type Icon = "bag" | "book" | "chest" | "coin" | "gem" | "hp" | "scroll" | "shield" | "star";

export function PixelIcon({ icon, size = 16 }: { icon: Icon; size?: 16 | 32 }) {
  return <img alt="" aria-hidden="true" className="pixelSpriteIcon" draggable={false}
    width={size} height={size} src={import.meta.env.BASE_URL + `ui/fraktum/icons/icon_${icon}.png`} />;
}
