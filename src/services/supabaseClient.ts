import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const publicTatNetUrl = "https://16c0d51e8c6d8e76fa515c676ad928de.supa.tatnet.cloud";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT = /^[-\w]+\.[-\w]+\.[-\w]+$/;

export type FraktumSupabaseClient = SupabaseClient;
export type FraktumCloudUser = { id: string };
export type FraktumCloudSession = { user: FraktumCloudUser };
export type LauncherConnection = {
  userId: string; accessToken: string; expiresAt: number; url: string; publishableKey: string;
};

declare global {
  interface Window {
    fraktumGameAuth?: { protocol: number; getConnection: () => Promise<unknown> };
  }
}

export function isPublicTatNetKey(key: unknown): key is string {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  if (!JWT.test(key)) return false;
  try {
    const payload = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "anon";
  } catch { return false; }
}

export function validateLauncherConnection(value: unknown, expected?: Pick<LauncherConnection, "userId" | "url" | "publishableKey">): LauncherConnection {
  const v = value as Partial<LauncherConnection> | null;
  if (!v || typeof v.userId !== "string" || !UUID.test(v.userId) ||
      typeof v.accessToken !== "string" || v.accessToken.length > 16384 || !JWT.test(v.accessToken) ||
      typeof v.expiresAt !== "number" || !Number.isFinite(v.expiresAt) || v.expiresAt <= Math.floor(Date.now() / 1000) ||
      v.url !== publicTatNetUrl || !isPublicTatNetKey(v.publishableKey) ||
      (expected && (expected.userId !== v.userId || expected.url !== v.url || expected.publishableKey !== v.publishableKey))) {
    throw new Error("Сессия TatNet недействительна. Войдите в лаунчер и перезапустите игру.");
  }
  return { userId: v.userId, accessToken: v.accessToken, expiresAt: v.expiresAt, url: v.url, publishableKey: v.publishableKey };
}

let pinned: Pick<LauncherConnection, "userId" | "url" | "publishableKey"> | null = null;
export let supabase: SupabaseClient | null = null;
let initializing: Promise<FraktumCloudSession | null> | null = null;
let authenticated = false;
const subscribers = new Set<(user: FraktumCloudUser | null) => void>();

function updateAuth(ready: boolean) {
  if (authenticated === ready) return;
  authenticated = ready;
  for (const listener of subscribers) listener(ready && pinned ? { id: pinned.userId } : null);
}

export function subscribeLauncherAuth(listener: (user: FraktumCloudUser | null) => void) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

async function readConnection() {
  try {
    const bridge = window.fraktumGameAuth;
    if (bridge?.protocol !== 1) throw new Error("Не найден канал авторизации лаунчера.");
    const result = validateLauncherConnection(await bridge.getConnection(), pinned ?? undefined);
    if (pinned) updateAuth(true);
    return result;
  } catch (error) {
    updateAuth(false);
    throw error;
  }
}

export function isSupabaseConfigured() { return supabase !== null; }

export function requireSupabase() {
  if (!supabase) throw new Error("Онлайн доступен после запуска игры из Fraktum Launcher.");
  return supabase;
}

export function initializeLauncherConnection(): Promise<FraktumCloudSession | null> {
  if (initializing) return initializing;
  initializing = (async () => {
    if (typeof window === "undefined") return null;
    const url = new URL(window.location.href);
    // Never consume credentials from a URL, another page, or browser storage.
    if (url.searchParams.has("fraktumSession")) {
      url.searchParams.delete("fraktumSession");
      window.history.replaceState(null, document.title, url.pathname + url.search + url.hash);
    }
    if (!window.fraktumGameAuth) {
      if (url.searchParams.get("fraktumMode") === "tatnet") throw new Error("Обновите Fraktum Launcher и перезапустите игру.");
      return null;
    }
    const connection = await readConnection();
    // Only the launcher owns the refresh token. Supabase asks for an access token when needed.
    supabase = createClient(connection.url, connection.publishableKey, {
      accessToken: async () => (await readConnection()).accessToken,
    });
    pinned = { userId: connection.userId, url: connection.url, publishableKey: connection.publishableKey };
    updateAuth(true);
    return { user: { id: pinned.userId } };
  })().catch(error => {
    initializing = null;
    throw error;
  });
  return initializing;
}

export async function syncSupabaseSessionFromLauncher(): Promise<FraktumCloudSession | null> {
  if (!supabase) return initializeLauncherConnection();
  return { user: { id: (await readConnection()).userId } };
}
