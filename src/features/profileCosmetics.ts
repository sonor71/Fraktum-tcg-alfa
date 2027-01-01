import { create } from "zustand";
import { requireSupabase, syncSupabaseSessionFromLauncher } from "../services/supabaseClient";

import { DEFAULT_AVATAR, DEFAULT_BACK, STARTER_FRAME } from "./cosmeticAssets";
import { socialRequest } from "./socialApi";
export { STARTER_FRAME };
const frameIdPattern = /^pixel-frame-(0[1-9]|1[0-6])$/;
export const isFrameId = (value: unknown): value is string =>
  typeof value === "string" && frameIdPattern.test(value);

type ProfileCosmetics = {
  userId: string | null;
  frame: string;
  rank: string;
  ownedFrames: string[];
  ownedCosmetics: string[];
  avatar: string;
  back: string;
  publicBio: string;
  status: "guest" | "loading" | "ready" | "unavailable";
};

const guest: ProfileCosmetics = {
  userId: null, frame: STARTER_FRAME, rank: "player", ownedFrames: [], ownedCosmetics: [], avatar: DEFAULT_AVATAR, back: DEFAULT_BACK, publicBio: "", status: "guest",
};

export const useProfileCosmetics = create<ProfileCosmetics>()(() => guest);

let requestVersion = 0;

export function clearProfileCosmetics() {
  ++requestVersion;
  useProfileCosmetics.setState(guest);
}
export async function loadProfileCosmetics(userId: string) {
  const request = ++requestVersion;
  if (useProfileCosmetics.getState().userId !== userId) {
    useProfileCosmetics.setState({ ...guest, userId, status: "loading" });
  }
  const current = () => request === requestVersion && useProfileCosmetics.getState().userId === userId;
  try {
    const client = requireSupabase();
    const [profile, frames, extras] = await Promise.all([
      client.from("fraktum_profile_cosmetics").select("frame_id,rank_id").eq("user_id", userId).maybeSingle(),
      client.from("fraktum_profile_frames").select("frame_id").eq("user_id", userId),
      socialRequest<{ owned: string[]; avatar_id: string | null; back_id: string | null; bio: string }>(userId, "cosmetics").catch(() => null),
    ]);
    if (profile.error || frames.error) throw profile.error ?? frames.error;
    if (!current()) return;
    const ownedFrames = (frames.data ?? []).map(row => row.frame_id).filter(isFrameId);
    const frame = profile.data?.frame_id;
    useProfileCosmetics.setState({
      frame: isFrameId(frame) && ownedFrames.includes(frame) ? frame : STARTER_FRAME,
      rank: profile.data?.rank_id ?? "player",
      ownedFrames,
      ...(Array.isArray(extras?.owned) && extras && { ownedCosmetics: extras.owned, avatar: extras.avatar_id ?? DEFAULT_AVATAR,
        back: extras.back_id ?? DEFAULT_BACK, publicBio: extras.bio }),
      status: "ready",
    });
  } catch {
    if (current() && useProfileCosmetics.getState().status !== "ready") {
      useProfileCosmetics.setState({ status: "unavailable" });
    }
  }
}

export async function equipProfileFrame(frame: string) {
  const snapshot = useProfileCosmetics.getState();
  if (!isFrameId(frame)) throw new Error("Неизвестная рамка.");
  if (!snapshot.userId && frame === STARTER_FRAME) return;
  if (snapshot.status !== "ready") throw new Error("Открой игру через лаунчер для загрузки приобретённых рамок.");
  if (frame !== STARTER_FRAME && !snapshot.ownedFrames.includes(frame)) {
    throw new Error("Рамка ещё не получена. Доступен предпросмотр.");
  }
  const session = await syncSupabaseSessionFromLauncher();
  if (!session || session.user.id !== snapshot.userId) throw new Error("Сеанс лаунчера сменился.");
  const { data, error } = await requireSupabase().rpc("fraktum_equip_profile_frame", { requested_frame: frame });
  if (error || data !== frame || useProfileCosmetics.getState().userId !== snapshot.userId) {
    throw new Error("Сервер не подтвердил выбор рамки.");
  }
  ++requestVersion;
  useProfileCosmetics.setState({ frame, status: "ready" });
}

export function ownsCosmetic(state: ProfileCosmetics, id: string) {
  return [STARTER_FRAME, DEFAULT_AVATAR, DEFAULT_BACK].includes(id)
    || state.ownedFrames.includes(id) || state.ownedCosmetics.includes(id);
}

export async function equipCosmetic(id: string, kind: "avatar" | "frame" | "back") {
  if (kind === "frame") return equipProfileFrame(id);
  const snapshot = useProfileCosmetics.getState();
  if (!snapshot.userId || snapshot.status !== "ready") throw new Error("Открой игру через лаунчер.");
  if (!ownsCosmetic(snapshot, id)) throw new Error("Предмет пока не принадлежит игроку.");
  const session = await syncSupabaseSessionFromLauncher();
  if (session?.user.id !== snapshot.userId) throw new Error("Сеанс лаунчера сменился.");
  const result = await socialRequest<string>(snapshot.userId, "equip", { p_text: id });
  if (result !== id || useProfileCosmetics.getState().userId !== snapshot.userId) {
    throw new Error("Сервер не подтвердил выбор оформления.");
  }
  ++requestVersion;
  useProfileCosmetics.setState({ [kind]: id });
}
