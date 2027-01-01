import { isFoilFace } from "../components/cardEffects/sprites";
import { useState } from "react";
import { Link } from "react-router-dom";
import PassportArtwork from "../components/CardPassport/PassportArtwork";
import { useLayoutRoot } from "../features/homeLayout/surface";
import { AUCTION_HOUSE_FEE_RATE, useGameStore } from "../useGameStore";
import { PlayerMarket } from "../features/PlayerTrading";
import { useProfileCosmetics } from "../features/profileCosmetics";
import type { AuctionListing, OwnedCard } from "../game/types";
import "./market.css";

function formatPremium(value: number) {
  return `${Math.max(0, Math.floor(value)).toLocaleString("ru-RU")} P`;
}

function statusLabel(listing: AuctionListing) {
  if (listing.status === "sold") return listing.claimedAt ? "Выплачено" : "Продано ранее";
  if (listing.status === "cancelled") return "Отменено";
  return listing.claimedAt ? "Карта возвращена" : "Карта доступна для возврата";
}

function CardArtwork({ card, className = "" }: { card: OwnedCard; className?: string }) {
  return <span className={`marketArtworkOnly cardArtViewport ${className}`}
    data-card-base-id={card.baseId} data-card-id={card.instanceId} data-card-foil={Boolean(card.isFoil || card.edition === "foil_serial")}>
    <PassportArtwork foil={isFoilFace(card)} src={card.frontSrc || card.image} alt={card.title} className="cardArtImage" />
  </span>;
}

function AuctionRow({
  listing,
  onClaim,
}: {
  listing: AuctionListing;
  onClaim: (id: string) => void;
}) {
  const gross = listing.salePrice ?? listing.currentBid;
  const fee = gross > 0 ? Math.max(1, Math.ceil(gross * AUCTION_HOUSE_FEE_RATE)) : 0;
  const net = Math.max(0, gross - fee);
  const canClaim = !listing.claimedAt && listing.status !== "cancelled";
  const isFoil = listing.card.isFoil || listing.card.edition === "foil_serial";

  return (
    <article className={`auctionRow is-${listing.status} ${listing.claimedAt ? "is-claimed" : ""}`}>
      <div className="auctionRowCard">
        <CardArtwork card={listing.card} className="auctionMiniTilt" />
        {isFoil ? <span className="marketFoilBadge">FOIL</span> : null}
      </div>

      <div className="auctionRowInfo">
        <div className="auctionRowTitle">
          <div>
            <strong>{listing.card.title}</strong>
            <span>{listing.card.instanceId}</span>
          </div>
          <span className={`auctionStatus is-${listing.status}`}>{statusLabel(listing)}</span>
        </div>

        <div className="auctionMetrics">
          <div><span>Старт</span><strong>{formatPremium(listing.startingPrice)}</strong></div>
          <div><span>Текущая ставка</span><strong>{listing.currentBid ? formatPremium(listing.currentBid) : "—"}</strong></div>
          <div><span>Ставок</span><strong>{listing.bidCount}</strong></div>
        </div>

        {listing.highestBidder ? (
          <div className="auctionBidder">Лидер: <strong>{listing.highestBidder}</strong></div>
        ) : null}

        {listing.status === "sold" ? (
          <div className="auctionPayoutLine">
            Продажа: {formatPremium(gross)} · комиссия {formatPremium(fee)} · к получению <strong>{formatPremium(net)}</strong>
          </div>
        ) : null}
      </div>

      <div className="auctionRowActions">
        {canClaim ? (
          <button type="button" className="marketPrimaryBtn" onClick={() => onClaim(listing.id)}>
            {listing.status === "sold" ? "Получить Premium" : "Вернуть карту"}
          </button>
        ) : null}
      </div>
    </article>
  );
}

export default function Market() {
  const layoutRoot = useLayoutRoot();
  const user = useProfileCosmetics(state => state.userId);
  const listings = useGameStore(state => state.auctionListings);
  const claim = useGameStore(state => state.claimAuctionResult);
  const [notice, setNotice] = useState("");

  function recover(id: string) {
    const result = claim(id);
    if (result?.kind === "returned") setNotice(`${result.card.title} возвращена в инвентарь.`);
    else if (result?.kind === "sold") setNotice(`Получено ${formatPremium(result.net)} за ранее завершённый аукцион.`);
  }

  return <section ref={layoutRoot} data-layout-root className="marketRoot">
    <header data-layout-id="header" className="marketHero">
      <div>
        <h1>Маркет игроков</h1>
        <p>Покупка и продажа карт за Premium между игроками.</p>
      </div>
      <Link to="/">В меню</Link>
    </header>
    {user ? <PlayerMarket key={user} user={user} /> : <p>Открой игру через Fraktum Launcher, чтобы увидеть лоты игроков.</p>}
    {notice && <p className="marketNotice" role="status">{notice}</p>}
    <section data-layout-id="auctions" className="marketAuctionsPanel">
      <div className="marketPanelHead"><h2>Прежние аукционы</h2><strong>{listings.length}</strong></div>
      {listings.length ? <div className="auctionList">
        {listings.map(listing => <AuctionRow key={listing.id} listing={listing} onClaim={recover} />)}
      </div> : <p className="marketEmpty">Нет прежних аукционов.</p>}
    </section>
  </section>;
}
