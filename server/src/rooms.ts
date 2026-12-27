import crypto from 'node:crypto';
import { GENRES, PLAYER_AVATARS, PLAYER_COLORS, type Genre } from '../../shared/genres.js';
import {
  MAX_TOKENS_PER_TURN,
  countOpenDoubleQuotes,
  formatTokenList,
  parseTurnInput,
  storyEndsSentence,
} from '../../shared/tokens.js';
import type {
  CreateRoomPayload,
  GradeLevel,
  JoinRoomPayload,
  Player,
  RemixStory,
  RoomPhase,
  RoomState,
  SpinState,
  TurnTimerSeconds,
  UpdateSettingsPayload,
  WordEntry,
} from '../../shared/types.js';
import { isGeminiConfigured } from './gemini.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const MIN_WORDS_TO_REMIX = 4;
const DISCONNECT_GRACE_MS = 45_000;
const SPIN_DURATION_MS = 4_400;
export const DEFAULT_TURN_TIMER_SECONDS: TurnTimerSeconds = 30;
export const DEFAULT_GRADE_LEVEL: GradeLevel = 'adult';
export const DEFAULT_MAX_TOKENS_PER_TURN = MAX_TOKENS_PER_TURN;

function sanitizeGradeLevel(raw: unknown): GradeLevel {
  if (raw === 'elementary' || raw === 'teen' || raw === 'adult') return raw;
  return DEFAULT_GRADE_LEVEL;
}

function sanitizeTurnTimerSeconds(raw: unknown): TurnTimerSeconds {
  if (raw === 0 || raw === 30 || raw === 60) return raw;
  return DEFAULT_TURN_TIMER_SECONDS;
}

function sanitizeMaxTokensPerTurn(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_MAX_TOKENS_PER_TURN;
  }
  const n = Math.floor(raw);
  if (n === 0) return 0; // Unlimited
  if (n >= 1 && n <= 50) return n;
  return DEFAULT_MAX_TOKENS_PER_TURN;
}

interface InternalPlayer extends Player {
  socketId: string | null;
  disconnectTimer?: NodeJS.Timeout;
}

export interface InternalRoom {
  code: string;
  phase: RoomPhase;
  roundNumber: number;
  gradeLevel: GradeLevel;
  turnTimerSeconds: TurnTimerSeconds;
  maxTokensPerTurn: number;
  players: InternalPlayer[];
  currentTurnPlayerId: string | null;
  currentTurnBatchId: string;
  turnEndsAt: number | null;
  turnTimer?: NodeJS.Timeout;
  isLuckyGenerating: boolean;
  words: WordEntry[];
  remixVotePlayerIds: Set<string>;
  spin: SpinState | null;
  currentRemix: RemixStory | null;
  history: RemixStory[];
  lastGenreId: string | null;
  remixJobId: number;
  spinTimer?: NodeJS.Timeout;
  createdAt: number;
  updatedAt: number;
}

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

function sanitizeName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 20);
  return cleaned.length > 0 ? cleaned : 'Popcorn Fan';
}

function formatWordTokenCase(token: string, startsSentence: boolean): string {
  if (/^i(?:['’](?:m|ve|ll|d))?$/i.test(token)) {
    return `I${token.slice(1)}`;
  }
  if (startsSentence) {
    return token.replace(/^([^A-Za-z]*)([a-z])/, (_m, prefix: string, ch: string) => {
      return `${prefix}${ch.toUpperCase()}`;
    });
  }
  return token;
}

export function formatPopcornStory(words: WordEntry[]): string {
  return formatTokenList(words);
}

export function createCustomGenre(rawName: string): Genre {
  const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 48) || 'Surprise Twist';
  return {
    id: 'custom',
    name,
    tagline: 'Custom team pick!',
    emoji: '🎲',
    color: '#7B2CBF',
    textColor: '#FFFDF7',
    stylePrompt: `Write in the unmistakable style, tone, pacing, tropes, and voice of: "${name}". Commit wholeheartedly to that exact genre or format!`,
  };
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketIndex = new Map<string, { code: string; playerId: string }>();

  getRoomByCode(code: string): InternalRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  getSocketContext(socketId: string): { room: InternalRoom; player: InternalPlayer } | null {
    const ref = this.socketIndex.get(socketId);
    if (!ref) return null;
    const room = this.rooms.get(ref.code);
    if (!room) {
      this.socketIndex.delete(socketId);
      return null;
    }
    const player = room.players.find((p) => p.id === ref.playerId);
    if (!player) {
      this.socketIndex.delete(socketId);
      return null;
    }
    return { room, player };
  }

  toPublicState(room: InternalRoom): RoomState {
    const connected = room.players.filter((p) => p.connected);
    const onDeckPlayerId =
      connected.length >= 2 && room.currentTurnPlayerId
        ? this.getNextConnectedPlayerId(room, room.currentTurnPlayerId)
        : null;

    return {
      code: room.code,
      phase: room.phase,
      roundNumber: room.roundNumber,
      gradeLevel: room.gradeLevel,
      turnTimerSeconds: room.turnTimerSeconds,
      players: room.players.map(({ socketId: _s, disconnectTimer: _t, ...pub }) => pub),
      currentTurnPlayerId: room.currentTurnPlayerId,
      onDeckPlayerId: onDeckPlayerId !== room.currentTurnPlayerId ? onDeckPlayerId : null,
      maxTokensPerTurn: room.maxTokensPerTurn,
      turnDurationMs: room.turnTimerSeconds * 1000,
      turnEndsAt: room.turnEndsAt,
      isLuckyGenerating: room.isLuckyGenerating,
      words: room.words,
      remixVotePlayerIds: Array.from(room.remixVotePlayerIds),
      minWordsToRemix: MIN_WORDS_TO_REMIX,
      spin: room.spin,
      currentRemix: room.currentRemix,
      history: room.history,
      geminiConfigured: isGeminiConfigured(),
    };
  }

  private pickUniqueAvatar(room: InternalRoom | null, requested: string, excludePlayerId?: string): string {
    const taken = new Set(
      (room?.players ?? [])
        .filter((p) => p.id !== excludePlayerId)
        .map((p) => p.avatar),
    );
    const cleaned = requested?.trim();
    if (cleaned && cleaned.length <= 8 && !taken.has(cleaned)) {
      return cleaned;
    }
    for (const candidate of PLAYER_AVATARS) {
      if (!taken.has(candidate)) return candidate;
    }
    return PLAYER_AVATARS[0];
  }

  private pickUniqueColor(room: InternalRoom | null, requested: string, excludePlayerId?: string): string {
    const taken = new Set(
      (room?.players ?? [])
        .filter((p) => p.id !== excludePlayerId)
        .map((p) => p.color.toUpperCase()),
    );
    const cleaned = requested?.trim();
    if (cleaned && /^#[0-9a-fA-F]{6}$/.test(cleaned) && !taken.has(cleaned.toUpperCase())) {
      return cleaned;
    }
    for (const candidate of PLAYER_COLORS) {
      if (!taken.has(candidate.toUpperCase())) return candidate;
    }
    return PLAYER_COLORS[0];
  }

  createRoom(socketId: string, payload: CreateRoomPayload): { room: InternalRoom; playerId: string } {
    this.leaveRoom(socketId);

    const code = generateRoomCode(new Set(this.rooms.keys()));
    const playerId = payload.playerId?.trim() || crypto.randomUUID();
    const now = Date.now();

    const host: InternalPlayer = {
      id: playerId,
      name: sanitizeName(payload.name),
      avatar: this.pickUniqueAvatar(null, payload.avatar),
      color: this.pickUniqueColor(null, payload.color),
      isHost: true,
      connected: true,
      joinedAt: now,
      socketId,
    };

    const room: InternalRoom = {
      code,
      phase: 'lobby',
      roundNumber: 1,
      gradeLevel: sanitizeGradeLevel(payload.gradeLevel),
      turnTimerSeconds: sanitizeTurnTimerSeconds(payload.turnTimerSeconds),
      maxTokensPerTurn: sanitizeMaxTokensPerTurn(payload.maxTokensPerTurn),
      players: [host],
      currentTurnPlayerId: host.id,
      currentTurnBatchId: crypto.randomUUID(),
      turnEndsAt: null,
      isLuckyGenerating: false,
      words: [],
      remixVotePlayerIds: new Set(),
      spin: null,
      currentRemix: null,
      history: [],
      lastGenreId: null,
      remixJobId: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.rooms.set(code, room);
    this.socketIndex.set(socketId, { code, playerId });
    return { room, playerId };
  }

  updateSettings(
    socketId: string,
    updates: UpdateSettingsPayload,
  ): { ok: true; room: InternalRoom; timerChanged: boolean } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can change room settings.' };

    const { room } = ctx;
    let timerChanged = false;

    if (updates.gradeLevel !== undefined) {
      room.gradeLevel = sanitizeGradeLevel(updates.gradeLevel);
    }
    if (updates.turnTimerSeconds !== undefined) {
      const nextTimer = sanitizeTurnTimerSeconds(updates.turnTimerSeconds);
      if (nextTimer !== room.turnTimerSeconds) {
        room.turnTimerSeconds = nextTimer;
        timerChanged = true;
      }
    }
    if (updates.maxTokensPerTurn !== undefined) {
      room.maxTokensPerTurn = sanitizeMaxTokensPerTurn(updates.maxTokensPerTurn);
    }
    room.updatedAt = Date.now();
    return { ok: true, room, timerChanged };
  }

  joinRoom(
    socketId: string,
    payload: JoinRoomPayload,
  ):
    | { ok: true; room: InternalRoom; playerId: string; assignedAvatar: string; assignedColor: string }
    | { ok: false; error: string } {
    const code = payload.code.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Room "${code}" not found. Double-check the 4-letter code!` };
    }

    const existingCtx = this.socketIndex.get(socketId);
    if (existingCtx && existingCtx.code !== code) {
      this.leaveRoom(socketId);
    }

    const requestedId = payload.playerId?.trim();
    const existingPlayer = requestedId ? room.players.find((p) => p.id === requestedId) : undefined;

    if (existingPlayer) {
      if (existingPlayer.disconnectTimer) {
        clearTimeout(existingPlayer.disconnectTimer);
        existingPlayer.disconnectTimer = undefined;
      }
      if (existingPlayer.socketId && existingPlayer.socketId !== socketId) {
        this.socketIndex.delete(existingPlayer.socketId);
      }
      existingPlayer.socketId = socketId;
      existingPlayer.connected = true;
      if (payload.name?.trim()) existingPlayer.name = sanitizeName(payload.name);
      if (payload.avatar?.trim()) {
        existingPlayer.avatar = this.pickUniqueAvatar(room, payload.avatar, existingPlayer.id);
      }
      if (payload.color?.trim()) {
        existingPlayer.color = this.pickUniqueColor(room, payload.color, existingPlayer.id);
      }

      this.socketIndex.set(socketId, { code, playerId: existingPlayer.id });
      this.ensureHostAndTurn(room);
      room.updatedAt = Date.now();
      return {
        ok: true,
        room,
        playerId: existingPlayer.id,
        assignedAvatar: existingPlayer.avatar,
        assignedColor: existingPlayer.color,
      };
    }

    if (room.players.length >= 16) {
      return { ok: false, error: 'This room is full (max 16 players).' };
    }

    const playerId = requestedId || crypto.randomUUID();
    const assignedAvatar = this.pickUniqueAvatar(room, payload.avatar);
    const assignedColor = this.pickUniqueColor(room, payload.color);

    const newPlayer: InternalPlayer = {
      id: playerId,
      name: sanitizeName(payload.name),
      avatar: assignedAvatar,
      color: assignedColor,
      isHost: room.players.length === 0,
      connected: true,
      joinedAt: Date.now(),
      socketId,
    };

    room.players.push(newPlayer);
    this.socketIndex.set(socketId, { code, playerId });
    this.ensureHostAndTurn(room);
    room.updatedAt = Date.now();
    return { ok: true, room, playerId, assignedAvatar, assignedColor };
  }

  updateProfile(
    socketId: string,
    updates: { name?: string; avatar?: string; color?: string },
  ): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };

    const { room, player } = ctx;

    if (typeof updates.avatar === 'string' && updates.avatar.trim()) {
      const requested = updates.avatar.trim();
      const takenByOther = room.players.some((p) => p.id !== player.id && p.avatar === requested);
      if (takenByOther) {
        return { ok: false, error: 'Another player already picked that symbol!' };
      }
      if (requested.length <= 8) {
        player.avatar = requested;
      }
    }

    if (typeof updates.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(updates.color.trim())) {
      const requested = updates.color.trim();
      const takenByOther = room.players.some(
        (p) => p.id !== player.id && p.color.toUpperCase() === requested.toUpperCase(),
      );
      if (takenByOther) {
        return { ok: false, error: 'Another player already picked that color!' };
      }
      player.color = requested;
    }

    if (typeof updates.name === 'string') {
      player.name = sanitizeName(updates.name);
    }

    room.updatedAt = Date.now();
    return { ok: true, room };
  }

  handleDisconnect(socketId: string, onRoomUpdated: (room: InternalRoom) => void): InternalRoom | null {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return null;

    this.socketIndex.delete(socketId);
    ctx.player.connected = false;
    ctx.player.socketId = null;

    const { room, player } = ctx;
    this.ensureHostAndTurn(room);
    room.updatedAt = Date.now();

    player.disconnectTimer = setTimeout(() => {
      const idx = room.players.findIndex((p) => p.id === player.id);
      if (idx !== -1 && !room.players[idx].connected) {
        room.players.splice(idx, 1);
        room.remixVotePlayerIds.delete(player.id);
        this.ensureHostAndTurn(room);
        if (room.players.length === 0) {
          this.cleanupRoom(room);
        } else {
          onRoomUpdated(room);
        }
      }
    }, DISCONNECT_GRACE_MS);

    return room;
  }

  leaveRoom(socketId: string): InternalRoom | null {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return null;

    this.socketIndex.delete(socketId);
    const { room, player } = ctx;

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
    }

    room.players = room.players.filter((p) => p.id !== player.id);
    room.remixVotePlayerIds.delete(player.id);

    if (room.players.length === 0) {
      this.cleanupRoom(room);
      return null;
    }

    this.ensureHostAndTurn(room);
    room.updatedAt = Date.now();
    return room;
  }

  clearTurnTimer(room: InternalRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    room.turnEndsAt = null;
  }

  resetTurnTimer(room: InternalRoom, onTimeout: (room: InternalRoom) => void): void {
    this.clearTurnTimer(room);
    if (room.phase !== 'writing' || room.isLuckyGenerating || room.turnTimerSeconds === 0) return;
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return;

    const durationMs = room.turnTimerSeconds * 1000;
    room.turnEndsAt = Date.now() + durationMs;
    room.turnTimer = setTimeout(() => {
      if (room.phase !== 'writing' || room.isLuckyGenerating || room.turnTimerSeconds === 0) return;
      this.advanceTurn(room);
      this.resetTurnTimer(room, onTimeout);
      onTimeout(room);
    }, durationMs);
  }

  private advanceTurn(room: InternalRoom): void {
    room.currentTurnBatchId = crypto.randomUUID();
    room.currentTurnPlayerId = this.getNextConnectedPlayerId(room, room.currentTurnPlayerId);
    room.updatedAt = Date.now();
  }

  startGame(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can start the story.' };

    const { room } = ctx;
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return { ok: false, error: 'No active players in room.' };

    this.cancelPendingSpinOrStream(room);
    this.clearTurnTimer(room);
    room.phase = 'writing';
    room.words = [];
    room.remixVotePlayerIds.clear();
    room.spin = null;
    room.currentRemix = null;
    room.currentTurnPlayerId = connected[0].id;
    room.currentTurnBatchId = crypto.randomUUID();
    room.isLuckyGenerating = false;
    room.updatedAt = Date.now();
    return { ok: true, room };
  }

  submitWord(
    socketId: string,
    rawText: string,
  ): { ok: true; room: InternalRoom; entries: WordEntry[] } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };

    const { room, player } = ctx;
    if (room.phase !== 'writing') {
      return { ok: false, error: 'The room is not currently writing a popcorn story.' };
    }
    if (room.currentTurnPlayerId !== player.id) {
      return { ok: false, error: 'Hold tight—it is someone else’s turn!' };
    }
    if (room.isLuckyGenerating) {
      return { ok: false, error: 'Hang on—I’m Feeling Lucky is generating your turn!' };
    }

    const trimmed = rawText.trim();
    const maxChars =
      room.maxTokensPerTurn === 0 ? 400 : Math.max(80, room.maxTokensPerTurn * 24);
    if (trimmed.length > maxChars) {
      return { ok: false, error: `Keep your turn under ${maxChars} characters.` };
    }

    const parsed = parseTurnInput(
      trimmed,
      room.words.length > 0,
      countOpenDoubleQuotes(room.words),
      room.maxTokensPerTurn,
    );
    if (!parsed.isValid) {
      return { ok: false, error: parsed.error ?? 'Enter valid words (or click Pass).' };
    }

    const batchId = room.currentTurnBatchId;
    const addedEntries: WordEntry[] = [];

    for (const tok of parsed.tokens) {
      const startsSentence = storyEndsSentence(room.words);
      const formattedText =
        tok.kind === 'punctuation'
          ? tok.text
          : formatWordTokenCase(tok.text, startsSentence);

      const entry: WordEntry = {
        id: crypto.randomUUID(),
        word: formattedText,
        playerId: player.id,
        playerName: player.name,
        playerColor: player.color,
        playerAvatar: player.avatar,
        kind: tok.kind,
        attach: tok.attach,
        turnBatchId: batchId,
        createdAt: Date.now(),
      };
      room.words.push(entry);
      addedEntries.push(entry);
    }

    this.advanceTurn(room);
    return { ok: true, room, entries: addedEntries };
  }

  passTurn(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };

    const { room, player } = ctx;
    if (room.phase !== 'writing') return { ok: false, error: 'Not in writing phase.' };
    if (room.currentTurnPlayerId !== player.id) {
      return { ok: false, error: 'It is not your turn.' };
    }
    if (room.isLuckyGenerating) {
      return { ok: false, error: 'Wait for I’m Feeling Lucky to finish.' };
    }

    this.advanceTurn(room);
    return { ok: true, room };
  }

  applyLuckyTokens(
    room: InternalRoom,
    player: InternalPlayer,
    rawTokens: string[],
  ): WordEntry[] {
    const parsed = parseTurnInput(
      rawTokens.join(' '),
      room.words.length > 0,
      countOpenDoubleQuotes(room.words),
      0,
    );
    const maxCap = room.maxTokensPerTurn === 0 ? 6 : room.maxTokensPerTurn;
    const chosen = parsed.tokens.slice(0, maxCap);
    const batchId = room.currentTurnBatchId;
    const added: WordEntry[] = [];

    for (const tok of chosen) {
      const startsSentence = storyEndsSentence(room.words);
      const formattedText =
        tok.kind === 'punctuation'
          ? tok.text
          : formatWordTokenCase(tok.text, startsSentence);

      const entry: WordEntry = {
        id: crypto.randomUUID(),
        word: formattedText,
        playerId: player.id,
        playerName: player.name,
        playerColor: player.color,
        playerAvatar: player.avatar,
        kind: tok.kind,
        attach: tok.attach,
        isLucky: true,
        turnBatchId: batchId,
        createdAt: Date.now(),
      };
      room.words.push(entry);
      added.push(entry);
    }

    this.advanceTurn(room);
    return added;
  }

  skipTurn(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can skip a turn.' };
    if (ctx.room.phase !== 'writing') return { ok: false, error: 'Not in writing phase.' };

    ctx.room.isLuckyGenerating = false;
    this.advanceTurn(ctx.room);
    return { ok: true, room: ctx.room };
  }

  undoLastWord(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can undo a turn.' };
    if (ctx.room.phase !== 'writing') return { ok: false, error: 'Not in writing phase.' };
    if (ctx.room.words.length === 0) return { ok: false, error: 'No words to undo yet.' };

    const last = ctx.room.words.pop()!;
    const batchId = last.turnBatchId;
    if (batchId) {
      while (
        ctx.room.words.length > 0 &&
        ctx.room.words[ctx.room.words.length - 1].turnBatchId === batchId
      ) {
        ctx.room.words.pop();
      }
    }

    const stillConnected = ctx.room.players.some(
      (p) => p.id === last.playerId && p.connected,
    );
    if (stillConnected) {
      ctx.room.currentTurnPlayerId = last.playerId;
    }
    ctx.room.currentTurnBatchId = crypto.randomUUID();

    if (ctx.room.words.length < MIN_WORDS_TO_REMIX) {
      ctx.room.remixVotePlayerIds.clear();
    }
    ctx.room.updatedAt = Date.now();
    return { ok: true, room: ctx.room };
  }

  toggleRemixVote(
    socketId: string,
  ):
    | { ok: true; room: InternalRoom; majorityReached: boolean }
    | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };

    const { room, player } = ctx;
    if (room.phase !== 'writing') {
      return { ok: false, error: 'Voting is only open while writing the popcorn story.' };
    }
    if (room.words.length < MIN_WORDS_TO_REMIX) {
      return {
        ok: false,
        error: `Add at least ${MIN_WORDS_TO_REMIX} words before voting to remix!`,
      };
    }

    if (room.remixVotePlayerIds.has(player.id)) {
      room.remixVotePlayerIds.delete(player.id);
    } else {
      room.remixVotePlayerIds.add(player.id);
    }

    const connectedIds = new Set(room.players.filter((p) => p.connected).map((p) => p.id));
    for (const voterId of room.remixVotePlayerIds) {
      if (!connectedIds.has(voterId)) room.remixVotePlayerIds.delete(voterId);
    }

    const needed = Math.floor(connectedIds.size / 2) + 1;
    const majorityReached = room.remixVotePlayerIds.size >= needed;
    room.updatedAt = Date.now();
    return { ok: true, room, majorityReached };
  }

  openGenreChoice(room: InternalRoom): { ok: true } | { ok: false; error: string } {
    if (room.words.length < MIN_WORDS_TO_REMIX) {
      return {
        ok: false,
        error: `Add at least ${MIN_WORDS_TO_REMIX} words before remixing!`,
      };
    }
    this.cancelPendingSpinOrStream(room);
    this.clearTurnTimer(room);
    room.isLuckyGenerating = false;
    room.remixVotePlayerIds.clear();
    room.spin = null;
    room.phase = 'choose-genre';
    room.updatedAt = Date.now();
    return { ok: true };
  }

  beginSpinForRemix(
    room: InternalRoom,
    isReRemix: boolean,
  ): { ok: true; genre: Genre; jobId: number; spinDurationMs: number } | { ok: false; error: string } {
    if (room.words.length < MIN_WORDS_TO_REMIX) {
      return {
        ok: false,
        error: `Add at least ${MIN_WORDS_TO_REMIX} words before remixing!`,
      };
    }

    this.cancelPendingSpinOrStream(room);
    this.clearTurnTimer(room);

    const eligibleGenres =
      isReRemix && room.lastGenreId
        ? GENRES.filter((g) => g.id !== room.lastGenreId)
        : GENRES;

    const genre = eligibleGenres[Math.floor(Math.random() * eligibleGenres.length)];
    room.lastGenreId = genre.id;
    room.remixJobId += 1;
    room.remixVotePlayerIds.clear();
    room.phase = 'spinning';
    room.spin = {
      targetGenreId: genre.id,
      spinStartedAt: Date.now(),
      spinDurationMs: SPIN_DURATION_MS,
      spinNonce: room.remixJobId,
    };
    room.updatedAt = Date.now();

    return { ok: true, genre, jobId: room.remixJobId, spinDurationMs: SPIN_DURATION_MS };
  }

  beginDirectRemix(
    room: InternalRoom,
    genre: Genre,
  ): { ok: true; genre: Genre; jobId: number } | { ok: false; error: string } {
    if (room.words.length < MIN_WORDS_TO_REMIX) {
      return {
        ok: false,
        error: `Add at least ${MIN_WORDS_TO_REMIX} words before remixing!`,
      };
    }

    this.cancelPendingSpinOrStream(room);
    this.clearTurnTimer(room);

    room.lastGenreId = genre.id;
    room.remixJobId += 1;
    room.remixVotePlayerIds.clear();
    room.spin = null;
    room.updatedAt = Date.now();

    return { ok: true, genre, jobId: room.remixJobId };
  }

  startNewRound(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can start a new round.' };

    const { room } = ctx;
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return { ok: false, error: 'No active players.' };

    this.cancelPendingSpinOrStream(room);
    this.clearTurnTimer(room);
    room.roundNumber += 1;
    room.phase = 'writing';
    room.words = [];
    room.remixVotePlayerIds.clear();
    room.spin = null;
    room.currentRemix = null;
    room.currentTurnPlayerId = connected[(room.roundNumber - 1) % connected.length].id;
    room.currentTurnBatchId = crypto.randomUUID();
    room.isLuckyGenerating = false;
    room.updatedAt = Date.now();
    return { ok: true, room };
  }

  cancelPendingSpinOrStream(room: InternalRoom): void {
    room.remixJobId += 1;
    if (room.spinTimer) {
      clearTimeout(room.spinTimer);
      room.spinTimer = undefined;
    }
  }

  private getNextConnectedPlayerId(room: InternalRoom, afterPlayerId: string | null): string | null {
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return null;
    if (connected.length === 1) return connected[0].id;

    const currentIdx = room.players.findIndex((p) => p.id === afterPlayerId);
    if (currentIdx === -1) return connected[0].id;

    for (let offset = 1; offset <= room.players.length; offset++) {
      const candidate = room.players[(currentIdx + offset) % room.players.length];
      if (candidate.connected) return candidate.id;
    }
    return connected[0].id;
  }

  private ensureHostAndTurn(room: InternalRoom): void {
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return;

    const hasConnectedHost = connected.some((p) => p.isHost);
    if (!hasConnectedHost) {
      for (const p of room.players) p.isHost = false;
      connected[0].isHost = true;
    }

    const activeTurnStillConnected = connected.some((p) => p.id === room.currentTurnPlayerId);
    if (!activeTurnStillConnected) {
      room.currentTurnPlayerId = this.getNextConnectedPlayerId(room, room.currentTurnPlayerId);
      room.currentTurnBatchId = crypto.randomUUID();
    }
  }

  private cleanupRoom(room: InternalRoom): void {
    this.cancelPendingSpinOrStream(room);
    this.clearTurnTimer(room);
    for (const p of room.players) {
      if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
    }
    this.rooms.delete(room.code);
  }
}
