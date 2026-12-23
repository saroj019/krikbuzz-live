'use client';

import React, { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { Prediction } from '@/lib/types';

const BUCKETS: Array<{ value: '0-5' | '6-10' | '11+'; sub: string }> = [
  { value: '0-5', sub: 'Tight over' },
  { value: '6-10', sub: 'Balanced' },
  { value: '11+', sub: 'Big over!' }
];

export function PredictPanel({
  matchId,
  matchState,
  oversPerInnings = 5,
  onRequireAuth
}: {
  matchId: string;
  matchState: { innings: number; currentOver: number; overStarted: boolean };
  oversPerInnings?: number;
  onRequireAuth: () => void;
}) {
  const { user, token } = useAuth();
  const [selected, setSelected] = useState<'0-5' | '6-10' | '11+'>('6-10');
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Target over: current over if not started yet, otherwise next over (or over 1 of next innings)
  const target = !matchState.overStarted
    ? { innings: matchState.innings, over: matchState.currentOver }
    : matchState.currentOver >= oversPerInnings
      ? { innings: matchState.innings + 1, over: 1 }
      : { innings: matchState.innings, over: matchState.currentOver + 1 };

  const alreadyPredicted = myPredictions.find(
    (p) => p.innings === target.innings && p.over === target.over
  );

  useEffect(() => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    apiRequest<{ predictions: Prediction[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      { token }
    )
      .then((res) => setMyPredictions(res.predictions || []))
      .catch(() => {
        // Ignore transient fetch error
      });
  }, [matchId, token, matchState.innings, matchState.currentOver]);

  const handleSubmit = async () => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ prediction: Prediction }>(
        `/api/matches/${encodeURIComponent(matchId)}/predictions`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            innings: target.innings,
            over: target.over,
            bucket: selected
          })
        }
      );
      setMyPredictions((prev) => [res.prediction, ...prev]);
      setFeedback({
        kind: 'ok',
        text: `Locked in "${selected}" for Innings ${target.innings}, Over ${target.over}!`
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save prediction.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card" aria-label="Over predictions">
      <div className="card-header">
        <h2 className="card-title">Predict Over {target.over}</h2>
        <span className="pill pill-ok">Inn {target.innings}</span>
      </div>
      <div className="card-body">
        <p style={{ margin: '0 0 8px', fontSize: '0.83rem', color: 'var(--text-muted)' }}>
          Pick runs in the upcoming over (includes extras). Exact = <strong>10 pts</strong>, neighbour = <strong>3 pts</strong>. Locks on the first ball.
        </p>

        <div className="bucket-grid" role="radiogroup" aria-label="Run buckets">
          {BUCKETS.map((b) => (
            <button
              key={b.value}
              type="button"
              role="radio"
              aria-checked={selected === b.value}
              className={`bucket-btn ${selected === b.value ? 'selected' : ''}`}
              disabled={Boolean(alreadyPredicted) || submitting}
              onClick={() => setSelected(b.value)}
            >
              <span className="bucket-range tabular">{b.value}</span>
              <span className="bucket-sub">{b.sub}</span>
            </button>
          ))}
        </div>

        {alreadyPredicted ? (
          <div className="alert alert-success" role="status">
            Predicted <strong>{alreadyPredicted.bucket}</strong> for Inn {target.innings}, Over {target.over}. Good luck!
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
            onClick={handleSubmit}
          >
            {!user
              ? 'Sign in to lock prediction'
              : submitting
                ? 'Locking...'
                : `Lock "${selected}" for Over ${target.over}`}
          </button>
        )}

        {feedback && (
          <div
            className={`alert ${feedback.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
            style={{ marginTop: 10 }}
            role={feedback.kind === 'err' ? 'alert' : 'status'}
          >
            {feedback.text}
          </div>
        )}

        {myPredictions.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
              Your recent picks
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {myPredictions.slice(0, 4).map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.82rem',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border)'
                  }}
                >
                  <span>
                    Inn {p.innings} · Ov {p.over} → <strong>{p.bucket}</strong>
                  </span>
                  {p.scored ? (
                    <span className={`pill ${p.points === 10 ? 'pill-ok' : p.points === 3 ? 'pill-warn' : 'pill-muted'}`}>
                      +{p.points} pts ({p.actual_runs}r)
                    </span>
                  ) : (
                    <span className="pill pill-muted">Pending</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
