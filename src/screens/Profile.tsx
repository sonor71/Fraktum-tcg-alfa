import { useActiveDeck } from "../features/activeDeck";
import { isFoilFace } from "../components/cardEffects/sprites";
import PassportArtwork from "../components/CardPassport/PassportArtwork";
import { useLayoutRoot } from "../features/homeLayout/surface";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { RARITY_ORDER } from "../game/cards";
import { getAvailableWillUpgradePoints, getXpRequiredForLevel, useGameStore, type OwnedCard } from "../useGameStore";
import { PlayerPortrait, PlayerIdentityChip, useIdentity } from "../features/PlayerIdentity";

import { RankBadge } from "../features/PlayerRanks";
import { useProfileCosmetics } from "../features/profileCosmetics";
import { CosmeticWardrobe } from "../features/CosmeticsShop";
import { PublicProfileSettings } from "../features/SocialPanels";
import { PixelExperienceBar } from "../ui/PixelExperienceBar";
type Tab = "appearance" | "cards" | "progress";
function number(n:number){return Math.max(0,Math.floor(n)).toLocaleString("ru-RU");}
function cardImage(card:OwnedCard){return card.frontSrc||card.image||"/cards/card-back.png";}

export default function Profile(){
  const layoutRoot = useLayoutRoot();
  const navigate=useNavigate();
  const launcherIdentity=isSupabaseConfigured();
  const name=useGameStore(s=>s.playerName),setName=useGameStore(s=>s.setPlayerName);
  const level=useGameStore(s=>s.level),xp=useGameStore(s=>s.xp),wins=useGameStore(s=>s.wins);
  const history=useGameStore(s=>s.matchHistory),coins=useGameStore(s=>s.coins);
  const premium=useGameStore(s=>s.premium),packs=useGameStore(s=>s.openedPacksCount);
  const cards=useGameStore(s=>s.ownedCards),{deckIds:deck}=useActiveDeck();
  const showcaseIds=useGameStore(s=>s.showcaseCardIds),setShowcaseCard=useGameStore(s=>s.setShowcaseCard);
  const upgrades=useGameStore(s=>s.willUpgrades);
  const userId=useProfileCosmetics(s=>s.userId);
  const publicBio=useProfileCosmetics(s=>s.publicBio);
  const cosmeticsReady=useProfileCosmetics(s=>s.status==="ready");
  const bio=useIdentity(s=>s.bio);
  const setBio=useIdentity(s=>s.setBio);
  const [tab,setTab]=useState<Tab>("appearance");
  const [editSlot,setEditSlot]=useState<number|null>(null),[query,setQuery]=useState("");
  const chosen=useMemo(()=>[0,1,2].map(i=>cards.find(c=>c.instanceId===showcaseIds[i])??null),[cards,showcaseIds]);
  const filtered=useMemo(()=>[...cards].filter(c=>c.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>(RARITY_ORDER[b.rarity]??0)-(RARITY_ORDER[a.rarity]??0)).slice(0,100),[cards,query]);
  const xpNeed=Math.max(1,getXpRequiredForLevel(level));
  const past=Array.from({length:Math.max(0,level-1)},(_,i)=>getXpRequiredForLevel(i+1)).reduce((a,b)=>a+b,0);
  const xpNow=Math.max(0,Math.min(xpNeed,xp-past));
  const stats=[["ПОБЕДЫ",wins],["МАТЧИ",history.length],["КАРТЫ",cards.length],
    ["В КОЛОДЕ",deck.length],["ОТКРЫТО ПАКОВ",packs],["МОНЕТЫ",coins],
    ["PREMIUM",premium],["ОЧКИ ВОЛИ",getAvailableWillUpgradePoints(level,upgrades)]];

  return <section ref={layoutRoot} data-layout-root className="frProfilePage">
    <header data-layout-id="hero" className="frProfileHero">
      <div className="frProfileHeroTop"><span>FRAKTUM / ПАСПОРТ ИГРОКА</span><button type="button" onClick={()=>navigate("/")}>← МЕНЮ</button></div>
      <div className="frProfileHeroMain">
        <PlayerPortrait size="large" />
        <div className="frProfileHeading">
          <span><RankBadge /> · УРОВЕНЬ {level}</span><h1>{name||"Игрок FRAKTUM"}</h1>
          <p>{(userId ? publicBio : bio)||"Выберите оформление и любимые карты для витрины."}</p>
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
        <p className="frHint">Основная аватарка меняется в Fraktum Launcher. Игровую можно выбрать в оформлении.</p>
        {!userId && !launcherIdentity && <label className="frFieldLabel">О СЕБЕ<textarea rows={3} maxLength={140} value={bio} onChange={e=>setBio(e.target.value)} placeholder="Короткое описание игрока..."/></label>}
        {userId && cosmeticsReady && <PublicProfileSettings key={userId} user={userId} />}
        <section aria-label="Ранг аккаунта"><h3>РАНГ АККАУНТА</h3><RankBadge /></section>
      </section>
      <CosmeticWardrobe />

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
