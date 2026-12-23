import type { NodeKind } from "./tree";

export type TreeRow = { id: string; parent: string | null; label: string; kind: NodeKind };

export default function TreePanel({ nodes, selected, select }: {
  nodes: TreeRow[]; selected: string; select: (id: string) => void;
}) {
  const children = new Map<string | null, TreeRow[]>();
  const ids = new Set(nodes.map(node => node.id));
  for (const node of nodes) {
    const parent = ids.has(node.parent ?? "") ? node.parent : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(node);
    children.set(parent, siblings);
  }
  function render(parent: string | null, depth: number) {
    return <ul className="homeEditorTree">{children.get(parent)?.map(node => {
      const button = <button type="button" data-editor-layer={node.id} aria-pressed={selected === node.id}
        title={node.id} onClick={() => select(node.id)}>{node.label}</button>;
      return <li key={node.id}>{children.has(node.id) ?
        <details open={depth < 2}><summary>{button}</summary>{render(node.id, depth + 1)}</details> : button}</li>;
    })}</ul>;
  }
  return render(null, 0);
}
