import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import { GENRES, REACTION_EMOJIS, type Genre } from '../../shared/genres.js';
import type {
  ChooseGenrePayload,
  CreateRoomPayload,
  JoinRoomPayload,
  ReactionEvent,
  RemixStory,
  RoomActionResponse,
  UpdateSettingsPayload,
} from '../../shared/types.js';
import {
  generateLuckyTurn,
  generateMoviePoster,
  isGeminiConfigured,
  streamRemixStory,
} from './gemini.js';
import {
  createCustomGenre,
  formatPopcornStory,
  RoomManager,
  type InternalRoom,
} from './rooms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../../../.env'),
];
for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

const PORT = Number(process.env.PORT) || (process.env.K_SERVICE ? 8080 : 3001);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: isGeminiConfigured(),
    model: process.env.GEMINI_MODEL || 'models/gemini-3.5-flash-lite',
  });
});

const clientDistCandidates = [
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(__dirname, '../../client/dist'),
  path.resolve(__dirname, '../../../client/dist'),
  path.resolve(__dirname, '../../../../client/dist'),
];
const clientDistPath = clientDistCandidates.find((p) => fs.existsSync(p));
if (clientDistPath) {
  app.use(express.static(clientDistPath));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const rooms = new RoomManager();

function broadcastRoom(room: InternalRoom): void {
  io.to(room.code).emit('room:state', rooms.toPublicState(room));
}

function resetRoomTurnTimer(room: InternalRoom): void {
  rooms.resetTurnTimer(room, (timedOutRoom) => {
    broadcastRoom(timedOutRoom);
  });
}

async function runRemixStream(room: InternalRoom, genre: Genre, jobId: number): Promise<void> {
  if (room.remixJobId !== jobId) return;

  const promptText = formatPopcornStory(room.words);
  const gradeLevel = room.gradeLevel;
  const authorNames = Array.from(new Set(room.words.map((w) => w.playerName)));

  const story: RemixStory = {
    id: crypto.randomUUID(),
    roundNumber: room.roundNumber,
    genre,
    gradeLevel,
    promptText,
    words: [...room.words],
    title: '',
    body: '',
    isStreaming: true,
    isDemoMode: !isGeminiConfigured(),
    posterStatus: 'generating',
    createdAt: Date.now(),
  };

  room.phase = 'remixing';
  room.currentRemix = story;
  broadcastRoom(room);

  const result = await streamRemixStory(
    promptText,
    genre,
    gradeLevel,
    {
      onReset: () => {
        if (room.remixJobId !== jobId || !room.currentRemix) return;
        room.currentRemix.title = '';
        room.currentRemix.body = '';
        io.to(room.code).emit('remix:reset', { remixId: story.id });
      },
      onTitle: (title) => {
        if (room.remixJobId !== jobId || !room.currentRemix) return;
        room.currentRemix.title = title;
        io.to(room.code).emit('remix:title', { remixId: story.id, title });
      },
      onChunk: (chunk) => {
        if (room.remixJobId !== jobId || !room.currentRemix) return;
        room.currentRemix.body += chunk;
        io.to(room.code).emit('remix:chunk', { remixId: story.id, chunk });
      },
    },
    () => room.remixJobId !== jobId,
  );

  if (room.remixJobId !== jobId || !room.currentRemix) return;

  room.currentRemix.title = result.title || room.currentRemix.title || `A ${genre.name} Remix`;
  room.currentRemix.body = result.body || room.currentRemix.body;
  room.currentRemix.isStreaming = false;
  room.currentRemix.isDemoMode = result.isDemoMode;
  room.currentRemix.error = result.error;
  room.phase = 'reveal';

  const savedEntry: RemixStory = { ...room.currentRemix };
  room.history = [savedEntry, ...room.history].slice(0, 30);
  broadcastRoom(room);

  // Generate the Movie Poster right away in the background and push it live when ready
  const finalTitle = room.currentRemix.title;
  const finalBody = room.currentRemix.body;
  const storyId = story.id;

  void generateMoviePoster({
    title: finalTitle,
    body: finalBody,
    promptText,
    genre,
    gradeLevel,
    authorNames,
  })
    .then((poster) => {
      const targetHistory = room.history.find((h) => h.id === storyId);
      if (targetHistory) {
        targetHistory.posterUrl = poster.posterUrl;
        targetHistory.posterKind = poster.posterKind;
        targetHistory.posterNote = poster.posterNote;
        targetHistory.posterStatus = 'ready';
      }
      if (room.currentRemix && room.currentRemix.id === storyId) {
        room.currentRemix.posterUrl = poster.posterUrl;
        room.currentRemix.posterKind = poster.posterKind;
        room.currentRemix.posterNote = poster.posterNote;
        room.currentRemix.posterStatus = 'ready';
      }
      io.to(room.code).emit('remix:poster', {
        remixId: storyId,
        posterStatus: 'ready',
        posterUrl: poster.posterUrl,
        posterKind: poster.posterKind,
        posterNote: poster.posterNote,
      });
    })
    .catch((err) => {
      console.error('[poster] Failed to generate movie poster:', err);
      const targetHistory = room.history.find((h) => h.id === storyId);
      if (targetHistory) targetHistory.posterStatus = 'error';
      if (room.currentRemix && room.currentRemix.id === storyId) {
        room.currentRemix.posterStatus = 'error';
      }
      io.to(room.code).emit('remix:poster', {
        remixId: storyId,
        posterStatus: 'error',
      });
    });
}

function runSpinAndRemix(room: InternalRoom, isReRemix: boolean): { ok: true } | { ok: false; error: string } {
  const spinResult = rooms.beginSpinForRemix(room, isReRemix);
  if (!spinResult.ok) return spinResult;

  const { genre, jobId, spinDurationMs } = spinResult;
  broadcastRoom(room);

  const revealBeatMs = 900;
  room.spinTimer = setTimeout(() => {
    void runRemixStream(room, genre, jobId);
  }, spinDurationMs + revealBeatMs);

  return { ok: true };
}

io.on('connection', (socket) => {
  socket.on(
    'room:create',
    (payload: CreateRoomPayload, cb?: (res: RoomActionResponse) => void) => {
      const { room, playerId } = rooms.createRoom(socket.id, payload);
      socket.join(room.code);
      const state = rooms.toPublicState(room);
      cb?.({ ok: true, code: room.code, playerId, room: state });
      broadcastRoom(room);
    },
  );

  socket.on(
    'room:join',
    (payload: JoinRoomPayload, cb?: (res: RoomActionResponse) => void) => {
      const result = rooms.joinRoom(socket.id, payload);
      if (!result.ok) {
        cb?.({ ok: false, error: result.error });
        return;
      }
      socket.join(result.room.code);
      const state = rooms.toPublicState(result.room);
      cb?.({ ok: true, code: result.room.code, playerId: result.playerId, room: state });
      broadcastRoom(result.room);
    },
  );

  socket.on(
    'room:updateProfile',
    (
      updates: { name?: string; avatar?: string; color?: string },
      cb?: (res: RoomActionResponse) => void,
    ) => {
      const result = rooms.updateProfile(socket.id, updates);
      if (!result.ok) {
        cb?.({ ok: false, error: result.error });
        return;
      }
      broadcastRoom(result.room);
      cb?.({ ok: true });
    },
  );

  socket.on(
    'room:updateSettings',
    (updates: UpdateSettingsPayload, cb?: (res: RoomActionResponse) => void) => {
      const result = rooms.updateSettings(socket.id, updates);
      if (!result.ok) {
        cb?.({ ok: false, error: result.error });
        return;
      }
      if (result.timerChanged && result.room.phase === 'writing') {
        resetRoomTurnTimer(result.room);
      }
      broadcastRoom(result.room);
      cb?.({ ok: true });
    },
  );

  socket.on('room:leave', () => {
    const ctx = rooms.getSocketContext(socket.id);
    const oldCode = ctx?.room.code;
    const prevTurn = ctx?.room.currentTurnPlayerId;
    const updatedRoom = rooms.leaveRoom(socket.id);
    if (oldCode) socket.leave(oldCode);
    if (updatedRoom) {
      if (updatedRoom.phase === 'writing' && updatedRoom.currentTurnPlayerId !== prevTurn) {
        resetRoomTurnTimer(updatedRoom);
      }
      broadcastRoom(updatedRoom);
    }
  });

  socket.on('game:start', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.startGame(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    resetRoomTurnTimer(res.room);
    broadcastRoom(res.room);
    cb?.({ ok: true });
  });

  socket.on(
    'game:submitWord',
    (payload: { word: string }, cb?: (res: RoomActionResponse) => void) => {
      const res = rooms.submitWord(socket.id, payload?.word ?? '');
      if (!res.ok) {
        cb?.({ ok: false, error: res.error });
        return;
      }
      // Per rules: 20s timer resets on every word entered and on advancing turn
      resetRoomTurnTimer(res.room);
      broadcastRoom(res.room);
      cb?.({ ok: true });
    },
  );

  socket.on('game:passTurn', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.passTurn(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    resetRoomTurnTimer(res.room);
    broadcastRoom(res.room);
    cb?.({ ok: true });
  });

  socket.on('game:feelingLucky', async (cb?: (res: RoomActionResponse) => void) => {
    const ctx = rooms.getSocketContext(socket.id);
    if (!ctx) {
      cb?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    const { room, player } = ctx;
    if (room.phase !== 'writing') {
      cb?.({ ok: false, error: 'Not currently writing a story.' });
      return;
    }
    if (room.currentTurnPlayerId !== player.id) {
      cb?.({ ok: false, error: 'Wait for your turn to use I’m Feeling Lucky!' });
      return;
    }
    if (room.isLuckyGenerating) {
      cb?.({ ok: false, error: 'Already generating your lucky turn...' });
      return;
    }

    const turnBatchAtStart = room.currentTurnBatchId;

    // Pause the 30s timer while Gemini generates the lucky turn
    room.isLuckyGenerating = true;
    rooms.clearTurnTimer(room);
    broadcastRoom(room);
    cb?.({ ok: true });

    try {
      const storySoFar = formatPopcornStory(room.words);
      const tokens = await generateLuckyTurn(storySoFar, room.maxTokensPerTurn);

      if (
        room.phase !== 'writing' ||
        room.currentTurnPlayerId !== player.id ||
        room.currentTurnBatchId !== turnBatchAtStart
      ) {
        room.isLuckyGenerating = false;
        return;
      }

      room.isLuckyGenerating = false;
      rooms.applyLuckyTokens(room, player, tokens);
      resetRoomTurnTimer(room);
      broadcastRoom(room);
    } catch (err) {
      console.error('[lucky] Failed to apply lucky turn:', err);
      room.isLuckyGenerating = false;
      if (room.phase === 'writing') {
        resetRoomTurnTimer(room);
        broadcastRoom(room);
      }
    }
  });

  socket.on('game:skipTurn', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.skipTurn(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    resetRoomTurnTimer(res.room);
    broadcastRoom(res.room);
    cb?.({ ok: true });
  });

  socket.on('game:undoWord', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.undoLastWord(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    resetRoomTurnTimer(res.room);
    broadcastRoom(res.room);
    cb?.({ ok: true });
  });

  socket.on('game:toggleRemixVote', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.toggleRemixVote(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    if (res.majorityReached) {
      // Hand genre choice (Spin vs Pick vs Custom) to the room leader
      const openRes = rooms.openGenreChoice(res.room);
      if (openRes.ok) {
        broadcastRoom(res.room);
      }
    } else {
      broadcastRoom(res.room);
    }
    cb?.({ ok: true });
  });

  socket.on('game:triggerRemix', (cb?: (res: RoomActionResponse) => void) => {
    const ctx = rooms.getSocketContext(socket.id);
    if (!ctx) {
      cb?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    if (!ctx.player.isHost) {
      cb?.({ ok: false, error: 'Only the host can trigger the remix directly.' });
      return;
    }
    if (ctx.room.phase !== 'writing') {
      cb?.({ ok: false, error: 'Already remixing!' });
      return;
    }
    const openRes = rooms.openGenreChoice(ctx.room);
    if (!openRes.ok) {
      cb?.(openRes);
      return;
    }
    broadcastRoom(ctx.room);
    cb?.({ ok: true });
  });

  socket.on('game:reRemix', (cb?: (res: RoomActionResponse) => void) => {
    const ctx = rooms.getSocketContext(socket.id);
    if (!ctx) {
      cb?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    if (!ctx.player.isHost) {
      cb?.({ ok: false, error: 'Only the host can start a new remix.' });
      return;
    }
    if (ctx.room.phase !== 'reveal') {
      cb?.({ ok: false, error: 'Wait for the current remix to finish first!' });
      return;
    }
    const openRes = rooms.openGenreChoice(ctx.room);
    if (!openRes.ok) {
      cb?.(openRes);
      return;
    }
    broadcastRoom(ctx.room);
    cb?.({ ok: true });
  });

  socket.on(
    'game:chooseGenre',
    (payload: ChooseGenrePayload, cb?: (res: RoomActionResponse) => void) => {
      const ctx = rooms.getSocketContext(socket.id);
      if (!ctx) {
        cb?.({ ok: false, error: 'Not in a room.' });
        return;
      }
      if (!ctx.player.isHost) {
        cb?.({ ok: false, error: 'Only the room leader can choose the genre or spin!' });
        return;
      }
      if (ctx.room.phase !== 'choose-genre') {
        cb?.({ ok: false, error: 'Genre selection is not currently open.' });
        return;
      }

      if (payload?.gradeLevel) {
        rooms.updateSettings(socket.id, { gradeLevel: payload.gradeLevel });
      }

      if (payload?.mode === 'spin') {
        const res = runSpinAndRemix(ctx.room, Boolean(ctx.room.lastGenreId));
        cb?.(res);
        return;
      }

      let chosenGenre: Genre | undefined;
      if (payload?.mode === 'preset') {
        chosenGenre = GENRES.find((g) => g.id === payload.genreId);
        if (!chosenGenre) {
          cb?.({ ok: false, error: 'Pick a valid genre from the list.' });
          return;
        }
      } else if (payload?.mode === 'custom') {
        const customName = payload.customGenre?.trim() ?? '';
        if (customName.length < 2) {
          cb?.({ ok: false, error: 'Enter a custom genre (at least 2 characters).' });
          return;
        }
        chosenGenre = createCustomGenre(customName);
      } else {
        cb?.({ ok: false, error: 'Invalid genre selection mode.' });
        return;
      }

      const direct = rooms.beginDirectRemix(ctx.room, chosenGenre);
      if (!direct.ok) {
        cb?.(direct);
        return;
      }
      cb?.({ ok: true });
      void runRemixStream(ctx.room, direct.genre, direct.jobId);
    },
  );

  socket.on('game:newRound', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.startNewRound(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    resetRoomTurnTimer(res.room);
    broadcastRoom(res.room);
    cb?.({ ok: true });
  });

  socket.on('reaction:send', (payload: { emoji: string }) => {
    const ctx = rooms.getSocketContext(socket.id);
    if (!ctx) return;
    const emoji = (REACTION_EMOJIS as readonly string[]).includes(payload?.emoji)
      ? payload.emoji
      : '🍿';
    const event: ReactionEvent = {
      id: crypto.randomUUID(),
      emoji,
      playerName: ctx.player.name,
      playerColor: ctx.player.color,
      xPercent: 12 + Math.random() * 76,
    };
    io.to(ctx.room.code).emit('reaction:burst', event);
  });

  socket.on('disconnect', () => {
    const ctx = rooms.getSocketContext(socket.id);
    const prevTurn = ctx?.room.currentTurnPlayerId;
    const updatedRoom = rooms.handleDisconnect(socket.id, (roomAfterGrace) => {
      broadcastRoom(roomAfterGrace);
    });
    if (updatedRoom) {
      if (updatedRoom.phase === 'writing' && updatedRoom.currentTurnPlayerId !== prevTurn) {
        resetRoomTurnTimer(updatedRoom);
      }
      broadcastRoom(updatedRoom);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(
    `🍿 Popcorn Remix server running on http://localhost:${PORT} (Gemini: ${
      isGeminiConfigured() ? 'LIVE' : 'DEMO MODE — set GEMINI_API_KEY'
    })`,
  );
});
