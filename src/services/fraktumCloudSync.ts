import { SERVER_ECONOMY_ENABLED } from "../game/economyMode";
import { sanitizeDeckIds } from "../game/deckRules";
import { refreshServerEconomy } from "./serverEconomy";
import type { AuthChangeEvent } from "@supabase/supabase-js";
import { requireSupabase, supabase, isSupabaseConfigured, syncSupabaseSessionFromLauncher, type FraktumCloudUser } from "./supabaseClient";
import { useGameStore, type GameState } from "../useGameStore";

export const CLOUD_PREFERENCES_PULLED_EVENT = "fraktum:cloud-preferences-pulled";
export const CLOUD_AUTOSYNC_CHANGED_EVENT = "fraktum:cloud-autosync-changed";

const AUTO_SYNC_STORAGE_KEY = "fraktum.cloud.autosync.enabled";
const CLOUD_SAVE_SCHEMA_VERSION = 2;
const SAVE_STATE_KEYS = ["playerName", "avatar", "settings", "deckIds", "showcaseCardIds"] as const;
type SaveKey = (typeof SAVE_STATE_KEYS)[number];
type PreferenceState = Partial<Pick<GameState, SaveKey>>;
type PreferenceSnapshot = { revision: number; updatedAt: string | null; data: PreferenceState | null };

export type CloudGameSave = {
  schemaVersion: number;
  savedAt: string;
  source: "fraktum-web";
  state: PreferenceState;
};

const observedRevisions = new Map<string, number>();

export function forgetCloudSaveRevision(userId: string | null) {
  if (userId) observedRevisions.delete(userId);
}

export type CloudSaveMeta = {
  userId: string;
  updatedAt: string | null;
  revision: number | null;
  hasSave: boolean;
};

export type CloudAuthState = {
  configured: boolean;
  user: FraktumCloudUser | null;
};

export type UnifiedFraktumIdentity = {
  userId: string;
  email: string;
  displayName: string;
  username: string;
  nickname: string;
  avatarUrl: string;
  accountRole: "reader" | "author";
  authorVerified: boolean;
};

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getCurrentStoreState() {
  return useGameStore.getState();
}

export function isCloudAutoSyncEnabled() {
  if (typeof localStorage === "undefined") return false;
  return localStorage.getItem(AUTO_SYNC_STORAGE_KEY) === "1";
}

export function setCloudAutoSyncEnabled(enabled: boolean) {
  if (typeof localStorage !== "undefined") {
    if (enabled) localStorage.setItem(AUTO_SYNC_STORAGE_KEY, "1");
    else localStorage.removeItem(AUTO_SYNC_STORAGE_KEY);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CLOUD_AUTOSYNC_CHANGED_EVENT));
  }
}

export function createLocalSaveData(): CloudGameSave {
  const state = getCurrentStoreState();
  const saveState: Partial<Pick<GameState, SaveKey>> = {};

  for (const key of SAVE_STATE_KEYS) {
    saveState[key] = cloneJson(state[key]) as never;
  }

  return {
    schemaVersion: CLOUD_SAVE_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    source: "fraktum-web",
    state: saveState,
  };
}

export function applyCloudSaveData(save: unknown) {
  const record = typeof save === "object" && save !== null ? (save as Partial<CloudGameSave>) : null;
  const state = typeof record?.state === "object" && record.state !== null ? record.state : null;

  if (!state) {
    throw new Error("Cloud save is empty or has invalid format.");
  }

  const nextState: Partial<GameState> = {};

  for (const key of SAVE_STATE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(state, key)) {
      nextState[key] = cloneJson(state[key]) as never;
    }
  }

  const owned = getCurrentStoreState().ownedCards;
  if (nextState.deckIds) nextState.deckIds = sanitizeDeckIds(owned, nextState.deckIds);
  if (nextState.showcaseCardIds) {
    const ownedIds = new Set(owned.map((card) => card.instanceId));
    nextState.showcaseCardIds = nextState.showcaseCardIds.filter((id) => ownedIds.has(id)).slice(0, 3);
  }

  useGameStore.setState(nextState, false);
}

export async function getUnifiedFraktumIdentity(): Promise<UnifiedFraktumIdentity | null> {
  const client = requireSupabase();
  await syncSupabaseSessionFromLauncher();

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) return null;

  const user = userData.user;
  const [{ data: literatureProfile }, { data: baseProfile }, { data: gameProfile }] = await Promise.all([
    client
      .from("lit_profiles")
      .select("username,nickname,first_name,last_name,account_role,author_verified,avatar_path")
      .eq("id", user.id)
      .maybeSingle(),
    client
      .from("profiles")
      .select("display_name,avatar_url")
      .eq("id", user.id)
      .maybeSingle(),
    client
      .from("game_profiles")
      .select("display_name,avatar_url")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const username = typeof literatureProfile?.username === "string" ? literatureProfile.username.trim() : "";
  const nickname = typeof literatureProfile?.nickname === "string" ? literatureProfile.nickname.trim() : "";
  const firstName = typeof literatureProfile?.first_name === "string" ? literatureProfile.first_name.trim() : "";
  const lastName = typeof literatureProfile?.last_name === "string" ? literatureProfile.last_name.trim() : "";
  const fullName = [firstName, lastName].filter(Boolean).join(" ");
  const email = user.email ?? "";

  const displayName =
    nickname ||
    fullName ||
    username ||
    (typeof baseProfile?.display_name === "string" ? baseProfile.display_name.trim() : "") ||
    (typeof gameProfile?.display_name === "string" ? gameProfile.display_name.trim() : "") ||
    email.split("@")[0] ||
    "FRAKTUM Player";

  const avatarPath = typeof literatureProfile?.avatar_path === "string" ? literatureProfile.avatar_path.trim() : "";
  const literatureAvatar = avatarPath
    ? client.storage.from("lit-avatars").getPublicUrl(avatarPath).data.publicUrl
    : "";

  const avatarUrl =
    literatureAvatar ||
    (typeof baseProfile?.avatar_url === "string" ? baseProfile.avatar_url : "") ||
    (typeof gameProfile?.avatar_url === "string" ? gameProfile.avatar_url : "");

  return {
    userId: user.id,
    email,
    displayName,
    username,
    nickname,
    avatarUrl,
    accountRole: literatureProfile?.account_role === "author" ? "author" : "reader",
    authorVerified: Boolean(literatureProfile?.author_verified),
  };
}

export async function syncUnifiedFraktumIdentityToGame() {
  const identity = await getUnifiedFraktumIdentity();
  if (!identity) return null;

  const state = getCurrentStoreState();
  const nextState: Partial<GameState> = {};

  if (identity.displayName && state.playerName !== identity.displayName) {
    nextState.playerName = identity.displayName;
  }

  if (identity.avatarUrl && state.avatar !== identity.avatarUrl) {
    nextState.avatar = identity.avatarUrl;
  }

  if (Object.keys(nextState).length > 0) {
    useGameStore.setState(nextState, false);
  }

  return identity;
}

export async function getCloudAuthState(): Promise<CloudAuthState> {
  if (!isSupabaseConfigured() || !supabase) return { configured: false, user: null };

  await syncSupabaseSessionFromLauncher();

  const { data, error } = await supabase.auth.getUser();
  if (error) return { configured: true, user: null };

  return { configured: true, user: data.user ?? null };
}

export function onCloudAuthStateChange(callback: (user: FraktumCloudUser | null, event: AuthChangeEvent) => void) {
  if (!supabase) return () => undefined;

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    const user = session?.user ?? null;
    queueMicrotask(() => callback(user, event));
  });

  return () => data.subscription.unsubscribe();
}

function normalizeCloudEmail(email: string) {
  const normalized = email.trim().toLowerCase();

  if (!normalized || !normalized.includes("@")) {
    throw new Error("Enter a valid email address.");
  }

  return normalized;
}

function normalizeCloudCode(code: string) {
  const normalized = code.trim().replace(/\s+/g, "");

  if (!normalized) {
    throw new Error("Enter the code from your email.");
  }

  return normalized;
}

export async function requestCloudEmailCode(email: string, displayName?: string) {
  const client = requireSupabase();
  const normalizedEmail = normalizeCloudEmail(email);
  const normalizedName = displayName?.trim() || getCurrentStoreState().playerName || "FRAKTUM Player";

  const { error } = await client.auth.signInWithOtp({
    email: normalizedEmail,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
      data: {
        display_name: normalizedName,
        player_name: normalizedName,
      },
    },
  });

  if (error) throw error;

  return {
    email: normalizedEmail,
    displayName: normalizedName,
  };
}

export async function verifyCloudEmailCode(email: string, code: string, displayName?: string) {
  const client = requireSupabase();
  const normalizedEmail = normalizeCloudEmail(email);
  const token = normalizeCloudCode(code);

  const { data, error } = await client.auth.verifyOtp({
    email: normalizedEmail,
    token,
    type: "email",
  });

  if (error) throw error;
  if (!data.session || !data.user) {
    throw new Error("Supabase verified the code but did not create a session.");
  }

  // Authentication is already complete at this point. A profile-table issue
  // must never make the UI report that login failed.
  try {
    await ensureCloudProfile(displayName);
    await syncUnifiedFraktumIdentityToGame();
  } catch (profileError) {
    console.warn("[FRAKTUM] Login succeeded, but shared profile sync failed", profileError);
  }

  return data.user;
}

/**
 * Backward-compatible wrapper for old UI code.
 * FRAKTUM now uses email code login, so this only sends the code.
 */
export async function signInCloud(email: string, _password?: string) {
  void _password;
  await requestCloudEmailCode(email);
  return null;
}

/**
 * Backward-compatible wrapper for old UI code.
 * FRAKTUM now creates accounts through email code login, without passwords.
 */
export async function signUpCloud(email: string, _password: string | undefined, displayName: string) {
  await requestCloudEmailCode(email, displayName);
  return null;
}

export async function signOutCloud() {
  const client = requireSupabase();
  setCloudAutoSyncEnabled(false);
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function ensureCloudProfile(displayName?: string) {
  const client = requireSupabase();
  await syncSupabaseSessionFromLauncher();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) throw userError;

  const user = userData.user;
  if (!user) throw new Error("No authenticated Supabase user.");

  const state = getCurrentStoreState();
  const identity = await getUnifiedFraktumIdentity().catch(() => null);
  const resolvedName =
    identity?.displayName ||
    displayName?.trim() ||
    state.playerName ||
    user.email ||
    "FRAKTUM Player";
  const avatarUrl = identity?.avatarUrl || state.avatar || null;

  const { error } = await client.from("game_profiles").upsert(
    {
      user_id: user.id,
      display_name: resolvedName,
      avatar_url: avatarUrl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) throw error;

  if (identity) {
    const patch: Partial<GameState> = {};
    if (state.playerName !== identity.displayName) patch.playerName = identity.displayName;
    if (identity.avatarUrl && state.avatar !== identity.avatarUrl) patch.avatar = identity.avatarUrl;
    if (Object.keys(patch).length > 0) useGameStore.setState(patch, false);
  }

  return user;
}

async function preferenceUser() {
  if (!SERVER_ECONOMY_ENABLED) throw new Error("Облачная синхронизация доступна после включения серверной экономики.");
  const client = requireSupabase();
  const { data } = await client.auth.getSession();
  if (!data.session) throw new Error("Войди в аккаунт FRAKTUM.");
  return { client, userId: data.session.user.id };
}

async function preferenceRPC(expectedUser: string, args: Record<string, unknown> = {}) {
  const { client, userId } = await preferenceUser();
  if (userId !== expectedUser) throw new Error("Аккаунт изменился. Повтори действие.");
  const { data, error } = await client.rpc("fraktum_preferences", { p_expected_user: userId, ...args });
  const current = await preferenceUser();
  if (current.userId !== userId) throw new Error("Аккаунт изменился. Повтори действие.");
  if (error) {
    if (error.message === "SAVE_CONFLICT") {
      observedRevisions.delete(userId);
      throw new Error("Сохранение изменилось на другом устройстве. Сначала загрузи актуальные настройки.");
    }
    throw error;
  }
  return data as PreferenceSnapshot;
}

export async function pushLocalSaveToCloud() {
  const { userId } = await preferenceUser();
  const revision = observedRevisions.get(userId);
  if (revision === undefined) throw new Error("Сначала загрузи актуальные настройки из облака.");
  const saveData = createLocalSaveData();
  const saved = await preferenceRPC(userId, { p_expected: revision, p_data: saveData.state });
  observedRevisions.set(userId, saved.revision);
  return { userId, revision: saved.revision, saveData };
}

export async function getCloudSaveMeta(): Promise<CloudSaveMeta | null> {
  if (!SERVER_ECONOMY_ENABLED) return null;
  const { userId } = await preferenceUser();
  const saved = await preferenceRPC(userId);
  return { userId, updatedAt: saved.updatedAt, revision: saved.revision, hasSave: Boolean(saved.data) };
}

export async function pullCloudSaveToLocal() {
  const { userId } = await preferenceUser();
  await refreshServerEconomy();
  const saved = await preferenceRPC(userId);
  if (saved.data) applyCloudSaveData({ state: saved.data });
  observedRevisions.set(userId, saved.revision);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CLOUD_PREFERENCES_PULLED_EVENT));
  return { updatedAt: saved.updatedAt, revision: saved.revision };
}
