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
export type RankedStats = { player: string; wins: number; losses: number; games: number; place: number; score?: number | null; valid_deck?: boolean };
export type PublicPlayer = PublicFace & {
  valid_deck?: boolean; score?: number; formula_published?: boolean;
  bio: string; stats: RankedStats | null; showcase: {base_id: string; serial: string; foil: boolean}[];
};
export type Leaderboard = {
  status: "ready" | "awaiting_formula" | "awaiting_results"; rows: (PublicFace & RankedStats)[];
  total?: number; me?: RankedStats | null;
};

export function socialError(error: unknown, action: string) {
  const {code, status, message} = (error ?? {}) as {code?: string; status?: number; message?: string};
  if (import.meta.env.DEV) {
    // Do not log request parameters, raw errors, user IDs, headers or tokens.
    console.warn("[TatNet]", action, status ?? "network", /^[A-Z0-9]{5,8}$/.test(code ?? "") ? code : "unknown");
  }
  if (message === "SEARCH_RATE_LIMIT") return "Подождите секунду и повторите поиск.";
  if (message === "OFFER_UNAVAILABLE") return "Предложение изменилось. Обновите витрину.";
  if (message === "TEST_PURCHASE_DISABLED") return "Тестовые покупки для этого аккаунта отключены.";
  if (message === "DECK_UNAVAILABLE") return "Серверная коллекция пока не подключена.";
  if (message === "INVALID_DECK") return "Проверьте состав колоды и владение картами.";
  if (code === "PGRST202" || code === "42883" || code === "42P01" || status === 404)
    return "Служба TatNet ещё не подключена. Повторите позже.";
  if (status === 401 || status === 403 || code === "42501" || code === "PGRST301")
    return "Проверьте вход в Fraktum Launcher и права аккаунта.";
  if (status === 0 || (typeof navigator !== "undefined" && !navigator.onLine) || error instanceof TypeError)
    return "Нет подключения к TatNet. Проверьте сеть.";
  return "Ошибка сервера TatNet. Повторите запрос.";
}

export async function fetchDailyShop(): Promise<DailyShop> {
  const client = supabase ?? guest;
  if (!client) throw new Error("Открой игру через Fraktum Launcher для подключения к витрине.");
  const { data, error, status } = await client.rpc("fraktum_daily_shop");
  if (error) throw new Error(socialError({...error, status}, "daily_shop"));
  if (!data || !Array.isArray(data.offers) || !Array.isArray(data.catalog)
    || !(Date.parse(data.ends_at) > Date.parse(data.server_now))) {
    throw new Error("Сервер вернул некорректную витрину.");
  }
  const shop = data as DailyShop;
  const seen = new Set<string>();
  for (const offer of shop.offers) {
    const item = shop.catalog.find(entry => entry.id === offer.id);
    if (!item || seen.has(item.id) || item.kind !== offer.kind || item.price_kop !== offer.price_kop
      || item.for_sale === false || item.is_free || !Number.isInteger(offer.price_kop) || offer.price_kop <= 0
      || !["avatar","frame","back"].includes(item.kind)) {
      throw new Error("Витрина изменилась. Обновите предложения.");
    }
    seen.add(item.id);
  }
  return shop;
}

export async function socialRequest<T>(user: string, action: string,
  args: { p_target?: string; p_text?: string; p_offset?: number; p_ids?: string[] } = {}): Promise<T> {
  const { data, error, status } = await requireSupabase().rpc("fraktum_social", {
    p_action: action, p_expected_user: user, ...args,
  });
  if (error) throw new Error(socialError({...error, status}, action));
  return data as T;
}

export const isPlayerId = (id: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);

export function safePortraitUrl(url?: string | null) {
  return url?.startsWith(publicTatNetUrl + "/storage/v1/object/public/avatars/") ? url : null;
}
