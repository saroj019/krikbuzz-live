'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useLiveFeed } from '@/hooks/useLiveFeed';
import type { MatchInfo } from '@/lib/types';
import { Navbar } from '@/components/Navbar';
import { Scoreboard } from '@/components/Scoreboard';
import { BallFeed } from '@/components/BallFeed';
import { PredictPanel } from '@/components/PredictPanel';
import { Leaderboard } from '@/components/Leaderboard';
import { ChatPanel } from '@/components/ChatPanel';
import { AskBox } from '@/components/AskBox';
import { AdminControls } from '@/components/AdminControls';
import { AuthForm } from '@/components/AuthForm';
import { ErrorState, LoadingCard } from '@/components/StateView';

export default function HomePage() {
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const feed = useLiveFeed(activeMatchId);
  const activeMatch = matches.find((m) => m.id === activeMatchId);

  const refreshMatches = useCallback(() => {
    apiRequest<{ matches: MatchInfo[] }>('/api/matches')
      .then((res) => setMatches(res.matches || []))
      .catch(() => {
        // Non-fatal: active match loads independently via useLiveFeed
      });
  }, []);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('match');
    if (param) setActiveMatchId(param);
    refreshMatches();
  }, [refreshMatches]);

  // Close auth modal with Escape key
  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen]);

  return (
    <div className="app-shell">
      <Navbar
        connectionState={feed.connectionState}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      {/* Screen-reader live announcement for wickets and boundaries */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {feed.announcement}
      </div>

      <main id="main-content" className="container main-content">
        {/* Match Switcher */}
        {matches.length > 1 && (
          <nav aria-label="Matches" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${m.id === activeMatchId ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setActiveMatchId(m.id)}
              >
                {m.status === 'live' && <span className="pulse-dot" aria-hidden="true" />}
                {m.teamAShort} vs {m.teamBShort}
                <span style={{ opacity: 0.78, fontWeight: 500 }}>
                  {m.status === 'live'
                    ? 'Live'
                    : m.status === 'innings_break'
                      ? 'Break'
                      : m.status === 'completed'
                        ? 'Final'
                        : 'Upcoming'}
                </span>
              </button>
            ))}
          </nav>
        )}

        <AdminControls
          matchId={activeMatchId}
          match={activeMatch}
          score={feed.score}
          onMatchUpdated={refreshMatches}
        />

        {feed.loading ? (
          <div className="dashboard-grid">
            <div className="col-stack">
              <LoadingCard lines={5} />
              <LoadingCard lines={6} />
            </div>
            <div className="col-stack">
              <LoadingCard lines={4} />
              <LoadingCard lines={4} />
            </div>
          </div>
        ) : feed.error ? (
          <ErrorState message={feed.error} onRetry={feed.reload} />
        ) : (
          <div className="dashboard-grid">
            {/* Primary Column: Scoreboard + Ball-by-ball */}
            <div className="col-stack">
              <Scoreboard
                match={activeMatch}
                score={feed.score}
                summaries={feed.summaries}
              />
              <BallFeed balls={feed.balls} />
            </div>

            {/* Interactive Fan Column: Predictions, Leaderboard, Chat, Ask AI */}
            <div className="col-stack">
              <PredictPanel
                matchId={activeMatchId}
                matchState={feed.matchState}
                oversPerInnings={activeMatch?.oversPerInnings || 5}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
              <AskBox
                matchId={activeMatchId}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
              <ChatPanel
                matchId={activeMatchId}
                messages={feed.chat}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
              <Leaderboard entries={feed.leaderboard} />
            </div>
          </div>
        )}
      </main>

      <footer className="footer">
        <div className="container">
          Krikbuzz Live · Real-time WebSocket Match Centre · Theme tokens customizable in{' '}
          <code>apps/web/src/styles/theme.css</code>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Sign in or create account"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false);
          }}
        >
          <div className="auth-card" style={{ position: 'relative' }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close sign in dialog"
              style={{ position: 'absolute', top: 14, right: 14 }}
            >
              ✕
            </button>
            <AuthForm onSuccess={() => setAuthModalOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
