import type { PackOpeningAction, PackOpeningState } from "./types";

export const initialPackOpeningState: PackOpeningState = {
  phase: "sealed",
  currentCardIndex: 0,
  revealedCardIndexes: [],
};

export function packOpeningReducer(
  state: PackOpeningState,
  action: PackOpeningAction,
): PackOpeningState {
  switch (action.type) {
    case "RESET":
      return initialPackOpeningState;

    case "START_OPENING":
      if (state.phase !== "sealed") return state;
      return { ...state, phase: "opening" };

    case "OPENING_COMPLETE":
      if (state.phase !== "opening") return state;
      return { ...state, phase: "cards" };

    case "SELECT_CARD":
      if (state.phase !== "cards" || !Number.isInteger(action.index) || action.index < 0 || action.index >= action.totalCards ||
          state.revealedCardIndexes.includes(action.index)) return state;
      return { phase: "reveal", currentCardIndex: action.index,
        revealedCardIndexes: [...state.revealedCardIndexes, action.index] };

    case "NEXT_CARD":
      if (state.phase !== "reveal") return state;
      return { ...state, phase: "transition" };

    case "FINISH_TRANSITION":
      if (state.phase !== "transition") return state;
      return { ...state, phase: state.revealedCardIndexes.length >= action.totalCards ? "summary" : "cards" };

    default:
      return state;
  }
}
