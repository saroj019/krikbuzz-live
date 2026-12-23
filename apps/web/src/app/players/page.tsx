'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { Player, PlayerRole, Team } from '@/lib/types';
import { Navbar } from '@/components/Navbar';
import { AuthForm } from '@/components/AuthForm';
import { EmptyState, ErrorState, LoadingCard } from '@/components/StateView';

const ROLE_LABELS: Record<PlayerRole, string> = {
  batter: 'Batter',
  bowler: 'Bowler',
  'all-rounder': 'All-Rounder',
  'wicket-keeper': 'Wicket-Keeper'
};

export default function PlayersPage() {
  const { user, token } = useAuth();
  const [players, setPlayers] = useState<Player[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [myProfile, setMyProfile] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Filters
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [teamFilter, setTeamFilter] = useState<string>('');

  // Self-registration form state
  const [name, setName] = useState('');
  const [role, setRole] = useState<PlayerRole>('all-rounder');
  const [battingStyle, setBattingStyle] = useState<'right-hand' | 'left-hand'>('right-hand');
  const [bowlingStyle, setBowlingStyle] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const qs = new URLSearchParams();
      if (roleFilter) qs.set('role', roleFilter);
      if (teamFilter) qs.set('teamId', teamFilter);
      const query = qs.toString() ? `?${qs.toString()}` : '';

      const [playersRes, teamsRes] = await Promise.all([
        apiRequest<{ players: Player[] }>(`/api/players${query}`),
        apiRequest<{ teams: Team[] }>('/api/teams')
      ]);
      setPlayers(playersRes.players || []);
      setTeams(teamsRes.teams || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load players directory.');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, teamFilter]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (!token) {
      setMyProfile(null);
      return;
    }
    apiRequest<{ player: Player | null }>('/api/players/me', { token })
      .then((res) => {
        setMyProfile(res.player);
        if (res.player) {
          setName(res.player.name);
          setRole(res.player.role);
          setBattingStyle(res.player.batting_style);
          setBowlingStyle(res.player.bowling_style || '');
          setJerseyNumber(res.player.jersey_number !== null ? String(res.player.jersey_number) : '');
          setBio(res.player.bio || '');
        } else if (user) {
          setName(user.name);
        }
      })
      .catch(() => {
        // Ignore transient lookup errors
      });
  }, [token, user]);

  const handleRegisterOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      setAuthModalOpen(true);
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const endpoint = myProfile ? '/api/players/me' : '/api/players/register';
      const method = myProfile ? 'PUT' : 'POST';
      const res = await apiRequest<{ player: Player }>(endpoint, {
        method,
        token,
        body: JSON.stringify({
          name: name.trim(),
          role,
          battingStyle,
          bowlingStyle: bowlingStyle.trim(),
          jerseyNumber: jerseyNumber === '' ? null : Number(jerseyNumber),
          bio: bio.trim()
        })
      });
      setMyProfile(res.player);
      setFeedback({
        kind: 'ok',
        text: myProfile
          ? 'Your player profile has been updated!'
          : 'You are now registered as a player! Admins can draft you into any match team.'
      });
      await loadDirectory();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not save player profile.'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="app-shell">
      <Navbar onOpenAuth={() => setAuthModalOpen(true)} />

      <main className="container main-content">
        <div className="page-header">
          <div>
            <h1 className="page-title">Player Hub</h1>
            <p className="page-subtitle">
              Register yourself as a cricket player and get drafted into live matches.
            </p>
          </div>
          <span className="pill pill-ok tabular">{players.length} registered</span>
        </div>

        {/* Self-Registration Card */}
        <section className="card" aria-label="Register as a player">
          <div className="card-header">
            <h2 className="card-title">
              {myProfile ? 'Your Player Card' : 'Register Yourself as a Player'}
            </h2>
            {myProfile ? (
              <span className={`pill ${myProfile.team_name ? 'pill-ok' : 'pill-warn'}`}>
                {myProfile.team_name ? `Team: ${myProfile.team_name}` : 'Free Agent'}
              </span>
            ) : (
              <span className="pill pill-muted">Open Signup</span>
            )}
          </div>
          <div className="card-body">
            {!user ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  Sign in with your fan account to create your official player profile and enter the team draft pool.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setAuthModalOpen(true)}
                >
                  Sign in to Register
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleRegisterOrUpdate}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div className="form-grid cols-3">
                  <div className="field">
                    <label htmlFor="pl-name">Player Name</label>
                    <input
                      id="pl-name"
                      className="input"
                      required
                      minLength={2}
                      maxLength={60}
                      placeholder="Your playing name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="pl-role">Playing Role</label>
                    <select
                      id="pl-role"
                      className="select"
                      value={role}
                      onChange={(e) => setRole(e.target.value as PlayerRole)}
                    >
                      <option value="batter">Batter</option>
                      <option value="bowler">Bowler</option>
                      <option value="all-rounder">All-Rounder</option>
                      <option value="wicket-keeper">Wicket-Keeper</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="pl-jersey">Jersey # (optional)</label>
                    <input
                      id="pl-jersey"
                      type="number"
                      min={0}
                      max={999}
                      className="input"
                      placeholder="e.g. 18"
                      value={jerseyNumber}
                      onChange={(e) => setJerseyNumber(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-grid cols-3">
                  <div className="field">
                    <label htmlFor="pl-bat">Batting Style</label>
                    <select
                      id="pl-bat"
                      className="select"
                      value={battingStyle}
                      onChange={(e) =>
                        setBattingStyle(e.target.value as 'right-hand' | 'left-hand')
                      }
                    >
                      <option value="right-hand">Right-hand Bat</option>
                      <option value="left-hand">Left-hand Bat</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="pl-bowl">Bowling Style (optional)</label>
                    <input
                      id="pl-bowl"
                      className="input"
                      maxLength={40}
                      placeholder="e.g. Right-arm fast / Leg spin"
                      value={bowlingStyle}
                      onChange={(e) => setBowlingStyle(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="pl-bio">Short Bio (optional)</label>
                    <input
                      id="pl-bio"
                      className="input"
                      maxLength={200}
                      placeholder="Powerplay hitter, yorker specialist..."
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                    />
                  </div>
                </div>

                {feedback && (
                  <div
                    className={`alert ${feedback.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
                    role="status"
                  >
                    {feedback.text}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving
                      ? 'Saving...'
                      : myProfile
                        ? 'Update Player Profile'
                        : 'Register as Player'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Registered Players Directory */}
        <section className="card" aria-label="Registered players directory">
          <div className="card-header" style={{ flexWrap: 'wrap' }}>
            <h2 className="card-title">All Registered Players</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select
                aria-label="Filter by role"
                className="select"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }}
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="">All Roles</option>
                <option value="batter">Batter</option>
                <option value="bowler">Bowler</option>
                <option value="all-rounder">All-Rounder</option>
                <option value="wicket-keeper">Wicket-Keeper</option>
              </select>

              <select
                aria-label="Filter by team"
                className="select"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }}
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
              >
                <option value="">All Teams</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="card-body">
            {loading ? (
              <LoadingCard lines={4} />
            ) : loadError ? (
              <ErrorState message={loadError} onRetry={loadDirectory} />
            ) : players.length === 0 ? (
              <EmptyState
                title="No players found"
                description="Register above to become the first player in the directory!"
                icon="🧢"
              />
            ) : (
              <div className="roster-grid cols-3">
                {players.map((p) => (
                  <article key={p.id} className="entity-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: '0.96rem' }}>{p.name}</strong>
                      {p.jersey_number !== null && (
                        <span className="jersey-chip">#{p.jersey_number}</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <span className="pill pill-muted">{ROLE_LABELS[p.role] || p.role}</span>
                      <span className={`pill ${p.team_name ? 'pill-ok' : 'pill-warn'}`}>
                        {p.team_name || 'Free Agent'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {p.batting_style === 'left-hand' ? 'Left-hand bat' : 'Right-hand bat'}
                      {p.bowling_style ? ` · ${p.bowling_style}` : ''}
                    </div>
                    {p.bio && (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {p.bio}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {authModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Sign in"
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
