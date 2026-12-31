import { useState } from "react";
import type { CardRarity, OwnedCard } from "../../game/types";
import PassportArtwork from "../CardPassport/PassportArtwork";
import { isFoilFace } from "../cardEffects/sprites";
import { ArchaicBurst, RarityBurst } from "./RarityBurst";
import type { PackOpeningPhase } from "./types";

const CARD_BACK_SRC = "/cards/card-back.png";

const RARITY_COPY: Record<
  CardRarity,
  { title: string; subtitle: string; code: string }
> = {
  common: {
    title: "ОБЫЧНАЯ",
    subtitle: "Стабильная сигнатура",
    code: "STANDARD DROP",
  },
  rare: {
    title: "РЕДКАЯ",
    subtitle: "Обнаружен усиленный резонанс",
    code: "RARE SIGNAL",
  },
  epic: {
    title: "ЭПИЧЕСКАЯ",
    subtitle: "Фиолетовый импульс подтверждён",
    code: "EPIC SURGE",
  },
  mythic: {
    title: "МИФИЧЕСКАЯ",
    subtitle: "Нестабильная красная аномалия",
    code: "MYTHIC BREACH",
  },
  legendary: {
    title: "ЛЕГЕНДАРНАЯ",
    subtitle: "Золотой протокол активирован",
    code: "LEGENDARY RELIC",
  },
  chromatic: {
    title: "ХРОМАТИЧЕСКАЯ",
    subtitle: "Призматический спектр разрушен",
    code: "CHROMATIC BREAK",
  },
  exotic: {
    title: "ЭКЗОТИЧЕСКАЯ",
    subtitle: "Двойная энергия неизвестного класса",
    code: "EXOTIC ANOMALY",
  },
  divine: {
    title: "БОЖЕСТВЕННАЯ",
    subtitle: "Протокол вознесения завершён",
    code: "DIVINE ASCENSION",
  },
  forgotten: {
    title: "ЗАБЫТАЯ",
    subtitle: "Архив памяти восстановлен",
    code: "FORGOTTEN MEMORY",
  },
  archaic: {
    title: "АРХАИЧЕСКАЯ",
    subtitle: "Древний разлом отвечает",
    code: "ARCHAIC RIFT",
  },
};

export function CardRevealStage({
  card,
  phase,
  cardIndex,
  totalCards,
  canAdvance,
  isLastCard,
  onContinue,
}: {
  card: OwnedCard;
  phase: PackOpeningPhase;
  cardIndex: number;
  totalCards: number;
  canAdvance: boolean;
  isLastCard: boolean;
  onContinue: () => void;
}) {
  const [frontSrc, setFrontSrc] = useState(
    card.frontSrc || card.image || CARD_BACK_SRC,
  );
  const isFoil = isFoilFace(card);
  const presentation = RARITY_COPY[card.rarity];
  const isVisible = phase === "reveal" || phase === "transition";

  if (!isVisible) return null;

  return (
    <section
      data-layout-id="card" data-layout-safe className={`hpo-cardRevealScene phase-${phase} rarity-${card.rarity} ${
        isFoil ? "is-foil" : ""
      }`}
      aria-live="polite"
    >
      {card.rarity === "archaic" && <div className="hpo-legacyReveal"><ArchaicBurst /></div>}

      <div className="hpo-rarityTitleBlock">
        <span>{presentation.code}</span>
        <h2>{presentation.title}</h2>
        <p>{presentation.subtitle}</p>
      </div>

      <div className="hpo-revealCardFrame" key={card.instanceId}>
        <RarityBurst rarity={card.rarity} isFoil={isFoil} />
        <div className="hpo-revealCardInner">
          <div className="hpo-revealCardFace hpo-revealCardBack">
            <img src={CARD_BACK_SRC} alt="Рубашка карты" draggable={false} />
          </div>
          <div className="hpo-revealCardFace hpo-revealCardFront">
            <PassportArtwork className="hpo-cardFaceArtwork" foil={isFoil && frontSrc !== CARD_BACK_SRC}
              src={frontSrc}
              alt={card.title}
              onError={() => setFrontSrc(CARD_BACK_SRC)}
            />
          </div>
        </div>
      </div>

      <div className="hpo-revealMeta">
        <div>
          <span>КАРТА {cardIndex + 1} / {totalCards}</span>
          <strong>{card.title}</strong>
        </div>
        <div>
          <span>{isFoil ? "FOIL SERIAL" : card.rarity.toUpperCase()}</span>
          <strong>{card.instanceId}</strong>
        </div>
        <div>
          <span>MARKET VALUE</span>
          <strong>₵ {card.marketValue.toLocaleString("ru-RU")}</strong>
        </div>
      </div>

      {phase === "reveal" ? (
        <button type="button" className="hpo-screenContinueHint is-ready pixel-control" disabled={!canAdvance}
          onClick={onContinue}>
          {isLastCard ? "ПОКАЗАТЬ РЕЗУЛЬТАТ" : "К ОСТАВШИМСЯ КАРТАМ"}
        </button>
      ) : null}
    </section>
  );
}
