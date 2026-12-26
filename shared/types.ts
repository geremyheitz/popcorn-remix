import type { Genre } from './genres.js';
import type { PunctuationAttach, TokenKind } from './tokens.js';

export type RoomPhase = 'lobby' | 'writing' | 'choose-genre' | 'spinning' | 'remixing' | 'reveal';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isHost: boolean;
  connected: boolean;
  joinedAt: number;
}

export interface WordEntry {
  id: string;
  word: string;
  playerId: string;
  playerName: string;
  playerColor: string;
  playerAvatar: string;
  kind: TokenKind;
  attach?: PunctuationAttach;
  isLucky?: boolean;
  turnBatchId?: string;
  createdAt: number;
}

export interface SpinState {
  targetGenreId: string;
  spinStartedAt: number;
  spinDurationMs: number;
  spinNonce: number;
}

export interface RemixStory {
  id: string;
  roundNumber: number;
  genre: Genre;
  promptText: string;
  words: WordEntry[];
  title: string;
  body: string;
  isStreaming: boolean;
  isDemoMode: boolean;
  error?: string;
  createdAt: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  roundNumber: number;
  players: Player[];
  currentTurnPlayerId: string | null;
  onDeckPlayerId: string | null;
  maxTokensPerTurn: number;
  turnDurationMs: number;
  turnEndsAt: number | null;
  isLuckyGenerating: boolean;
  words: WordEntry[];
  remixVotePlayerIds: string[];
  minWordsToRemix: number;
  spin: SpinState | null;
  currentRemix: RemixStory | null;
  history: RemixStory[];
  geminiConfigured: boolean;
}

export interface JoinRoomPayload {
  code: string;
  name: string;
  avatar: string;
  color: string;
  playerId?: string;
}

export interface CreateRoomPayload {
  name: string;
  avatar: string;
  color: string;
  playerId?: string;
}

export interface ChooseGenrePayload {
  mode: 'spin' | 'preset' | 'custom';
  genreId?: string;
  customGenre?: string;
}

export interface RoomActionResponse {
  ok: boolean;
  error?: string;
  code?: string;
  playerId?: string;
  room?: RoomState;
}

export interface ReactionEvent {
  id: string;
  emoji: string;
  playerName: string;
  playerColor: string;
  xPercent: number;
}
