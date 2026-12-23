'use client';

import React from 'react';
import type { BallEvent } from '@/lib/types';
import { ballBadgeClass } from './Scoreboard';
import { EmptyState } from './StateView';

export function BallFeed({ balls }: { balls: BallEvent[] }) {
  return (
    <section className="card" aria-label="Ball-by-ball commentary feed">
      <div className="card-header">
        <h2 className="card-title">
          Ball-by-Ball Feed
        </h2>
        <span className="pill pill-muted tabular">{balls.length} deliveries</span>
      </div>

      {balls.length === 0 ? (
        <EmptyState
          title="First ball incoming"
          description="The live simulator will bowl the next delivery in a couple of seconds."
          icon="⏳"
        />
      ) : (
        <div className="ball-list">
          {balls.map((b) => (
            <article key={b.seq} className="ball-item">
              <span className={ballBadgeClass(b)} aria-label={`Outcome ${b.event_label}`}>
                {b.event_label}
              </span>
              <div className="ball-item-body">
                <div className="ball-item-head">
                  <strong>
                    {b.over}.{b.ball}{' '}
                    <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
                      {b.bowler} to {b.batter}
                    </span>
                  </strong>
                  <span className="ball-seq-tag">#{b.seq}</span>
                </div>
                <p className="ball-item-commentary">
                  {b.commentary || (
                    <span style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>
                      Generating commentary...
                    </span>
                  )}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
