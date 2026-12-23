import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type PointerEvent, type SyntheticEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SceneBackground from "../../components/SceneBackground";
import Menu from "../../screens/Menu";
import TreePanel, { type TreeRow } from "./TreePanel";
import { naturalSize, scanTree, type TreeNode } from "./tree";
import ScreenCanvas from "./ScreenCanvas";
import { isScreen, packStages, screenElements, screens, type PackStage, type Screen } from "./screens";
import { SurfaceContext } from "./surface";
import { useLayoutVariant } from "./bindings";
import {
  assetPaths, editHistory, emptyLayout, fits, handles, homeElements, limit, limits, parseLayout, resizeFromHandle, resizeItem,
  type Field, type LayoutItem, type ResizeHandle, type Scene,
} from "./model";
import {
  layoutAdmin, layoutImages, publishLayout, publishedLayout, recentLayouts, restoreLayout, uploadLayoutImage,
  type Published, type Revision,
} from "./service";

type Admin = NonNullable<Awaited<ReturnType<typeof layoutAdmin>>>;
const message = (error: unknown) => error instanceof Error ? error.message : "Операция не выполнена";
const fields: Record<Field, string> = {
  x: "X", y: "Y", width: "Ширина", height: "Высота", layer: "Слой", opacity: "Непрозрачность, %", rotation: "Поворот, °",
};
type Draft = Published;
type Handle = "move" | ResizeHandle;
type Drag = { id: string; start: LayoutItem; x: number; y: number; mode: Handle; pointer: number };

function readDraft(key: string, published: Published, screen: Screen): Draft {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    if (raw && Number.isSafeInteger(raw.version) && raw.version >= 0)
      return { version: raw.version, layout: parseLayout(raw.layout, screen) };
  } catch { /* An invalid draft falls back to the current publication. */ }
  return published;
}

export default function HomeLayoutEditor() {
  const [query, setQuery] = useSearchParams();
  const requested = query.get("screen") ?? "home";
  const screen = isScreen(requested) ? requested : "home";
  const [setup, setSetup] = useState<{ admin: Admin; current: Published; screen: Screen }>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function open() {
      const admin = await layoutAdmin();
      if (!admin) throw new Error("Редактор доступен администраторам. Войдите через Fraktum Launcher.");
      const current = await publishedLayout(admin.client, screen);
      if (active) setSetup({ admin, current, screen });
    }
    void open().catch(error => { if (active) setError(message(error)); });
    function closeAccess() {
      if (!active) return;
      setSetup(undefined);
      setError("Не удалось подтвердить права администратора. Откройте редактор снова после проверки подключения к лаунчеру.");
    }
    const timer = window.setInterval(() => {
      void layoutAdmin().then(admin => { if (!admin) closeAccess(); }).catch(closeAccess);
    }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [screen]);
  return setup?.screen === screen ? <Workspace key={screen} admin={setup.admin} current={setup.current} screen={screen}
    changeScreen={next => { setError(""); setQuery(next === "home" ? {} : { screen: next }, { replace: true }); }} /> :
    <section className="homeEditorGate"><h1>FRAKTUM UI Editor</h1>
      <p role="status">{error || "Проверка доступа TatNet…"}</p><Link to="/">На главную</Link>
    </section>;
}

function Workspace({ admin, current, screen, changeScreen }: { admin: Admin; current: Published;
  screen: Screen; changeScreen: (next: Screen) => void }) {
  const { client } = admin;
  const draftKey = (screen === "home" ? "fraktum-home-draft-v1:" : `fraktum-ui-draft-v1:${screen}:`) + admin.userId;
  const elements: Record<string, string> = screen === "home" ? homeElements : screenElements[screen];
  const first = Object.keys(elements)[0];

  const [initial] = useState(() => readDraft(draftKey, current, screen));
  const [version, setVersion] = useState(initial.version);
  const [history, dispatch] = useReducer(editHistory, { past: [], layout: initial.layout, future: [] });
  const variant = useLayoutVariant();
  const scene = history.layout[variant];
  const files = assetPaths(history.layout).sort().join(",");
  const [selected, setSelected] = useState(first);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [stage, setStage] = useState<PackStage>("sealed");
  const [grid, setGrid] = useState(16);
  const [showGrid, setShowGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [proportional, setProportional] = useState(false);
  const [zoom, setZoom] = useState(0.65);
  const [artWidth, setArtWidth] = useState(() => window.innerWidth);
  const [working, setWorking] = useState<{ id: string; item: LayoutItem }>();
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number }>();
  const art = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>(null);
  const registry = useRef<TreeNode[]>([]);
  const [discovered, setDiscovered] = useState<TreeRow[]>([]);
  const rows = new Map(discovered.map(node => [node.id, { ...node }]));
  for (const [id, item] of Object.entries(scene)) {
    if (item.group || item.asset || item.source) rows.set(id, {
      id, parent: item.parent ?? null, kind: item.group ? "group" : "decoration",
      label: item.group ? "Группа" : `Изображение ${id.slice(4, 12)}`,
    });
    else if (rows.has(id) && "parent" in item) rows.get(id)!.parent = item.parent ?? null;
  }
  const picked = rows.get(selected);
  const label = (id: string) => elements[id] ?? rows.get(id)?.label ?? id;
  const root = () => art.current?.querySelector<HTMLElement>("[data-layout-root]");
  const element = useCallback((id = selected) => art.current?.querySelector<HTMLElement>(`[data-ui-visual="${CSS.escape(id)}"]`) ??
    registry.current.find(node => node.id === id)?.element ?? null, [selected]);

  useLayoutEffect(() => {
    const canvas = art.current;
    if (!canvas || preview) return;
    let frame = 0;
    const update = () => {
      const main = canvas.querySelector<HTMLElement>("[data-layout-root]");
      registry.current = main ? scanTree(main, true) : [];
      const next = registry.current.map(({ id, parent, label, kind }) => ({ id, parent, label: elements[id] ?? label, kind }));
      setDiscovered(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const observer = new MutationObserver(records => {
      if (!records.some(record => !(record.target instanceof Element && record.target.closest("[data-ui-generated]")) &&
        [...record.addedNodes, ...record.removedNodes].some(node => !(node instanceof Element && node.hasAttribute("data-ui-generated"))))) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    observer.observe(canvas, { childList: true, subtree: true });
    update();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [screen, preview, stage, variant, elements]);

  const activeScene = useMemo(() => working ? { ...scene, [working.id]: working.item } : scene, [scene, working]);
  const saved = activeScene[selected];

  const item = saved ?? (box ? { x: 0, y: 0, width: limit("width", box.width), height: limit("height", box.height), layer: 0, opacity: 100, rotation: 0 } : undefined);

  useEffect(() => {
    const resize = () => setArtWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(draftKey, JSON.stringify({ version, layout: history.layout })); }
    catch (error) { setStatus(message(error)); }
  }, [draftKey, version, history.layout]);

  useEffect(() => {
    let active = true;
    const refresh = () => layoutImages(client, files ? files.split(",") : [])
      .then(urls => { if (active) setImageUrls(previous => ({ ...previous, ...urls })); })
      .catch(error => { if (active) setStatus(message(error)); });
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 600_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [client, files]);

  useEffect(() => {
    let active = true;
    void recentLayouts(client, undefined, screen).then(rows => { if (active) setRevisions(rows); })
      .catch(error => { if (active) setStatus(message(error)); });
    return () => { active = false; };
  }, [client, version, screen]);

  useLayoutEffect(() => {
    const node = element();
    const host = art.current;
    if (!node || !host) {
      setBox(undefined);
      return;
    }
    const position = () => {
      const target = node.getBoundingClientRect();
      const bounds = host.getBoundingClientRect();
      const next = { left: (target.left - bounds.left) / zoom, top: (target.top - bounds.top) / zoom,
        width: Math.round(target.width / zoom), height: Math.round(target.height / zoom) };
      setBox(previous => previous && Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    position();
    const tick = requestAnimationFrame(position);
    const observer = new ResizeObserver(position);
    observer.observe(node);
    observer.observe(host);
    return () => { cancelAnimationFrame(tick); observer.disconnect(); };
  }, [element, discovered, activeScene, stage, variant, preview, zoom]);

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (preview || busy || /^(INPUT|SELECT|TEXTAREA)$/.test((event.target as HTMLElement)?.tagName)) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      dispatch(event.shiftKey ? "redo" : "undo");
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [preview, busy]);

  function commit(next: Scene) {
    if (Object.keys(next).length > 200) { setStatus("Достигнут лимит слоёв в варианте"); return; }
    dispatch({ ...history.layout, schema: 2, [variant]: JSON.parse(JSON.stringify(next)) });
  }

  function storeItem(id: string, next: LayoutItem) {
    commit({ ...scene, [id]: next });
  }

  function removeSelected() {
    const next = { ...scene };
    delete next[selected];
    commit(next);
    if (item?.asset || item?.source || item?.group) setSelected(first);
  }

  function begin(event: PointerEvent<HTMLDivElement>) {
    if (preview || busy || event.button !== 0 || drag.current) return;
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle as Handle | undefined;
    const visual = target.closest<HTMLElement>("[data-ui-visual]");
    const found = registry.current.find(entry => entry.element === (target instanceof SVGElement ? target.closest("svg") : target) && (event.altKey ? ["background", "border", "before", "after"].includes(entry.kind) : entry.kind === "object" || entry.kind === "image"));
    const id = handle ? selected : visual?.dataset.uiVisual ?? found?.id;
    const node = id ? element(id) : null;
    if (!id || !node) return;
    event.preventDefault();
    setSelected(id);
    if (scene[id]?.locked) return;
    const size = naturalSize(node);
    drag.current = {
      id, start: scene[id] ?? { x: 0, y: 0, width: limit("width", size.width), height: limit("height", size.height), opacity: 100, layer: 0, rotation: 0 },
      x: event.clientX, y: event.clientY, mode: handle ?? "move", pointer: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moved(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer !== event.pointerId) return undefined;
    const dx = (event.clientX - d.x) / zoom;
    const dy = (event.clientY - d.y) / zoom;
    if (Math.hypot(dx, dy) < 2) return undefined;
    const step = snap ? grid : 1;
    const quantize = (value: number) => Math.round(value / step) * step;
    const start = d.start;
    if (d.mode === "move") return { id: d.id, item: { ...start,
      x: limit("x", quantize(start.x + dx)), y: limit("y", quantize(start.y + dy)),
    } };
    const angle = start.rotation * Math.PI / 180;
    return { id: d.id, item: resizeFromHandle(start, d.mode,
      dx * Math.cos(angle) + dy * Math.sin(angle), dy * Math.cos(angle) - dx * Math.sin(angle),
      proportional || event.shiftKey, step) };
  }

  function finish(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    if (event.pointerId !== drag.current?.pointer) return;
    const result = cancelled ? undefined : moved(event);
    drag.current = null;
    setWorking(undefined);
    if (result) storeItem(result.id, result.item);
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try { await operation(); }
    catch (error) { setStatus(message(error)); }
    finally { setBusy(false); }
  }

  function upload(file: File | undefined, replace: boolean) {
    if (!file || (replace && !item?.asset)) return;
    if (!replace && Object.keys(scene).length >= 200) { setStatus("Достигнут лимит слоёв в варианте"); return; }
    void run(async () => {
      const result = await uploadLayoutImage(client, file);
      const id = replace ? selected : `dec-${result.path.split(".")[0]}`;
      const scale = Math.min(1, 320 / Math.max(result.width, result.height));
      const next = replace && item ? item : {
        x: 16, y: 16, width: limit("width", result.width * scale), height: limit("height", result.height * scale),
        opacity: 100, rotation: 0, layer: 10,
      };
      if (result.url) setImageUrls(urls => ({ ...urls, [result.path]: result.url! }));
      storeItem(id, { ...next, asset: result.path });
      setSelected(id);
      setStatus("Изображение загружено");
    });
  }

  function position(id?: string) {
    const base = root()?.getBoundingClientRect();
    const target = id ? element(id)?.getBoundingClientRect() : base;
    return base && target ? { x: (target.left - base.left) / zoom, y: (target.top - base.top) / zoom } : { x: 0, y: 0 };
  }

  function attached(id: string, value: LayoutItem, parent: string | null) {
    const origin = position(id);
    const anchor = position(parent ?? undefined);
    return { ...value, parent, x: limit("x", origin.x - anchor.x), y: limit("y", origin.y - anchor.y) };
  }

  function group() {
    if (!item) return;
    const id = "group-" + crypto.randomUUID();
    commit({ ...scene, [id]: { ...attached(selected, item, null), group: true, layer: 0, rotation: 0,
      asset: undefined, source: undefined, opacity: 100 }, [selected]: { ...item, parent: id, x: 0, y: 0 } } as Scene);
    setSelected(id);
  }

  function ungroup() {
    const next = { ...scene };
    for (const [id, value] of Object.entries(scene)) if (value.parent === selected) next[id] = attached(id, value, item?.parent ?? null);
    delete next[selected];
    commit(next);
    setSelected(first);
  }

  function duplicateGroup() {
    const next = { ...scene };
    function copy(id: string, parentOverride?: string) {
      const current = scene[id];
      const newId = (current.group ? "group-" : "dec-") + crypto.randomUUID();
      next[newId] = parentOverride ? { ...current, parent: parentOverride,
        source: current.group || current.asset ? undefined : current.source ?? id } :
        { ...current, x: limit("x", current.x + 16), y: limit("y", current.y + 16) };
      for (const [child, childItem] of Object.entries(scene)) if (childItem.parent === id) copy(child, newId);
      return newId;
    }
    const groupId = copy(selected);
    if (Object.keys(next).length > 200) { setStatus("Достигнут лимит слоёв в варианте"); return; }
    commit(next);
    setSelected(groupId);
  }

  function duplicate() {
    if (!item) return;
    const value = attached(selected, item, null);
    const id = "dec-" + crypto.randomUUID();
    commit({ ...scene, [id]: { ...value, x: limit("x", value.x + 16), y: limit("y", value.y + 16),
      source: item.asset ? undefined : item.source ?? selected, locked: false } });
    setSelected(id);
  }

  function isChild(id: string) {
    let parent = rows.get(id)?.parent;
    const visited = new Set<string>();
    while (parent && !visited.has(parent)) {
      visited.add(parent);
      if (parent === selected) return true;
      parent = rows.get(parent)?.parent;
    }
    return false;
  }

  function guardCanvas(event: SyntheticEvent) {
    if (preview && (screen === "home" || (event.target as Element).closest("[data-layout-safe]"))) return;
    event.preventDefault();
    event.stopPropagation();
  }

  async function loadPublished() {
    const fresh = await publishedLayout(client, screen);
    dispatch({ replace: fresh.layout });
    setVersion(fresh.version);
    setSelected(first);
  }

  return <section className={preview ? "homeEditor is-preview" : "homeEditor"} aria-label="FRAKTUM UI Editor">
    <header className="homeEditorToolbar">
      <Link to="/">← Главная</Link>
      <h1>FRAKTUM UI Editor</h1>
      <label className="homeEditorScreenPicker">Экран<select aria-label="Экран" value={screen} disabled={busy}
        onChange={event => { if (isScreen(event.target.value)) changeScreen(event.target.value); }}>
        {Object.entries(screens).map(([id, entry]) => <option value={id} key={id}>{entry.title}</option>)}
      </select></label>
      {screen === "pack" && <label className="homeEditorScreenPicker">Стадия<select aria-label="Стадия" value={stage} disabled={busy}
        onChange={event => setStage(event.target.value as PackStage)}>
        {Object.entries(packStages).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select></label>}
      <span>{variant === "desktop" ? "Широкий экран" : "Компактный экран"} · версия {version}</span>
      <button type="button" onClick={() => setPreview(!preview)}>{preview ? "Продолжить правки" : "Предпросмотр"}</button>
      <button type="button" disabled={busy || !history.past.length} onClick={() => dispatch("undo")}>Отмена</button>
      <button type="button" disabled={busy || !history.future.length} onClick={() => dispatch("redo")}>Повтор</button>
      <button type="button" disabled={busy} onClick={() => void run(async () => {
        localStorage.setItem(draftKey, JSON.stringify({ version, layout: history.layout }));
        setStatus("Черновик сохранён на этом устройстве");
      })}>Сохранить черновик</button>
      <button type="button" disabled={busy || preview} onClick={() => void run(async () => {
        const next = await publishLayout(client, version, history.layout, screen);
        setVersion(next);
        setStatus(`Опубликована версия ${next}`);
      })}>Опубликовать</button>
      <span role="status">{status}</span>
    </header>
    {!preview && <aside className="homeEditorHierarchy">
      <h2>Иерархия</h2>
      <TreePanel nodes={[...rows.values()]} selected={selected} select={setSelected} />
      <label>Добавить PNG или WebP<input type="file" accept="image/png,image/webp" disabled={busy} onChange={event => {
        upload(event.currentTarget.files?.[0], false);
        event.currentTarget.value = "";
      }} /></label>
    </aside>}
    <div className="homeEditorViewport">
      <div ref={art} className={preview ? "homeEditorArt" : "homeEditorArt is-editing"}
        style={{ width: artWidth, zoom }}
        onPointerDownCapture={begin}
        onPointerMove={event => { if (drag.current) setWorking(moved(event)); }}
        onPointerUp={finishPointer => finish(finishPointer)}
        onPointerCancel={event => finish(event, true)}
        onLostPointerCapture={event => finish(event, true)}
        onClickCapture={guardCanvas}
        onChangeCapture={guardCanvas}
        onSubmitCapture={guardCanvas}
        onDragStartCapture={guardCanvas}>
        <SceneBackground />
        <SurfaceContext value={{ scene: activeScene, images: imageUrls, editor: true, preview }}>
          {screen === "home" ? <Menu /> : <ScreenCanvas screen={screen} stage={stage} />}
        </SurfaceContext>
        {!preview && <>
          {showGrid && <div className="homeEditorGrid" style={{ backgroundSize: `${grid}px ${grid}px` }} />}
          {box && <div className="homeEditorOutline" style={box} aria-hidden="true">
            {!item?.locked && handles.map(handle => <span key={handle} data-handle={handle} />)}
          </div>}
        </>}
      </div>
    </div>
    {!preview && <aside className="homeEditorInspector">
      <h2>Инспектор</h2>
      <h3>{label(selected)}</h3>
      <fieldset disabled={busy}>
        {item && (Object.keys(fields) as Field[]).map(field => <label key={field}>{fields[field]}
          <input key={item[field]} disabled={item.locked} type="number" defaultValue={item[field]} min={limits[field][0]} max={limits[field][1]}
            onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
            onBlur={event => {
              const value = event.currentTarget.valueAsNumber;
              if (!Number.isFinite(value) || value === item[field]) {
                event.currentTarget.value = String(item[field]);
                return;
              }
              const next = field === "width" || field === "height"
                ? resizeItem(item, field === "width" ? "x" : "y", value, proportional)
                : { ...item, [field]: limit(field, value) };
              event.currentTarget.value = String(next[field]);
              storeItem(selected, next);
            }} />
        </label>)}
        {item && <>
          <label><input type="checkbox" checked={Boolean(item.locked)} onChange={event => storeItem(selected, { ...item, locked: event.target.checked })} /> Заблокировать</label>
          <label><input type="checkbox" checked={Boolean(item.hidden)} disabled={item.locked} onChange={event => storeItem(selected, { ...item, hidden: event.target.checked })} /> Скрыть</label>
          {(["padding", "margin"] as const).map(field => <label key={field}>{field === "padding" ? "Внутренний отступ" : "Внешний отступ"}
            <input type="number" min={0} max={256} disabled={item.locked} key={item[field]} defaultValue={item[field] ?? ""}
              onBlur={event => { if (Number.isFinite(event.target.valueAsNumber)) storeItem(selected, { ...item, [field]: Math.max(0, Math.min(256, Math.round(event.target.valueAsNumber))) }); }}
              onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
          </label>)}
          {picked && <>
            <label>Привязка к объекту<select aria-label="Привязка к объекту" disabled={item.locked} value={"parent" in item ? item.parent ?? "" : picked.parent ?? ""}
              onChange={event => storeItem(selected, attached(selected, item, event.target.value || null))}>
              <option value="">Рабочая область</option>
              {[...rows.values()].filter(node => (node.kind === "object" || (picked.kind !== "object" && node.kind === "group")) && node.id !== selected && !isChild(node.id))
                .map(node => <option value={node.id} key={node.id}>{label(node.id)} · {node.id}</option>)}
            </select></label>
          </>}
          {picked && picked.kind !== "object" && <>
            {picked.kind !== "group" && <>
              <button type="button" disabled={item.locked || item.parent === null} onClick={() => storeItem(selected, attached(selected, item, null))}>Отсоединить оформление</button>
              <label>Режим текстуры<select aria-label="Режим текстуры" disabled={item.locked} value={item.fit ?? ""}
                onChange={event => storeItem(selected, { ...item, fit: event.target.value as LayoutItem["fit"] || undefined })}>
                <option value="">Исходный</option>
                {fits.map((fit, index) => <option value={fit} key={fit}>{["Растянуть", "Заполнить", "Сохранить пропорции", "Повторить"][index]}</option>)}
              </select></label>
              <button type="button" disabled={item.locked} onClick={duplicate}>Дублировать оформление</button>
              <button type="button" disabled={item.locked} onClick={group}>Создать группу</button>
            </>}
            {item.group && <>
              <button type="button" disabled={item.locked} onClick={duplicateGroup}>Дублировать группу</button>
              <button type="button" disabled={item.locked} onClick={ungroup}>Разгруппировать</button>
            </>}
          </>}
        </>}
        <label><input type="checkbox" checked={proportional} onChange={e => setProportional(e.target.checked)} /> Пропорционально</label>
        <label><input type="checkbox" checked={showGrid} onChange={e => setShowGrid(e.target.checked)} /> Показывать сетку</label>
        <label><input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)} /> Привязка</label>
        <label>Шаг сетки<input type="number" min={4} max={128} value={grid}
          onChange={e => setGrid(Math.min(128, Math.max(4, Math.floor(e.target.valueAsNumber) || 4)))} /></label>
        <label>Масштаб вида<input type="range" min={25} max={100} value={zoom * 100} onChange={e => setZoom(Number(e.target.value) / 100)} /></label>
        {item?.asset && <label>Заменить изображение<input type="file" accept="image/png,image/webp" onChange={e => {
          upload(e.currentTarget.files?.[0], true);
          e.currentTarget.value = "";
        }} /></label>}
        <button type="button" disabled={!saved || item?.locked} onClick={item?.group ? ungroup : removeSelected}>{item?.asset || item?.source || item?.group ? "Удалить изображение" : "Сбросить элемент"}</button>
        <button type="button" onClick={() => { commit({}); setSelected(first); }}>Сбросить вариант</button>
        <button type="button" onClick={() => { dispatch(emptyLayout); setSelected(first); }}>Сбросить макет</button>
      </fieldset>
      <h3>Опубликованные версии</h3>
      <select aria-label="Версия для восстановления" value={revision || ""} onChange={e => setRevision(Number(e.target.value))}>
        <option value="">Выбрать версию</option>
        {revisions.map(row => <option key={row.version} value={row.version}>№{row.version} · {new Date(row.created_at).toLocaleString("ru-RU")}{row.restored_from ? ` ↶ №${row.restored_from}` : ""}</option>)}
      </select>
      {revisions.length > 0 && <button type="button" disabled={busy} onClick={() => void run(async () => {
        const rows = await recentLayouts(client, revisions.at(-1)?.version, screen);
        setRevisions(previous => [...previous, ...rows]);
        if (!rows.length) setStatus("Более ранних версий нет");
      })}>Более ранние версии</button>}
      <button type="button" disabled={!revision || busy} onClick={() => {
        if (!window.confirm(`Восстановить версию №${revision} для всех игроков?`)) return;
        void run(async () => {
          const next = await restoreLayout(client, version, revision, screen);
          await loadPublished();
          setStatus(`Восстановление опубликовано как версия ${next}`);
        });
      }}>Восстановить для всех</button>
      <button type="button" disabled={busy} onClick={() => {
        if (window.confirm("Заменить локальный черновик опубликованным макетом?")) void run(loadPublished);
      }}>Загрузить опубликованный</button>
    </aside>}
  </section>;
}
