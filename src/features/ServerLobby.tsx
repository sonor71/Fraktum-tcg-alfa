import { activeDeckSnapshot } from "./activeDeck";
import { IdentityPortrait, PlayerPortrait, PublicPortrait } from "./PlayerIdentity";
import { socialRequest, type FriendRow, type PublicFace } from "./socialApi";
import { profilePath, usePlayerContextMenu } from "./playerProfileNavigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { buildOnlinePlayerSnapshot } from "../components/match/matchDeck";
import { createFriendOnlineRoom } from "../services/onlineMatchmaking";
import { FRAKTUM_MAIN_DECK_SIZE } from "../game/deckRules";
import { getWillStatsFromUpgrades, useGameStore } from "../useGameStore";
import { publicTatNetUrl, requireSupabase } from "../services/supabaseClient";
import { useProfileCosmetics } from "./profileCosmetics";
import { RankBadge } from "./PlayerRanks";
import { ClubEmotePicker, ClubEmoteText } from "./ClubEmotes";
import { appendEmote } from "./clubEmoteTokens";
import "./server-lobby.css";

type Message = {
  id: string; sender: string; recipient: string | null;
  kind: "message" | "duel" | "sale"; body: string;
  nickname: string; avatar_url: string | null; rank_id: string;
};
type PendingRequest = { id: string; from_id: string; to_id: string };
const limit = 400;
const errorText = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error ? String(error.message) : "Операция недоступна";
const chatAvatar = (value: string | null) => {
  return value?.startsWith(publicTatNetUrl + "/storage/v1/object/public/avatars/") ? value : undefined;
};

export default function ServerLobby() {
  const navigate = useNavigate();
  const contextMenu = usePlayerContextMenu();
  const [faces, setFaces] = useState<Record<string, PublicFace>>({});
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const user = useProfileCosmetics(state => state.userId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [friends, setFriends] = useState<string[]>([]);
  const [requests, setRequests] = useState<PendingRequest[]>([]);
  const [selected, setSelected] = useState<Message | null>(null);
  const [pendingRoom, setPendingRoom] = useState<{ id: string; code: string; recipient: string } | null>(null);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [serviceError, setServiceError] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const latest = messages.at(-1)?.id;

  useEffect(() => {
    if (!user) return;
    let active = true;
    let refreshing = false;
    const client = requireSupabase();
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const [history, relations] = await Promise.all([
          client.rpc("fraktum_lobby_history"),
          socialRequest<FriendRow[]>(user!, "friends").catch(() => null),
        ]);
        if (!active) return;
        if (history.error) throw history.error;
        setMessages(history.data ?? []);
        const ids = [...new Set<string>((history.data ?? []).map((message: Message) => message.sender))];
        if (ids.length && user) void socialRequest<PublicFace[]>(user, "faces", { p_ids: ids })
          .then(players => { if (active && Array.isArray(players)) setFaces(Object.fromEntries(players.map(player => [player.id, player]))); })
          .catch(() => undefined);

        if (Array.isArray(relations)) {
          setFriends(relations.filter(row => row.relation === "friend").map(row => row.id));
          setRequests(relations.flatMap(row => row.request_id ? [{
            id: row.request_id, from_id: row.relation === "incoming" ? row.id : user!,
            to_id: row.relation === "incoming" ? user! : row.id,
          }] : []));
        }
        setServiceError("");
      } catch {
        if (active) setServiceError("Серверный чат недоступен. Повторяем подключение.");
      } finally { refreshing = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [latest]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const { error } = await requireSupabase().rpc("fraktum_lobby_send", {
        p_body: text.trim(),
        p_kind: "message", p_recipient: null,
      });
      if (error) throw error;
      setText("");
      setNotice("Отправлено");
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }

  async function invite() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      let invitation = pendingRoom;
      if (!invitation || invitation.recipient !== selected.sender) {
        const { playerName, willUpgrades, level, avatar } = useGameStore.getState();
        const {ownedCards, deckIds} = activeDeckSnapshot();
        const snapshot = buildOnlinePlayerSnapshot(playerName, ownedCards, deckIds, getWillStatsFromUpgrades(willUpgrades), level, avatar);
        if (snapshot.deckSize !== FRAKTUM_MAIN_DECK_SIZE) throw new Error("Сначала собери полную боевую колоду.");
        const { room } = await createFriendOnlineRoom(snapshot);
        if (!room.invite_code) throw new Error("Сервер не выдал код комнаты.");
        invitation = { id: room.id, code: room.invite_code, recipient: selected.sender };
        setPendingRoom(invitation);
      }
      const { error } = await requireSupabase().rpc("fraktum_lobby_send", {
        p_body: invitation.code, p_kind: "duel", p_recipient: invitation.recipient,
      });
      if (error) throw error;
      navigate("/match/online?hostRoom=" + encodeURIComponent(invitation.id));
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }

  const other = selected?.sender;
  const isFriend = other ? friends.includes(other) : false;
  const pendingRequest = requests.find(request => request.from_id === other || request.to_id === other);
  async function friendship() {
    if (!user || !other || busy || (pendingRequest && pendingRequest.from_id === user)) return;
    if (isFriend && !confirmRemoval) { setConfirmRemoval(true); return; }
    setBusy(true);
    try {
      const updated = await socialRequest<boolean>(user, isFriend ? "remove" : pendingRequest ? "accept" : "request",
        { p_target: pendingRequest?.id ?? other });
      if (!updated) { setNotice("Заявка или дружба уже существует."); return; }
      if (isFriend) { setFriends(list => list.filter(id => id !== other)); setConfirmRemoval(false); }
      else if (pendingRequest) {
        setFriends(list => [...list, other]);
        setRequests(list => list.filter(request => request.id !== pendingRequest.id));
      }
      setNotice(isFriend ? "Удалено из друзей" : pendingRequest ? "Добавлено в друзья" : "Заявка отправлена в почту игрока.");
    } catch (error) { setNotice(errorText(error)); }
    finally { setBusy(false); }
  }

  return <section className="serverLobby pixel-panel" aria-label="Общий чат">
    <h2>ОБЩИЙ ЧАТ</h2>
    {!user ? <p>Войди через Fraktum Launcher, чтобы писать в чат.</p> : <>
      {serviceError && <p role="status">{serviceError}</p>}
      <div className="serverLobbyLog" role="log" ref={log}>
        {!messages.length && !serviceError && <p>Сообщений пока нет.</p>}
        {messages.map(message => <article key={message.id}>
          <div className="serverLobbyIdentity" data-player-profile-link onContextMenu={event => contextMenu(event,message.sender)}>
            {message.sender === user ? <PlayerPortrait size="tiny" /> : faces[message.sender] ? <PublicPortrait player={faces[message.sender]} /> : <IdentityPortrait size="tiny" avatarUrl={chatAvatar(message.avatar_url)} />}
            <button type="button" disabled={message.sender === user} onClick={() => {
              setSelected(message); setNotice(""); setConfirmRemoval(false);
            }}>{faces[message.sender]?.nickname ?? message.nickname}</button>
            <RankBadge rank={faces[message.sender]?.rank_id ?? message.rank_id} />
          </div>
          {message.kind === "duel" ? <p>Личное приглашение 1 на 1. {message.recipient === user &&
            <Link to={"/match/online?room=" + encodeURIComponent(message.body)}>Присоединиться к дуэли</Link>}</p>
            : <p>{message.kind === "sale" && "Личное предложение продажи: "}<ClubEmoteText text={message.body} /></p>}
        </article>)}
      </div>
      {selected && <div className="serverLobbyActions" aria-label={`Действия: ${selected.nickname}`}>
        <strong>{selected.nickname}</strong>
        <Link className="pixel-control" to={profilePath(selected.sender)}>Открыть профиль</Link>
        <button type="button" className="pixel-control" disabled={busy} onClick={() => void invite()}>
          {pendingRoom?.recipient === other ? "Повторить отправку" : "Пригласить 1 на 1"}
        </button>
        <Link className="pixel-control" to={`/mail?trade=${encodeURIComponent(selected.sender)}`}>Предложить обмен</Link>
        <button type="button" className="pixel-control" disabled={busy || (!isFriend && pendingRequest?.from_id === user)}
          onClick={() => void friendship()}>{isFriend ? (confirmRemoval ? "Подтвердить удаление" : "Удалить из друзей") : pendingRequest?.from_id === user ? "Заявка отправлена"
            : pendingRequest ? "Принять заявку" : "Добавить в друзья"}</button>
        <button type="button" className="pixel-control" onClick={() => { setSelected(null); }}>Закрыть</button>
      </div>}
      <form className="frChatCompose" onSubmit={send}>
        <ClubEmotePicker onPick={token => setText(current => appendEmote(current, token, limit))} />
        <input className="pixel-control" aria-label="Сообщение" placeholder="Сообщение"
          value={text} onChange={event => setText(event.target.value)} maxLength={limit} />
        <button type="submit" className="pixel-control" disabled={busy || !text.trim() || Boolean(serviceError)}>Отправить</button>
      </form>
      {notice && <p role="status">{notice}</p>}
    </>}
  </section>;
}
