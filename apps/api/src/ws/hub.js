import { WebSocketServer, WebSocket } from 'ws';
import { RULES } from '../config.js';
import { getBallsSince, getMatchById } from '../matches/repo.js';
import { bus } from './bus.js';

/**
 * WebSocket Hub (/ws?matchId=<id>&since=<seq>)
 *
 * Solves the replay race condition:
 * 1. Client joins room in `replaying = true` mode with a per-connection buffer.
 * 2. Live broadcasts arriving during the DB query are queued in `buffer`.
 * 3. Missed balls (seq > since) are streamed from DB in strict ascending seq order.
 * 4. Buffered live messages are flushed with seq deduplication (never misses, never repeats).
 * 5. Client flips to live mode; heartbeat pings drop dead or very slow sockets.
 */
export function attachWsHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map(); // matchId -> Set<ClientState>
  const unsubscribers = new Map(); // matchId -> () => void

  function ensureRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
      const unsub = bus.subscribe(matchId, (message) => {
        broadcast(matchId, message);
      });
      unsubscribers.set(matchId, unsub);
    }
    return rooms.get(matchId);
  }

  function removeClient(client) {
    const room = rooms.get(client.matchId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) {
      rooms.delete(client.matchId);
      const unsub = unsubscribers.get(client.matchId);
      if (unsub) unsub();
      unsubscribers.delete(client.matchId);
    }
  }

  function safeSend(client, payload) {
    const { ws } = client;
    if (ws.readyState !== WebSocket.OPEN) return false;
    if (ws.bufferedAmount > RULES.WS_MAX_BUFFERED_BYTES) {
      ws.close(1008, 'Slow consumer disconnected');
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }

  function broadcast(matchId, message) {
    const room = rooms.get(matchId);
    if (!room) return;
    for (const client of room) {
      if (client.replaying) {
        client.buffer.push(message);
        continue;
      }
      if (message.type === 'ball' && message.seq <= client.lastSentSeq) {
        continue;
      }
      const sent = safeSend(client, message);
      if (sent && message.type === 'ball') {
        client.lastSentSeq = message.seq;
      }
    }
  }

  const MAX_REPLAY_BALLS = 5000;

  async function replayThenGoLive(client, sinceSeq, serverSeq) {
    try {
      // If client is extremely far behind, ask it to reload the latest snapshot cleanly
      if (serverSeq - sinceSeq > MAX_REPLAY_BALLS) {
        safeSend(client, {
          type: 'resync',
          matchId: client.matchId,
          serverSeq,
          message: `Client is ${serverSeq - sinceSeq} balls behind; reload latest snapshot.`
        });
        client.lastSentSeq = serverSeq;
      } else {
        // Replay missed balls in batches so long reconnects stay memory-friendly & ordered
        let cursor = sinceSeq;
        let replayedTotal = 0;
        while (replayedTotal < MAX_REPLAY_BALLS) {
          if (client.ws.readyState !== WebSocket.OPEN) return;
          const batchSize = Math.min(RULES.REPLAY_BATCH_LIMIT, MAX_REPLAY_BALLS - replayedTotal);
          const missed = await getBallsSince(client.matchId, cursor, batchSize);
          if (missed.length === 0) break;

          for (const ball of missed) {
            if (client.ws.readyState !== WebSocket.OPEN) return;
            if (ball.seq <= client.lastSentSeq) continue;
            safeSend(client, {
              type: 'ball',
              seq: ball.seq,
              matchId: client.matchId,
              replayed: true,
              ball
            });
            client.lastSentSeq = ball.seq;
            cursor = ball.seq;
            replayedTotal += 1;
          }

          if (missed.length < batchSize) break;
        }
      }

      // Flush buffered live events that arrived during replay (deduplicated by seq)
      while (client.buffer.length > 0) {
        const msg = client.buffer.shift();
        if (msg.type === 'ball' && msg.seq <= client.lastSentSeq) continue;
        const sent = safeSend(client, msg);
        if (sent && msg.type === 'ball') {
          client.lastSentSeq = msg.seq;
        }
      }

      client.replaying = false;
      safeSend(client, {
        type: 'ready',
        matchId: client.matchId,
        lastSeq: client.lastSentSeq
      });
    } catch (err) {
      console.error('[ws] Replay failed:', err.message);
      if (client.ws.readyState === WebSocket.OPEN) {
        safeSend(client, { type: 'error', message: 'Replay failed; please reconnect.' });
        client.ws.close(1011, 'Replay failed');
      }
    }
  }

  async function handleConnection(ws, req) {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = url.searchParams.get('since');
    const sinceSeq = rawSince !== null ? Math.max(0, parseInt(rawSince, 10) || 0) : 0;

    const match = await getMatchById(matchId);
    if (!match) {
      ws.send(JSON.stringify({ type: 'error', message: `Match "${matchId}" not found` }));
      ws.close(1008, 'Match not found');
      return;
    }

    const client = {
      ws,
      matchId,
      isAlive: true,
      replaying: true,
      buffer: [],
      lastSentSeq: sinceSeq
    };

    ensureRoom(matchId).add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => removeClient(client));
    ws.on('error', () => removeClient(client));

    // Confirm connection & begin replay-then-live flow
    safeSend(client, {
      type: 'connected',
      matchId,
      since: sinceSeq,
      serverSeq: match.last_seq
    });

    await replayThenGoLive(client, sinceSeq, match.last_seq);
  }

  wss.on('connection', (ws, req) => {
    handleConnection(ws, req).catch((err) => {
      console.error('[ws] Connection error:', err.message);
      if (ws.readyState === WebSocket.OPEN) ws.close(1011, 'Internal error');
    });
  });

  // Heartbeat to detect silently dropped mobile connections
  const heartbeatInterval = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          removeClient(client);
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, RULES.WS_HEARTBEAT_MS);

  if (typeof heartbeatInterval.unref === 'function') {
    heartbeatInterval.unref();
  }

  wss.on('close', () => clearInterval(heartbeatInterval));

  return {
    wss,
    getStats() {
      let total = 0;
      const byMatch = {};
      for (const [id, set] of rooms.entries()) {
        byMatch[id] = set.size;
        total += set.size;
      }
      return { totalClients: total, byMatch };
    }
  };
}
