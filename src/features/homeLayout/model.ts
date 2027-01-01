import { screenElements, type Screen } from "./screens";

export const homeElements = {
  heading: "Заголовок и профиль", play: "Арена", inventory: "Инвентарь",
  market: "Маркет", shop: "Магазин", clubs: "Клубы", profile: "Профиль",
  settings: "Настройки", pass: "FRAKTUM PASS", news: "Новости (старый макет)",
  "ui-news-v2": "Новости", "ui-social-ranking": "Рейтинг", "ui-social-friends": "Друзья",
} as const;

export type HomeElementId = keyof typeof homeElements;
export type Variant = "desktop" | "compact";
export type Geometry = { x: number; y: number; width: number; height: number; layer: number; opacity: number; rotation: number };
export const fits = ["stretch", "cover", "contain", "repeat"] as const;
export type LayoutItem = Geometry & {
  asset?: string; parent?: string | null; group?: true; locked?: boolean; hidden?: boolean;
  fit?: typeof fits[number]; padding?: number; margin?: number; source?: string;
};
export type Scene = Record<string, LayoutItem>;
export type Layout = { schema: 1 | 2; desktop: Scene; compact: Scene };

export const assetPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|webp)$/;
const decorationPattern = /^dec-[0-9a-f-]{36}$/;
export const nodePattern = /^(?:(?:tx-(?:background|border|before|after)-)?(?:ui-[a-z0-9_.-]{1,146}|[a-z][a-z0-9-]{0,40})|(?:dec|group)-[0-9a-f-]{36})$/;
export const emptyLayout: Layout = { schema: 1, desktop: {}, compact: {} };
export const limits = {
  x: [-4096, 4096], y: [-4096, 4096], width: [1, 4096], height: [1, 4096],
  layer: [-100, 100], opacity: [0, 100], rotation: [-360, 360],
} as const;
export type Field = keyof typeof limits;

export function limit(field: Field, value: number) {
  const [min, max] = limits[field];
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function parseLayout(value: unknown, screen: Screen = "home"): Layout {
  if (!value || typeof value !== "object") throw new Error("Повреждённый макет");
  const layout = value as Layout;
  if (![1, 2].includes(layout.schema) || Object.keys(layout).length !== 3) throw new Error("Неизвестный формат макета");
  const elements = screen === "home" ? homeElements : screenElements[screen];
  for (const variant of ["desktop", "compact"] as const) {
    const scene = layout[variant];
    if (!scene || typeof scene !== "object" || Array.isArray(scene) || Object.keys(scene).length > (layout.schema === 1 ? 40 : 200)) throw new Error("Недопустимый набор слоёв");
    for (const [id, item] of Object.entries(scene)) {
      if (!item || typeof item !== "object") throw new Error("Недопустимый слой");
      const decoration = decorationPattern.test(id);
      const group = id.startsWith("group-");
      if (layout.schema === 1) {
        if (decoration ? typeof item.asset !== "string" || !assetPattern.test(item.asset) :
          !Object.hasOwn(elements, id) || Object.hasOwn(item, "asset")) throw new Error("Недопустимый ID или файл");
        if (Object.keys(item).length !== (decoration ? 8 : 7)) throw new Error("Неизвестное свойство слоя");
      } else {
        const extras = ["asset", "parent", "group", "locked", "hidden", "fit", "padding", "margin", "source"];
        if (!nodePattern.test(id) || !(decoration || group || id.startsWith("ui-") || id.startsWith("tx-") || Object.hasOwn(elements, id)) ||
          Object.keys(item).some(key => !Object.hasOwn(limits, key) && !extras.includes(key))) throw new Error("Неизвестный объект или свойство");
        if ((item.group === true) !== group || (item.group !== undefined && item.group !== true) ||
            (item.asset !== undefined && (!decoration || !assetPattern.test(item.asset))) ||
            (item.source !== undefined && (!decoration || !nodePattern.test(item.source) || /^(dec|group)-/.test(item.source))) ||
            (decoration && Boolean(item.asset) === Boolean(item.source)) ||
            (item.parent != null && (!nodePattern.test(item.parent) || item.parent.startsWith("tx-"))) ||
            (item.fit !== undefined && !fits.includes(item.fit)) ||
            [item.locked, item.hidden].some(value => value !== undefined && typeof value !== "boolean") ||
            [item.padding, item.margin].some(value => value !== undefined && (!Number.isInteger(value) || value < 0 || value > 256))) throw new Error("Недопустимые параметры объекта");
        const seen = new Set([id]);
        let parent = item.parent;
        while (parent) {
          if (seen.has(parent)) throw new Error("Цикл в иерархии");
          seen.add(parent);
          parent = scene[parent]?.parent;
        }
      }
      for (const field of Object.keys(limits) as Field[]) {
        const n = item[field];
        if (!Number.isInteger(n) || n !== limit(field, n) || (layout.schema === 1 && (field === "width" || field === "height") && n < 16)) throw new Error("Недопустимое значение " + field);
      }
    }
  }
  return layout;
}

export function assetPaths(layout: Layout) {
  return [...new Set([...Object.values(layout.desktop), ...Object.values(layout.compact)]
    .flatMap(item => item.asset ? [item.asset] : []))];
}

export type History = { past: Layout[]; layout: Layout; future: Layout[] };
export function editHistory(state: History, action: Layout | "undo" | "redo" | { replace: Layout }): History {
  if (action === "undo") {
    const layout = state.past.at(-1);
    return layout ? { layout, past: state.past.slice(0, -1), future: [state.layout, ...state.future] } : state;
  }
  if (action === "redo") {
    const [layout, ...future] = state.future;
    return layout ? { layout, past: [...state.past, state.layout], future } : state;
  }
  if ("replace" in action) return { past: [], layout: action.replace, future: [] };
  if (JSON.stringify(state.layout) === JSON.stringify(action)) return state;
  return { past: [...state.past.slice(-49), state.layout], layout: action, future: [] };
}

export function resizeItem(item: LayoutItem, axis: "x" | "y", value: number, proportional: boolean, step = 1): LayoutItem {
  const snap = (n: number) => Math.round(n / step) * step;
  const field = axis === "x" ? "width" : "height";
  const other = axis === "x" ? "height" : "width";
  if (!proportional) return { ...item, [field]: limit(field, snap(value)) };
  const lower = Math.max(1 / item[field], 1 / item[other]);
  const upper = Math.min(4096 / item[field], 4096 / item[other]);
  const ratio = Math.min(upper, Math.max(lower, snap(value) / item[field]));
  return { ...item, [field]: limit(field, item[field] * ratio), [other]: limit(other, item[other] * ratio) };
}

export const handles = ["nw", "n", "ne", "w", "e", "sw", "s", "se"] as const;
export type ResizeHandle = typeof handles[number];

export function resizeFromHandle(item: LayoutItem, mode: ResizeHandle, dx: number, dy: number, proportional: boolean, step: number) {
  const hx = mode.includes("w") ? -1 : Number(mode.includes("e"));
  const hy = mode.includes("n") ? -1 : Number(mode.includes("s"));
  const dw = hx * dx, dh = hy * dy;
  let next = item;
  if (proportional) {
    const axis = !hx || (hy && Math.abs(dh / item.height) > Math.abs(dw / item.width)) ? "y" : "x";
    next = resizeItem(item, axis, axis === "x" ? item.width + dw : item.height + dh, true, step);
  } else {
    if (hx) next = resizeItem(next, "x", item.width + dw, false, step);
    if (hy) next = resizeItem(next, "y", item.height + dh, false, step);
  }
  const angle = item.rotation * Math.PI / 180;
  const x = hx < 0 ? item.width - next.width : hx === 0 ? (item.width - next.width) / 2 : 0;
  const y = hy < 0 ? item.height - next.height : hy === 0 ? (item.height - next.height) / 2 : 0;
  return { ...next, x: limit("x", item.x + x * Math.cos(angle) - y * Math.sin(angle)),
    y: limit("y", item.y + x * Math.sin(angle) + y * Math.cos(angle)) };
}
