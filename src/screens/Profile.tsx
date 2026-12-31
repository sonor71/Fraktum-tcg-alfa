import { isFoilFace } from "../components/cardEffects/sprites";
import PassportArtwork from "../components/CardPassport/PassportArtwork";
import { useLayoutRoot } from "../features/homeLayout/surface";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { RARITY_ORDER } from "../game/cards";
import { getAvailableWillUpgradePoints, getXpRequiredForLevel, useGameStore, type OwnedCard } from "../useGameStore";
import { AVATARS, FRAMES, PixelAtlasTile, PlayerPortrait, PlayerIdentityChip, useIdentity, type FrameId } from "../features/PlayerIdentity";

import { launcherAvatar } from "../services/fraktumCloudSync";
import { RankBadge } from "../features/PlayerRanks";
import { equipProfileFrame, STARTER_FRAME, useProfileCosmetics } from "../features/profileCosmetics";
import { PixelExperienceBar } from "../ui/PixelExperienceBar";
type Tab = "appearance" | "cards" | "progress";
function number(n:number){return Math.max(0,Math.floor(n)).toLocaleString("ru-RU");}
function cardImage(card:OwnedCard){return card.frontSrc||card.image||"/cards/card-back.png";}

export default function Profile(){
  const layoutRoot = useLayoutRoot();
  const navigate=useNavigate();
  const launcherIdentity=isSupabaseConfigured();
  const name=useGameStore(s=>s.playerName),setName=useGameStore(s=>s.setPlayerName);
  const savedAvatar=useGameStore(s=>s.avatar);
  const level=useGameStore(s=>s.level),xp=useGameStore(s=>s.xp),wins=useGameStore(s=>s.wins);
  const history=useGameStore(s=>s.matchHistory),coins=useGameStore(s=>s.coins);
  const premium=useGameStore(s=>s.premium),packs=useGameStore(s=>s.openedPacksCount);
  const cards=useGameStore(s=>s.ownedCards),deck=useGameStore(s=>s.deckIds);
  const showcaseIds=useGameStore(s=>s.showcaseCardIds),setShowcaseCard=useGameStore(s=>s.setShowcaseCard);
  const upgrades=useGameStore(s=>s.willUpgrades);
  const {frame, ownedFrames, status: cosmeticsStatus, userId}=useProfileCosmetics();
  const avatar=userId ? launcherAvatar(savedAvatar) : "";
  const [previewFrame,setPreviewFrame]=useState<FrameId|null>(null);
  const [equipping,setEquipping]=useState(false);
  const bio=useIdentity(s=>s.bio);
  const setBio=useIdentity(s=>s.setBio);
  const [tab,setTab]=useState<Tab>("appearance");
  const [appearanceCategory,setAppearanceCategory]=useState<"avatars"|"frames">("avatars");
  const displayedFrame=FRAMES.some(item=>item.id===frame)?frame:FRAMES[0].id;
  const [editSlot,setEditSlot]=useState<number|null>(null),[query,setQuery]=useState(""),[notice,setNotice]=useState("");
  const chosen=useMemo(()=>[0,1,2].map(i=>cards.find(c=>c.instanceId===showcaseIds[i])??null),[cards,showcaseIds]);
  const filtered=useMemo(()=>[...cards].filter(c=>c.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>(RARITY_ORDER[b.rarity]??0)-(RARITY_ORDER[a.rarity]??0)).slice(0,100),[cards,query]);
  const xpNeed=Math.max(1,getXpRequiredForLevel(level));
  const past=Array.from({length:Math.max(0,level-1)},(_,i)=>getXpRequiredForLevel(i+1)).reduce((a,b)=>a+b,0);
  const xpNow=Math.max(0,Math.min(xpNeed,xp-past));
  const stats=[["ПОБЕДЫ",wins],["МАТЧИ",history.length],["КАРТЫ",cards.length],
    ["В КОЛОДЕ",deck.length],["ОТКРЫТО ПАКОВ",packs],["МОНЕТЫ",coins],
    ["PREMIUM",premium],["ОЧКИ ВОЛИ",getAvailableWillUpgradePoints(level,upgrades)]];

  async function applyFrame(id:FrameId) {
    setPreviewFrame(id);
    if (id !== STARTER_FRAME && !ownedFrames.includes(id)) {
      setNotice("Рамка ещё не получена. Доступен предпросмотр.");
      return;
    }
    setEquipping(true);
    try {
      await equipProfileFrame(id);
      setPreviewFrame(null);
      setNotice("Рамка установлена.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось установить рамку.");
    } finally {
      setEquipping(false);
    }
  }

  return <section ref={layoutRoot} data-layout-root className="frProfilePage">
    <header data-layout-id="hero" className="frProfileHero">
      <div className="frProfileHeroTop"><span>FRAKTUM / ПАСПОРТ ИГРОКА</span><button type="button" onClick={()=>navigate("/")}>← МЕНЮ</button></div>
      <div className="frProfileHeroMain">
        <PlayerPortrait size="large" />
        <div className="frProfileHeading">
          <span><RankBadge /> · УРОВЕНЬ {level}</span><h1>{name||"Игрок FRAKTUM"}</h1>
          <p>{bio||"Выберите рамку и любимые карты для витрины."}</p>
          <PixelExperienceBar value={xpNow} max={xpNeed} />
          <small>{number(xpNow)} / {number(xpNeed)} XP</small>
        </div>
      </div>
    </header>
    <nav data-layout-id="tabs" className="frProfileTabs" role="tablist" aria-label="Профиль">
      {([["appearance","ОФОРМЛЕНИЕ"],["cards","ВИТРИНА КАРТ"],["progress","ПРОГРЕСС"]] as const).map(([id,label])=>
        <button key={id} type="button" role="tab" data-layout-safe aria-selected={tab===id} className={tab===id?"is-active":""} onClick={()=>setTab(id)}>{label}</button>)}
    </nav>
    {tab==="appearance"&&<div className="frProfileColumns">
      <section data-layout-id="identity" className="frFantasyPanel">
        <h2>НАСТРОЙКА ИГРОКА</h2>
        <label className="frFieldLabel">НИКНЕЙМ<input maxLength={28} readOnly={launcherIdentity} value={name} onChange={e=>setName(e.target.value)}/></label>
        <p className="frHint">Аватар меняется в профиле Fraktum Launcher.</p>
        <label className="frFieldLabel">О СЕБЕ<textarea rows={3} maxLength={140} value={bio} onChange={e=>setBio(e.target.value)} placeholder="Короткое описание игрока..."/></label>
        <section aria-label="Ранг аккаунта"><h3>РАНГ АККАУНТА</h3><RankBadge /></section>
      </section>
      <section data-layout-id="appearance" className="frFantasyPanel frAppearancePanel">
        <h2>ВНЕШНИЙ ВИД</h2>
        <div className="frAppearancePreview"><PlayerPortrait size="large" previewFrame={appearanceCategory==="frames" ? previewFrame ?? undefined : undefined} /><span>ПРЕДПРОСМОТР</span></div>
        <div className="frAppearanceTabs" role="tablist" aria-label="Категории внешнего вида">
          <button type="button" role="tab" data-layout-safe id="fr-appearance-avatars" aria-controls="fr-appearance-grid" aria-selected={appearanceCategory==="avatars"} className={appearanceCategory==="avatars"?"is-active":""} onClick={()=>setAppearanceCategory("avatars")}>АВАТАРКИ</button>
          <button type="button" role="tab" data-layout-safe id="fr-appearance-frames" aria-controls="fr-appearance-grid" aria-selected={appearanceCategory==="frames"} className={appearanceCategory==="frames"?"is-active":""} onClick={()=>setAppearanceCategory("frames")}>РАМКИ</button>
        </div>
        <div id="fr-appearance-grid" role="tabpanel" aria-labelledby={"fr-appearance-"+appearanceCategory}>
          <div className={"frAppearanceGrid "+(appearanceCategory==="avatars"?"frAvatarPicker":"frFrameGrid")} role="group" aria-label={appearanceCategory==="avatars"?"Выбор аватарки":"Выбор рамки"}>
            {appearanceCategory==="avatars" ? <>
              {AVATARS.map(item=><button type="button" key={item.id}
                aria-label={item.label} disabled data-locked="true" title="Аватары игры пока закрыты">
                <PixelAtlasTile index={item.index}/><small>{item.label}</small>
                <span className="frFrameLock" aria-hidden="true" />
              </button>)}
            </> : FRAMES.map(item=>{
              const locked=item.id!==STARTER_FRAME&&!ownedFrames.includes(item.id);
              return <button type="button" key={item.id}
              className={displayedFrame===item.id?"is-selected":""}
              data-locked={locked} data-previewed={previewFrame===item.id}
              aria-label={item.label} aria-pressed={displayedFrame===item.id}
              aria-description={locked ? "Недоступна для установки. Можно посмотреть." : undefined}
              disabled={equipping}
              onClick={()=>void applyFrame(item.id)}>
              <span className="frPixelFramePreview">
                {avatar && <img alt="" src={avatar}/>}
                <PixelAtlasTile index={item.index}/>
              </span>
              <small>{item.label}</small>
              {locked && <span className="frFrameLock" aria-hidden="true" />}
            </button>;})}
          </div>
        </div>
        {notice&&<p role="status" className="frHint">{notice}</p>}
        {appearanceCategory==="frames" && <p className="frHint">{
          cosmeticsStatus==="unavailable" ? "Серверный каталог рамок временно недоступен." :
          cosmeticsStatus==="loading" ? "Загрузка коллекции рамок…" :
          cosmeticsStatus==="guest" ? "Открой игру через лаунчер, чтобы увидеть полученные рамки." :
          "Рамки применяются к профилю после подтверждения сервером."
        }</p>}
      </section>

    </div>}
    {tab==="cards"&&<section data-layout-id="showcase" className="frFantasyPanel frShowcasePanel">
      <header><h2>ВИТРИНА КАРТ</h2><p>Нажмите на слот, чтобы выбрать карту из своей коллекции.</p></header>
      <div className="frShowcaseGrid">{chosen.map((card,i)=><button type="button" className="frShowcaseSlot" key={i} data-ui-key={`showcase-${i}`} onClick={()=>setEditSlot(i)}>
        {card?<span className="cardArtViewport" data-card-id={card.instanceId} data-card-base-id={card.baseId}><PassportArtwork foil={isFoilFace(card)} src={cardImage(card)} alt={card.title} className="cardArtImage" /></span>:<span className="frShowcaseEmpty">✦</span>}
        <strong>{card?card.title:"ВЫБРАТЬ КАРТУ "+(i+1)}</strong><small>СЛОТ {i+1}</small>
      </button>)}</div>
      {editSlot!==null&&<div className="frCardPicker">
        <div className="frPanelHeading"><h3>КАРТА ДЛЯ СЛОТА {editSlot+1}</h3><button type="button" onClick={()=>setEditSlot(null)}>ЗАКРЫТЬ</button></div>
        <input value={query} placeholder="Поиск по коллекции..." onChange={e=>setQuery(e.target.value)}/>
        <div className="frCardPickerGrid">{filtered.map(card=><button key={card.instanceId} data-ui-key={`showcase-card-${card.instanceId}`} type="button" onClick={()=>{setShowcaseCard(editSlot,card.instanceId);setEditSlot(null);}}>
          <span className="cardArtViewport" data-card-id={card.instanceId} data-card-base-id={card.baseId}><PassportArtwork foil={isFoilFace(card)} src={cardImage(card)} alt={card.title} className="cardArtImage" /></span><span>{card.title}</span></button>)}</div>
        {!filtered.length&&<p>Нет карт для выбора. Получите их в магазине.</p>}
      </div>}
    </section>}
    {tab==="progress"&&<div className="frProfileColumns">
      <section data-layout-id="achievements" className="frFantasyPanel"><h2>ДОСТИЖЕНИЯ</h2><div className="frStatGrid">{stats.map(([label,value])=>
        <div key={String(label)}><span>{label}</span><b>{number(Number(value))}</b></div>)}</div></section>
      <section data-layout-id="public" className="frFantasyPanel"><h2>КАК ТЕБЯ ВИДЯТ</h2><PlayerIdentityChip/><p className="frHint">Эта карточка появляется в меню и рядом с героем во время матча.</p></section>
    </div>}
  </section>;
}
