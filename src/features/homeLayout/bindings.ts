import { useEffect, useState } from "react";
import type { Variant } from "./model";

const compactQuery = "(max-width: 1050px)";
export function useLayoutVariant() {
  const [variant, setVariant] = useState<Variant>(() => matchMedia(compactQuery).matches ? "compact" : "desktop");
  useEffect(() => {
    const query = matchMedia(compactQuery);
    const update = () => setVariant(query.matches ? "compact" : "desktop");
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return variant;
}

