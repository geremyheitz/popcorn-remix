import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Check, Copy, LogOut, Volume2, VolumeX } from 'lucide-react';
import { PLAYER_AVATARS, PLAYER_COLORS } from '../../shared/genres.js';
import type {
  ChooseGenrePayload,
  GradeLevel,
  ReactionEvent,
  RoomActionResponse,
  RoomState,
  TurnTimerSeconds,
  UpdateSettingsPayload,
} from '../../shared/types.js';
import { ChooseGenreScreen } from './components/ChooseGenreScreen.js';
import { GenreWheel } from './components/GenreWheel.js';
import { HistoryDrawer } from './components/HistoryDrawer.js';
import { HomeScreen } from './components/HomeScreen.js';
import { LobbyScreen } from './components/LobbyScreen.js';
import { RemixScreen } from './components/RemixScreen.js';
import { WritingScreen } from './components/WritingScreen.js';
import { socket } from './socket.js';

interface SavedSession {
  playerId: string;
  name: string;
  avatar: string;
  color: string;
  roomCode?: string;
}

const SESSION_KEY = 'popcorn_remix_session_v1';

function loadSession(): SavedSession {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedSession>;
      if (parsed.playerId) {
        return {
          playerId: parsed.playerId,
          name: parsed.name ?? '',
          avatar: parsed.avatar ?? PLAYER_AVATARS[0],
          color: parsed.color ?? PLAYER_COLORS[0],
          roomCode: parsed.roomCode,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    playerId:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: '',
    avatar: PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)],
    color: PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)],
  };
}

function saveSession(session: SavedSession) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage write errors
  }
}

function getInitialUrlRoomCode(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') ?? '').trim().toUpperCase().slice(0, 6);
}

export default function App() {
  const [session, setSession] = useState<SavedSession>(loadSession);
  const [urlRoomCode] = useState<string>(getInitialUrlRoomCode);
  const [isConnected, setIsConnected] = useState<boolean>(socket.connected);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);

  const updateUrlRoom = useCallback((code: string | null) => {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  useEffect(() => {
    const syncAssignedProfile = (nextState: RoomState) => {
      const current = loadSession();
      const mine = nextState.players.find((p) => p.id === current.playerId);
      if (mine && (mine.avatar !== current.avatar || mine.color !== current.color)) {
        const synced: SavedSession = {
          ...current,
          avatar: mine.avatar,
          color: mine.color,
        };
        saveSession(synced);
        setSession(synced);
      }
    };

    const handleConnect = () => {
      setIsConnected(true);
      const current = loadSession();
      if (current.roomCode && current.name) {
        socket.emit(
          'room:join',
          {
            code: current.roomCode,
            name: current.name,
            avatar: current.avatar,
            color: current.color,
            playerId: current.playerId,
          },
          (res: RoomActionResponse) => {
            if (res.ok && res.room) {
              setRoom(res.room);
              syncAssignedProfile(res.room);
            } else {
              const cleared: SavedSession = { ...current, roomCode: undefined };
              saveSession(cleared);
              setSession(cleared);
            }
          },
        );
      }
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleRoomState = (nextState: RoomState) => {
      setRoom(nextState);
      setActionError(null);
      syncAssignedProfile(nextState);
    };

    const handleRemixReset = (payload: { remixId: string }) => {
      setRoom((prev) => {
        if (!prev?.currentRemix || prev.currentRemix.id !== payload.remixId) return prev;
        return {
          ...prev,
          currentRemix: {
            ...prev.currentRemix,
            title: '',
            body: '',
          },
        };
      });
    };

    const handleRemixTitle = (payload: { remixId: string; title: string }) => {
      setRoom((prev) => {
        if (!prev?.currentRemix || prev.currentRemix.id !== payload.remixId) return prev;
        return {
          ...prev,
          currentRemix: {
            ...prev.currentRemix,
            title: payload.title,
          },
        };
      });
    };

    const handleRemixChunk = (payload: { remixId: string; chunk: string }) => {
      setRoom((prev) => {
        if (!prev?.currentRemix || prev.currentRemix.id !== payload.remixId) return prev;
        return {
          ...prev,
          currentRemix: {
            ...prev.currentRemix,
            body: prev.currentRemix.body + payload.chunk,
          },
        };
      });
    };

    const handleRemixPoster = (payload: {
      remixId: string;
      posterStatus: 'generating' | 'ready' | 'error';
      posterUrl?: string;
      posterKind?: 'raster' | 'vector';
      posterNote?: string;
    }) => {
      setRoom((prev) => {
        if (!prev) return prev;
        const updatedCurrent =
          prev.currentRemix && prev.currentRemix.id === payload.remixId
            ? {
                ...prev.currentRemix,
                posterStatus: payload.posterStatus,
                posterUrl: payload.posterUrl ?? prev.currentRemix.posterUrl,
                posterKind: payload.posterKind ?? prev.currentRemix.posterKind,
                posterNote: payload.posterNote ?? prev.currentRemix.posterNote,
              }
            : prev.currentRemix;

        const updatedHistory = prev.history.map((item) =>
          item.id === payload.remixId
            ? {
                ...item,
                posterStatus: payload.posterStatus,
                posterUrl: payload.posterUrl ?? item.posterUrl,
                posterKind: payload.posterKind ?? item.posterKind,
                posterNote: payload.posterNote ?? item.posterNote,
              }
            : item,
        );

        return {
          ...prev,
          currentRemix: updatedCurrent,
          history: updatedHistory,
        };
      });
    };

    const handleReactionBurst = (event: ReactionEvent) => {
      setReactions((prev) => [...prev.slice(-18), event]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== event.id));
      }, 2500);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:state', handleRoomState);
    socket.on('remix:reset', handleRemixReset);
    socket.on('remix:title', handleRemixTitle);
    socket.on('remix:chunk', handleRemixChunk);
    socket.on('remix:poster', handleRemixPoster);
    socket.on('reaction:burst', handleReactionBurst);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:state', handleRoomState);
      socket.off('remix:reset', handleRemixReset);
      socket.off('remix:title', handleRemixTitle);
      socket.off('remix:chunk', handleRemixChunk);
      socket.off('remix:poster', handleRemixPoster);
      socket.off('reaction:burst', handleReactionBurst);
    };
  }, []);

  const handleCreateRoom = (
    name: string,
    avatar: string,
    color: string,
    gradeLevel: GradeLevel,
    turnTimerSeconds: TurnTimerSeconds,
    maxTokensPerTurn: number,
  ) => {
    setHomeError(null);
    setIsSubmitting(true);
    socket.emit(
      'room:create',
      {
        name,
        avatar,
        color,
        playerId: session.playerId,
        gradeLevel,
        turnTimerSeconds,
        maxTokensPerTurn,
      },
      (res: RoomActionResponse) => {
        setIsSubmitting(false);
        if (!res.ok || !res.room || !res.playerId) {
          setHomeError(res.error ?? 'Could not create room.');
          return;
        }
        const mine = res.room.players.find((p) => p.id === res.playerId);
        const nextSession: SavedSession = {
          playerId: res.playerId,
          name,
          avatar: mine?.avatar ?? avatar,
          color: mine?.color ?? color,
          roomCode: res.room.code,
        };
        saveSession(nextSession);
        setSession(nextSession);
        setRoom(res.room);
        updateUrlRoom(res.room.code);
      },
    );
  };

  const handleJoinRoom = (code: string, name: string, avatar: string, color: string) => {
    setHomeError(null);
    setIsSubmitting(true);
    socket.emit(
      'room:join',
      { code, name, avatar, color, playerId: session.playerId },
      (res: RoomActionResponse) => {
        setIsSubmitting(false);
        if (!res.ok || !res.room || !res.playerId) {
          setHomeError(res.error ?? 'Could not join room.');
          return;
        }
        const mine = res.room.players.find((p) => p.id === res.playerId);
        const nextSession: SavedSession = {
          playerId: res.playerId,
          name,
          avatar: mine?.avatar ?? avatar,
          color: mine?.color ?? color,
          roomCode: res.room.code,
        };
        saveSession(nextSession);
        setSession(nextSession);
        setRoom(res.room);
        updateUrlRoom(res.room.code);
      },
    );
  };

  const handleLeaveRoom = () => {
    socket.emit('room:leave');
    setRoom(null);
    setHistoryOpen(false);
    const cleared: SavedSession = { ...session, roomCode: undefined };
    saveSession(cleared);
    setSession(cleared);
    updateUrlRoom(null);
  };

  const emitGameAction = (event: string, payload?: unknown) => {
    setActionError(null);
    const cb = (res: RoomActionResponse) => {
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    };
    if (payload !== undefined) {
      socket.emit(event, payload, cb);
    } else {
      socket.emit(event, cb);
    }
  };

  const copyInviteLink = async () => {
    if (!room) return;
    const url = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="app-shell">
      {room && (
        <header className="room-header">
          <div className="room-header-left">
            <div className="brand-mini">
              <span className="brand-mini-icon" aria-hidden="true">
                🍿
              </span>
              <span className="brand-mini-title">Popcorn Remix</span>
            </div>

            <button
              id="btn-header-copy-link"
              type="button"
              className="code-chip"
              onClick={copyInviteLink}
              title="Click to copy invite link"
            >
              <span>ROOM {room.code}</span>
              {copiedCode ? <Check size={15} /> : <Copy size={14} />}
            </button>

            <span className="round-chip">R{room.roundNumber}</span>
          </div>

          <div className="room-header-right">
            <button
              id="btn-toggle-sound"
              type="button"
              className="btn btn-sm"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Mute turn alert chime' : 'Enable turn alert chime'}
              aria-label={soundEnabled ? 'Mute turn chime' : 'Enable turn chime'}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <button
              id="btn-open-history"
              type="button"
              className="btn btn-sm"
              onClick={() => setHistoryOpen(true)}
            >
              <BookOpen size={15} />
              <span className="hide-on-xs">Stories</span> ({room.history.length})
            </button>
            <button
              id="btn-leave-room"
              type="button"
              className="btn btn-sm"
              onClick={handleLeaveRoom}
            >
              <LogOut size={15} />
              <span className="hide-on-xs">Leave</span>
            </button>
          </div>
        </header>
      )}

      {!room ? (
        <HomeScreen
          initialRoomCode={urlRoomCode}
          initialName={session.name}
          initialAvatar={session.avatar}
          initialColor={session.color}
          isConnected={isConnected}
          error={homeError}
          isSubmitting={isSubmitting}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
        />
      ) : room.phase === 'lobby' ? (
        <LobbyScreen
          room={room}
          playerId={session.playerId}
          actionError={actionError}
          onStartGame={() => emitGameAction('game:start')}
          onUpdateProfile={(updates) => emitGameAction('room:updateProfile', updates)}
          onUpdateSettings={(updates: UpdateSettingsPayload) =>
            emitGameAction('room:updateSettings', updates)
          }
        />
      ) : room.phase === 'writing' ? (
        <WritingScreen
          room={room}
          playerId={session.playerId}
          soundEnabled={soundEnabled}
          actionError={actionError}
          onSubmitWord={(word) => emitGameAction('game:submitWord', { word })}
          onPassTurn={() => emitGameAction('game:passTurn')}
          onFeelingLucky={() => emitGameAction('game:feelingLucky')}
          onToggleRemixVote={() => emitGameAction('game:toggleRemixVote')}
          onTriggerRemix={() => emitGameAction('game:triggerRemix')}
          onSkipTurn={() => emitGameAction('game:skipTurn')}
          onUndoWord={() => emitGameAction('game:undoWord')}
        />
      ) : room.phase === 'choose-genre' ? (
        <ChooseGenreScreen
          room={room}
          playerId={session.playerId}
          actionError={actionError}
          onChooseGenre={(payload: ChooseGenrePayload) => emitGameAction('game:chooseGenre', payload)}
          onUpdateGradeLevel={(gradeLevel) =>
            emitGameAction('room:updateSettings', { gradeLevel })
          }
        />
      ) : room.phase === 'spinning' && room.spin ? (
        <GenreWheel key={room.spin.spinNonce} spin={room.spin} words={room.words} />
      ) : room.currentRemix ? (
        <RemixScreen
          room={room}
          playerId={session.playerId}
          remix={room.currentRemix}
          onReRemix={() => emitGameAction('game:reRemix')}
          onNewRound={() => emitGameAction('game:newRound')}
          onSendReaction={(emoji) => socket.emit('reaction:send', { emoji })}
        />
      ) : null}

      {historyOpen && room && (
        <HistoryDrawer stories={room.history} onClose={() => setHistoryOpen(false)} />
      )}

      {/* Floating Live Emoji Reactions */}
      <div className="reaction-layer" aria-hidden="true">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="floating-reaction"
            style={{ left: `${r.xPercent}%` }}
          >
            <span className="floating-reaction-emoji">{r.emoji}</span>
            <span
              className="floating-reaction-name"
              style={{ backgroundColor: r.playerColor }}
            >
              {r.playerName}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
