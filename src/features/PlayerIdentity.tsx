import { create } from "zustand";
import { persist } from "zustand/middleware";
import { RankBadge } from "./PlayerRanks";
import { STARTER_FRAME, useProfileCosmetics } from "./profileCosmetics";
import { launcherAvatar } from "../services/fraktumCloudSync";
import { safePortraitUrl, type PublicFace } from "./socialApi";
import { useGameStore } from "../useGameStore";

/** 64px tiles from the 512x256 atlas created from the user's profile ZIP. */
export const AVATARS = [
  { id: "pixel-avatar-01", label: "Аватар 01", index: 0 },
  { id: "pixel-avatar-02", label: "Аватар 02", index: 1 },
  { id: "pixel-avatar-03", label: "Аватар 03", index: 2 },
  { id: "pixel-avatar-04", label: "Аватар 04", index: 3 },
  { id: "pixel-avatar-05", label: "Аватар 05", index: 4 },
  { id: "pixel-avatar-06", label: "Аватар 06", index: 5 },
  { id: "pixel-avatar-07", label: "Аватар 07", index: 6 },
  { id: "pixel-avatar-08", label: "Аватар 08", index: 7 },
  { id: "pixel-avatar-09", label: "Аватар 09", index: 8 },
  { id: "pixel-avatar-10", label: "Аватар 10", index: 9 },
  { id: "pixel-avatar-11", label: "Аватар 11", index: 10 },
  { id: "pixel-avatar-12", label: "Аватар 12", index: 11 },
  { id: "pixel-avatar-13", label: "Аватар 13", index: 12 },
  { id: "pixel-avatar-14", label: "Аватар 14", index: 13 },
  { id: "pixel-avatar-15", label: "Аватар 15", index: 14 },
] as const;
export const FRAMES = [
  { id: "pixel-frame-01", label: "Рамка 01", index: 16, color: "#90b8d1" },
  { id: "pixel-frame-02", label: "Рамка 02", index: 17, color: "#90b8d1" },
  { id: "pixel-frame-03", label: "Рамка 03", index: 18, color: "#90b8d1" },
  { id: "pixel-frame-04", label: "Рамка 04", index: 19, color: "#90b8d1" },
  { id: "pixel-frame-05", label: "Рамка 05", index: 20, color: "#90b8d1" },
  { id: "pixel-frame-06", label: "Рамка 06", index: 21, color: "#90b8d1" },
  { id: "pixel-frame-07", label: "Рамка 07", index: 22, color: "#90b8d1" },
  { id: "pixel-frame-08", label: "Рамка 08", index: 23, color: "#90b8d1" },
  { id: "pixel-frame-09", label: "Рамка 09", index: 24, color: "#90b8d1" },
  { id: "pixel-frame-10", label: "Рамка 10", index: 25, color: "#90b8d1" },
  { id: "pixel-frame-11", label: "Рамка 11", index: 26, color: "#90b8d1" },
  { id: "pixel-frame-12", label: "Рамка 12", index: 27, color: "#90b8d1" },
  { id: "pixel-frame-13", label: "Рамка 13", index: 28, color: "#90b8d1" },
  { id: "pixel-frame-14", label: "Рамка 14", index: 29, color: "#90b8d1" },
  { id: "pixel-frame-15", label: "Рамка 15", index: 30, color: "#90b8d1" },
  { id: "pixel-frame-16", label: "Рамка 16", index: 31, color: "#90b8d1" },
] as const;
export function PixelAtlasTile({ index, className = "" }: { index: number; className?: string }) {
  const x = (index % 8) * (100 / 7);
  const y = Math.floor(index / 8) * (100 / 3);
  return <span aria-hidden="true" className={"frPixelAtlasTile " + className}
    style={{ backgroundPosition: x + "% " + y + "%" }} />;
}
export type FrameId = (typeof FRAMES)[number]["id"];
export type MusicTrack = "cycle" | "main" | "crown";

type IdentityState = {
  bio: string;
  musicTrack: MusicTrack;
  setBio: (text: string) => void;
  setMusicTrack: (track: MusicTrack) => void;
};
export const useIdentity = create<IdentityState>()(
  persist((set) => ({
    bio: "", musicTrack: "cycle",
    setBio: (bio) => set({ bio: bio.slice(0, 140) }),
    setMusicTrack: (musicTrack) => set({ musicTrack }),
  }), { name: "fraktum-identity-v1" })
);

type PortraitProps = {
  size?: "tiny" | "small" | "large";
  className?: string;
  previewFrame?: string;
  previewAvatar?: string;
};
export function IdentityPortrait({ avatarId, avatarUrl, frame = STARTER_FRAME, size = "small", className = "" }: {
  avatarId?: string | null; avatarUrl?: string | null; frame?: string | null; size?: PortraitProps["size"]; className?: string;
}) {
  const avatar = AVATARS.find(item => item.id === avatarId);
  const frameArt = FRAMES.find(item => item.id === (frame ?? STARTER_FRAME));
  const url = safePortraitUrl(avatarUrl);
  return <span className={`frPlayerPortrait is-${size} ${className}`} data-frame={frame ?? STARTER_FRAME} data-avatar={avatarId ?? undefined}>
    {avatar ? <PixelAtlasTile index={avatar.index} className="frPortraitAvatarArt" />
      : url && <img src={url} alt="" draggable={false} referrerPolicy="no-referrer" />}
    {frameArt && <PixelAtlasTile index={frameArt.index} className="frPortraitFrameArt" />}
  </span>;
}

export function PublicPortrait({ player, size = "tiny" }: {player: PublicFace; size?: PortraitProps["size"]}) {
  return <IdentityPortrait avatarId={player.avatar_id} avatarUrl={player.avatar_url} frame={player.frame_id} size={size} />;
}

export function PlayerPortrait({ size, className, previewFrame, previewAvatar }: PortraitProps) {
  const avatar = useGameStore(state => state.avatar);
  const account = useProfileCosmetics(state => state.userId);
  const selectedFrame = useProfileCosmetics(state => state.frame);
  const selectedAvatar = useProfileCosmetics(state => state.avatar);
  return <IdentityPortrait size={size} className={className} avatarId={previewAvatar ?? selectedAvatar}
    frame={previewFrame ?? selectedFrame} avatarUrl={account ? launcherAvatar(avatar) : null} />;
}

export function PlayerIdentityChip({ compact = false }: { compact?: boolean }) {
  const name = useGameStore((state) => state.playerName);
  const level = useGameStore((state) => state.level);

  return (
    <span className={"frIdentityChip pixel-profile" + (compact ? " is-compact" : "")}>
      <PlayerPortrait size={compact ? "tiny" : "small"} />
      <span className="frIdentityText"><strong>{name || "Игрок FRAKTUM"}</strong><small>LVL {level}</small><RankBadge /></span>
    </span>
  );
}
