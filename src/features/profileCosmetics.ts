import { create } from "zustand";
import { requireSupabase, syncSupabaseSessionFromLauncher } from "../services/supabaseClient";

export const STARTER_FRAME = "pixel-frame-01";
const frameIdPattern = /^pixel-frame-(0[1-9]|1[0-6])$/;
export const isFrameId = (value: unknown): value is string =>
  typeof value === "string" && frameIdPattern.test(value);

type ProfileCosmetics = {
  userId: string | null;
  frame: string;
  rank: string;
  ownedFrames: string[];
  status: "guest" | "loading" | "ready" | "unavailable";
};

const guest: ProfileCosmetics = {
  userId: null, frame: STARTER_FRAME, rank: "player", ownedFrames: [], status: "guest",
};

export const useProfileCosmetics = create<ProfileCosmetics>()(() => guest);

let requestVersion = 0;
export async function loadProfileCosmetics(userId: string) {
  const request = ++requestVersion;
  if (useProfileCosmetics.getState().userId !== userId) {
    useProfileCosmetics.setState({ ...guest, userId, status: "loading" });
  }
  const current = () => request === requestVersion && useProfileCosmetics.getState().userId === userId;
  try {
    const client = requireSupabase();
    const [profile, frames] = await Promise.all([
      client.from("fraktum_profile_cosmetics").select("frame_id,rank_id").eq("user_id", userId).maybeSingle(),
      client.from("fraktum_profile_frames").select("frame_id").eq("user_id", userId),
    ]);
    if (profile.error || frames.error) throw profile.error ?? frames.error;
    if (!current()) return;
    const ownedFrames = (frames.data ?? []).map(row => row.frame_id).filter(isFrameId);
    const frame = profile.data?.frame_id;
    useProfileCosmetics.setState({
      frame: isFrameId(frame) && ownedFrames.includes(frame) ? frame : STARTER_FRAME,
      rank: profile.data?.rank_id ?? "player",
      ownedFrames,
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
