import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useProfileCosmetics } from "./profileCosmetics";
import "./club-emotes-ranks.css";
export const RANKS = [
{id:"player",label:"Игрок",asset:"player.png"},
{id:"pro",label:"Про",asset:"pro.png"},
{id:"platinum",label:"Платина",asset:"platinum.png"},
{id:"ruby",label:"Рубин",asset:"ruby.png"},
{id:"elite",label:"Элита",asset:"elite.png"},
{id:"ultimate",label:"Ультимейт",asset:"ultimate.png"},
{id:"helper",label:"Хелпер",asset:"helper.png"},
{id:"trial",label:"Пробный модератор",asset:"trial.png"},
{id:"mod",label:"Модератор",asset:"mod.png"},
{id:"admin",label:"Администратор",asset:"admin.png"},
{id:"owner",label:"Основатель",asset:"owner.png"},
] as const;
export type RankId = typeof RANKS[number]["id"];
export const useRankPreview=create<{rank:RankId;setRank:(rank:RankId)=>void}>()(persist(set=>({rank:"player",setRank:rank=>set({rank})}),{name:"fraktum-rank-preview-v1"}));
export function RankBadge({ rank }: { rank?: RankId }) {
  const confirmed = useProfileCosmetics(state => state.rank);
  const item = RANKS.find(candidate => candidate.id === (rank ?? confirmed)) ?? RANKS[0];
  const src = import.meta.env.BASE_URL + "custom/ranks/pack/textures/default/chat/" + item.asset;
  return <img className="frRankBadge" src={src} alt={item.label} title={item.label} />;
}
