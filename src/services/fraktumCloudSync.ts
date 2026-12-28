import { requireSupabase, isSupabaseConfigured, syncSupabaseSessionFromLauncher, subscribeLauncherAuth, type FraktumCloudUser } from "./supabaseClient";
import { useGameStore } from "../useGameStore";

export type CloudAuthState = { configured: boolean; user: FraktumCloudUser | null };
export type UnifiedFraktumIdentity = { userId: string; displayName: string; avatarUrl: string };

export async function getUnifiedFraktumIdentity(): Promise<UnifiedFraktumIdentity | null> {
  const session = await syncSupabaseSessionFromLauncher();
  if (!session) return null;
  const { data, error } = await requireSupabase().from("profiles")
    .select("id,display_name,username,avatar_url").eq("id", session.user.id).maybeSingle();
  if (error) throw error;
  if (!data || data.id !== session.user.id) throw new Error("Профиль аккаунта ещё не создан. Откройте профиль в лаунчере.");
  const name = typeof data.display_name === "string" ? data.display_name.trim() : "";
  const username = typeof data.username === "string" ? data.username.trim() : "";
  return { userId: session.user.id, displayName: name || username || "Игрок FRAKTUM",
    avatarUrl: typeof data.avatar_url === "string" ? data.avatar_url : "" };
}

export async function syncUnifiedFraktumIdentityToGame() {
  const identity = await getUnifiedFraktumIdentity();
  if (!identity) return null;
  // The TatNet profile owns identity; game progress remains in its account partition.
  if ((await syncSupabaseSessionFromLauncher())?.user.id !== identity.userId) {
    throw new Error("Сеанс лаунчера сменился. Перезапустите игру.");
  }
  useGameStore.setState({ playerName: identity.displayName, avatar: identity.avatarUrl || "/vite.svg" });
  return identity;
}

export async function getCloudAuthState(): Promise<CloudAuthState> {
  try {
    const session = await syncSupabaseSessionFromLauncher();
    return { configured: isSupabaseConfigured(), user: session?.user ?? null };
  } catch {
    return { configured: isSupabaseConfigured(), user: null };
  }
}

export const onCloudAuthStateChange = subscribeLauncherAuth;

export function launcherAvatar(value: string | null | undefined) {
  return value && !value.startsWith("fraktum-avatar:") && !value.startsWith("/ui/fraktum/icons/") && value !== "/vite.svg" ? value : "";
}
