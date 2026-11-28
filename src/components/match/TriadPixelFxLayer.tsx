import { useLayoutEffect, useState, type RefObject, type CSSProperties } from "react";
import { PixelVfxSprite } from "./PixelVfxSprite";
import type { TriadVisualEvent } from "./triadVisualEvents";

type Props = { events: TriadVisualEvent[]; arenaRef: RefObject<HTMLDivElement | null> };
export function TriadPixelFxLayer({ events, arenaRef }: Props) {
  const [positions, setPositions] = useState<Map<string, CSSProperties>>(() => new Map());

  useLayoutEffect(() => {
    if (!events.length) return;
    const frame = window.requestAnimationFrame(() => {
      const arena = arenaRef.current;
      if (!arena) return;
      const arenaBox = arena.getBoundingClientRect();
      const nextPositions = new Map<string, CSSProperties>();
      for (const effect of events) {
        const element = arena.querySelector<HTMLElement>('[data-vfx-anchor="' + effect.anchor + '"]');
        if (!element) continue;
        const box = element.getBoundingClientRect();
        nextPositions.set(effect.id, {
          left: box.left + box.width / 2 - arenaBox.left,
          top: box.top + box.height / 2 - arenaBox.top,
        });
      }
      setPositions(nextPositions);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [arenaRef, events]);

  if (!events.length) return null;
  return (
    <div className="triad-vfx-layer" aria-hidden="true">
      {events.map((effect) => {
        const style = positions.get(effect.id);
        if (!style) return null;
        return <span key={effect.id} className="triad-vfx-anchor" style={style}>
          <PixelVfxSprite kind={effect.kind} />
          <span className={"triad-vfx-text is-" + effect.tone}>{effect.text}</span>
        </span>;
      })}
    </div>
  );
}
