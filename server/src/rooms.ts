import crypto from 'node:crypto';
import {
  MAX_FREE_WORDS_PER_TURN,
  parseWordSubmission,
} from '../../shared/freeWords.js';
import { GENRES, PLAYER_AVATARS, PLAYER_COLORS, type Genre } from '../../shared/genres.js';
import type {
  CreateRoomPayload,
  JoinRoomPayload,
  Player,
  RemixStory,
  RoomPhase,
  RoomState,
  SpinState,
  WordEntry,
} from '../../shared/types.js';
import { isGeminiConfigured } from './gemini.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const MIN_WORDS_TO_REMIX = 4;
const DISCONNECT_GRACE_MS = 45_000;
const SPIN_DURATION_MS = 4_400;

interface InternalPlayer extends Player {
  socketId: string | null;
  disconnectTimer?: NodeJS.Timeout;
}

export interface InternalRoom {
  code: string;
  phase: RoomPhase;
  roundNumber: number;
  players: InternalPlayer[];
  currentTurnPlayerId: string | null;
  freeWordsUsedThisTurn: number;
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

function sanitizeAvatar(raw: string): string {
  const trimmed = raw?.trim();
  return trimmed && trimmed.length <= 8 ? trimmed : PLAYER_AVATARS[0];
}

function sanitizeColor(raw: string, fallbackIndex: number): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw;
  }
  return PLAYER_COLORS[fallbackIndex % PLAYER_COLORS.length];
}

function capitalizeFirstLetter(token: string): string {
  // Preserve leading opening punctuation such as ", (, —, ..., ¡, ¿ and capitalize the first letter after it
  return token.replace(/^([^A-Za-z]*)([a-z])/, (_m, prefix: string, ch: string) => {
    return `${prefix}${ch.toUpperCase()}`;
  });
}

export function formatPopcornStory(words: WordEntry[]): string {
  return words.map((w) => w.word).join(' ');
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
    return {
      code: room.code,
      phase: room.phase,
      roundNumber: room.roundNumber,
      players: room.players.map(({ socketId: _s, disconnectTimer: _t, ...pub }) => pub),
      currentTurnPlayerId: room.currentTurnPlayerId,
      freeWordsUsedThisTurn: room.freeWordsUsedThisTurn,
      maxFreeWordsPerTurn: MAX_FREE_WORDS_PER_TURN,
      words: room.words,
      remixVotePlayerIds: Array.from(room.remixVotePlayerIds),
      minWordsToRemix: MIN_WORDS_TO_REMIX,
      spin: room.spin,
      currentRemix: room.currentRemix,
      history: room.history,
      geminiConfigured: isGeminiConfigured(),
    };
  }

  createRoom(socketId: string, payload: CreateRoomPayload): { room: InternalRoom; playerId: string } {
    this.leaveRoom(socketId);

    const code = generateRoomCode(new Set(this.rooms.keys()));
    const playerId = payload.playerId?.trim() || crypto.randomUUID();
    const now = Date.now();

    const host: InternalPlayer = {
      id: playerId,
      name: sanitizeName(payload.name),
      avatar: sanitizeAvatar(payload.avatar),
      color: sanitizeColor(payload.color, 0),
      isHost: true,
      connected: true,
      joinedAt: now,
      socketId,
    };

    const room: InternalRoom = {
      code,
      phase: 'lobby',
      roundNumber: 1,
      players: [host],
      currentTurnPlayerId: host.id,
      freeWordsUsedThisTurn: 0,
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

  joinRoom(
    socketId: string,
    payload: JoinRoomPayload,
  ): { ok: true; room: InternalRoom; playerId: string } | { ok: false; error: string } {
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
      if (payload.avatar?.trim()) existingPlayer.avatar = sanitizeAvatar(payload.avatar);
      if (payload.color?.trim()) existingPlayer.color = sanitizeColor(payload.color, 0);

      this.socketIndex.set(socketId, { code, playerId: existingPlayer.id });
      this.ensureHostAndTurn(room);
      room.updatedAt = Date.now();
      return { ok: true, room, playerId: existingPlayer.id };
    }

    if (room.players.length >= 16) {
      return { ok: false, error: 'This room is full (max 16 players).' };
    }

    const playerId = requestedId || crypto.randomUUID();
    const newPlayer: InternalPlayer = {
      id: playerId,
      name: sanitizeName(payload.name),
      avatar: sanitizeAvatar(payload.avatar),
      color: sanitizeColor(payload.color, room.players.length),
      isHost: room.players.length === 0,
      connected: true,
      joinedAt: Date.now(),
      socketId,
    };

    room.players.push(newPlayer);
    this.socketIndex.set(socketId, { code, playerId });
    this.ensureHostAndTurn(room);
    room.updatedAt = Date.now();
    return { ok: true, room, playerId };
  }

  updateProfile(
    socketId: string,
    updates: { name?: string; avatar?: string; color?: string },
  ): InternalRoom | null {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return null;

    if (typeof updates.name === 'string') {
      ctx.player.name = sanitizeName(updates.name);
    }
    if (typeof updates.avatar === 'string') {
      ctx.player.avatar = sanitizeAvatar(updates.avatar);
    }
    if (typeof updates.color === 'string') {
      ctx.player.color = sanitizeColor(updates.color, 0);
    }
    ctx.room.updatedAt = Date.now();
    return ctx.room;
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

  startGame(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can start the story.' };

    const { room } = ctx;
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return { ok: false, error: 'No active players in room.' };

    this.cancelPendingSpinOrStream(room);
    room.phase = 'writing';
    room.words = [];
    room.remixVotePlayerIds.clear();
    room.spin = null;
    room.currentRemix = null;
    room.currentTurnPlayerId = connected[0].id;
    room.freeWordsUsedThisTurn = 0;
    room.updatedAt = Date.now();
    return { ok: true, room };
  }

  submitWord(
    socketId: string,
    rawWord: string,
  ): { ok: true; room: InternalRoom; entry: WordEntry } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };

    const { room, player } = ctx;
    if (room.phase !== 'writing') {
      return { ok: false, error: 'The room is not currently writing a popcorn story.' };
    }
    if (room.currentTurnPlayerId !== player.id) {
      return { ok: false, error: 'Hold tight—it is someone else’s turn!' };
    }

    const trimmed = rawWord.trim();
    if (!trimmed) {
      return { ok: false, error: 'Type one word before submitting.' };
    }
    if (/\s/.test(trimmed)) {
      return { ok: false, error: 'One word only! No spaces allowed.' };
    }
    if (trimmed.length > 40) {
      return { ok: false, error: 'Keep your word under 40 characters.' };
    }

    const parsed = parseWordSubmission(trimmed, room.words.length > 0, room.freeWordsUsedThisTurn);
    if (!parsed || !parsed.wordToken) {
      return { ok: false, error: 'Enter a valid single word.' };
    }

    // Attach smart leading sentence/clause punctuation (. ! ? , ; :) to the previous word
    let attachedPunctuationToPrev: string | undefined;
    if (parsed.attachToPrevious && room.words.length > 0) {
      const prevEntry = room.words[room.words.length - 1];
      if (!prevEntry.word.endsWith(parsed.attachToPrevious)) {
        prevEntry.word = `${prevEntry.word}${parsed.attachToPrevious}`;
        attachedPunctuationToPrev = parsed.attachToPrevious;
      }
    }

    // Auto-capitalize the first letter of the story or right after sentence-ending punctuation
    const prevWord = room.words[room.words.length - 1]?.word;
    const startsSentence = !prevWord || /[.!?]["'”’)\]]*$/.test(prevWord);
    let formattedWord = parsed.wordToken;
    if (startsSentence) {
      formattedWord = capitalizeFirstLetter(formattedWord);
    }

    const entry: WordEntry = {
      id: crypto.randomUUID(),
      word: formattedWord,
      playerId: player.id,
      playerName: player.name,
      playerColor: player.color,
      playerAvatar: player.avatar,
      isFreeWord: parsed.continuesTurn,
      attachedPunctuationToPrev,
      createdAt: Date.now(),
    };

    room.words.push(entry);

    if (parsed.continuesTurn) {
      room.freeWordsUsedThisTurn += 1;
      // Keep the turn with the same player until they enter a main word (or reach 2 free words)
    } else {
      room.freeWordsUsedThisTurn = 0;
      room.currentTurnPlayerId = this.getNextConnectedPlayerId(room, player.id);
    }

    room.updatedAt = Date.now();
    return { ok: true, room, entry };
  }

  skipTurn(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can skip a turn.' };
    if (ctx.room.phase !== 'writing') return { ok: false, error: 'Not in writing phase.' };

    ctx.room.currentTurnPlayerId = this.getNextConnectedPlayerId(
      ctx.room,
      ctx.room.currentTurnPlayerId,
    );
    ctx.room.freeWordsUsedThisTurn = 0;
    ctx.room.updatedAt = Date.now();
    return { ok: true, room: ctx.room };
  }

  undoLastWord(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can undo a word.' };
    if (ctx.room.phase !== 'writing') return { ok: false, error: 'Not in writing phase.' };
    if (ctx.room.words.length === 0) return { ok: false, error: 'No words to undo yet.' };

    const removed = ctx.room.words.pop()!;

    // Restore previous word if this word had attached closing punctuation to it
    if (removed.attachedPunctuationToPrev && ctx.room.words.length > 0) {
      const prev = ctx.room.words[ctx.room.words.length - 1];
      if (prev.word.endsWith(removed.attachedPunctuationToPrev)) {
        prev.word = prev.word.slice(0, -removed.attachedPunctuationToPrev.length);
      }
    }

    const stillConnected = ctx.room.players.some(
      (p) => p.id === removed.playerId && p.connected,
    );
    if (stillConnected) {
      ctx.room.currentTurnPlayerId = removed.playerId;
      // Recount consecutive trailing continuing free words by this player for the current turn
      let trailingFree = 0;
      for (let i = ctx.room.words.length - 1; i >= 0 && trailingFree < MAX_FREE_WORDS_PER_TURN; i--) {
        const w = ctx.room.words[i];
        if (w.playerId === removed.playerId && w.isFreeWord) {
          trailingFree += 1;
        } else {
          break;
        }
      }
      ctx.room.freeWordsUsedThisTurn = trailingFree;
    } else {
      ctx.room.freeWordsUsedThisTurn = 0;
    }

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

  startNewRound(socketId: string): { ok: true; room: InternalRoom } | { ok: false; error: string } {
    const ctx = this.getSocketContext(socketId);
    if (!ctx) return { ok: false, error: 'Not in a room.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Only the host can start a new round.' };

    const { room } = ctx;
    const connected = room.players.filter((p) => p.connected);
    if (connected.length === 0) return { ok: false, error: 'No active players.' };

    this.cancelPendingSpinOrStream(room);
    room.roundNumber += 1;
    room.phase = 'writing';
    room.words = [];
    room.remixVotePlayerIds.clear();
    room.spin = null;
    room.currentRemix = null;
    room.currentTurnPlayerId = connected[(room.roundNumber - 1) % connected.length].id;
    room.freeWordsUsedThisTurn = 0;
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
      room.freeWordsUsedThisTurn = 0;
    }
  }

  private cleanupRoom(room: InternalRoom): void {
    this.cancelPendingSpinOrStream(room);
    for (const p of room.players) {
      if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
    }
    this.rooms.delete(room.code);
  }
}
