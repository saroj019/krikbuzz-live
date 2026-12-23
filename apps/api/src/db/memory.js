import crypto from 'node:crypto';

/**
 * In-memory database mirroring every PostgreSQL table & unique constraint.
 * Used when DB_DRIVER=memory (local preview / CI unit runs without Postgres).
 * Production MUST use DB_DRIVER=postgres with DATABASE_URL.
 */
export function createMemoryStore() {
  const usersById = new Map();
  const usersByEmail = new Map();
  const matches = new Map();
  const ballsByMatch = new Map(); // matchId -> Ball[]
  const predictions = new Map(); // key: `${user_id}:${match_id}:${innings}:${over}` -> Prediction
  const chatByMatch = new Map(); // matchId -> ChatMessage[]
  const summaries = new Map(); // key: `${match_id}:${innings}` -> Summary
  const teams = new Map(); // teamId -> Team
  const players = new Map(); // playerId -> Player
  const pushSubs = new Map(); // endpoint -> PushSubscription

  let nextBallId = 1;
  let nextPredId = 1;
  let nextChatId = 1;
  let nextSummaryId = 1;

  // Seed default matches matching db/migrations/002_seed_demo.sql
  const now = new Date().toISOString();
  matches.set('demo', {
    id: 'demo',
    title: 'India vs Australia — Live Thriller',
    team_a: 'India',
    team_b: 'Australia',
    team_a_short: 'IND',
    team_b_short: 'AUS',
    venue: 'Wankhede Stadium, Mumbai',
    format: 'T20 (5-over demo loop)',
    overs_per_innings: 5,
    status: 'live',
    last_seq: 0,
    innings: 1,
    current_over: 1,
    over_started: false,
    state_json: {},
    updated_at: now,
    created_at: now
  });
  ballsByMatch.set('demo', []);
  chatByMatch.set('demo', []);

  matches.set('eng-sa-01', {
    id: 'eng-sa-01',
    title: 'England vs South Africa — Evening Clash',
    team_a: 'England',
    team_b: 'South Africa',
    team_a_short: 'ENG',
    team_b_short: 'SA',
    venue: "Lord's Cricket Ground, London",
    format: 'T20',
    overs_per_innings: 20,
    status: 'upcoming',
    last_seq: 0,
    innings: 1,
    current_over: 1,
    over_started: false,
    state_json: {},
    updated_at: now,
    created_at: now
  });
  ballsByMatch.set('eng-sa-01', []);
  chatByMatch.set('eng-sa-01', []);

  function uniqueError(constraint, message) {
    const err = new Error(message);
    err.code = '23505'; // Matches Postgres unique_violation code
    err.constraint = constraint;
    return err;
  }

  return {
    // Users
    createUser({ email, name, password_hash, role = 'fan' }) {
      const normalized = email.trim().toLowerCase();
      if (usersByEmail.has(normalized)) {
        throw uniqueError('users_email_key', 'Email already registered');
      }
      const user = {
        id: crypto.randomUUID(),
        email: normalized,
        name: name.trim(),
        password_hash,
        role,
        created_at: new Date().toISOString()
      };
      usersById.set(user.id, user);
      usersByEmail.set(normalized, user);
      return { ...user };
    },

    upsertAdmin({ email, name, password_hash }) {
      const normalized = email.trim().toLowerCase();
      const existing = usersByEmail.get(normalized);
      if (existing) {
        existing.name = name;
        existing.password_hash = password_hash;
        existing.role = 'admin';
        return { ...existing };
      }
      return this.createUser({ email: normalized, name, password_hash, role: 'admin' });
    },

    findUserByEmail(email) {
      const user = usersByEmail.get(email.trim().toLowerCase());
      return user ? { ...user } : null;
    },

    findUserById(id) {
      const user = usersById.get(id);
      return user ? { ...user } : null;
    },

    // Matches
    listMatches() {
      return Array.from(matches.values()).map((m) => ({ ...m }));
    },

    getMatch(id) {
      const m = matches.get(id);
      return m ? { ...m } : null;
    },

    createMatch(doc) {
      if (matches.has(doc.id)) {
        throw uniqueError('uq_matches_id', `Match "${doc.id}" already exists`);
      }
      const nowStr = new Date().toISOString();
      const match = {
        ...doc,
        created_at: doc.created_at || nowStr,
        updated_at: doc.updated_at || nowStr
      };
      matches.set(match.id, match);
      ballsByMatch.set(match.id, []);
      chatByMatch.set(match.id, []);
      return { ...match };
    },

    updateMatch(id, patch) {
      const m = matches.get(id);
      if (!m) return null;
      Object.assign(m, patch, { updated_at: new Date().toISOString() });
      return { ...m };
    },

    // Balls
    getBallsSince(matchId, sinceSeq = 0, limit = 500) {
      const list = ballsByMatch.get(matchId) || [];
      return list
        .filter((b) => b.seq > sinceSeq)
        .sort((a, b) => a.seq - b.seq)
        .slice(0, limit)
        .map((b) => ({ ...b }));
    },

    getLatestBalls(matchId, limit = 120) {
      const list = ballsByMatch.get(matchId) || [];
      return [...list]
        .sort((a, b) => b.seq - a.seq)
        .slice(0, limit)
        .sort((a, b) => a.seq - b.seq)
        .map((b) => ({ ...b }));
    },

    getAllBalls(matchId) {
      const list = ballsByMatch.get(matchId) || [];
      return list.map((b) => ({ ...b }));
    },

    getBallsForInnings(matchId, innings) {
      const list = ballsByMatch.get(matchId) || [];
      return list.filter((b) => b.innings === innings).map((b) => ({ ...b }));
    },

    getBallsForOver(matchId, innings, over) {
      const list = ballsByMatch.get(matchId) || [];
      return list
        .filter((b) => b.innings === innings && b.over === over)
        .sort((a, b) => a.seq - b.seq)
        .map((b) => ({ ...b }));
    },

    appendBallTransaction(matchId, buildBall, matchPatch) {
      const match = matches.get(matchId);
      if (!match) {
        const err = new Error(`Match not found: ${matchId}`);
        err.status = 404;
        throw err;
      }
      const nextSeq = match.last_seq + 1;
      const ball = {
        id: nextBallId++,
        match_id: matchId,
        seq: nextSeq,
        ...buildBall(nextSeq),
        created_at: new Date().toISOString()
      };
      if (!ballsByMatch.has(matchId)) ballsByMatch.set(matchId, []);
      ballsByMatch.get(matchId).push(ball);

      match.last_seq = nextSeq;
      Object.assign(match, matchPatch, { updated_at: new Date().toISOString() });
      return { ball: { ...ball }, match: { ...match } };
    },

    updateBallCommentary(matchId, seq, commentary) {
      const list = ballsByMatch.get(matchId) || [];
      const target = list.find((b) => b.seq === seq);
      if (!target) return null;
      target.commentary = commentary;
      return { ...target };
    },

    hasOverStarted(matchId, innings, over) {
      const list = ballsByMatch.get(matchId) || [];
      return list.some((b) => b.innings === innings && b.over === over);
    },

    // Predictions
    insertPrediction({ user_id, match_id, innings, over, bucket }) {
      const key = `${user_id}:${match_id}:${innings}:${over}`;
      if (predictions.has(key)) {
        throw uniqueError(
          'uq_predictions_user_match_innings_over',
          'You have already predicted this over'
        );
      }
      const pred = {
        id: nextPredId++,
        user_id,
        match_id,
        innings,
        over,
        bucket,
        points: null,
        scored: false,
        actual_runs: null,
        created_at: new Date().toISOString(),
        scored_at: null
      };
      predictions.set(key, pred);
      return { ...pred };
    },

    getUserPredictions(matchId, userId) {
      return Array.from(predictions.values())
        .filter((p) => p.match_id === matchId && p.user_id === userId)
        .sort((a, b) => b.innings - a.innings || b.over - a.over)
        .map((p) => ({ ...p }));
    },

    getUnscoredPredictionsForOver(matchId, innings, over) {
      return Array.from(predictions.values())
        .filter(
          (p) =>
            p.match_id === matchId &&
            p.innings === innings &&
            p.over === over &&
            !p.scored
        )
        .map((p) => ({ ...p }));
    },

    markPredictionScored(id, points, actualRuns) {
      for (const pred of predictions.values()) {
        if (pred.id === id && !pred.scored) {
          pred.scored = true;
          pred.points = points;
          pred.actual_runs = actualRuns;
          pred.scored_at = new Date().toISOString();
          return { ...pred };
        }
      }
      return null;
    },

    getLeaderboard(matchId) {
      const totals = new Map();
      for (const pred of predictions.values()) {
        if (pred.match_id !== matchId) continue;
        const entry = totals.get(pred.user_id) || {
          user_id: pred.user_id,
          name: usersById.get(pred.user_id)?.name || 'Fan',
          points: 0,
          predictions_count: 0,
          exact_hits: 0
        };
        entry.predictions_count += 1;
        if (pred.scored) {
          entry.points += pred.points || 0;
          if (pred.points === 10) entry.exact_hits += 1;
        }
        totals.set(pred.user_id, entry);
      }
      return Array.from(totals.values())
        .sort((a, b) => b.points - a.points || b.exact_hits - a.exact_hits || a.name.localeCompare(b.name))
        .map((row, idx) => ({ rank: idx + 1, ...row }));
    },

    // Chat
    insertChatMessage({ match_id, user_id, user_name, text }) {
      const msg = {
        id: nextChatId++,
        match_id,
        user_id,
        user_name,
        text,
        created_at: new Date().toISOString()
      };
      if (!chatByMatch.has(match_id)) chatByMatch.set(match_id, []);
      const list = chatByMatch.get(match_id);
      list.push(msg);
      if (list.length > 200) list.shift();
      return { ...msg };
    },

    listChatMessages(matchId, limit = 50) {
      const list = chatByMatch.get(matchId) || [];
      return list.slice(-limit).map((m) => ({ ...m }));
    },

    // Summaries
    upsertSummary({ match_id, innings, text, highlights }) {
      const key = `${match_id}:${innings}`;
      const existing = summaries.get(key);
      if (existing) return { ...existing };
      const row = {
        id: nextSummaryId++,
        match_id,
        innings,
        text,
        highlights,
        created_at: new Date().toISOString()
      };
      summaries.set(key, row);
      return { ...row };
    },

    getSummaries(matchId) {
      return Array.from(summaries.values())
        .filter((s) => s.match_id === matchId)
        .sort((a, b) => b.innings - a.innings)
        .map((s) => ({ ...s }));
    },

    // Teams
    createTeam(doc) {
      const nameLower = doc.name.trim().toLowerCase();
      for (const existing of teams.values()) {
        if (existing.name_lower === nameLower) {
          throw uniqueError('uq_teams_name_lower', 'A team with this name already exists');
        }
      }
      const team = {
        id: doc.id || crypto.randomUUID(),
        name: doc.name.trim(),
        name_lower: nameLower,
        short_name: doc.short_name.trim().toUpperCase(),
        city: doc.city || '',
        logo_color: doc.logo_color || '#10b981',
        created_by: doc.created_by || null,
        created_at: new Date().toISOString()
      };
      teams.set(team.id, team);
      return { ...team };
    },

    listTeams() {
      return Array.from(teams.values()).map((t) => ({ ...t }));
    },

    getTeam(id) {
      const t = teams.get(id);
      return t ? { ...t } : null;
    },

    deleteTeam(id) {
      const deleted = teams.delete(id);
      if (deleted) {
        for (const p of players.values()) {
          if (p.team_id === id) {
            p.team_id = null;
            p.team_name = null;
            p.status = 'free_agent';
            p.updated_at = new Date().toISOString();
          }
        }
      }
      return deleted;
    },

    // Players
    createPlayer(doc) {
      if (doc.user_id) {
        for (const existing of players.values()) {
          if (existing.user_id === doc.user_id) {
            throw uniqueError('uq_players_user_id', 'You are already registered as a player');
          }
        }
      }
      const ts = new Date().toISOString();
      const player = {
        id: doc.id || crypto.randomUUID(),
        name: doc.name.trim(),
        user_id: doc.user_id || null,
        team_id: doc.team_id || null,
        team_name: doc.team_name || null,
        role: doc.role || 'batter',
        batting_style: doc.batting_style || 'right-hand',
        bowling_style: doc.bowling_style || '',
        jersey_number: doc.jersey_number ?? null,
        bio: doc.bio || '',
        status: doc.team_id ? 'active' : 'free_agent',
        created_at: ts,
        updated_at: ts
      };
      players.set(player.id, player);
      return { ...player };
    },

    listPlayers(filter = {}) {
      return Array.from(players.values())
        .filter((p) => {
          if (filter.team_id && p.team_id !== filter.team_id) return false;
          if (filter.role && p.role !== filter.role) return false;
          if (filter.status && p.status !== filter.status) return false;
          return true;
        })
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({ ...p }));
    },

    getPlayerById(id) {
      const p = players.get(id);
      return p ? { ...p } : null;
    },

    getPlayerByUserId(userId) {
      for (const p of players.values()) {
        if (p.user_id === userId) return { ...p };
      }
      return null;
    },

    updatePlayer(id, patch) {
      const p = players.get(id);
      if (!p) return null;
      Object.assign(p, patch, { updated_at: new Date().toISOString() });
      return { ...p };
    },

    // Push subscriptions
    upsertPushSub({ endpoint, match_id, user_id, subscription }) {
      const row = {
        id: pushSubs.get(endpoint)?.id || crypto.randomUUID(),
        endpoint,
        match_id: match_id || 'demo',
        user_id: user_id || null,
        subscription,
        created_at: new Date().toISOString()
      };
      pushSubs.set(endpoint, row);
      return { ...row };
    },

    listPushSubs(matchId) {
      return Array.from(pushSubs.values())
        .filter((s) => s.match_id === matchId)
        .map((s) => ({ ...s }));
    },

    deletePushSub(endpoint) {
      return pushSubs.delete(endpoint);
    }
  };
}
