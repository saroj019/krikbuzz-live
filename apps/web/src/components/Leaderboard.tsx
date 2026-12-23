'use client';

import React from 'react';
import { useAuth } from '@/hooks/useAuth';
import type { LeaderboardEntry } from '@/lib/types';
import { EmptyState } from './StateView';

export function Leaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  const { user } = useAuth();

  return (
    <section className="card" aria-label="Prediction leaderboard">
      <div className="card-header">
        <h2 className="card-title">Live Leaderboard</h2>
        <span className="pill pill-muted tabular">{entries.length} fans</span>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          title="No predictions yet"
          description="Make the first over prediction to claim #1!"
          icon="🏆"
        />
      ) : (
        <div className="card-body" style={{ padding: '8px 14px 12px' }}>
          <table className="mini-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Fan</th>
                <th className="num-col">Exact</th>
                <th className="num-col">Pts</th>
              </tr>
            </thead>
            <tbody>
              {entries.slice(0, 10).map((entry) => {
                const isMe = user?.id === entry.user_id;
                return (
                  <tr
                    key={entry.user_id}
                    style={
                      isMe
                        ? {
                            background: 'var(--primary-soft)',
                            fontWeight: 700
                          }
                        : undefined
                    }
                  >
                    <td style={{ width: 32, fontWeight: 700 }}>
                      {entry.rank === 1
                        ? '🥇'
                        : entry.rank === 2
                          ? '🥈'
                          : entry.rank === 3
                            ? '🥉'
                            : entry.rank}
                    </td>
                    <td>
                      {entry.name} {isMe ? '(You)' : ''}
                    </td>
                    <td className="num-col" style={{ color: 'var(--text-muted)' }}>
                      {entry.exact_hits}
                    </td>
                    <td className="num-col" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
