import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import PassportArtwork from "../components/CardPassport/PassportArtwork";
import { CardBack } from "../components/CardBack";
import { CARDS_BY_ID } from "../game/cards";
import { PublicPortrait } from "./PlayerIdentity";
import { RankBadge } from "./PlayerRanks";
import { useProfileCosmetics } from "./profileCosmetics";
import { isPlayerId, socialRequest, type FriendRow, type Leaderboard, type PublicFace, type PublicPlayer } from "./socialApi";
import "./daily-social.css";

import { profilePath, usePlayerContextMenu } from "./playerProfileNavigation";

function FaceLink({ player, children }: {player: PublicFace; children?: ReactNode}) {
  const context = usePlayerContextMenu();
  return <Link className="dailyFace" to={profilePath(player.id)} data-player-profile-link
    onContextMenu={event => context(event, player.id)}>
    <PublicPortrait player={player} />
    <span>{player.nickname}</span>{children}
  </Link>;
}

function FriendActions({ user, row, peer, refresh }: {user: string; row?: FriendRow; peer: string; refresh: () => void}) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState("");
  async function act(action: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await socialRequest<boolean>(user, action, { p_target: ["request","remove"].includes(action) ? peer : row?.request_id ?? undefined });
      setConfirm(false);
      refresh();
    } catch (failure) { setNotice(failure instanceof Error ? failure.message : "Не удалось обновить заявку."); }
    finally { setBusy(false); }
  }
  return <div className="dailyFriendActions">
    {!row && peer !== user && <button className="pixel-control" disabled={busy} onClick={() => void act("request")}>ДОБАВИТЬ</button>}
    {row?.relation === "outgoing" && <button className="pixel-control" disabled={busy} onClick={() => void act("cancel")}>ОТМЕНИТЬ ЗАЯВКУ</button>}
    {row?.relation === "incoming" && <>
      <button className="pixel-control" disabled={busy} onClick={() => void act("accept")}>ПРИНЯТЬ</button>
      <button className="pixel-control" disabled={busy} onClick={() => void act("reject")}>ОТКЛОНИТЬ</button>
    </>}
    {row?.relation === "friend" && (confirm ? <>
      <button className="pixel-control" disabled={busy} onClick={() => void act("remove")}>ПОДТВЕРДИТЬ УДАЛЕНИЕ</button>
      <button className="pixel-control" disabled={busy} onClick={() => setConfirm(false)}>ОТМЕНА</button>
    </> : <button className="pixel-control" onClick={() => setConfirm(true)}>УДАЛИТЬ ИЗ ДРУЗЕЙ</button>)}
    {notice && <small role="status">{notice}</small>}
  </div>;
}

function useFriends(user: string) {
  const [rows, setRows] = useState<FriendRow[]>();
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let pending = false;
    async function read() {
      if (pending) return;
      pending = true;
      try {
        const response = await socialRequest<FriendRow[]>(user, "friends");
        if (active) {
          if (!Array.isArray(response)) throw new Error("Сервер не вернул список друзей.");
          setRows(response);
          setError("");
        }
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Ошибка загрузки друзей.");
      } finally { pending = false; }
    }
    void read();
    const timer = window.setInterval(read, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user, refresh]);
  return { rows, error, refresh: () => setRefresh(value => value + 1) };
}

export function FriendPanel() {
  const user = useProfileCosmetics(s => s.userId);
  return <section className="dailySocialPanel pixel-panel" data-home-id="ui-social-friends" aria-label="Друзья">
    <h2>ДРУЗЬЯ</h2>
    {user ? <FriendList key={user} user={user} /> : <p>Войдите через Fraktum Launcher.</p>}
  </section>;
}

function FriendList({ user }: {user: string}) {
  const { rows, refresh, error } = useFriends(user);
  const [search, setSearch] = useState(false);
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<PublicFace[]>([]);
  const [message, setMessage] = useState("");
  const [searching, setSearching] = useState(false);
  const lastSearch = useRef(-Infinity);
  const friends = rows?.filter(row => row.relation === "friend") ?? [];
  const requests = rows?.filter(row => row.relation !== "friend") ?? [];

  async function find(event: FormEvent) {
    event.preventDefault();
    const nickname = text.trim();
    if (!nickname || searching) return;
    if (performance.now() - lastSearch.current < 550) {
      setMessage("Подождите секунду и повторите поиск.");
      return;
    }
    lastSearch.current = performance.now();
    setSearching(true);
    setMatches([]);
    setMessage("Ищем игроков…");
    try {
      const result = await socialRequest<PublicFace[]>(user, "search", { p_text: nickname });
      if (!Array.isArray(result)) throw new Error("Сервер не вернул результаты поиска.");
      setMatches(result);
      setMessage(result.length ? "" : "Игроки не найдены.");
    } catch (failure) { setMessage(failure instanceof Error ? failure.message : "Поиск сейчас недоступен."); }
    finally { setSearching(false); }
  }

  return <>
    <div className="dailyScrollable">
      {error && <><p role="status">{error}</p><button className="pixel-control" onClick={refresh}>ПОВТОРИТЬ</button></>}
      {!rows && !error && <p>Загружаем друзей…</p>}
      {!error && rows && friends.length === 0 && <p>У вас пока нет друзей.</p>}
      {friends.map(friend => <FaceLink key={friend.id} player={friend}>
        <i className={`dailyPresence is-${friend.presence}`} title={{ online: "В сети", offline: "Не в сети", unknown: "Статус неизвестен" }[friend.presence]} />
      </FaceLink>)}
    {requests.length > 0 && <details className="dailyRequests"><summary>Заявки ({requests.length})</summary>
      {requests.map(row => <div key={row.request_id}><FaceLink player={row} />
        <FriendActions user={user} peer={row.id} row={row} refresh={refresh} /></div>)}
    </details>}
    {search && <form className="dailySearch" onSubmit={find}>
      <input className="pixel-control" value={text} onChange={event => setText(event.target.value)} aria-label="Ник игрока" placeholder="Ник или имя" autoFocus minLength={1} maxLength={64} disabled={searching} required />
      <button className="pixel-control" type="submit" disabled={searching}>НАЙТИ</button>
      {message && <small role="status">{message}</small>}
      {matches.map(player => <div key={player.id}><FaceLink player={player} />
        <FriendActions user={user} peer={player.id} row={rows?.find(row => row.id === player.id)} refresh={refresh} /></div>)}
    </form>}
    </div>
    <button className="pixel-control" type="button" aria-expanded={search} onClick={() => setSearch(!search)}>ДОБАВИТЬ ДРУГА</button>
  </>;
}

export function RankingPanel({ full = false }: {full?: boolean}) {
  const user = useProfileCosmetics(s => s.userId);
  return <section className="dailySocialPanel pixel-panel" data-home-id={full ? undefined : "ui-social-ranking"} aria-label="Рейтинг игроков">
    <h2>РЕЙТИНГ</h2>
    {user ? <Ranking key={user} user={user} full={full} /> : <p>Войдите через Fraktum Launcher.</p>}
    {full ? <Link className="pixel-control" to="/">В МЕНЮ</Link> :
      <Link className="pixel-control" to="/ranking">ВЕСЬ РЕЙТИНГ</Link>}
  </section>;
}

function Ranking({ user, full }: {user: string; full: boolean}) {
  const [metric, setMetric] = useState<"wins"|"power">("wins");
  const [page, setPage] = useState(0);
  const [response, setResponse] = useState<{ key: string; result: Leaderboard | string }>();
  const [retry, setRetry] = useState(0);
  const key = metric + page + ":" + retry;
  useEffect(() => {
    let active = true;
    const read = () => {
      void socialRequest<Leaderboard>(user, "leaderboard", { p_text: metric, p_offset: page * 25 })
        .then(result => { if (active) setResponse({ key, result: Array.isArray(result?.rows) ? result : "Некорректный ответ сервера." }); })
        .catch(error => { if (active) setResponse({ key, result: error instanceof Error ? error.message : "Ошибка сервера." }); });
    };
    read();
    const timer = window.setInterval(read, 45_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user, metric, key, page]);
  const result = response?.key === key ? response.result : undefined;
  return <>
    <div className="dailyTabs" aria-label="Категории рейтинга">
      {([["wins","ПОБЕДЫ"],["power","РЕДКОСТЬ КОЛОДЫ"]] as const).map(([id,label]) =>
        <button type="button" key={id} className="pixel-control" aria-pressed={metric===id}
          onClick={() => { setMetric(id); setPage(0); }}>{label}</button>)}
    </div>
    <div className="dailyScrollable">
    {result === undefined ? <p>Загрузка рейтинга…</p> :
      typeof result === "string" ? <><p role="status">{result}</p><button className="pixel-control"
        onClick={() => setRetry(n => n+1)}>ПОВТОРИТЬ</button></> :
      result.status === "awaiting_results" ? <p>Пока нет подтверждённых онлайн-дуэлей.</p> :
      <>
        {result.status === "awaiting_formula" && <p>Коэффициенты редкости ожидают утверждения.</p>}
        <ol className="dailyRankingRows">
          {result.rows.slice(0, full ? 25 : 5).map(player => <li key={player.id} data-place={player.place}>
            <b>{result.status === "awaiting_formula" ? "—" : player.place}</b><FaceLink player={player} /><strong>{metric === "wins" ? player.wins : formatScore(result.status === "awaiting_formula" && player.valid_deck ? null : player.score)}</strong>
          </li>)}
        </ol>
        <p>{result.status === "awaiting_formula" ? null : result.me ? `Ваше место: ${result.me.place} · ${metric === "wins" ? "победы: " + result.me.wins : "редкость: " + formatScore(result.me.score)}` : "У вас пока нет подтверждённых матчей."}</p>
        {full && <div className="dailyTabs dailyPaging">
          <button type="button" className="pixel-control" disabled={!page} onClick={() => setPage(page-1)}>НАЗАД</button>
          <span>{page + 1}</span>
          <button type="button" className="pixel-control" disabled={(page+1)*25 >= (result.total ?? 0)} onClick={() => setPage(page+1)}>ДАЛЬШЕ</button>
        </div>}
      </>}
    </div>
  </>;
}

function formatScore(value?: number | null) {
  return value == null ? "—" : value.toLocaleString("ru-RU", {maximumFractionDigits:2});
}

export function PublicPlayerPage() {
  const user = useProfileCosmetics(s => s.userId);
  const { playerId } = useParams();
  if (!playerId || !isPlayerId(playerId)) return <p>Профиль недоступен.</p>;
  return <section className="frProfilePage dailyPublicProfile" key={playerId + user}>
    {user ? <PublicPlayerBody user={user} id={playerId} /> : <p>Откройте игру через Fraktum Launcher.</p>}
  </section>;
}

export function MatchPlayerProfile({ id, children }: {id: string; children: ReactNode}) {
  const user = useProfileCosmetics(s => s.userId);
  const panel = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) panel.current?.showModal(); }, [open]);
  function show() { if (user && isPlayerId(id)) setOpen(true); }
  return <>
    <button className="dailyFace dailyMatchProfileLink" type="button" onClick={show} data-player-profile-link
      onContextMenu={event => { if (user) { event.preventDefault(); event.stopPropagation(); show(); } }}>{children}</button>
    {open && user && createPortal(<dialog ref={panel} className="dailyMatchProfileDialog pixel-panel" aria-label="Профиль соперника"
      onClose={() => setOpen(false)}>
      <section className="frProfilePage dailyPublicProfile"><PublicPlayerBody user={user} id={id} close={() => panel.current?.close()} /></section>
    </dialog>, document.getElementById("root") ?? document.body)}
  </>;
}

function PublicPlayerBody({ user, id, close }: {user: string; id: string; close?: () => void}) {
  const navigate = useNavigate();
  const [player, setPlayer] = useState<PublicPlayer | null>();
  const { rows, refresh, error: friendError } = useFriends(user);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void socialRequest<PublicPlayer | null>(user, "player", { p_target: id })
      .then(data => { if (active) { setError(""); setPlayer(data); } })
      .catch(failure => { if (active) { setError(failure.message); setPlayer(null); } });
    return () => { active = false; };
  }, [user,id,retry]);
  return <>
    <header className="frProfileHero">
      <div className="frProfileHeroTop"><span>FRAKTUM / ПАСПОРТ ИГРОКА</span>
        <button className="pixel-control" type="button" onClick={close ?? (() => window.history.state?.idx ? navigate(-1) : navigate("/"))}>← НАЗАД</button>
      </div>
      {player ? <div className="frProfileHeroMain">
        <PublicPortrait player={player} size="large" /><div className="frProfileHeading">
          <RankBadge rank={player.rank_id} /><h1>{player.nickname}</h1>{player.bio && <p>{player.bio}</p>}
          {friendError && <><p role="status">{friendError}</p><button className="pixel-control" onClick={refresh}>ПОВТОРИТЬ</button></>}
          {rows && !friendError && <FriendActions user={user} peer={id} row={rows.find(row => row.id === id)} refresh={refresh} />}
        </div>
      </div> : <p role="status">{player === undefined ? "Загрузка профиля…" : "Профиль недоступен."}</p>}
      {error && <><p role="status">{error}</p><button className="pixel-control" onClick={() => setRetry(n=>n+1)}>ПОВТОРИТЬ</button></>}
    </header>
    {player && <div className="frProfileColumns">
      <section className="frFantasyPanel pixel-panel">
        <h2>ПОДТВЕРЖДЁННЫЕ ДУЭЛИ</h2>
        {player.stats ? <div className="frStatGrid">
          {[
            ["ПОБЕДЫ",player.stats.wins],["ПОРАЖЕНИЯ",player.stats.losses],["МАТЧИ",player.stats.games],
            ["ПРОЦЕНТ ПОБЕД",`${player.stats.games ? Math.round(player.stats.wins / player.stats.games * 100) : 0}%`],["МЕСТО",player.stats.place],
          ].map(([label,value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}
        </div> : <p>Пока нет подтверждённых результатов.</p>}
        <p>Редкость колоды: {!player.valid_deck ? "0 · Нет подтверждённой активной колоды" :
          player.formula_published ? formatScore(player.score) : "Ожидает утверждения коэффициентов"}</p>
      </section>
      <section className="frFantasyPanel pixel-panel"><h2>АКТИВНАЯ РУБАШКА</h2>
        <CardBack backId={player.back_id} className="dailyBack" alt="Активная рубашка игрока" />
      </section>
      <section className="frFantasyPanel pixel-panel dailyPublicShowcase"><h2>ПУБЛИЧНАЯ ВИТРИНА</h2>
        {player.showcase.length ? <div className="frShowcaseGrid">{player.showcase.map(row => {
          const definition = CARDS_BY_ID[row.base_id];
          if (!definition) return null;
          return <div key={row.serial} className="dailyPublicCard" data-card-base-id={row.base_id}
            data-card-id={row.serial} data-card-foil={row.foil} data-card-back-id={player.back_id ?? "default-back"}>
            <span className="cardArtViewport"><PassportArtwork src={definition.frontSrc ?? definition.image} alt={definition.title}
              foil={row.foil} className="cardArtImage" /></span><small>{row.serial}</small>
          </div>;
        })}</div> : <p>Игрок пока ничего не опубликовал.</p>}
      </section>
    </div>}
  </>;
}

type ShowcaseChoice = {id:string; base_id:string; serial:string};
export function PublicProfileSettings({user}: {user: string}) {
  const existingBio = useProfileCosmetics(s => s.publicBio);
  const [bio, setBio] = useState(existingBio);
  const [items, setItems] = useState<ShowcaseChoice[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  async function load() {
    try {
      const result = await socialRequest<{available:boolean; cards:ShowcaseChoice[]; selected:string[]}>(user,"showcase_choices");
      if (!result.available) { setNotice("Серверная витрина недоступна."); return; }
      setItems(result.cards);
      setSelected(result.selected);
    } catch { setNotice("Не удалось загрузить доступные карты."); }
  }
  async function selectBio() {
    try {
      const saved = await socialRequest<string>(user,"bio",{p_text:bio});
      if (useProfileCosmetics.getState().userId !== user) return;
      useProfileCosmetics.setState({ publicBio: saved });
      setNotice("Публичное описание сохранено.");
    } catch { setNotice("Не удалось сохранить описание."); }
  }
  async function publish() {
    try {
      await socialRequest(user,"showcase",{p_ids:selected});
      setNotice("Публичная витрина сохранена.");
    } catch { setNotice("Подтвердить владение картами не удалось."); }
  }
  return <details className="dailyPublicSettings">
    <summary>Публичный профиль</summary>
    <label>Публичное описание<textarea maxLength={140} rows={2} value={bio} onChange={event=>setBio(event.target.value)} /></label>
    <button type="button" className="pixel-control" onClick={() => void selectBio()}>СОХРАНИТЬ ОПИСАНИЕ</button>
    <button type="button" className="pixel-control" onClick={() => void load()}>ВЫБРАТЬ ПУБЛИЧНЫЕ КАРТЫ</button>
    {items && <>
      <div className="dailyScrollable">{items.length ? items.map(item =>
        <label key={item.id}><input type="checkbox" checked={selected.includes(item.id)}
          disabled={selected.length>=3&&!selected.includes(item.id)}
          onChange={event=>setSelected(list=>event.target.checked?[...list,item.id]:list.filter(id=>id!==item.id))} />
          {CARDS_BY_ID[item.base_id]?.title ?? item.base_id} · {item.serial}</label>) : <p>Серверных экземпляров пока нет.</p>}</div>
      <button type="button" className="pixel-control" onClick={() => void publish()}>ОПУБЛИКОВАТЬ ВИТРИНУ</button>
    </>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
