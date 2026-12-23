'use client';

import React from 'react';
import type { BallEvent, InningsSummary, MatchInfo, ScoreSummary } from '@/lib/types';
import { WicketAlertsButton } from './WicketAlertsButton';

export function ballBadgeClass(ball: BallEvent) {
  if (ball.wicket) return 'ball-badge ball-wicket';
  if (ball.extra_type === 'wide' || ball.extra_type === 'noball' || ball.extra_type === 'legbye') {
    return 'ball-badge ball-extra';
  }
  if (ball.event_label === '6') return 'ball-badge ball-six';
  if (ball.event_label === '4') return 'ball-badge ball-four';
  if (ball.runs === 0) return 'ball-badge ball-dot';
  return 'ball-badge ball-run';
}

export function Scoreboard({
  match,
  score,
  summaries
}: {
  match?: MatchInfo;
  score: ScoreSummary | null;
  summaries: InningsSummary[];
}) {
  const battingTeam = score?.battingTeam || match?.teamA || 'India';
  const bowlingTeam = score?.bowlingTeam || match?.teamB || 'Australia';
  const activeBatters = (score?.batters || []).filter((b) => !b.out).slice(-2);
  const topBowlers = (score?.bowlers || []).slice(-2);
  const thisOver = score?.currentOverBalls || [];

  return (
    <section aria-label="Live scoreboard">
      <div className="scoreboard-hero">
        <div className="scoreboard-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="pill pill-live" style={{ background: 'rgba(239, 68, 68, 0.25)', color: '#fecaca' }}>
              <span className="pulse-dot" aria-hidden="true" />
              LIVE
            </span>
            <span className="match-meta">
              {match?.title || `${battingTeam} vs ${bowlingTeam}`}
            </span>
          </div>
          <span className="match-meta">
            Innings {score?.innings || 1} · {match?.venue || 'Wankhede Stadium, Mumbai'}
          </span>
        </div>

        <div className="score-row">
          <div>
            <div className="team-label">
              {battingTeam} batting vs {bowlingTeam}
            </div>
            <div className="big-score tabular">
              {score?.runs ?? 0}/{score?.wickets ?? 0}
              <span className="big-overs">({score?.overs ?? '0.0'} ov)</span>
            </div>
          </div>

          <div className="hero-stats">
            <span className="hero-chip tabular">CRR {score?.runRate?.toFixed(2) ?? '0.00'}</span>
            {score?.target !== null && score?.target !== undefined && (
              <span className="hero-chip tabular" style={{ background: 'rgba(245, 158, 11, 0.24)', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
                Need {score.requiredRuns} · Target {score.target}
              </span>
            )}
            <span className="hero-chip tabular">
              4s: {score?.fours ?? 0} · 6s: {score?.sixes ?? 0}
            </span>
            <WicketAlertsButton matchId={match?.id || 'demo'} />
          </div>
        </div>

        <div className="over-strip" aria-label={`This over: over ${score?.currentOver || 1}`}>
          <span className="over-strip-label">Over {score?.currentOver || 1}</span>
          {thisOver.length === 0 ? (
            <span style={{ fontSize: '0.8rem', color: 'var(--hero-muted)' }}>
              Awaiting first ball of the over...
            </span>
          ) : (
            thisOver.map((b) => (
              <span
                key={b.seq}
                className={ballBadgeClass(b)}
                title={`Ball ${b.over}.${b.ball} — ${b.batter} vs ${b.bowler}`}
              >
                {b.event_label}
              </span>
            ))
          )}
        </div>
      </div>

      {/* Batters & Bowlers snapshot */}
      {(activeBatters.length > 0 || topBowlers.length > 0) && (
        <div className="stat-grid">
          <div className="card">
            <div className="card-body" style={{ padding: '12px 16px' }}>
              <table className="mini-table" aria-label="Current batters">
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th className="num-col">R</th>
                    <th className="num-col">B</th>
                    <th className="num-col">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {activeBatters.map((b) => (
                    <tr key={b.name}>
                      <td style={{ fontWeight: 600 }}>{b.name}*</td>
                      <td className="num-col" style={{ fontWeight: 700 }}>{b.runs}</td>
                      <td className="num-col" style={{ color: 'var(--text-muted)' }}>{b.balls}</td>
                      <td className="num-col" style={{ color: 'var(--text-muted)' }}>{b.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-body" style={{ padding: '12px 16px' }}>
              <table className="mini-table" aria-label="Current bowlers">
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th className="num-col">O</th>
                    <th className="num-col">R</th>
                    <th className="num-col">W</th>
                  </tr>
                </thead>
                <tbody>
                  {topBowlers.map((bw) => (
                    <tr key={bw.name}>
                      <td style={{ fontWeight: 600 }}>{bw.name}</td>
                      <td className="num-col" style={{ color: 'var(--text-muted)' }}>{bw.overs}</td>
                      <td className="num-col" style={{ color: 'var(--text-muted)' }}>{bw.runs}</td>
                      <td className="num-col" style={{ fontWeight: 700 }}>{bw.wickets}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Latest Innings Summary (G2) */}
      {summaries.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-header">
            <h3 className="card-title">Innings {summaries[0].innings} Highlights</h3>
            <span className="pill pill-ok">Summary</span>
          </div>
          <div className="card-body" style={{ padding: '12px 16px' }}>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'grid', gap: 4 }}>
              {(summaries[0].highlights || []).map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
