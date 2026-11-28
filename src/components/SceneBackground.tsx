import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { SCENE_BACKGROUNDS, SCENE_BACKGROUND_INTERVAL_MS, startSceneCycle, advanceSceneCycle } from "./sceneBackgroundCycle";

export default function SceneBackground() {
  const location = useLocation();
  const [cycle, setCycle] = useState(() => startSceneCycle());
  const cycleRef = useRef(cycle);
  useEffect(() => {
    const timer = window.setInterval(() => {
      cycleRef.current = advanceSceneCycle(cycleRef.current);
      setCycle(cycleRef.current);
    }, SCENE_BACKGROUND_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);
  const current = cycle.order[cycle.index];
  return <div className="fraktumSceneBackground" data-pass={location.pathname === "/pass"} data-active-background={current} aria-hidden="true">
    {SCENE_BACKGROUNDS.map((src, index) => <img key={src} src={src}
      className={index === current ? "frSceneImage is-visible" : "frSceneImage"} alt="" draggable={false} />)}
  </div>;
}
