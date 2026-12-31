import type { OwnedCard } from "../../game/types";

export const PACK_FLIP_MS = 420;
export const PACK_RETURN_MS = 260;

export type PackOpeningPhase =
  | "sealed"
  | "opening"
  | "cards"
  | "reveal"
  | "transition"
  | "summary";

export type PackOpeningState = {
  phase: PackOpeningPhase;
  currentCardIndex: number;
  revealedCardIndexes: number[];
};

export type PackOpeningAction =
  | { type: "RESET" }
  | { type: "START_OPENING" }
  | { type: "OPENING_COMPLETE" }
  | { type: "NEXT_CARD" }
  | { type: "FINISH_TRANSITION"; totalCards: number }
  | { type: "SELECT_CARD"; index: number; totalCards: number };

export type PackOpeningPackData = {
  packId: string;
  title: string;
  artSrc: string;
  fallbackArtSrc: string;
};

export type PackOpeningOverlayProps = {
  cards: OwnedCard[];
  packData: PackOpeningPackData;
  onClose: () => void;
  onBackToShop: () => void;
  onBuyAnother: () => void;
  embedded?: boolean;
  samplePhase?: PackOpeningPhase;
};
