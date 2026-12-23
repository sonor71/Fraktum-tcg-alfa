import Decorations from "../features/homeLayout/Decorations";
import { useLayoutRoot } from "../features/homeLayout/surface";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FRAKTUM_MAIN_DECK_SIZE, splitDeckSelection } from "../game/deckRules";
import { useGameStore } from "../useGameStore";
import { shouldDefaultTutorial } from "../components/match/tutorialState";

export default function PlayModes() {
  const layoutRoot = useLayoutRoot();
  const nav = useNavigate();
  const ownedCards = useGameStore((state) => state.ownedCards);
  const deckIds = useGameStore((state) => state.deckIds);
  const mainDeckCount = splitDeckSelection(ownedCards, deckIds).mainDeck.length;
  const deckReady = mainDeckCount === FRAKTUM_MAIN_DECK_SIZE;
  const [tutorialEnabled, setTutorialEnabled] = useState(() => shouldDefaultTutorial("ai"));

  const openMatch = (path: string, requiresLauncher = false) => {
    if (requiresLauncher && !isSupabaseConfigured()) {
      nav(path);
      return;
    }
    if (!deckReady) {
      nav("/deck");
      return;
    }
    nav(path);
  };

  return (
    <div ref={layoutRoot} data-layout-root className="playRoot playRootV2">
      <div className="playBackdrop" aria-hidden="true" />

      <header data-layout-id="header" className="playHeader playHeaderV2">
        <span className="playKicker">АРЕНА FRAKTUM</span>
        <h1 className="playTitle">Выбери матч</h1>
        <p className="playLead">
          Дуэль 1×1 или свободный бой трёх игроков 1×1×1.
        </p>

        <button
          type="button"
          className={deckReady ? "playDeckStatus is-ready" : "playDeckStatus"}
          onClick={() => nav("/deck")}
        >
          <span>КОЛОДА</span>
          <b>{mainDeckCount}/{FRAKTUM_MAIN_DECK_SIZE}</b>
          <small>{deckReady ? "ГОТОВА" : "НУЖНО СОБРАТЬ"}</small>
        </button>
      </header>

      <div className="playGrid playGridV2">
        <section data-layout-id="practice" className="playCard playCardV2 isOpen">
          <div className="playCardGlow" aria-hidden="true" />
          <div className="playCardInner">
            <div className="playCardTop">
              <span className="playBadge isOpen">ТРЕНИРОВКА</span>
              <span className="playModeLine" />
            </div>
            <div className="playTextBlock">
              <h2 className="playModeTitle">ПРОТИВ ИИ</h2>
              <div className="playModeSubtitle">быстрый матч без очереди</div>
              <p className="playModeDescription">
                Проверяй колоду, D20, Волю и комбинации карт.
              </p>
            </div>
            <button className="playActionBtn isOpen" type="button" onClick={() => openMatch(`/match/ai${tutorialEnabled ? "?tutorial=1" : ""}`)}>
              ИГРАТЬ
            </button>
            <label className="playTutorialToggle">
              <input
                type="checkbox"
                checked={tutorialEnabled}
                onChange={(event) => setTutorialEnabled(event.target.checked)}
              />
              <span>ОБУЧЕНИЕ</span>
            </label>
          </div>
        </section>

        <section data-layout-id="online" className="playCard playCardV2 isOpen is-ranked">
          <div className="playCardGlow" aria-hidden="true" />
          <div className="playCardInner">
            <div className="playCardTop">
              <span className="playBadge isOpen">PVP BETA</span>
              <span className="playModeLine" />
            </div>
            <div className="playTextBlock">
              <h2 className="playModeTitle">ОНЛАЙН</h2>
              <div className="playModeSubtitle">быстрый поиск или комната с другом</div>
              <p className="playModeDescription">
                Создай код комнаты и отправь его другу либо найди случайного соперника.
              </p>
            </div>
            <button className="playActionBtn isOpen" type="button" onClick={() => openMatch("/match/online", true)}>
              НАЙТИ ИГРОКА
            </button>
          </div>
        </section>
        <section data-layout-id="triad" className="playCard playCardV2 isOpen">
          <div className="playCardGlow" aria-hidden="true" />
          <div className="playCardInner">
            <div className="playCardTop"><span className="playBadge isOpen">НОВЫЙ РЕЖИМ</span><span className="playModeLine" /></div>
            <div className="playTextBlock">
              <h2 className="playModeTitle">1×1×1 • БОТЫ</h2>
              <div className="playModeSubtitle">три игрока, каждый сам за себя</div>
              <p className="playModeDescription">Ты против двух ботов. Выбирай цель, играй направленными картами и побеждай в трёх боях.</p>
            </div>
            <button className="playActionBtn isOpen" type="button" onClick={() => openMatch("/match/triad/ai")}>ИГРАТЬ 1×1×1</button>
          </div>
        </section>
        <section data-layout-id="friends" className="playCard playCardV2 isOpen is-ranked">
          <div className="playCardGlow" aria-hidden="true" />
          <div className="playCardInner">
            <div className="playCardTop"><span className="playBadge isOpen">ПРИВАТНЫЙ МАТЧ</span><span className="playModeLine" /></div>
            <div className="playTextBlock">
              <h2 className="playModeTitle">1×1×1 • ДРУЗЬЯ</h2>
              <div className="playModeSubtitle">комната по коду для троих</div>
              <p className="playModeDescription">Создай комнату и передай код двум друзьям. Ходы и действия синхронизируются между участниками.</p>
            </div>
            <button className="playActionBtn isOpen" type="button" onClick={() => openMatch("/match/triad/private", true)}>КОМНАТА ПО КОДУ</button>
          </div>
        </section>
      </div>
      <Decorations />
    </div>
  );
}
