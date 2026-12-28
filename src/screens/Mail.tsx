import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { TradeCompose, TradeMail } from "../features/PlayerTrading";
import { ClubEmoteText } from "../features/ClubEmotes";
import { useProfileCosmetics } from "../features/profileCosmetics";
import { requireSupabase } from "../services/supabaseClient";
import "./mail.css";

type FriendRequest = {
  id: string;
  sender: { display_name: string | null; username: string | null } | null;
};
type PrivateMessage = {
  id: string;
  recipient: string | null;
  nickname: string;
  kind: "duel" | "sale";
  body: string;
};

export default function Mail() {
  const user = useProfileCosmetics(state => state.userId);
  const [query] = useSearchParams();
  const peer = query.get("trade");
  return <section className="frMail pixel-panel">
    <h1>Почта</h1>
    {!user ? <p>Открой игру через Fraktum Launcher, чтобы получать заявки.</p> : <>
      {peer && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(peer) && <TradeCompose key={user + peer} user={user} peer={peer} />}
      <Inbox key={user} user={user} />
      <TradeMail key={user + ":trade"} user={user} />
    </>}
  </section>;
}

function Inbox({ user }: { user: string }) {
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [messages, setMessages] = useState<PrivateMessage[]>([]);
  const [status, setStatus] = useState("");
  const [checking, setChecking] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [messagesUnavailable, setMessagesUnavailable] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const revision = useRef(0);
  const pending = useRef<number | null>(null);
  const invalidate = useCallback(() => { ++revision.current; }, []);

  const refresh = useCallback(async () => {
    if (pending.current === revision.current) return;
    const current = ++revision.current;
    pending.current = current;
    try {
      const client = requireSupabase();
      const [inbox, history] = await Promise.all([
        client.from("friend_requests")
          .select("id,sender:profiles!fr_from_profiles_fk(display_name,username)")
          .eq("to_id", user).eq("status", "pending").order("created_at", { ascending: false }),
        client.rpc("fraktum_lobby_history"),
      ]);
      if (current !== revision.current) return;
      setBlocked(Boolean(inbox.error));
      setMessagesUnavailable(Boolean(history.error));
      if (!inbox.error) setRequests((inbox.data ?? []) as unknown as FriendRequest[]);
      if (!history.error) setMessages((history.data ?? []).filter((row: PrivateMessage) =>
        row.recipient === user && (row.kind === "duel" || row.kind === "sale")).reverse());
    } catch {
      if (current === revision.current) {
        setBlocked(true);
        setMessagesUnavailable(true);
      }
    } finally {
      if (pending.current === current) pending.current = null;
      if (current === revision.current) setChecking(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 6000);
    return () => { invalidate(); window.clearInterval(timer); };
  }, [invalidate, refresh]);

  async function respond(id: string, accept: boolean) {
    if (busy) return;
    setBusy(id);
    setStatus("");
    try {
      const client = requireSupabase();
      const { error, data } = accept
        ? await client.rpc("accept_friend_request", { request_id: id })
        : await client.from("friend_requests").update({ status: "rejected", responded_at: new Date().toISOString() })
          .eq("id", id).eq("to_id", user).eq("status", "pending").select("id").maybeSingle();
      if (error || !data) throw error ?? new Error("Request closed");
      invalidate();
      setRequests(list => list.filter(request => request.id !== id));
      setStatus(accept ? "Друг добавлен в игре и в лаунчере." : "Заявка отклонена.");
    } catch {
      setStatus("Не удалось обработать заявку. Обнови почту и попробуй снова.");
    } finally { setBusy(null); }
  }

  return <>
    <button className="pixel-control" type="button" onClick={() => void refresh()}>Обновить почту</button>
    {status && <p role="status">{status}</p>}
    <section aria-label="Заявки в друзья">
      <h2>Заявки в друзья</h2>
      {checking ? <p>Загружаем заявки…</p> : blocked ? <p>Заявки недоступны. Проверь подключение к TatNet.</p>
        : requests.length === 0 ? <p>Новых заявок нет.</p> : <ul>{requests.map(request => <li key={request.id}>
          <strong>{request.sender?.display_name || request.sender?.username || "Игрок"}</strong>
          <div className="frMailActions">
            <button type="button" className="pixel-control" disabled={Boolean(busy)} onClick={() => void respond(request.id, true)}>Принять</button>
            <button type="button" className="pixel-control" disabled={Boolean(busy)} onClick={() => void respond(request.id, false)}>Отклонить</button>
          </div>
        </li>)}</ul>}
    </section>
    <section aria-label="Личные сообщения">
      <h2>Личные сообщения</h2>
      {checking ? <p>Загружаем сообщения…</p> : messagesUnavailable ? <p>Личные сообщения недоступны.</p>
        : messages.length === 0 ? <p>Новых сообщений нет.</p> : <ul>{messages.map(message => <li key={message.id}>
          <strong>{message.nickname}</strong>
          {message.kind === "duel" ? <Link to={`/match/online?room=${encodeURIComponent(message.body)}`}>
            Присоединиться к дуэли</Link> : <p>Предложение продажи: <ClubEmoteText text={message.body} /></p>}
        </li>)}</ul>}
    </section>
  </>;
}
