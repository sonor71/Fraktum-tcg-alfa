import { createRoot } from "react-dom/client";
import { PackOpeningOverlay } from "../src/components/PackOpening";
import FoilCardImage from "../src/components/cardEffects/FoilCardImage";
import { CARDS } from "../src/game/cards";
import type { OwnedCard } from "../src/game/types";
import { getPackById } from "../src/data/packs";
import "../src/index.css";
import "../src/ui/fraktum-artwork-only.css";
import "../src/ui/fraktum-shared-scene.css";
import "../src/ui/pixel-theme.css";

const parameters = new URLSearchParams(location.search);
const pack = getPackById("normal");
const effects = ["common", "rare", "epic", "mythic", "legendary", "chromatic", "exotic", "divine", "forgotten", "archaic"] as const;
const cards = effects.map((rarity, index): OwnedCard => {
  // The current pack pools contain no Archaic, so its legacy rendering is exercised with a visual stand-in.
  const definition = CARDS.find(card => rarity === "legendary" ? card.id === "tree_of_life" :
    rarity === "archaic" ? card.id === "warlock" : card.rarity === rarity)!;
  const isFoil = rarity === "legendary" || rarity === "forgotten";
  return { ...definition, rarity, frontSrc: definition.frontSrc ?? definition.image, baseId: definition.id,
    instanceId: `FIXTURE-${index + 1}`, isFoil, edition: isFoil ? "foil_serial" : "serial", obtainedAt: 0, marketValue: 0 };
});
const root = createRoot(document.querySelector("#root")!);
if (parameters.has("many")) {
  root.render(<main style={{ display: "grid", gridTemplateColumns: "repeat(8, 116px)", gap: 12, margin: 20 }}>
    {Array.from({ length: 120 }, (_, index) =>
      <div key={index}><FoilCardImage foil src="/cards/WARLOCK.png"
        style={{ display: "block", width: 116, height: 160, objectFit: "contain" }} /></div>
    )}
  </main>);
} else if (parameters.has("contour")) {
  const src = "/cards/WARLOCK.png";
  const dimensions = [[58, 80], [116, 160], [232, 320], [116, 160]];
  root.render(<main style={{ display: "flex", flexWrap: "wrap", alignItems: "start", gap: 16, margin: 20 }}>
    {dimensions.map(([width, height], index) =>
      <div key={index} data-mask-case={index} style={{ width, height, background: "#182027" }}>
        <FoilCardImage foil src={src} style={{ width: "100%", height: "100%", objectFit: index === 3 ? "cover" : "contain",
          display: "block", imageRendering: "pixelated" }} />
      </div>
    )}
  </main>);
} else {
  const summary = parameters.get("summary");
  const source = summary === "common" ? [0, 0, 0, 0, 0] : summary === "legendary" ? [4, 4, 4, 4, 1] :
    summary === "foil" ? [4, 5, 6, 7, 8] : [0, 1, 3, 4, 8];
  const group = summary ? source.map((id, index) => {
    const card = cards[id];
    const isFoil = summary === "foil" || (summary === "mixed" && (index === 3 || index === 4));
    return { ...card, instanceId: `FIXTURE-${index + 1}`, isFoil, edition: isFoil ? "foil_serial" as const : "serial" as const };
  }) : parameters.get("group") === "2" ? cards.slice(5) : cards.slice(0, 5);
  root.render(<PackOpeningOverlay embedded={Boolean(summary)} samplePhase={summary ? "summary" : undefined} cards={group} packData={{ ...pack, packId: pack.id }}
    onClose={() => root.unmount()} onBackToShop={() => root.unmount()} onBuyAnother={() => root.unmount()} />);
}
