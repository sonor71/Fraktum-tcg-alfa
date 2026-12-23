export type NodeKind = "object" | "image" | "background" | "border" | "before" | "after" | "decoration" | "group";
export type EditableElement = HTMLElement | SVGSVGElement;
export type TreeNode = { id: string; parent: string | null; label: string; kind: NodeKind; element: EditableElement };

function segment(node: EditableElement) {
  const identity = node.dataset.uiKey || node.dataset.cardInstanceId || node.dataset.invInstanceId || node.dataset.cardBaseId || node.getAttribute("data-instance-id") ||
    node.id || node.getAttribute("aria-label") || [node.tagName, node.classList[0]].filter(Boolean).join("-");
  const clean = identity.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  if (!clean || clean === "-") return node.tagName.toLowerCase();
  return compact(clean);
}

// The compact suffix is only needed for long paths. Inputs are semantic DOM keys, never image URLs or text values.
function compact(path: string) {
  if (path.length <= 145) return path;
  let hash = 2166136261;
  for (const char of path) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return path.slice(0, 105) + "-" + (hash >>> 0).toString(36);
}

export function scanTree(root: HTMLElement, textures: true | Set<string>): TreeNode[] {
  const wantsTexture = (id: string) => textures === true || textures.has(id);
  const result: TreeNode[] = [];
  function walk(host: EditableElement, path: string, parent: string | null) {
    const siblings = new Map<string, number>();
    for (const element of host.children) {
      if (!(element instanceof HTMLElement || element instanceof SVGSVGElement) || element.matches("script, style, source, [data-ui-generated], [data-home-decoration]")) continue;
      const name = segment(element);
      const n = (siblings.get(name) ?? 0) + 1;
      siblings.set(name, n);
      const local = path + "/" + name + (n === 1 ? "" : "-" + n);
      const id = element.dataset.homeId ?? element.dataset.layoutId ?? "ui-" + compact(local.slice(1).replaceAll("/", "."));
      const kind = element.tagName === "IMG" ? "image" : "object";
      result.push({ id, parent, kind, element, label: element.dataset.uiLabel || element.getAttribute("aria-label") ||
        (kind === "image" ? element.getAttribute("alt") : null) || (element.childElementCount === 0 ? element.textContent?.trim().slice(0, 45) : null) || name });
      if (wantsTexture(id)) {
        const css = getComputedStyle(element);
        for (const paint of ["background", "border", "before", "after"] as const) {
          const pseudo = paint === "before" || paint === "after" ? getComputedStyle(element, "::" + paint) : null;
          const image = pseudo && pseudo.content !== "none" ? pseudo.backgroundImage :
            paint === "background" ? css.backgroundImage : paint === "border" ? css.borderImageSource : "none";
          if ((image && image !== "none") || element.hasAttribute("data-ui-paint-" + paint)) result.push({ id: "tx-" + paint + "-" + id, parent: id, kind: paint, element,
            label: paint === "background" ? "Текстура фона" : paint === "border" ? "Текстура рамки" : "Текстура ::" + paint });
        }
      }
      if (!(element instanceof SVGSVGElement)) walk(element, element.dataset.uiKey ? "/key/" + name : local, id);
    }
  }
  if (wantsTexture("ui-canvas")) {
    const css = getComputedStyle(root);
    for (const [kind, image] of [["background", css.backgroundImage], ["border", css.borderImageSource]] as const) {
      if ((image && image !== "none") || root.hasAttribute("data-ui-paint-" + kind))
        result.push({ id: "tx-" + kind + "-ui-canvas", parent: null, kind, element: root,
          label: kind === "background" ? "Фон страницы" : "Рамка страницы" });
    }
  }
  walk(root, "", null);
  return result;
}

export function naturalSize(node: EditableElement) {
  return node instanceof SVGSVGElement ? { width: node.width.baseVal.value, height: node.height.baseVal.value } :
    { width: node.offsetWidth, height: node.offsetHeight };
}
