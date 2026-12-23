'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { MatchInfo, ScoreSummary } from '@/lib/types';

export function AdminControls({
  matchId,
  match,
  score,
  onMatchUpdated
}: {
  matchId: string;
  match?: MatchInfo;
  score?: ScoreSummary | null;
  onMatchUpdated?: () => void;
}) {
  const { user, token } = useAuth();
  const [tab, setTab] = useState<'manual' | 'sim'>(
    match?.mode === 'simulator' ? 'sim' : 'manual'
  );
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Manual scoring inputs
  const [runs, setRuns] = useState(0);
  const [extraType, setExtraType] = useState<'' | 'wide' | 'noball' | 'bye' | 'legbye'>('');
  const [wicket, setWicket] = useState(false);
  const [wicketType, setWicketType] = useState('caught');
  const [batter, setBatter] = useState('');
  const [bowler, setBowler] = useState('');
  const [commentary, setCommentary] = useState('');

  const rosterOptions = useMemo(() => {
    const innings = score?.innings || match?.innings || 1;
    const isOdd = innings % 2 === 1;
    const batList = (isOdd ? match?.teamAPlayers : match?.teamBPlayers) || [];
    const bowlList = (isOdd ? match?.teamBPlayers : match?.teamAPlayers) || [];
    return { batList, bowlList };
  }, [match, score]);

  if (!user || user.role !== 'admin' || !token) {
    return null;
  }

  const runSim = async (payload: { action: 'step' | 'restart'; count?: number }) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ ballsGenerated: number; action: string }>(
        `/api/matches/${encodeURIComponent(matchId)}/simulate`,
        {
          method: 'POST',
          token,
          body: JSON.stringify(payload)
        }
      );
      setStatusMsg({
        kind: 'ok',
        text: `Simulator ${res.action}: ${res.ballsGenerated} ball${res.ballsGenerated === 1 ? '' : 's'} pushed live.`
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Simulation command failed.'
      });
    } finally {
      setBusy(false);
    }
  };

  const submitManualBall = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{
        ball: { seq: number; over: number; ball: number; event_label: string };
      }>(`/api/matches/${encodeURIComponent(matchId)}/manual-ball`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          runs,
          extraType: extraType || null,
          extras: extraType ? Math.max(1, runs || 1) : 0,
          wicket,
          wicketType: wicket ? wicketType : null,
          batter: batter.trim() || undefined,
          bowler: bowler.trim() || undefined,
          commentary: commentary.trim() || undefined
        })
      });
      setStatusMsg({
        kind: 'ok',
        text: `Recorded #${res.ball.seq} (${res.ball.over}.${res.ball.ball} → ${res.ball.event_label}) live!`
      });
      setWicket(false);
      setExtraType('');
      setRuns(0);
      setCommentary('');
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to record manual delivery.'
      });
    } finally {
      setBusy(false);
    }
  };

  const updateMatchStatus = async (nextStatus: MatchInfo['status']) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiRequest(`/api/matches/${encodeURIComponent(matchId)}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status: nextStatus })
      });
      setStatusMsg({ kind: 'ok', text: `Match status updated to "${nextStatus}".` });
      onMatchUpdated?.();
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not update match status.'
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin-panel" aria-label="Admin match controls">
      <div className="admin-panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--accent)' }}>
            Admin Match Console
          </span>
          <div className="tabs" style={{ padding: 2 }}>
            <button
              type="button"
              className={`tab-btn ${tab === 'manual' ? 'active' : ''}`}
              style={{ padding: '5px 10px', fontSize: '0.76rem' }}
              onClick={() => setTab('manual')}
            >
              Manual Score
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'sim' ? 'active' : ''}`}
              style={{ padding: '5px 10px', fontSize: '0.76rem' }}
              onClick={() => setTab('sim')}
            >
              Simulator
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select
            aria-label="Match status"
            className="select"
            style={{ width: 'auto', padding: '5px 9px', fontSize: '0.78rem' }}
            value={match?.status || 'live'}
            disabled={busy}
            onChange={(e) => updateMatchStatus(e.target.value as MatchInfo['status'])}
          >
            <option value="upcoming">Upcoming</option>
            <option value="live">Live</option>
            <option value="innings_break">Innings Break</option>
            <option value="completed">Completed</option>
          </select>
          <Link href="/admin" className="btn btn-primary btn-sm">
            + New Match / Teams
          </Link>
        </div>
      </div>

      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {tab === 'manual' ? (
          <form onSubmit={submitManualBall} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4, textTransform: 'uppercase' }}>
                  Runs
                </div>
                <div className="scorepad-grid">
                  {[0, 1, 2, 3, 4, 6].map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`score-btn ${runs === r ? 'active' : ''}`}
                      onClick={() => setRuns(r)}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4, textTransform: 'uppercase' }}>
                  Extra / Wicket
                </div>
                <div className="scorepad-grid">
                  {(
                    [
                      ['wide', 'WD'],
                      ['noball', 'NB'],
                      ['bye', 'B'],
                      ['legbye', 'LB']
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`score-btn ${extraType === val ? 'active' : ''}`}
                      onClick={() => setExtraType(extraType === val ? '' : val)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`score-btn danger ${wicket ? 'active' : ''}`}
                    onClick={() => setWicket((w) => !w)}
                  >
                    W
                  </button>
                </div>
              </div>
            </div>

            <div className="form-grid cols-3">
              <div className="field">
                <label htmlFor="manual-batter">Batter (optional)</label>
                <input
                  id="manual-batter"
                  list="manual-batters-list"
                  className="input"
                  placeholder="Auto striker"
                  value={batter}
                  onChange={(e) => setBatter(e.target.value)}
                />
                <datalist id="manual-batters-list">
                  {rosterOptions.batList.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>

              <div className="field">
                <label htmlFor="manual-bowler">Bowler (optional)</label>
                <input
                  id="manual-bowler"
                  list="manual-bowlers-list"
                  className="input"
                  placeholder="Auto bowler"
                  value={bowler}
                  onChange={(e) => setBowler(e.target.value)}
                />
                <datalist id="manual-bowlers-list">
                  {rosterOptions.bowlList.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>

              {wicket ? (
                <div className="field">
                  <label htmlFor="manual-wicket-type">Dismissal Type</label>
                  <select
                    id="manual-wicket-type"
                    className="select"
                    value={wicketType}
                    onChange={(e) => setWicketType(e.target.value)}
                  >
                    <option value="caught">Caught</option>
                    <option value="bowled">Bowled</option>
                    <option value="lbw">LBW</option>
                    <option value="caught behind">Caught Behind</option>
                    <option value="run out">Run Out</option>
                    <option value="stumped">Stumped</option>
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label htmlFor="manual-commentary">Commentary (optional)</label>
                  <input
                    id="manual-commentary"
                    className="input"
                    placeholder="Leave blank for AI line"
                    value={commentary}
                    onChange={(e) => setCommentary(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Publishing...' : 'Record Ball Live'}
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-accent btn-sm"
              disabled={busy}
              onClick={() => runSim({ action: 'step', count: 1 })}
            >
              +1 Ball
            </button>
            <button
              type="button"
              className="btn btn-accent btn-sm"
              disabled={busy}
              onClick={() => runSim({ action: 'step', count: 6 })}
            >
              +1 Over
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => runSim({ action: 'restart' })}
            >
              Restart Loop
            </button>
          </div>
        )}

        {statusMsg && (
          <div
            className={`alert ${statusMsg.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
            role="status"
          >
            {statusMsg.text}
          </div>
        )}
      </div>
    </section>
  );
}
