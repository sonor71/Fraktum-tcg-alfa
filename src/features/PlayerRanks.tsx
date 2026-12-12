import { RANKS, type RankId } from "./playerRankState";

export function RankBadge({rank="player"}:{rank?:RankId}){
const item=RANKS.find(r=>r.id===rank)??RANKS[0];
return <img className="frRankBadge" src={"/ui/fraktum/custom/ranks/"+item.asset} alt={item.label} title={item.label}/>;
}