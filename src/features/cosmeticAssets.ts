export const DEFAULT_BACK = "default-back";
export const DEFAULT_AVATAR = "launcher-avatar";
export const STARTER_FRAME = "pixel-frame-01";
export const STANDARD_BACK_SOURCE = "/cards/card-back.png";

export const CARD_BACKS = [
  ["black-sun", "Black Sun", "Чёрное солнце"],
  ["crimson-dragon", "Crimson Dragon", "Багровый дракон"],
  ["curse-of-the-abyss", "Curse of the Abyss", "Проклятие Бездны"],
  ["energy-core", "Energy Core", "Энергетическое ядро"],
  ["eternal-frost", "Eternal Frost", "Вечный мороз"],
  ["fracture-of-creation", "Fracture of Creation", "Разлом мироздания"],
  ["heart-of-the-volcano", "Heart of the Volcano", "Сердце вулкана"],
  ["pharaohs-seal", "Pharaohs Seal", "Печать фараона"],
  ["royal-relic", "Royal Relic", "Королевская реликвия"],
  ["tree-of-eternity", "Tree of Eternity", "Древо вечности"],
] as const;

export function cardBackSource(id?: string | null) {
  const match = CARD_BACKS.find(item => item[0] === id);
  return match ? "/cards/backs/" + encodeURIComponent("card-back " + match[1] + ".png") : STANDARD_BACK_SOURCE;
}
export function fallbackCardBack(event: { currentTarget: HTMLImageElement }) {
  const image = event.currentTarget;
  if (!image.src.endsWith(STANDARD_BACK_SOURCE)) image.src = STANDARD_BACK_SOURCE;
}
