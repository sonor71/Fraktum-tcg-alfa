import { useLayoutRoot } from "../features/homeLayout/surface";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import { isSupabaseConfigured } from "../services/supabaseClient";
import { RARITY_ORDER } from "../game/cards";
import { getAvailableWillUpgradePoints, getXpRequiredForLevel, useGameStore, type OwnedCard } from "../useGameStore";
import { AVATARS, BANNERS, FRAMES, PixelAtlasTile, PlayerPortrait, PlayerIdentityChip, avatarValue, avatarIndex, useIdentity, usePlayerTitle, TITLES, type BannerId, type FrameId } from "../features/PlayerIdentity";

import { RankBadge, RANKS, useRankPreview, type RankId } from "../features/PlayerRanks";
import { equipProfileFrame, STARTER_FRAME, useProfileCosmetics } from "../features/profileCosmetics";
import { PixelExperienceBar } from "../ui/PixelExperienceBar";
type Tab = "appearance" | "cards" | "progress";
function number(n:number){return Math.max(0,Math.floor(n)).toLocaleString("ru-RU");}
function cardImage(card:OwnedCard){return card.frontSrc||card.image||"/cards/card-back.png";}

export default function Profile(){
  const layoutRoot = useLayoutRoot();
  const navigate=useNavigate(), avatarInput=useRef<HTMLInputElement>(null);
  const launcherIdentity=isSupabaseConfigured();
  const name=useGameStore(s=>s.playerName),setName=useGameStore(s=>s.setPlayerName);
  const setAvatar=useGameStore(s=>s.setAvatar), avatar=useGameStore(s=>s.avatar);
  const level=useGameStore(s=>s.level),xp=useGameStore(s=>s.xp),wins=useGameStore(s=>s.wins);
  const history=useGameStore(s=>s.matchHistory),coins=useGameStore(s=>s.coins);
  const premium=useGameStore(s=>s.premium),packs=useGameStore(s=>s.openedPacksCount);
  const cards=useGameStore(s=>s.ownedCards),deck=useGameStore(s=>s.deckIds);
  const showcaseIds=useGameStore(s=>s.showcaseCardIds),setShowcaseCard=useGameStore(s=>s.setShowcaseCard);
  const upgrades=useGameStore(s=>s.willUpgrades);
  const {frame, ownedFrames, status: cosmeticsStatus}=useProfileCosmetics();
  const [previewFrame,setPreviewFrame]=useState<FrameId|null>(null);
  const [equipping,setEquipping]=useState(false);
  const banner=useIdentity(s=>s.banner),bio=useIdentity(s=>s.bio);
  const setBanner=useIdentity(s=>s.setBanner),setBio=useIdentity(s=>s.setBio);
  const [tab,setTab]=useState<Tab>("appearance");
  const [appearanceCategory,setAppearanceCategory]=useState<"avatars"|"frames">("avatars");
  const { selected: title, available: titles }=usePlayerTitle();
  const setTitle=useIdentity(s=>s.setTitle);
  const rank=useRankPreview(s=>s.rank),setRank=useRankPreview(s=>s.setRank);
  const selectedAvatarIndex=avatarIndex(avatar);
  const usingFallbackAvatar=!avatar||avatar==="/vite.svg"||avatar.startsWith("/ui/fraktum/icons/");
  const displayedAvatarIndex=selectedAvatarIndex??(usingFallbackAvatar?0:null);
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

  function upload(e:ChangeEvent<HTMLInputElement>){
    const file=e.target.files?.[0];if(!file||launcherIdentity)return;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>2_000_000){
      setNotice("Нужен JPG, PNG или WEBP до 2 МБ.");e.target.value="";return;
    }
    const url=URL.createObjectURL(file),img=new Image();
    img.onload=()=>{try{
      const canvas=document.createElement("canvas");canvas.width=canvas.height=160;
      const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas");
      const side=Math.min(img.width,img.height);ctx.imageSmoothingEnabled=false;
      ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,160,160);
      setAvatar(canvas.toDataURL("image/webp",.78));setNotice("Аватар сохранён.");
    }catch{setNotice("Не удалось обработать фото.");}finally{URL.revokeObjectURL(url);}};
    img.onerror=()=>{URL.revokeObjectURL(url);setNotice("Ошибка загрузки фото.");};
    img.src=url;e.target.value="";
  }
  return <section ref={layoutRoot} data-layout-root className="frProfilePage" data-banner={banner}>
    <header data-layout-id="hero" className="frProfileHero">
      <div className="frProfileHeroTop"><span>FRAKTUM / ПАСПОРТ ИГРОКА</span><button type="button" onClick={()=>navigate("/")}>← МЕНЮ</button></div>
      <div className="frProfileHeroMain">
        <PlayerPortrait size="large" />
        <div className="frProfileHeading">
          <span><RankBadge /> · {title.label} · УРОВЕНЬ {level}</span><h1>{name||"Игрок FRAKTUM"}</h1>
          <p>{bio||"Ваша история начинается здесь. Выберите аватарку, рамку и любимые карты."}</p>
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
        {launcherIdentity&&<p className="frHint">Никнейм и аватар меняются в профиле Fraktum Launcher.</p>}
        <label className="frFieldLabel">О СЕБЕ<textarea rows={3} maxLength={140} value={bio} onChange={e=>setBio(e.target.value)} placeholder="Короткое описание игрока..."/></label>
        <label className="frFieldLabel">ЗВАНИЕ ИГРОКА
          <select value={title.id} onChange={event => {
            const next = titles.find(item => item.id === event.target.value);
            if (next) setTitle(next.id);
          }}>
            {TITLES.map(item => <option key={item.id} value={item.id} disabled={!titles.some(title => title.id === item.id)}>
              {item.label}{titles.some(title => title.id === item.id) ? "" : ` · ${item.detail}`}
            </option>)}
          </select>
        </label>
        <h3>РАНГ АККАУНТА</h3><RankBadge /><div className="frRankPreview"><RankBadge rank={rank}/><select aria-label="Предпросмотр статуса" value={rank} onChange={e=>setRank(e.target.value as RankId)}>{RANKS.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></div><p className="frHint">Локальный предпросмотр. Платные и служебные статусы назначаются сервером.</p>
        <section className="frProfileBannerSettings" aria-label="Фон профиля">
        <h3>ФОН ПРОФИЛЯ</h3>
        <div className="frBannerPicker">{BANNERS.map(item=><button key={item.id} data-banner={item.id} type="button"
          className={banner===item.id?"is-selected":""} onClick={()=>setBanner(item.id as BannerId)}>{item.label}</button>)}</div>
        </section>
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
                className={displayedAvatarIndex===item.index?"is-selected":""}
                aria-label={item.label} disabled={launcherIdentity} aria-pressed={displayedAvatarIndex===item.index}
                onClick={()=>{setAvatar(avatarValue(item.index));setNotice("Аватар выбран.");}} title={item.label}>
                <PixelAtlasTile index={item.index}/><small>{item.label}</small>
              </button>)}
              <button type="button" className="frAvatarCustomUpload" disabled={launcherIdentity} onClick={()=>avatarInput.current?.click()}>+ СВОЁ ФОТО</button>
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
                {displayedAvatarIndex===null ? <img alt="" src={avatar}/> : <PixelAtlasTile index={displayedAvatarIndex}/>}
                <PixelAtlasTile index={item.index}/>
              </span>
              <small>{item.label}</small>
              {locked && <span className="frFrameLock" aria-hidden="true" />}
            </button>;})}
          </div>
          {appearanceCategory==="avatars" && <input ref={avatarInput} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={upload}/>}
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
        {card?<img src={cardImage(card)} alt={card.title}/>:<span className="frShowcaseEmpty">✦</span>}
        <strong>{card?card.title:"ВЫБРАТЬ КАРТУ "+(i+1)}</strong><small>СЛОТ {i+1}</small>
      </button>)}</div>
      {editSlot!==null&&<div className="frCardPicker">
        <div className="frPanelHeading"><h3>КАРТА ДЛЯ СЛОТА {editSlot+1}</h3><button type="button" onClick={()=>setEditSlot(null)}>ЗАКРЫТЬ</button></div>
        <input value={query} placeholder="Поиск по коллекции..." onChange={e=>setQuery(e.target.value)}/>
        <div className="frCardPickerGrid">{filtered.map(card=><button key={card.instanceId} data-ui-key={`showcase-card-${card.instanceId}`} type="button" onClick={()=>{setShowcaseCard(editSlot,card.instanceId);setEditSlot(null);}}>
          <img alt="" src={cardImage(card)}/><span>{card.title}</span></button>)}</div>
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
