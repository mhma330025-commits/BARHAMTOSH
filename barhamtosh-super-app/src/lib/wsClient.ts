import { getAuthToken } from './api';

export interface WsEventPayload {
  channel?: string;
  event: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}

export function subscribeRealtimeChannels(
  channels: string[],
  onEvent: (msg: WsEventPayload) => void,
  enabled = true
): () => void {
  if (!enabled || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    return () => {};
  }

  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closedByCaller) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getAuthToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    try {
      ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);
      ws.onopen = () => {
        for (const ch of channels) {
          ws?.send(JSON.stringify({ action: 'subscribe', channel: ch }));
        }
      };
      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as WsEventPayload;
          onEvent(parsed);
        } catch {
          // ignore malformed frame
        }
      };
      ws.onclose = () => {
        if (!closedByCaller) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };
      ws.onerror = () => {
        // handled on close
      };
    } catch {
      // fallback silently if WS blocked
    }
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}
