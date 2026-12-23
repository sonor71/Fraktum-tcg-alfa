import { useEffect, useLayoutEffect, useReducer, useRef, useState, type PointerEvent, type SyntheticEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SceneBackground from "../../components/SceneBackground";
import Menu from "../../screens/Menu";
import ScreenCanvas from "./ScreenCanvas";
import { isScreen, packStages, screenElements, screens, type PackStage, type Screen } from "./screens";
import { SurfaceContext } from "./surface";
import { useLayoutVariant } from "./bindings";
import {
  assetPaths, editHistory, emptyLayout, homeElements, limit, limits, parseLayout, resizeItem,
  type Field, type LayoutItem, type Scene,
} from "./model";
import {
  layoutAdmin, layoutImages, publishLayout, publishedLayout, recentLayouts, restoreLayout, uploadLayoutImage,
  type Published, type Revision,
} from "./service";

type Admin = NonNullable<Awaited<ReturnType<typeof layoutAdmin>>>;
const message = (error: unknown) => error instanceof Error ? error.message : "Операция не выполнена";
const nodeSelector = "[data-home-id], [data-layout-id]";
const nodeId = (node: HTMLElement | null | undefined) => node?.dataset.homeId ?? node?.dataset.layoutId;
const selectedNode = (root: HTMLElement | null, id: string) =>
  root?.querySelector<HTMLElement>(`[data-home-id="${id}"], [data-layout-id="${id}"]`);
const fields: Record<Field, string> = {
  x: "X", y: "Y", width: "Ширина", height: "Высота", layer: "Слой", opacity: "Непрозрачность, %", rotation: "Поворот, °",
};
type Draft = Published;
type Handle = "move" | "x" | "y" | "scale";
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
  const label = (id: string) => elements[id] ?? `Изображение ${id.slice(4, 12)}`;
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

  const activeScene = working ? { ...scene, [working.id]: working.item } : scene;
  const saved = activeScene[selected];
  const element = () => selectedNode(art.current, selected);
  const item = saved ?? (box ? { x: 0, y: 0, width: box.width, height: box.height, layer: 0, opacity: 100, rotation: 0 } : undefined);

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
    const node = selectedNode(art.current, selected);
    const host = art.current;
    if (!node || !host) {
      setBox(undefined);
      return;
    }
    const position = () => {
      const target = node.getBoundingClientRect();
      const bounds = host.getBoundingClientRect();
      setBox({ left: (target.left - bounds.left) / zoom, top: (target.top - bounds.top) / zoom,
        width: Math.round(target.width / zoom), height: Math.round(target.height / zoom) });
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(node);
    observer.observe(host);
    return () => observer.disconnect();
  }, [selected, working, scene, zoom, variant, preview, stage]);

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
    dispatch({ ...history.layout, [variant]: next });
  }

  function storeItem(id: string, next: LayoutItem) {
    commit({ ...scene, [id]: next });
  }

  function removeSelected() {
    const next = { ...scene };
    delete next[selected];
    commit(next);
    if (item?.asset) setSelected(first);
  }

  function begin(event: PointerEvent<HTMLDivElement>) {
    if (preview || busy || event.button !== 0 || drag.current) return;
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>("[data-handle]")?.dataset.handle as Handle | undefined;
    const node = handle ? element() : target.closest<HTMLElement>(nodeSelector);
    const id = nodeId(node);
    if (!id || !node) return;
    event.preventDefault();
    setSelected(id);
    drag.current = {
      id, start: scene[id] ?? { x: 0, y: 0, width: node.offsetWidth, height: node.offsetHeight, opacity: 100, layer: 0, rotation: 0 },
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
    const locked = proportional || event.shiftKey || d.mode === "scale";
    const axis = d.mode === "y" || (d.mode === "scale" && Math.abs(dy / start.height) > Math.abs(dx / start.width)) ? "y" : "x";
    return { id: d.id, item: resizeItem(start, axis, axis === "x" ? start.width + dx : start.height + dy, locked, step) };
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
    if (!replace && Object.keys(scene).length >= 40) { setStatus("Достигнут лимит слоёв в варианте"); return; }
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
      <ul>{[...Object.keys(elements), ...Object.keys(scene).filter(id => id.startsWith("dec-"))].map(id =>
        <li key={id}><button type="button" data-editor-layer={id} aria-pressed={selected === id} onClick={() => setSelected(id)}>{label(id)}</button></li>
      )}</ul>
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
        {screen === "home" ? <Menu scene={activeScene} images={imageUrls} editing={!preview} /> :
          <SurfaceContext value={{ scene: activeScene, images: imageUrls, editor: true, preview }}>
            <ScreenCanvas screen={screen} stage={stage} />
          </SurfaceContext>}
        {!preview && <>
          {showGrid && <div className="homeEditorGrid" style={{ backgroundSize: `${grid}px ${grid}px` }} />}
          {box && <div className="homeEditorOutline" style={box} aria-hidden="true">
            <span data-handle="x" /><span data-handle="y" /><span data-handle="scale" />
          </div>}
        </>}
      </div>
    </div>
    {!preview && <aside className="homeEditorInspector">
      <h2>Инспектор</h2>
      <h3>{label(selected)}</h3>
      <fieldset disabled={busy}>
        {item && (Object.keys(fields) as Field[]).map(field => <label key={field}>{fields[field]}
          <input key={item[field]} type="number" defaultValue={item[field]} min={limits[field][0]} max={limits[field][1]}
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
        <button type="button" disabled={!saved} onClick={removeSelected}>{item?.asset ? "Удалить изображение" : "Сбросить элемент"}</button>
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
