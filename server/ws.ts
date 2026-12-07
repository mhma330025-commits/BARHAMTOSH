import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.ts';
import { hashSessionToken } from './security.ts';

interface ClientMeta {
  ws: WebSocket;
  userId: number | null;
  role: string;
  channels: Set<string>;
}

const clients = new Set<ClientMeta>();
let wssInstance: WebSocketServer | null = null;

function resolveTokenUser(token: string | null): { id: number; role: string } | null {
  if (!token) return null;
  try {
    const tokenHash = hashSessionToken(token.trim());
    const row = db
      .prepare(
        `SELECT u.id, u.role, s.expires_at, u.is_active
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as { id: number; role: string; expires_at: string; is_active: number } | undefined;
    if (row && row.is_active === 1 && new Date(row.expires_at).getTime() > Date.now()) {
      return { id: row.id, role: row.role };
    }
  } catch {
    // ignore invalid token
  }
  return null;
}

export function attachWebSocketServer(server: http.Server): WebSocketServer {
  if (wssInstance) {
    try {
      wssInstance.close();
    } catch {
      // ignore
    }
  }

  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  server.on('upgrade', (req, socket, head) => {
    const urlStr = req.url || '';
    if (!urlStr.startsWith('/ws')) return; // let Vite or other handlers ignore/handle non-/ws

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const token = url.searchParams.get('token');
    const user = resolveTokenUser(token);

    const meta: ClientMeta = {
      ws,
      userId: user?.id ?? null,
      role: user?.role ?? 'guest',
      channels: new Set(['news:feed']),
    };
    clients.add(meta);

    try {
      ws.send(JSON.stringify({ event: 'ws:connected', channels: Array.from(meta.channels), userId: meta.userId }));
    } catch {
      // ignore
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { action?: string; channel?: string; token?: string };
        if (msg.action === 'auth' && msg.token) {
          const authUser = resolveTokenUser(msg.token);
          if (authUser) {
            meta.userId = authUser.id;
            meta.role = authUser.role;
          }
        }
        if (msg.action === 'subscribe' && typeof msg.channel === 'string') {
          const ch = msg.channel.trim();
          if (ch.startsWith('fleet:ops') && meta.role !== 'admin' && meta.role !== 'health_director') {
            // Allow adult couriers or admins on fleet:ops; guests cannot snoop fleet ops
            if (!meta.userId) return;
          }
          meta.channels.add(ch);
        }
        if (msg.action === 'unsubscribe' && typeof msg.channel === 'string') {
          meta.channels.delete(msg.channel.trim());
        }
      } catch {
        // ignore malformed message
      }
    });

    ws.on('close', () => {
      clients.delete(meta);
    });
    ws.on('error', () => {
      clients.delete(meta);
    });
  });

  return wss;
}

export function broadcastEvent(channel: string, event: string, payload: unknown) {
  const serialized = JSON.stringify({
    channel,
    event,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of clients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.channels.has(channel) || client.channels.has('*')) {
      try {
        client.ws.send(serialized);
      } catch {
        // ignore socket write error
      }
    }
  }
}
