import { useLayoutRoot } from "../../features/homeLayout/surface";
import {
  useCallback,
  useEffect,
  useReducer,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import type { CardRarity, OwnedCard } from "../../game/types";
import { playPackOpen, playRareDrop } from "../../services/audio";
import { PackCardArt } from "./PackCardArt";
import { RarityBurst } from "./RarityBurst";
import { isFoilFace, rarityStrips, foilReveal, foilShimmer, preloadStrip } from "../cardEffects/sprites";
import { CardRevealStage } from "./CardRevealStage";
import { PackShell } from "./PackShell";
import {
  initialPackOpeningState,
  packOpeningReducer,
} from "./packOpeningMachine";
import { PACK_FLIP_MS, PACK_RETURN_MS, type PackOpeningOverlayProps } from "./types";
import "./pack-opening.css";

const HIGH_RARITIES = new Set<CardRarity>(["epic", "mythic", "legendary", "chromatic", "exotic", "divine", "forgotten", "archaic"]);
const OPENING_MS = 760;


type SummaryStyle = CSSProperties & {
  "--hpo-summary-delay": string;
};

function SummaryCard({ card, index }: { card: OwnedCard; index: number }) {
  const isFoil = isFoilFace(card);

  return (
    <article
      className={`hpo-summaryCard rarity-${card.rarity} ${
        isFoil ? "is-foil" : ""
      }`}
      style={{ "--hpo-summary-delay": `${130 + index * 95}ms` } as SummaryStyle}
    >
      <div className="hpo-summaryShowcase">
        <RarityBurst rarity={card.rarity} isFoil={isFoil} />
        <div className="hpo-summaryCardArt"><PackCardArt card={card} /></div>
      </div>
      <div className="hpo-summaryCardMeta">
        <strong>{card.title}</strong>
        <span>{card.rarity.toUpperCase()}{isFoil && " · FOIL"}</span>
        <small>{card.instanceId}</small>
        <small>₵ {card.marketValue.toLocaleString("ru-RU")}</small>
      </div>
    </article>
  );
}

export function PackOpeningOverlay({
  cards,
  packData,
  onClose,
  onBackToShop,
  onBuyAnother,
  embedded = false,
  samplePhase,
}: PackOpeningOverlayProps) {
  const layoutRoot = useLayoutRoot();
  const [liveState, dispatch] = useReducer(
    packOpeningReducer,
    initialPackOpeningState,
  );
  const state = samplePhase ? {
    phase: samplePhase, currentCardIndex: 0,
    revealedCardIndexes: samplePhase === "summary" ? cards.map((_, index) => index) : [],
  } : liveState;
  const [canAdvance, setCanAdvance] = useState(false);

  useEffect(() => {
    dispatch({ type: "RESET" });
  }, [cards, packData.packId]);

  useEffect(() => {
    // Load the same atlas set for any pack to avoid a rarity-dependent loading cue.
    Object.values(rarityStrips).forEach(preloadStrip);
    preloadStrip(foilReveal);
    preloadStrip(foilShimmer);
  }, []);

  useEffect(() => {
    if (samplePhase || state.phase !== "opening") return undefined;

    const timer = window.setTimeout(() => {
      dispatch({ type: "OPENING_COMPLETE" });
    }, OPENING_MS);

    return () => window.clearTimeout(timer);
  }, [state.phase, samplePhase]);

  useEffect(() => {
    if (samplePhase || state.phase !== "transition") return undefined;

    const timer = window.setTimeout(() => {
      dispatch({ type: "FINISH_TRANSITION", totalCards: cards.length });
    }, PACK_RETURN_MS);

    return () => window.clearTimeout(timer);
  }, [state.phase, samplePhase, cards.length]);

  useEffect(() => {
    if (state.phase !== "reveal") return undefined;

    const card = cards[state.currentCardIndex];
    if (!card) return undefined;

    const timer = window.setTimeout(() => {
      setCanAdvance(true);
    }, PACK_FLIP_MS);

    return () => window.clearTimeout(timer);
  }, [cards, state.currentCardIndex, state.phase]);

  useEffect(() => {
    if (state.phase !== "reveal") return undefined;

    const card = cards[state.currentCardIndex];
    if (!card) return undefined;

    const shouldPlayRare = HIGH_RARITIES.has(card.rarity) || isFoilFace(card);
    if (!shouldPlayRare) return undefined;

    const timer = window.setTimeout(() => {
      playRareDrop();
    }, PACK_FLIP_MS / 2);

    return () => window.clearTimeout(timer);
  }, [cards, state.currentCardIndex, state.phase]);

  useEffect(() => {
    if (embedded) return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscrollBehavior = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscrollBehavior;
    };
  }, [embedded]);

  const continueReveal = useCallback(() => {
    if (samplePhase || state.phase !== "reveal" || !canAdvance) return;

    setCanAdvance(false);
    dispatch({ type: "NEXT_CARD" });
  }, [samplePhase, state.phase, canAdvance]);

  useEffect(() => {
    if (embedded) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.repeat || (event.target instanceof HTMLElement && event.target.closest("button, a, input, select, textarea"))) return;

      if (
        (event.key === "Enter" || event.key === " ") &&
        state.phase === "reveal" &&
        canAdvance
      ) {
        event.preventDefault();
        continueReveal();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canAdvance, continueReveal, embedded, onClose, state.phase]);

  if (!cards.length || typeof document === "undefined") return null;

  const activeCard = cards[state.currentCardIndex];
  const isLastCard = state.revealedCardIndexes.length >= cards.length;
  const showTray = state.phase === "cards" || state.phase === "reveal" || (state.phase === "transition" && !isLastCard);
  const trayHidden = state.phase === "reveal";
  const isReturning = state.phase === "transition" && !isLastCard;
  const showSummary = state.phase === "summary" || (state.phase === "transition" && isLastCard);

  function startOpening() {
    if (samplePhase || state.phase !== "sealed") return;
    playPackOpen();
    dispatch({ type: "START_OPENING" });
  }

  const content = (
    <div ref={layoutRoot} data-layout-root data-pack-opening data-layout-embedded={embedded ? "" : undefined}
      style={{ "--hpo-flip-time": `${PACK_FLIP_MS}ms`, "--hpo-return-time": `${PACK_RETURN_MS}ms` } as CSSProperties}
      onContextMenu={event => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={event => {
        if (event.button !== 0 || !(event.target instanceof Element) ||
            event.target.closest("button, a, input, select, textarea, [data-hpo-no-advance]")) return;
        continueReveal();
      }}
      className={`hpo-root phase-${state.phase} ${
        canAdvance ? "is-ready-to-advance" : ""
      }`}
    >
      <div className="hpo-background" aria-hidden="true">
        <div className="hpo-backgroundGrid" />
        <div className="hpo-backgroundVignette" />
        <div className="hpo-backgroundGlow hpo-backgroundGlowOne" />
        <div className="hpo-backgroundGlow hpo-backgroundGlowTwo" />
        <div className="hpo-backgroundDust" />
      </div>

      <header className="hpo-header">
        <div data-layout-id="brand" className="hpo-brandBlock">
          <span>FRAKTUM // PACK OPENING</span>
          <strong>{packData.title}</strong>
        </div>

        <div data-layout-id="progress" className="hpo-progressBlock">
          <span>ОТКРЫТО</span>
          <strong>{state.revealedCardIndexes.length}/{cards.length}</strong>
        </div>

        <button
          type="button"
          data-layout-id="exit" className="hpo-exitButton"
          onClick={onClose}
          data-hpo-no-advance
        >
          ВЫЙТИ
        </button>
      </header>

      <main className="hpo-stage">
        <PackShell
          phase={state.phase}
          artSrc={packData.artSrc}
          fallbackArtSrc={packData.fallbackArtSrc}
          title={packData.title}
          onOpen={startOpening}
          cardCount={cards.length}
        />

        {showTray && <section data-layout-id="cards"
          className={`hpo-cardTray${trayHidden ? " is-hidden" : ""}${isReturning ? " is-returning" : ""}`}
          aria-label="Карты из бустера" inert={state.phase !== "cards"}>
          <h2>ВЫБЕРИ КАРТУ</h2>
          <div className="hpo-cardTrayGrid">
            {cards.map((card, index) => {
              const revealed = state.revealedCardIndexes.includes(index);
              const returning = isReturning && index === state.currentCardIndex;
              return <button type="button" key={card.instanceId} data-layout-safe className="hpo-trayCard"
                disabled={revealed || Boolean(samplePhase)}
                aria-label={revealed ? card.title : `Раскрыть карту ${index + 1}`}
                onClick={() => dispatch({ type: "SELECT_CARD", index, totalCards: cards.length })}>
                <span data-pack-slot={index} className={`hpo-trayArtwork${returning ? " is-arriving" : ""}`}>
                  {revealed ? <PackCardArt card={card} /> : <img src="/cards/card-back.png" alt="" draggable={false} />}
                </span>
              </button>;
            })}
          </div>
        </section>}

        {activeCard ? (
          <CardRevealStage
            key={activeCard.instanceId}
            card={activeCard}
            phase={state.phase}
            cardIndex={state.currentCardIndex}
            totalCards={cards.length}
            canAdvance={canAdvance}
            isLastCard={isLastCard}
            onContinue={continueReveal}
          />
        ) : null}
      </main>

      {state.phase === "opening" ? (
        <div data-layout-id="caption" className="hpo-openingCaption" aria-live="polite">
          <span>SEAL BREAK</span>
          <strong>ВСКРЫТИЕ БУСТЕРА</strong>
        </div>
      ) : null}

      {showSummary ? (
        <section className="hpo-summary" inert={state.phase !== "summary"}>
          <div data-layout-id="summary" className="hpo-summaryHeading">
            <span>PACK REVEALED</span>
            <h1>{packData.title}</h1>
            <p>Все карты добавлены в инвентарь.</p>
          </div>

          <div className="hpo-summaryGrid">
            {cards.map((card, index) => (
              <SummaryCard card={card} index={index} key={card.instanceId} />
            ))}
          </div>

          <div data-layout-id="actions" className="hpo-summaryActions">
            <button
              type="button"
              className="hpo-actionButton hpo-actionButtonSecondary"
              onClick={onBackToShop}
              data-hpo-no-advance
            >
              МАГАЗИН
            </button>
            <button
              type="button"
              className="hpo-actionButton hpo-actionButtonPrimary"
              onClick={onBuyAnother}
              data-hpo-no-advance
            >
              ОТКРЫТЬ ЕЩЁ
            </button>
            <button
              type="button"
              className="hpo-actionButton hpo-actionButtonSecondary"
              onClick={onClose}
              data-hpo-no-advance
            >
              ИНВЕНТАРЬ
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
  return embedded ? content : createPortal(content, document.body);
}
