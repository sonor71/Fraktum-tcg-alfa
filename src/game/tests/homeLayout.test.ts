import { describe, expect, it } from "vitest";
import { assetPaths, editHistory, emptyLayout, parseLayout, resizeItem, resizeFromHandle } from "../../features/homeLayout/model";

const element = { x: 16, y: 32, width: 200, height: 100, layer: 1, rotation: 0, opacity: 100 };

describe("Home layout model", () => {
  it("accepts known elements and immutable image references", () => {
    const asset = "11111111-1111-4111-8111-111111111111.webp";
    const layout = { ...emptyLayout, desktop: {
      play: element, "dec-11111111-1111-4111-8111-111111111111": { ...element, asset },
    } };
    expect(assetPaths(parseLayout(layout))).toEqual([asset]);
  });

  it("rejects unknown elements, executable paths and invalid geometry", () => {
    expect(() => parseLayout({ ...emptyLayout, desktop: { hidden: element } })).toThrow();
    expect(() => parseLayout({ ...emptyLayout, desktop: { news: { ...element, width: 0 } } })).toThrow();
    expect(() => parseLayout({ ...emptyLayout, desktop: {
      "dec-11111111-1111-4111-8111-111111111111": { ...element, asset: "https://example.test/a.png" },
    } })).toThrow();
  });

  it("validates the stable IDs of each screen independently", () => {
    const arena = { ...emptyLayout, desktop: { online: element } };
    expect(parseLayout(arena, "arena")).toEqual(arena);
    expect(() => parseLayout(arena, "market")).toThrow();
    expect(parseLayout({ ...emptyLayout, compact: { actions: element } }, "pack").compact.actions).toEqual(element);
    expect(() => parseLayout({ ...emptyLayout, compact: { actions: element } }, "pass")).toThrow();
  });

  it("preserves the ratio at size limits and supports independent resizing", () => {
    expect(resizeItem(element, "x", 256, false)).toMatchObject({ width: 256, height: 100 });
    expect(resizeItem(element, "y", 300, true, 16)).toMatchObject({ width: 608, height: 304 });
    expect(resizeItem(element, "y", 3000, true)).toMatchObject({ width: 4096, height: 2048 });
  });

  it("resizes from opposite anchors, including proportional corners", () => {
    expect(resizeFromHandle(element, "nw", -25, -10, false, 1)).toMatchObject({
      x: -9, y: 22, width: 225, height: 110,
    });
    expect(resizeFromHandle(element, "se", 40, 4, true, 1)).toMatchObject({ width: 240, height: 120 });
  });

  it("rejects cyclic attachment while preserving V1 layouts", () => {
    const a = "group-11111111-1111-4111-8111-111111111111";
    const b = "group-22222222-2222-4222-8222-222222222222";
    expect(() => parseLayout({ schema: 2, compact: {}, desktop: {
      [a]: { ...element, group: true, parent: b }, [b]: { ...element, group: true, parent: a },
    } })).toThrow("Цикл");
    expect(parseLayout(emptyLayout).schema).toBe(1);
  });

  it("undoes and redoes changes without carrying redo into a new edit", () => {
    const layout = { ...emptyLayout, desktop: { play: element } };
    const initial = { past: [], layout: emptyLayout, future: [] };
    const changed = editHistory(initial, layout);
    const undone = editHistory(changed, "undo");
    expect(undone.layout).toEqual(emptyLayout);
    expect(editHistory(undone, "redo").layout).toEqual(layout);
    expect(editHistory(undone, { ...emptyLayout, compact: layout.desktop }).future).toEqual([]);
  });
});
