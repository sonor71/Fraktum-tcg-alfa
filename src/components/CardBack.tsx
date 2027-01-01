import type { ComponentPropsWithoutRef } from "react";
import { cardBackSource, DEFAULT_BACK, fallbackCardBack } from "../features/cosmeticAssets";
import { useProfileCosmetics } from "../features/profileCosmetics";

type Props = Omit<ComponentPropsWithoutRef<"img">, "src" | "onError"> & { backId?: string | null };
export function CardBack({ backId, alt = "", ...props }: Props) {
  const equipped = useProfileCosmetics(s => s.back);
  const source = cardBackSource(backId === undefined ? equipped : backId ?? DEFAULT_BACK);
  return <img {...props} data-card-back-art="" key={source} src={source} alt={alt} draggable={false} onError={fallbackCardBack} />;
}
