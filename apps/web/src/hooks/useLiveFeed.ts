'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { WS_BASE_URL } from '@/lib/config';
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  ScoreSummary
} from '@/lib/types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface LiveFeedState {
  balls: BallEvent[];
  score: ScoreSummary | null;
  chat: ChatMessage[];
  leaderboard: LeaderboardEntry[];
  summaries: InningsSummary[];
  lastSeq: number;
  matchState: { innings: number; currentOver: number; overStarted: boolean };
  connectionState: ConnectionState;
  loading: boolean;
  error: string | null;
  announcement: string;
  reload: () => void;
}

const FEED_WINDOW_LIMIT = 120;

/**
 * useLiveFeed(matchId):
 * - Bootstraps with the LATEST 120 balls (`?tail=1&limit=120`) so long-running matches stay fresh
 * - Connects to WS /ws?matchId=<id>&since=<lastSeq>
 * - Deduplicates by seq, fills any sequence gaps via HTTP, handles resync, and reconnects with backoff
 * - Merges async AI commentary updates directly into matching ball rows
 */
export function useLiveFeed(matchId: string): LiveFeedState {
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [score, setScore] = useState<ScoreSummary | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [matchState, setMatchState] = useState({ innings: 1, currentOver: 1, overStarted: false });
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const lastSeqRef = useRef(0);
  const seenSeqRef = useRef<Set<number>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const retryCountRef = useRef(0);
  const fillingGapRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    seenSeqRef.current = new Set();
    lastSeqRef.current = 0;

    function mergeBallList(incomingBalls: BallEvent[]) {
      const fresh: BallEvent[] = [];
      for (const b of incomingBalls) {
        if (!seenSeqRef.current.has(b.seq)) {
          seenSeqRef.current.add(b.seq);
          fresh.push(b);
        }
        if (b.seq > lastSeqRef.current) {
          lastSeqRef.current = b.seq;
        }
      }
      if (fresh.length === 0) return;

      setBalls((prev) =>
        [...fresh, ...prev]
          .sort((a, b) => b.seq - a.seq)
          .slice(0, FEED_WINDOW_LIMIT)
      );
    }

    async function fillGap(fromSeq: number) {
      if (fillingGapRef.current || cancelled) return;
      fillingGapRef.current = true;
      try {
        const res = await apiRequest<{ balls: BallEvent[]; lastSeq: number }>(
          `/api/matches/${encodeURIComponent(matchId)}/balls?since=${fromSeq}&limit=500`
        );
        if (!cancelled && res.balls?.length) {
          mergeBallList(res.balls);
        }
      } catch {
        // Next reconnect replay will reconcile any remaining gap
      } finally {
        fillingGapRef.current = false;
      }
    }

    async function bootstrapAndConnect() {
      setLoading(true);
      setError(null);
      setConnectionState('connecting');

      try {
        const [snapshot, ballsRes, chatRes, lbRes] = await Promise.all([
          apiRequest<{
            match: { last_seq: number; innings: number; current_over: number; over_started: boolean };
            score: ScoreSummary;
            summaries: InningsSummary[];
          }>(`/api/matches/${encodeURIComponent(matchId)}`),
          apiRequest<{ balls: BallEvent[]; lastSeq: number }>(
            `/api/matches/${encodeURIComponent(matchId)}/balls?tail=1&limit=${FEED_WINDOW_LIMIT}`
          ),
          apiRequest<{ messages: ChatMessage[] }>(
            `/api/matches/${encodeURIComponent(matchId)}/chat`
          ),
          apiRequest<{ leaderboard: LeaderboardEntry[] }>(
            `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
          )
        ]);

        if (cancelled) return;

        const initialBalls = ballsRes.balls || [];
        for (const b of initialBalls) {
          seenSeqRef.current.add(b.seq);
          if (b.seq > lastSeqRef.current) lastSeqRef.current = b.seq;
        }
        // Keep lastSeq synced with server even if a match had balls pruned/archived
        if ((ballsRes.lastSeq || 0) > lastSeqRef.current) {
          lastSeqRef.current = ballsRes.lastSeq;
        }
        // Keep newest first for crisp live feed UX
        setBalls([...initialBalls].sort((a, b) => b.seq - a.seq));
        setScore(snapshot.score);
        setSummaries(snapshot.summaries || []);
        setChat(chatRes.messages || []);
        setLeaderboard(lbRes.leaderboard || []);
        setMatchState({
          innings: snapshot.match.innings,
          currentOver: snapshot.match.current_over,
          overStarted: snapshot.match.over_started
        });
        setLoading(false);

        connectWs();
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load match data.');
        setLoading(false);
        setConnectionState('offline');
      }
    }

    function connectWs() {
      if (cancelled) return;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const url = `${WS_BASE_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        retryCountRef.current = 0;
        setConnectionState('live');
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'ball' && msg.ball) {
            const incoming: BallEvent = msg.ball;
            const prevSeq = lastSeqRef.current;

            // Detect sequence gap on live frames and backfill missed balls via HTTP
            if (!msg.replayed && prevSeq > 0 && incoming.seq > prevSeq + 1) {
              fillGap(prevSeq);
            }

            if (!seenSeqRef.current.has(incoming.seq)) {
              mergeBallList([incoming]);

              if (incoming.wicket) {
                setAnnouncement(
                  `Wicket! ${incoming.batter} out off ${incoming.bowler}.`
                );
                // Show instant browser notification when user enabled Wicket Alerts
                if (
                  typeof window !== 'undefined' &&
                  'Notification' in window &&
                  Notification.permission === 'granted' &&
                  window.localStorage.getItem('krikbuzz-wicket-alerts') === '1'
                ) {
                  try {
                    new Notification(`WICKET! ${incoming.batting_team}`, {
                      body: `${incoming.batter} is ${incoming.wicket_type || 'out'} b ${incoming.bowler} (${incoming.over}.${incoming.ball})`,
                      icon: '/icon.svg',
                      tag: `wicket-${matchId}-${incoming.seq}`
                    });
                  } catch {
                    // Service worker push covers locked/background tabs
                  }
                }
              } else if (incoming.event_label === '6' || incoming.event_label === '4') {
                setAnnouncement(
                  `${incoming.event_label === '6' ? 'Six' : 'Four'} by ${incoming.batter}!`
                );
              }
            }
            if (msg.score) setScore(msg.score);
            if (msg.nextState) setMatchState(msg.nextState);
          } else if (msg.type === 'resync') {
            // Too far behind for incremental replay; reload latest snapshot cleanly
            setReloadNonce((n) => n + 1);
          } else if (msg.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) =>
                b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b
              )
            );
          } else if (msg.type === 'chat' && msg.message) {
            setChat((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) return prev;
              return [...prev, msg.message].slice(-80);
            });
          } else if (msg.type === 'leaderboard' && msg.leaderboard) {
            setLeaderboard(msg.leaderboard);
          } else if (msg.type === 'summary' && msg.summary) {
            setSummaries((prev) => {
              if (prev.some((s) => s.innings === msg.summary.innings)) return prev;
              return [msg.summary, ...prev].slice(0, 5);
            });
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnectionState('reconnecting');
        const delay = Math.min(1000 * 2 ** retryCountRef.current, 15000);
        retryCountRef.current += 1;
        reconnectTimerRef.current = setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    bootstrapAndConnect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [matchId, reloadNonce]);

  return {
    balls,
    score,
    chat,
    leaderboard,
    summaries,
    lastSeq: lastSeqRef.current,
    matchState,
    connectionState,
    loading,
    error,
    announcement,
    reload
  };
}
