'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { MatchInfo, Player, PlayerRole, Team } from '@/lib/types';
import { Navbar } from '@/components/Navbar';
import { EmptyState, ErrorState, LoadingCard } from '@/components/StateView';

const TEAM_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ef4444', '#ec4899'];

export default function AdminStudioPage() {
  const { user, token, ready } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Create team form
  const [teamName, setTeamName] = useState('');
  const [teamShort, setTeamShort] = useState('');
  const [teamCity, setTeamCity] = useState('');
  const [teamColor, setTeamColor] = useState('#10b981');

  // Add player to team form
  const [targetTeamId, setTargetTeamId] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerRole, setNewPlayerRole] = useState<PlayerRole>('batter');
  const [newPlayerJersey, setNewPlayerJersey] = useState('');
  const [draftPlayerId, setDraftPlayerId] = useState('');

  // Start new match form
  const [matchTitle, setMatchTitle] = useState('');
  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [customTeamA, setCustomTeamA] = useState('');
  const [customTeamB, setCustomTeamB] = useState('');
  const [venue, setVenue] = useState('Local Cricket Ground');
  const [overs, setOvers] = useState(5);
  const [mode, setMode] = useState<'manual' | 'simulator'>('manual');
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [tRes, pRes, mRes] = await Promise.all([
        apiRequest<{ teams: Team[] }>('/api/teams'),
        apiRequest<{ players: Player[] }>('/api/players'),
        apiRequest<{ matches: MatchInfo[] }>('/api/matches')
      ]);
      const loadedTeams = tRes.teams || [];
      setTeams(loadedTeams);
      setPlayers(pRes.players || []);
      setMatches(mRes.matches || []);
      if (loadedTeams.length > 0 && !targetTeamId) {
        setTargetTeamId(loadedTeams[0].id);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach API server.');
    } finally {
      setLoading(false);
    }
  }, [targetTeamId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const freeAgents = players.filter((p) => !p.team_id);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ team: Team }>('/api/teams', {
        method: 'POST',
        token,
        body: JSON.stringify({
          name: teamName.trim(),
          shortName: teamShort.trim().toUpperCase(),
          city: teamCity.trim(),
          logoColor: teamColor
        })
      });
      setNotice({ kind: 'ok', text: `Created team "${res.team.name}" (${res.team.short_name}).` });
      setTeamName('');
      setTeamShort('');
      setTeamCity('');
      setTargetTeamId(res.team.id);
      await loadAll();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to create team.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAddNewPlayerToTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !targetTeamId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ player: Player }>(
        `/api/teams/${encodeURIComponent(targetTeamId)}/players`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            name: newPlayerName.trim(),
            role: newPlayerRole,
            jerseyNumber: newPlayerJersey === '' ? null : Number(newPlayerJersey)
          })
        }
      );
      setNotice({ kind: 'ok', text: `Added ${res.player.name} to ${res.player.team_name}.` });
      setNewPlayerName('');
      setNewPlayerJersey('');
      await loadAll();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to add player.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDraftFreeAgent = async () => {
    if (!token || !targetTeamId || !draftPlayerId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ player: Player }>(
        `/api/teams/${encodeURIComponent(targetTeamId)}/players`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({ playerId: draftPlayerId })
        }
      );
      setNotice({
        kind: 'ok',
        text: `Assigned registered player ${res.player.name} to ${res.player.team_name}.`
      });
      setDraftPlayerId('');
      await loadAll();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to assign player.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePlayer = async (teamId: string, playerId: string) => {
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/api/teams/${encodeURIComponent(teamId)}/players/${encodeURIComponent(playerId)}`, {
        method: 'DELETE',
        token
      });
      setNotice({ kind: 'ok', text: 'Player moved back to the free agent pool.' });
      await loadAll();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to remove player.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStartMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ match: { id: string; title: string } }>('/api/matches', {
        method: 'POST',
        token,
        body: JSON.stringify({
          title: matchTitle.trim() || undefined,
          teamAId: teamAId || null,
          teamBId: teamBId || null,
          teamA: teamAId ? undefined : customTeamA.trim() || undefined,
          teamB: teamBId ? undefined : customTeamB.trim() || undefined,
          venue: venue.trim() || 'Local Cricket Ground',
          oversPerInnings: overs,
          mode,
          status: 'live'
        })
      });
      setNotice({
        kind: 'ok',
        text: `Match "${res.match.title}" is now LIVE! Open it from the match list below to score.`
      });
      setMatchTitle('');
      setCustomTeamA('');
      setCustomTeamB('');
      await loadAll();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to start match.' });
    } finally {
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <div className="app-shell">
        <Navbar />
        <main className="container main-content">
          <LoadingCard lines={5} />
        </main>
      </div>
    );
  }

  if (!user || user.role !== 'admin') {
    return (
      <div className="app-shell">
        <Navbar />
        <main className="container main-content">
          <ErrorState message="Admin access required. Please sign in with your admin account to manage teams, players, and live matches." />
          <div style={{ textAlign: 'center' }}>
            <Link href="/login" className="btn btn-primary">
              Go to Login
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Navbar />

      <main className="container main-content">
        <div className="page-header">
          <div>
            <h1 className="page-title">Admin Studio</h1>
            <p className="page-subtitle">
              Create teams, add or draft registered players, launch new matches, and score live.
            </p>
          </div>
          <Link href="/" className="btn btn-ghost btn-sm">
            ← Back to Live Match Centre
          </Link>
        </div>

        {loadError && (
          <ErrorState message={loadError} onRetry={loadAll} />
        )}

        {notice && (
          <div
            className={`alert ${notice.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
            role="status"
          >
            {notice.text}
          </div>
        )}

        {/* 1. Start a New Match */}
        <section className="card" aria-label="Start a new match">
          <div className="card-header">
            <h2 className="card-title">Start a New Match</h2>
            <span className="pill pill-live">Live Launch</span>
          </div>
          <div className="card-body">
            <form onSubmit={handleStartMatch} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid cols-2">
                <div className="field">
                  <label htmlFor="m-teama">Team A (saved team or custom)</label>
                  <select
                    id="m-teama"
                    className="select"
                    value={teamAId}
                    onChange={(e) => setTeamAId(e.target.value)}
                  >
                    <option value="">-- Custom Team Name --</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.player_count} players)
                      </option>
                    ))}
                  </select>
                  {!teamAId && (
                    <input
                      className="input"
                      placeholder="e.g. Mumbai Strikers"
                      value={customTeamA}
                      onChange={(e) => setCustomTeamA(e.target.value)}
                    />
                  )}
                </div>

                <div className="field">
                  <label htmlFor="m-teamb">Team B (saved team or custom)</label>
                  <select
                    id="m-teamb"
                    className="select"
                    value={teamBId}
                    onChange={(e) => setTeamBId(e.target.value)}
                  >
                    <option value="">-- Custom Team Name --</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.player_count} players)
                      </option>
                    ))}
                  </select>
                  {!teamBId && (
                    <input
                      className="input"
                      placeholder="e.g. Delhi Challengers"
                      value={customTeamB}
                      onChange={(e) => setCustomTeamB(e.target.value)}
                    />
                  )}
                </div>
              </div>

              <div className="form-grid cols-3">
                <div className="field">
                  <label htmlFor="m-title">Match Title (optional)</label>
                  <input
                    id="m-title"
                    className="input"
                    placeholder="Weekend Cup Final"
                    value={matchTitle}
                    onChange={(e) => setMatchTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="m-venue">Venue</label>
                  <input
                    id="m-venue"
                    className="input"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="m-overs">Overs / Mode</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="m-overs"
                      type="number"
                      min={1}
                      max={50}
                      className="input"
                      style={{ width: 84 }}
                      value={overs}
                      onChange={(e) => setOvers(Number(e.target.value))}
                    />
                    <select
                      aria-label="Scoring mode"
                      className="select"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as 'manual' | 'simulator')}
                    >
                      <option value="manual">Manual Scoring</option>
                      <option value="simulator">Simulator</option>
                    </select>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Starting...' : 'Start Live Match'}
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* 2. Teams & Players Management */}
        <div className="dashboard-grid">
          <section className="card" aria-label="Create a team">
            <div className="card-header">
              <h2 className="card-title">Create Team</h2>
              <span className="pill pill-muted tabular">{teams.length} teams</span>
            </div>
            <div className="card-body">
              <form onSubmit={handleCreateTeam} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid cols-2">
                  <div className="field">
                    <label htmlFor="t-name">Team Name</label>
                    <input
                      id="t-name"
                      className="input"
                      required
                      placeholder="e.g. Royal XI"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="t-short">Short Code</label>
                    <input
                      id="t-short"
                      className="input"
                      required
                      minLength={2}
                      maxLength={5}
                      placeholder="e.g. RYL"
                      value={teamShort}
                      onChange={(e) => setTeamShort(e.target.value.toUpperCase())}
                    />
                  </div>
                </div>

                <div className="form-grid cols-2">
                  <div className="field">
                    <label htmlFor="t-city">City (optional)</label>
                    <input
                      id="t-city"
                      className="input"
                      placeholder="e.g. Bengaluru"
                      value={teamCity}
                      onChange={(e) => setTeamCity(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Badge Color</label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', height: 40 }}>
                      {TEAM_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Select color ${hex}`}
                          onClick={() => setTeamColor(hex)}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: hex,
                            border: teamColor === hex ? '3px solid var(--text)' : '2px solid transparent',
                            cursor: 'pointer'
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Create Team
                </button>
              </form>
            </div>
          </section>

          <section className="card" aria-label="Add or assign players">
            <div className="card-header">
              <h2 className="card-title">Add Players to Team</h2>
              <span className="pill pill-warn tabular">{freeAgents.length} free agents</span>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {teams.length === 0 ? (
                <EmptyState
                  title="Create a team first"
                  description="Once you create a team on the left, you can add or draft players here."
                  icon="🛡️"
                />
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="assign-team">Select Team</label>
                    <select
                      id="assign-team"
                      className="select"
                      value={targetTeamId}
                      onChange={(e) => setTargetTeamId(e.target.value)}
                    >
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.short_name})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Draft existing user-registered player */}
                  {freeAgents.length > 0 && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <select
                        aria-label="Select free agent player"
                        className="select"
                        value={draftPlayerId}
                        onChange={(e) => setDraftPlayerId(e.target.value)}
                      >
                        <option value="">Draft a registered user player...</option>
                        {freeAgents.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-accent"
                        disabled={busy || !draftPlayerId}
                        onClick={handleDraftFreeAgent}
                      >
                        Assign
                      </button>
                    </div>
                  )}

                  {/* Add a brand-new player directly */}
                  <form
                    onSubmit={handleAddNewPlayerToTeam}
                    style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div className="form-grid cols-3">
                      <input
                        className="input"
                        required
                        placeholder="Player name"
                        value={newPlayerName}
                        onChange={(e) => setNewPlayerName(e.target.value)}
                      />
                      <select
                        aria-label="New player role"
                        className="select"
                        value={newPlayerRole}
                        onChange={(e) => setNewPlayerRole(e.target.value as PlayerRole)}
                      >
                        <option value="batter">Batter</option>
                        <option value="bowler">Bowler</option>
                        <option value="all-rounder">All-Rounder</option>
                        <option value="wicket-keeper">Keeper</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        className="input"
                        placeholder="Jersey #"
                        value={newPlayerJersey}
                        onChange={(e) => setNewPlayerJersey(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                      + Add New Player to Team
                    </button>
                  </form>
                </>
              )}
            </div>
          </section>
        </div>

        {/* 3. Team Rosters */}
        <section className="card" aria-label="Team rosters">
          <div className="card-header">
            <h2 className="card-title">Team Rosters</h2>
          </div>
          <div className="card-body">
            {loading ? (
              <LoadingCard lines={3} />
            ) : teams.length === 0 ? (
              <EmptyState
                title="No custom teams yet"
                description="Create your first team above to start building squads."
                icon="🏏"
              />
            ) : (
              <div className="roster-grid">
                {teams.map((t) => (
                  <article key={t.id} className="entity-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="team-avatar" style={{ background: t.logo_color }}>
                        {t.short_name}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 800 }}>{t.name}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {t.city || 'Squad'} · {t.player_count} players
                        </div>
                      </div>
                    </div>
                    {t.players.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        No players assigned yet.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {t.players.map((p) => (
                          <div key={p.id} className="player-row">
                            <span>
                              <strong>{p.name}</strong>{' '}
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                                ({p.role}{p.jersey_number !== null ? ` · #${p.jersey_number}` : ''})
                              </span>
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                              onClick={() => handleRemovePlayer(t.id, p.id)}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 4. All Matches Quick Launch */}
        <section className="card" aria-label="Manage matches">
          <div className="card-header">
            <h2 className="card-title">Matches</h2>
            <span className="pill pill-muted tabular">{matches.length} total</span>
          </div>
          <div className="card-body">
            <div className="roster-grid cols-3">
              {matches.map((m) => (
                <article key={m.id} className="entity-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong>{m.teamAShort} vs {m.teamBShort}</strong>
                    <span className={`pill ${m.status === 'live' ? 'pill-live' : 'pill-muted'}`}>
                      {m.status}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {m.title} · {m.oversPerInnings} ov · {m.mode || 'simulator'}
                  </div>
                  <div className="tabular" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                    {m.score.runs}/{m.score.wickets} ({m.score.overs} ov)
                  </div>
                  <Link href={`/?match=${encodeURIComponent(m.id)}`} className="btn btn-primary btn-sm">
                    Open & Score →
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
