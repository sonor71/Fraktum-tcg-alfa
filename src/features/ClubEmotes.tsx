import { useState } from "react";
import "./club-emotes-ranks.css";

import { CLUB_EMOTE_COLUMNS, CLUB_EMOTE_COUNT, emoteToken } from "./clubEmoteTokens";

const PAGE_SIZE = 24;
const PAGE_COUNT = Math.ceil(CLUB_EMOTE_COUNT / PAGE_SIZE);
const emoteName = (index: number) => "Эмоция " + (index + 1);

export function ClubEmote({ index }: { index: number }) {
  if (!Number.isInteger(index) || index < 0 || index >= CLUB_EMOTE_COUNT) return null;
  const col = index % CLUB_EMOTE_COLUMNS;
  const row = Math.floor(index / CLUB_EMOTE_COLUMNS);
  return <span className="frClubEmote" role="img" aria-label={emoteName(index)}
    style={{ backgroundPosition: `-${col * 32}px -${row * 32}px` }} />;
}

export function ClubEmoteText({ text }: { text: string }) {
  return <>{text.split(/(\[emote:\d+\])/g).map((part, index) => {
    const match = /^\[emote:(\d+)\]$/.exec(part);
    const emote = match ? Number(match[1]) : -1;
    return emote >= 0 && emote < CLUB_EMOTE_COUNT
      ? <ClubEmote key={index} index={emote} />
      : <span key={index}>{part}</span>;
  })}</>;
}

export function ClubEmotePicker({ onPick }: { onPick: (token: string) => void }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const first = page * PAGE_SIZE;
  const count = Math.min(PAGE_SIZE, CLUB_EMOTE_COUNT - first);
  return <div className="frEmoteWrap">
    <button className="frEmoteToggle pixel-icon" type="button" aria-label="Добавить эмоцию"
      aria-expanded={open} onClick={() => setOpen(value => !value)}>☺</button>
    {open && <div className="frEmotePicker pixel-panel" role="group" aria-label="Пиксельные эмоции"
      onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
      <div className="frEmoteGrid">{Array.from({ length: count }, (_, offset) => {
        const index = first + offset;
        return <button className="frEmoteCell pixel-control" type="button" key={index} title={emoteName(index)}
          aria-label={emoteName(index)} onClick={() => { onPick(emoteToken(index)); setOpen(false); }}>
          <ClubEmote index={index} />
        </button>;
      })}</div>
      <div className="frEmotePagination">
        <button className="pixel-icon" type="button" aria-label="Предыдущая страница эмоций"
          disabled={page === 0} onClick={() => setPage(current => current - 1)}>‹</button>
        <span aria-live="polite">{page + 1} / {PAGE_COUNT}</span>
        <button className="pixel-icon" type="button" aria-label="Следующая страница эмоций"
          disabled={page === PAGE_COUNT - 1} onClick={() => setPage(current => current + 1)}>›</button>
      </div>
    </div>}
  </div>;
}
