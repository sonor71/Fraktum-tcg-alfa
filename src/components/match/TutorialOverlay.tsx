import { useEffect, useLayoutEffect, useRef, useState } from "react";

export type TutorialStep = { id: string; target: string; text: string; action?: "roll" | "card" | "slot" | "end" };
type Props = { step: TutorialStep; onNext: () => void; onSkip: () => void };
type Layout = { rect: DOMRect | null; top: number; left: number };

const margin = 12;
const clampPosition = (value: number, viewport: number, size: number) =>
  Math.max(margin, Math.min(value, viewport - size - margin));

export function TutorialOverlay({ step, onNext, onSkip }: Props) {
  const panel = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<Layout>({ rect: null, top: margin, left: margin });
  useLayoutEffect(() => {
    const target = document.querySelector<HTMLElement>(`[data-tutorial-id="${step.target}"]`);
    const update = () => {
      if (!panel.current) return;
      const rect = target?.getBoundingClientRect() ?? null;
      const { width, height } = panel.current.getBoundingClientRect();
      const below = (rect?.bottom ?? 68) + margin;
      const above = (rect?.top ?? 68) - height - margin;
      const y = below + height + margin <= innerHeight ? below : above;
      const x = rect ? rect.left + (rect.width - width) / 2 : 20;
      setLayout({ rect, top: clampPosition(y, innerHeight, height), left: clampPosition(x, innerWidth, width) });
    };
    update();
    const observer = new ResizeObserver(update);
    if (panel.current) observer.observe(panel.current);
    if (target) observer.observe(target);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step]);
  useEffect(() => {
    if (!step.action) return;
    const target = document.querySelector<HTMLElement>(`[data-tutorial-id="${step.target}"]`);
    target?.classList.add("is-tutorial-target");
    return () => target?.classList.remove("is-tutorial-target");
  }, [step]);
  const { rect, top, left } = layout;
  return <div className={`tutorialOverlay ${step.action ? "is-interactive" : ""}`}>
    <div className="tutorialShade" />
    {rect ? <div className="tutorialSpotlight" style={{ left: rect.left - 8, top: rect.top - 8, width: rect.width + 16, height: rect.height + 16 }} /> : null}
    <section ref={panel} className="tutorialTooltip" style={{ left, top }}>
      <b>ОБУЧЕНИЕ</b><p>{step.text}</p>
      <footer>{step.action ? <>
        <button onClick={onNext}>Пропустить шаг</button><button className="tutorialExitButton" onClick={onSkip}>Выйти</button>
        <span>Выполни подсвеченное действие</span>
      </> : <>
        <button className="tutorialExitButton" onClick={onSkip}>Выйти</button><button onClick={onNext}>Далее</button>
      </>}</footer>
    </section>
  </div>;
}
