import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import { REACTION_EMOJIS } from '../../shared/genres.js';
import type {
  CreateRoomPayload,
  JoinRoomPayload,
  ReactionEvent,
  RemixStory,
  RoomActionResponse,
} from '../../shared/types.js';
import { isGeminiConfigured, streamRemixStory } from './gemini.js';
import { formatPopcornStory, RoomManager, type InternalRoom } from './rooms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from project root whether started via workspace dev or built dist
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

// Serve built Vite client in production if present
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

function runSpinAndRemix(room: InternalRoom, isReRemix: boolean): { ok: true } | { ok: false; error: string } {
  const spinResult = rooms.beginSpinForRemix(room, isReRemix);
  if (!spinResult.ok) return spinResult;

  const { genre, jobId, spinDurationMs } = spinResult;
  broadcastRoom(room);

  // Let the wheel complete its dramatic spin + a short reveal beat before streaming begins.
  const revealBeatMs = 900;
  room.spinTimer = setTimeout(async () => {
    if (room.remixJobId !== jobId) return;

    const promptText = formatPopcornStory(room.words);
    const story: RemixStory = {
      id: crypto.randomUUID(),
      roundNumber: room.roundNumber,
      genre,
      promptText,
      words: [...room.words],
      title: '',
      body: '',
      isStreaming: true,
      isDemoMode: !isGeminiConfigured(),
      createdAt: Date.now(),
    };

    room.phase = 'remixing';
    room.currentRemix = story;
    broadcastRoom(room);

    const result = await streamRemixStory(
      promptText,
      genre,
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

    room.history = [{ ...room.currentRemix }, ...room.history].slice(0, 30);
    broadcastRoom(room);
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
    (updates: { name?: string; avatar?: string; color?: string }) => {
      const room = rooms.updateProfile(socket.id, updates);
      if (room) broadcastRoom(room);
    },
  );

  socket.on('room:leave', () => {
    const ctx = rooms.getSocketContext(socket.id);
    const oldCode = ctx?.room.code;
    const updatedRoom = rooms.leaveRoom(socket.id);
    if (oldCode) socket.leave(oldCode);
    if (updatedRoom) broadcastRoom(updatedRoom);
  });

  socket.on('game:start', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.startGame(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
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
      broadcastRoom(res.room);
      cb?.({ ok: true });
    },
  );

  socket.on('game:skipTurn', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.skipTurn(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    broadcastRoom(res.room);
    cb?.({ ok: true });
  });

  socket.on('game:undoWord', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.undoLastWord(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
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
      runSpinAndRemix(res.room, false);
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
    const res = runSpinAndRemix(ctx.room, false);
    cb?.(res);
  });

  socket.on('game:reRemix', (cb?: (res: RoomActionResponse) => void) => {
    const ctx = rooms.getSocketContext(socket.id);
    if (!ctx) {
      cb?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    if (!ctx.player.isHost) {
      cb?.({ ok: false, error: 'Only the host can spin for a new genre.' });
      return;
    }
    if (ctx.room.phase !== 'reveal') {
      cb?.({ ok: false, error: 'Wait for the current remix to finish first!' });
      return;
    }
    const res = runSpinAndRemix(ctx.room, true);
    cb?.(res);
  });

  socket.on('game:newRound', (cb?: (res: RoomActionResponse) => void) => {
    const res = rooms.startNewRound(socket.id);
    if (!res.ok) {
      cb?.({ ok: false, error: res.error });
      return;
    }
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
    const updatedRoom = rooms.handleDisconnect(socket.id, (roomAfterGrace) => {
      broadcastRoom(roomAfterGrace);
    });
    if (updatedRoom) {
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
