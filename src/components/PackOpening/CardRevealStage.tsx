import { useLayoutEffect, useRef } from "react";
import type { CardRarity, OwnedCard } from "../../game/types";
import { PackCardArt } from "./PackCardArt";
import { isFoilFace } from "../cardEffects/sprites";
import { ArchaicBurst, RarityBurst } from "./RarityBurst";
import { PACK_RETURN_MS, type PackOpeningPhase } from "./types";

const CARD_BACK_SRC = "/cards/card-back.png";

const RARITY_TITLE: Record<CardRarity, string> = {
  common: "ОБЫЧНАЯ",
  rare: "РЕДКАЯ",
  epic: "ЭПИЧЕСКАЯ",
  mythic: "МИФИЧЕСКАЯ",
  legendary: "ЛЕГЕНДАРНАЯ",
  chromatic: "ХРОМАТИЧЕСКАЯ",
  exotic: "ЭКЗОТИЧЕСКАЯ",
  divine: "БОЖЕСТВЕННАЯ",
  forgotten: "ЗАБЫТАЯ",
  archaic: "АРХАИЧЕСКАЯ",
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
  const frame = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = frame.current;
    if (phase !== "transition" || isLastCard || !element?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const slot = element.closest("[data-pack-opening]")?.querySelector(`[data-pack-slot="${cardIndex}"]`);
    if (!slot) return;
    const source = element.getBoundingClientRect();
    const target = slot.getBoundingClientRect();
    if (!source.width || !target.width) return;
    const dx = target.left + target.width / 2 - source.left - source.width / 2;
    const dy = target.top + target.height / 2 - source.top - source.height / 2;
    // Use local units when the live scene is scaled down inside the layout editor.
    const localScale = source.width / parseFloat(getComputedStyle(element).width);
    const scale = target.width / source.width;
    const animation = element.animate([
      { transform: "none" },
      { transform: `translate(${dx / localScale}px, ${dy / localScale}px) scale(${scale})` },
    ], { duration: PACK_RETURN_MS, easing: "cubic-bezier(.25,.65,.25,1)", fill: "forwards" });
    return () => animation.cancel();
  }, [cardIndex, isLastCard, phase]);

  const isFoil = isFoilFace(card);
  const isVisible = phase === "reveal" || phase === "transition";

  if (!isVisible) return null;

  return (
    <section
      data-layout-id="card" data-layout-safe className={`hpo-cardRevealScene phase-${phase} rarity-${card.rarity} ${
        isFoil ? "is-foil" : ""
      }${isLastCard ? " is-last" : ""}`}
      aria-live="polite"
    >
      {card.rarity === "archaic" && <div className="hpo-legacyReveal"><ArchaicBurst /></div>}
      <div className="hpo-rarityTitleBlock"><h2>{RARITY_TITLE[card.rarity]}</h2></div>

      <div className="hpo-revealShowcase">
        <RarityBurst rarity={card.rarity} isFoil={isFoil} />
        <div ref={frame} className="hpo-revealCardFrame" data-hpo-no-advance>
          <div className="hpo-revealCardInner">
            <div className="hpo-revealCardFace hpo-revealCardBack">
              <img src={CARD_BACK_SRC} alt="Рубашка карты" draggable={false} />
            </div>
            <div className="hpo-revealCardFace hpo-revealCardFront">
              <PackCardArt card={card} />
            </div>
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

      <button type="button" className="hpo-screenContinueHint pixel-control"
        disabled={phase !== "reveal" || !canAdvance} onClick={onContinue}>
        {isLastCard ? "ПОКАЗАТЬ РЕЗУЛЬТАТ" : "К ОСТАВШИМСЯ КАРТАМ"}
      </button>
    </section>
  );
}
