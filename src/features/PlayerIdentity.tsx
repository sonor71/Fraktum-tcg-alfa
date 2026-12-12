import { useGameStore } from "../useGameStore";
import { FRAMES, TITLES, avatarIndex, canUseTitle, useIdentity } from "./playerIdentityState";

export function PixelAtlasTile({ index, className = "" }: { index: number; className?: string }) {
  const x = (index % 8) * (100 / 7);
  const y = Math.floor(index / 8) * (100 / 3);
  return <span aria-hidden="true" className={"frPixelAtlasTile " + className}
    style={{ backgroundPosition: x + "% " + y + "%" }} />;
}
type PortraitProps = {
  size?: "tiny" | "small" | "large";
  className?: string;
  showTitle?: boolean;
};
export function PlayerPortrait({ size = "small", className = "", showTitle = false }: PortraitProps) {
  const avatar = useGameStore((state) => state.avatar);
  const playerName = useGameStore((state) => state.playerName);
  const level = useGameStore((state) => state.level);
  const wins = useGameStore((state) => state.wins);
  const cardCount = useGameStore((state) => state.ownedCards.length);
  const frame = useIdentity((state) => state.frame);
  const selectedTitle = useIdentity((state) => state.title);
  const validTitle = canUseTitle(selectedTitle, level, wins, cardCount) ? selectedTitle : "wanderer";
  const title = TITLES.find((item) => item.id === validTitle)?.label ?? "Искатель";

  return (
    <span className={"frPlayerPortrait is-" + size + " " + className} data-frame={frame} title={playerName}>
      {(() => {
        const index = avatarIndex(avatar);
        const isCustomPhoto = Boolean(avatar && index === null &&
          avatar !== "/vite.svg" && !avatar.startsWith("/ui/fraktum/icons/"));
        return isCustomPhoto
          ? <img src={avatar} alt="" draggable={false} />
          : <PixelAtlasTile index={index ?? 0} className="frPortraitAvatarArt" />;
      })()}
      <PixelAtlasTile index={FRAMES.find(item => item.id === frame)?.index ?? FRAMES[0].index}
        className="frPortraitFrameArt" />
      {showTitle ? <span className="frPortraitCaption">{title}</span> : null}
    </span>
  );
}

export function PlayerIdentityChip({ compact = false }: { compact?: boolean }) {
  const name = useGameStore((state) => state.playerName);
  const level = useGameStore((state) => state.level);
  const wins = useGameStore((state) => state.wins);
  const cards = useGameStore((state) => state.ownedCards.length);
  const selectedTitle = useIdentity((state) => state.title);
  const titleId = canUseTitle(selectedTitle, level, wins, cards) ? selectedTitle : "wanderer";
  const title = TITLES.find((item) => item.id === titleId)?.label ?? "Искатель";
  return (
    <span className={"frIdentityChip" + (compact ? " is-compact" : "")}>
      <PlayerPortrait size={compact ? "tiny" : "small"} />
      <span className="frIdentityText"><strong>{name || "Игрок FRAKTUM"}</strong><small>{title} · LVL {level}</small></span>
    </span>
  );
}
