import type { MatchDebugSession } from "./matchDebugTypes";
import { serializeDebugSession } from "./matchDebugUtils";

const STORAGE_KEY = "fraktum.matchDebugSessions.v1";
const MAX_SESSIONS = 10;
const MAX_EVENTS_PER_SESSION = 2000;
const MAX_STORAGE_CHARS = 4_500_000;

function readStoredSessions(): MatchDebugSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((entry): entry is MatchDebugSession => typeof entry === "object" && entry !== null && "matchId" in entry) : [];
  } catch {
    return [];
  }
}

function normalizeSession(session: MatchDebugSession): MatchDebugSession {
  return {
    ...session,
    events: session.events.slice(-MAX_EVENTS_PER_SESSION),
  };
}

function trimToStorageLimit(sessions: MatchDebugSession[]) {
  const encoded = sessions.slice(-MAX_SESSIONS).map(session => {
    let candidate = normalizeSession(session);
    let json = serializeDebugSession(candidate);
    while (json.length > MAX_STORAGE_CHARS && candidate.events.length) {
      candidate = { ...candidate, events: candidate.events.slice(Math.ceil(candidate.events.length / 2)) };
      json = serializeDebugSession(candidate);
    }
    return json;
  });
  let length = encoded.reduce((total, item) => total + item.length + 1, 2);
  while (length > MAX_STORAGE_CHARS && encoded.length) length -= encoded.shift()!.length + 1;
  return `[${encoded.join(",")}]`;
}

export function loadMatchDebugSessions() {
  return readStoredSessions();
}

export function saveMatchDebugSession(session: MatchDebugSession) {
  if (typeof window === "undefined") return;
  const previous = readStoredSessions().filter((entry) => entry.matchId !== session.matchId || entry.startTime !== session.startTime);
  const next = trimToStorageLimit([...previous, normalizeSession(session)]);
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Debug persistence must never break a match.
  }
}

export { STORAGE_KEY as MATCH_DEBUG_STORAGE_KEY };
