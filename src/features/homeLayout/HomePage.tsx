import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Menu from "../../screens/Menu";
import { useLayoutVariant } from "./bindings";
import { supabase } from "../../services/supabaseClient";
import { assetPaths, emptyLayout } from "./model";
import { layoutAdmin, layoutImages, publishedLayout } from "./service";

export default function HomePage() {
  const variant = useLayoutVariant();
  const [published, setPublished] = useState({ layout: emptyLayout, images: {} });
  const [canEdit, setCanEdit] = useState(false);
  useEffect(() => {
    let active = true;
    const client = supabase ?? undefined;
    async function refresh() {
      const current = await publishedLayout(client);
      if (active) {
        const images = await layoutImages(client, assetPaths(current.layout)).catch(() => ({}));
        if (active) setPublished({ layout: current.layout, images });
      }
    }
    void refresh().catch(() => undefined);
    const refreshTimer = window.setInterval(() => { void refresh().catch(() => undefined); }, 300_000);
    if (client) void layoutAdmin().then(result => { if (active) setCanEdit(Boolean(result)); }).catch(() => undefined);
    return () => { active = false; window.clearInterval(refreshTimer); };
  }, []);
  return <>
    <Menu scene={published.layout[variant]} images={published.images} />
    {canEdit && <Link className="homeLayoutEntry" to="/home-editor">Редактор главной</Link>}
  </>;
}
