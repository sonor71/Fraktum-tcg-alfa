import { useState } from "react";
import type { OwnedCard } from "../../game/types";
import PassportArtwork from "../CardPassport/PassportArtwork";
import { isFoilFace } from "../cardEffects/sprites";

const CARD_BACK = "/cards/card-back.png";

export function PackCardArt({ card }: { card: OwnedCard }) {
  const [unavailable, setUnavailable] = useState(false);
  const source = unavailable ? CARD_BACK : card.frontSrc || card.image || CARD_BACK;
  return <PassportArtwork className="hpo-cardFaceArtwork" src={source} alt={card.title}
    foil={source !== CARD_BACK && isFoilFace(card)} onError={() => setUnavailable(true)} />;
}
