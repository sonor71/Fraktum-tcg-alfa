import { PackOpeningOverlay } from "../../components/PackOpening";
import type { PackOpeningPhase } from "../../components/PackOpening/types";
import { getPackById } from "../../data/packs";
import { CARDS_BY_ID } from "../../game/cards";
import type { OwnedCard } from "../../game/types";
import Collection from "../../screens/Collection";
import Deck from "../../screens/Deck";
import FraktumPass from "../../screens/FraktumPass";
import Inventory from "../../screens/Inventory";
import Market from "../../screens/Market";
import { PackOpenNotice } from "../../screens/PackOpen";
import PlayModes from "../../screens/PlayModes";
import Profile from "../../screens/Profile";
import Settings from "../../screens/Settings";
import Shop from "../../screens/Shop";
import type { PackStage, Screen } from "./screens";

const pages = { arena: PlayModes, profile: Profile, inventory: Inventory, collection: Collection,
  deck: Deck, pass: FraktumPass, market: Market, shop: Shop, settings: Settings };

const pack = getPackById("normal");
const sampleCards: OwnedCard[] = pack.cardPool.slice(0, 5).map((id, i) => {
  const definition = CARDS_BY_ID[id];
  return { ...definition, frontSrc: definition.frontSrc ?? definition.image, baseId: id,
    instanceId: `PREVIEW-${i + 1}`, obtainedAt: 0, edition: "serial", isFoil: false, marketValue: 0 };
});
const samplePack = { packId: pack.id, title: pack.title, artSrc: pack.artSrc, fallbackArtSrc: pack.fallbackArtSrc };
const noop = () => undefined;

export default function ScreenCanvas({ screen, stage }: { screen: Exclude<Screen, "home">; stage: PackStage }) {
  if (screen !== "pack") {
    const Page = pages[screen];
    return <Page />;
  }
  if (stage === "notice") return <PackOpenNotice notice="Покупка пакета не найдена или устарела." onBack={noop} />;
  return <PackOpeningOverlay key={stage} embedded samplePhase={stage === "live" ? undefined : stage as PackOpeningPhase}
    cards={sampleCards} packData={samplePack} onClose={noop} onBackToShop={noop} onBuyAnother={noop} />;
}
