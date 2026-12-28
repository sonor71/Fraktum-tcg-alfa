export const CLUB_EMOTE_COLUMNS = 12;
// The final occupied source cell is index 104. Indices 0–103 keep their saved meaning.
export const CLUB_EMOTE_COUNT = 105;
export const emoteToken = (index: number) => `[emote:${index}]`;

export function appendEmote(text: string, token: string, limit: number) {
  return text.length + token.length <= limit ? text + token : text;
}
