import type { Genre } from './genres.js';

export type RoomPhase = 'lobby' | 'writing' | 'spinning' | 'remixing' | 'reveal';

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
  isFreeWord?: boolean;
  attachedPunctuationToPrev?: string;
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
  freeWordsUsedThisTurn: number;
  maxFreeWordsPerTurn: number;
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
