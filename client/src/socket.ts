import { io, type Socket } from 'socket.io-client';

const socketUrl = import.meta.env.VITE_SERVER_URL || undefined;

export const socket: Socket = io(socketUrl, {
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: 15,
  reconnectionDelay: 600,
});
