import { createClient } from "@supabase/supabase-js";
import { isPublicTatNetKey, publicTatNetUrl, requireSupabase, supabase } from "../services/supabaseClient";

const publicKey = import.meta.env.VITE_TATNET_PUBLISHABLE_KEY;
const guest = isPublicTatNetKey(publicKey) ? createClient(publicTatNetUrl, publicKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}) : null;

export type CosmeticKind = "avatar" | "frame" | "back";
export type CosmeticItem = {
  id: string;
  kind: CosmeticKind;
  price_kop: number;
  is_free?: boolean;
  for_sale?: boolean;
  label: string;
};
export type DailyShop = {
  server_now: string;
  starts_at: string;
  ends_at: string;
  offers: CosmeticItem[];
  catalog: CosmeticItem[];
};
export type PublicFace = {
  id: string; nickname: string; avatar_url: string | null; rank_id: string;
  avatar_id: string | null; frame_id: string | null; back_id: string | null;
};
export type FriendRow = PublicFace & {
  relation: "friend" | "outgoing" | "incoming"; request_id: string | null; presence: "online" | "offline" | "unknown";
};
export type RankedStats = { player: string; wins: number; losses: number; games: number; place: number };
export type PublicPlayer = PublicFace & {
  bio: string; stats: RankedStats | null; showcase: {base_id: string; serial: string; foil: boolean}[];
};
export type Leaderboard = {
  status: "ready" | "awaiting_formula" | "awaiting_results"; rows: (PublicFace & RankedStats)[];
  total?: number; me?: RankedStats | null;
};

export async function fetchDailyShop(): Promise<DailyShop> {
  const client = supabase ?? guest;
  if (!client) throw new Error("Открой игру через Fraktum Launcher для подключения к витрине.");
  const { data, error } = await client.rpc("fraktum_daily_shop");
  if (error || !data || !Array.isArray(data.offers) || !Array.isArray(data.catalog)
    || !Number.isFinite(Date.parse(data.server_now)) || Date.parse(data.ends_at) <= Date.parse(data.server_now)) {
    throw new Error("Ежедневная витрина сейчас недоступна.");
  }
  return data;
}

export async function socialRequest<T>(user: string, action: string,
  args: { p_target?: string; p_text?: string; p_offset?: number; p_ids?: string[] } = {}): Promise<T> {
  const { data, error } = await requireSupabase().rpc("fraktum_social", {
    p_action: action, p_expected_user: user, ...args,
  });
  if (error) throw new Error(error.message);
  return data as T;
}

export const isPlayerId = (id: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);

export function safePortraitUrl(url?: string | null) {
  return url?.startsWith(publicTatNetUrl + "/storage/v1/object/public/avatars/") ? url : null;
}
