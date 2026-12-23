import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isPublicTatNetKey, publicTatNetUrl, requireSupabase, syncSupabaseSessionFromLauncher } from "../../services/supabaseClient";
import { emptyLayout, parseLayout, type Layout } from "./model";

import type { Screen } from "./screens";

const bucket = "fraktum-home-layout";
const key = import.meta.env.VITE_TATNET_PUBLISHABLE_KEY;
const guest = isPublicTatNetKey(key)
  ? createClient(publicTatNetUrl, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  : null;

export type Published = { version: number; layout: Layout };
export type Revision = { version: number; created_at: string; restored_from: number | null };
async function rpc(client: SupabaseClient, name: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

function screenRpc(client: SupabaseClient, screen: Screen, operation: string, args?: Record<string, unknown>) {
  return screen === "home"
    ? rpc(client, "fraktum_home_" + operation, args)
    : rpc(client, "fraktum_ui_" + operation, { screen, ...args });
}

export async function publishedLayout(client?: SupabaseClient, screen: Screen = "home"): Promise<Published> {
  const connection = client ?? guest;
  if (!connection) return { version: 0, layout: emptyLayout };
  const row = await screenRpc(connection, screen, "current");
  if (!row) return { version: 0, layout: emptyLayout };
  if (!Number.isSafeInteger(row.version) || row.version < 1) throw new Error("Некорректная версия макета");
  return { version: row.version, layout: parseLayout(row.layout, screen) };
}

export async function layoutAdmin() {
  const session = await syncSupabaseSessionFromLauncher();
  if (!session) return null;
  const client = requireSupabase();
  return await rpc(client, "fraktum_home_can_edit") === true ? { userId: session.user.id, client } : null;
}

export async function recentLayouts(client: SupabaseClient, before?: number, screen: Screen = "home"): Promise<Revision[]> {
  return await screenRpc(client, screen, "history", before ? { before_version: before } : undefined);
}

export async function publishLayout(client: SupabaseClient, expected: number, layout: Layout, screen: Screen = "home") {
  return await screenRpc(client, screen, "publish", { expected_version: expected, document: parseLayout(layout, screen) });
}

export async function restoreLayout(client: SupabaseClient, expected: number, version: number, screen: Screen = "home") {
  return await screenRpc(client, screen, "restore", { expected_version: expected, source_version: version });
}

export async function layoutImages(client: SupabaseClient | undefined, paths: string[]) {
  if (!paths.length) return {};
  const connection = client ?? guest;
  if (!connection) return {};
  const { data, error } = await connection.storage.from(bucket).createSignedUrls(paths, 3600);
  if (error) throw new Error(error.message);
  const urls: Record<string, string> = {};
  for (const item of data) {
    if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
  }
  return urls;
}

export async function uploadLayoutImage(client: SupabaseClient, file: File) {
  if (!["image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error("Выберите PNG или WebP размером до 5 МБ");
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const png = bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (file.type === "image/png" ? !png : !webp) throw new Error("Содержимое файла не соответствует формату изображения");
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  bitmap.close();
  if (width > 4096 || height > 4096) throw new Error("Размер изображения ограничен 4096 × 4096");
  const path = crypto.randomUUID() + (png ? ".png" : ".webp");
  const storage = client.storage.from(bucket);
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  const signed = await storage.createSignedUrl(path, 3600);
  // Upload succeeded. The editor can still save the file reference if signing is temporarily unavailable.
  return { path, url: signed.data?.signedUrl, width, height };
}
