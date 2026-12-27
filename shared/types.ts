import type { Genre } from './genres.js';
import type { PunctuationAttach, TokenKind } from './tokens.js';

export type RoomPhase = 'lobby' | 'writing' | 'choose-genre' | 'spinning' | 'remixing' | 'reveal';
export type GradeLevel = 'elementary' | 'teen' | 'adult';
export type TurnTimerSeconds = 30 | 60 | 0;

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
  gradeLevel: GradeLevel;
  promptText: string;
  words: WordEntry[];
  title: string;
  body: string;
  isStreaming: boolean;
  isDemoMode: boolean;
  posterStatus: 'generating' | 'ready' | 'error';
  posterUrl?: string;
  posterKind?: 'raster' | 'vector';
  posterNote?: string;
  error?: string;
  createdAt: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  roundNumber: number;
  gradeLevel: GradeLevel;
  turnTimerSeconds: TurnTimerSeconds;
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
  gradeLevel?: GradeLevel;
  turnTimerSeconds?: TurnTimerSeconds;
  maxTokensPerTurn?: number;
}

export interface UpdateSettingsPayload {
  gradeLevel?: GradeLevel;
  turnTimerSeconds?: TurnTimerSeconds;
  maxTokensPerTurn?: number;
}

export interface ChooseGenrePayload {
  mode: 'spin' | 'preset' | 'custom';
  genreId?: string;
  customGenre?: string;
  gradeLevel?: GradeLevel;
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
