import { useEffect, useState, type PropsWithChildren } from "react";
import { Link } from "react-router-dom";
import Menu from "../../screens/Menu";
import { supabase } from "../../services/supabaseClient";
import { useLayoutVariant } from "./bindings";
import { assetPaths, emptyLayout } from "./model";
import { layoutAdmin, layoutImages, publishedLayout } from "./service";
import type { Screen } from "./screens";
import { SurfaceContext } from "./surface";

const refreshMs = 300_000;
const empty = { layout: emptyLayout, images: {} as Record<string, string> };

export default function PublishedScreen({ screen, children }: PropsWithChildren<{ screen: Screen }>) {
  const variant = useLayoutVariant();
  const [snapshot, setSnapshot] = useState<{ screen: Screen; data: typeof empty }>();
  const [canEdit, setCanEdit] = useState(false);
  useEffect(() => {
    let active = true;
    const client = supabase ?? undefined;
    async function refresh() {
      const current = await publishedLayout(client, screen);
      if (!active) return;
      const images = await layoutImages(client, assetPaths(current.layout)).catch(() => ({}));
      if (active) setSnapshot({ screen, data: { layout: current.layout, images } });
    }
    void refresh().catch(() => undefined);
    const timer = window.setInterval(() => { void refresh().catch(() => undefined); }, refreshMs);
    if (client && screen === "home") {
      void layoutAdmin().then(result => { if (active) setCanEdit(Boolean(result)); }).catch(() => undefined);
    }
    return () => { active = false; window.clearInterval(timer); };
  }, [screen]);
  const { layout, images } = snapshot?.screen === screen ? snapshot.data : empty;
  const scene = layout[variant];
  if (screen === "home") return <>
    <SurfaceContext value={{ scene, images }}><Menu /></SurfaceContext>
    {canEdit && <Link className="homeLayoutEntry" to="/home-editor">Редактор главной</Link>}
  </>;
  return <SurfaceContext value={{ scene, images }}>{children}</SurfaceContext>;
}
