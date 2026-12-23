import { screenElements, type Screen } from "./screens";

export const homeElements = {
  heading: "Заголовок и профиль", play: "Арена", inventory: "Инвентарь",
  market: "Маркет", shop: "Магазин", clubs: "Клубы", profile: "Профиль",
  settings: "Настройки", pass: "FRAKTUM PASS", news: "Новости",
} as const;

export type HomeElementId = keyof typeof homeElements;
export type Variant = "desktop" | "compact";
export type Geometry = { x: number; y: number; width: number; height: number; layer: number; opacity: number; rotation: number };
export type LayoutItem = Geometry & { asset?: string };
export type Scene = Record<string, LayoutItem>;
export type Layout = { schema: 1; desktop: Scene; compact: Scene };

export const assetPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|webp)$/;
const decorationPattern = /^dec-[0-9a-f-]{36}$/;
export const emptyLayout: Layout = { schema: 1, desktop: {}, compact: {} };
export const limits = {
  x: [-4096, 4096], y: [-4096, 4096], width: [16, 4096], height: [16, 4096],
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
  if (layout.schema !== 1 || Object.keys(layout).length !== 3) throw new Error("Неизвестный формат макета");
  const elements = screen === "home" ? homeElements : screenElements[screen];
  for (const variant of ["desktop", "compact"] as const) {
    const scene = layout[variant];
    if (!scene || typeof scene !== "object" || Array.isArray(scene) || Object.keys(scene).length > 40) throw new Error("Недопустимый набор слоёв");
    for (const [id, item] of Object.entries(scene)) {
      if (!item || typeof item !== "object") throw new Error("Недопустимый слой");
      const decoration = decorationPattern.test(id);
      if (decoration ? typeof item.asset !== "string" || !assetPattern.test(item.asset) :
        !Object.hasOwn(elements, id) || Object.hasOwn(item, "asset")) throw new Error("Недопустимый ID или файл");
      if (Object.keys(item).length !== (decoration ? 8 : 7)) throw new Error("Неизвестное свойство слоя");
      for (const field of Object.keys(limits) as Field[]) {
        const n = item[field];
        if (!Number.isInteger(n) || n !== limit(field, n)) throw new Error("Недопустимое значение " + field);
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
  const lower = Math.max(16 / item[field], 16 / item[other]);
  const upper = Math.min(4096 / item[field], 4096 / item[other]);
  const ratio = Math.min(upper, Math.max(lower, snap(value) / item[field]));
  return { ...item, [field]: limit(field, item[field] * ratio), [other]: limit(other, item[other] * ratio) };
}
