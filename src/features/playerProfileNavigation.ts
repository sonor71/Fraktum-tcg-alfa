import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { isPlayerId } from "./socialApi";

export const profilePath = (id: string) => "/player/" + encodeURIComponent(id);

export function usePlayerContextMenu() {
  const navigate = useNavigate();
  return (event: MouseEvent, player: string) => {
    if (!isPlayerId(player)) return;
    event.preventDefault();
    event.stopPropagation();
    navigate(profilePath(player));
  };
}
