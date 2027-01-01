import { create } from "zustand";
import { requireSupabase, syncSupabaseSessionFromLauncher } from "../services/supabaseClient";

import { DEFAULT_AVATAR, DEFAULT_BACK, STARTER_FRAME } from "./cosmeticAssets";
import { socialError, socialRequest, type CosmeticItem } from "./socialApi";
export { STARTER_FRAME };
const frameIdPattern = /^pixel-frame-(0[1-9]|1[0-6])$/;
export const isFrameId = (value: unknown): value is string =>
  typeof value === "string" && frameIdPattern.test(value);

type ProfileCosmetics = {
  userId: string | null;
  frame: string;
  rank: string;
  testBuy: boolean;
  ownershipError: string;
  ownedCosmetics: string[];
  avatar: string;
  back: string;
  publicBio: string;
  status: "guest" | "loading" | "ready" | "unavailable";
};

const guest: ProfileCosmetics = {
  userId: null, frame: STARTER_FRAME, rank: "player", testBuy: false, ownershipError: "", ownedCosmetics: [], avatar: DEFAULT_AVATAR, back: DEFAULT_BACK, publicBio: "", status: "guest",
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
      socialRequest<{ owned: string[]; avatar_id: string | null; back_id: string | null; bio: string; test_buy?: boolean; frame_id?: string; rank_id?: string }>(userId, "cosmetics").catch((error: Error) => error),
    ]);
    if (profile.error || frames.error) throw profile.error ?? frames.error;
    if (!current()) return;
    const complete = !(extras instanceof Error) && Array.isArray(extras?.owned);
    const owned = new Set((frames.data ?? []).map(row => row.frame_id).filter(isFrameId));
    if (complete) extras.owned.forEach(id => owned.add(id));
    const frame = complete && "frame_id" in extras ? extras.frame_id : profile.data?.frame_id;
    useProfileCosmetics.setState({
      frame: isFrameId(frame) && owned.has(frame) ? frame : STARTER_FRAME,
      rank: (complete && extras.rank_id) || profile.data?.rank_id || "player",
      ownedCosmetics: [...owned],
      testBuy: complete && extras.test_buy === true,
      ownershipError: complete ? "" : extras instanceof Error ? extras.message : "Не удалось загрузить все предметы.",
      avatar: complete ? extras.avatar_id ?? DEFAULT_AVATAR : DEFAULT_AVATAR,
      back: complete ? extras.back_id ?? DEFAULT_BACK : DEFAULT_BACK, publicBio: complete ? extras.bio : "",
      status: "ready",
    });
  } catch (error) {
    if (current()) {
      useProfileCosmetics.setState({ status: "unavailable", testBuy: false, ownershipError: socialError(error, "profile") });
    }
  }
}

export async function equipProfileFrame(frame: string) {
  const snapshot = useProfileCosmetics.getState();
  if (!isFrameId(frame)) throw new Error("Неизвестная рамка.");
  if (!snapshot.userId && frame === STARTER_FRAME) return;
  if (snapshot.status !== "ready") throw new Error("Открой игру через лаунчер для загрузки приобретённых рамок.");
  if (frame !== STARTER_FRAME && !snapshot.ownedCosmetics.includes(frame)) {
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
    || state.ownedCosmetics.includes(id);
}

export async function equipCosmetic(id: string, kind: "avatar" | "frame" | "back") {
  if (kind === "frame") return equipProfileFrame(id);
  const snapshot = useProfileCosmetics.getState();
  if (!snapshot.userId || snapshot.status !== "ready") throw new Error("Открой игру через лаунчер.");
  if (snapshot.ownershipError) throw new Error(snapshot.ownershipError);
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

let buying = false;

export async function testBuyCosmetic(item: CosmeticItem) {
  const snapshot = useProfileCosmetics.getState();
  const user = snapshot.userId;
  if (!user || !snapshot.testBuy || snapshot.status !== "ready" || snapshot.ownershipError || buying)
    throw new Error("Покупка пока недоступна.");
  buying = true;
  try {
    const session = await syncSupabaseSessionFromLauncher();
    if (session?.user.id !== user || useProfileCosmetics.getState().userId !== user)
      throw new Error("Сеанс лаунчера сменился.");
    const { data, error, status } = await requireSupabase().rpc("fraktum_test_buy_cosmetic", {p_item_id: item.id});
    if (error) throw new Error(socialError({...error, status}, "test_buy_cosmetic"));
    const current = useProfileCosmetics.getState();
    if (current.userId !== user || data?.user_id !== user || data.id !== item.id || data.kind !== item.kind
      || data.price_kop !== item.price_kop || typeof data.granted !== "boolean")
      throw new Error("Сервер не подтвердил покупку. Обновите инвентарь.");
    ++requestVersion;
    useProfileCosmetics.setState({ownedCosmetics: [...new Set([...current.ownedCosmetics, item.id])]});
    return data.granted as boolean;
  } finally { buying = false; }
}
