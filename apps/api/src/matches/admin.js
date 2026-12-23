import crypto from 'node:crypto';
import { z } from 'zod';
import { getMatchById, createMatch, updateMatchFields } from './repo.js';
import { getTeamById } from '../teams/repo.js';
import { listPlayers } from '../players/repo.js';
import { applyOutcomeToState, createInitialSimState } from '../sim/engine.js';
import { saveBall } from '../sim/repo.js';
import { publishBallAndPostHooks, stepMatch, restartDemoLoop } from '../sim/loop.js';
import { computeScore } from './score.js';
import { getBallsForMatchInRecentPair } from './repo.js';
import { bus } from '../ws/bus.js';

const createMatchSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]+$/i, 'Match ID may only contain letters, numbers, and hyphens').max(40).optional(),
  title: z.string().trim().min(3).max(120).optional(),
  teamAId: z.string().trim().optional().nullable(),
  teamBId: z.string().trim().optional().nullable(),
  teamA: z.string().trim().min(2).max(60).optional(),
  teamB: z.string().trim().min(2).max(60).optional(),
  teamAShort: z.string().trim().min(2).max(5).optional(),
  teamBShort: z.string().trim().min(2).max(5).optional(),
  venue: z.string().trim().max(120).optional().default('Local Cricket Ground'),
  oversPerInnings: z.coerce.number().int().min(1).max(50).optional().default(5),
  mode: z.enum(['manual', 'simulator']).optional().default('manual'),
  status: z.enum(['upcoming', 'live']).optional().default('live')
});

const manualBallSchema = z.object({
  runs: z.coerce.number().int().min(0).max(7).default(0),
  extraType: z.enum(['wide', 'noball', 'bye', 'legbye']).nullable().optional().default(null),
  extras: z.coerce.number().int().min(0).max(7).optional(),
  wicket: z.boolean().optional().default(false),
  wicketType: z
    .enum(['caught', 'bowled', 'lbw', 'caught behind', 'run out', 'stumped'])
    .nullable()
    .optional()
    .default(null),
  batter: z.string().trim().max(60).optional(),
  nonStriker: z.string().trim().max(60).optional(),
  bowler: z.string().trim().max(60).optional(),
  innings: z.coerce.number().int().min(1).optional(),
  over: z.coerce.number().int().min(1).optional(),
  commentary: z.string().trim().max(240).optional()
});

const updateStatusSchema = z.object({
  status: z.enum(['upcoming', 'live', 'innings_break', 'completed']).optional(),
  mode: z.enum(['manual', 'simulator']).optional()
});

function shortCodeFrom(name) {
  return name
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'TM';
}

function slugFrom(a, b) {
  const s = `${a}-vs-${b}-${crypto.randomUUID().slice(0, 4)}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s.slice(0, 40);
}

/**
 * simulate(): Admin-only action to advance the match by 1..N balls or restart the loop.
 */
export async function simulate(matchId, payload = {}) {
  const match = await getMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.status = 404;
    throw err;
  }

  const action = payload.action || 'step';
  if (action === 'restart') {
    const ball = await restartDemoLoop(matchId);
    return { action: 'restart', ballsGenerated: 1, lastBall: ball };
  }

  const count = Math.min(Math.max(1, Number(payload.count || 1)), 12);
  const balls = [];
  for (let i = 0; i < count; i += 1) {
    const ball = await stepMatch(matchId);
    if (ball) balls.push(ball);
  }
  return { action: 'step', ballsGenerated: balls.length, balls, lastBall: balls[balls.length - 1] };
}

/**
 * createNewMatch(): Admin starts a new match, optionally pulling registered
 * teams and their real player rosters straight from MongoDB.
 */
export async function createNewMatch(payload, adminUserId) {
  const parsed = createMatchSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid match details');
    err.status = 400;
    throw err;
  }

  const d = parsed.data;
  let teamADoc = null;
  let teamBDoc = null;
  let teamAPlayers = [];
  let teamBPlayers = [];

  if (d.teamAId) {
    teamADoc = await getTeamById(d.teamAId);
    if (!teamADoc) {
      const err = new Error('Team A not found');
      err.status = 404;
      throw err;
    }
    teamAPlayers = (await listPlayers({ teamId: teamADoc.id })).map((p) => p.name);
  }

  if (d.teamBId) {
    teamBDoc = await getTeamById(d.teamBId);
    if (!teamBDoc) {
      const err = new Error('Team B not found');
      err.status = 404;
      throw err;
    }
    teamBPlayers = (await listPlayers({ teamId: teamBDoc.id })).map((p) => p.name);
  }

  const teamA = teamADoc ? teamADoc.name : d.teamA;
  const teamB = teamBDoc ? teamBDoc.name : d.teamB;

  if (!teamA || !teamB) {
    const err = new Error('Please select or enter both Team A and Team B.');
    err.status = 400;
    throw err;
  }
  if (teamA.toLowerCase() === teamB.toLowerCase()) {
    const err = new Error('Team A and Team B must be different teams.');
    err.status = 400;
    throw err;
  }

  const teamAShort = (teamADoc ? teamADoc.short_name : d.teamAShort || shortCodeFrom(teamA)).toUpperCase();
  const teamBShort = (teamBDoc ? teamBDoc.short_name : d.teamBShort || shortCodeFrom(teamB)).toUpperCase();
  const matchId = (d.id || slugFrom(teamAShort, teamBShort)).toLowerCase();
  const title = d.title || `${teamA} vs ${teamB}`;
  const now = new Date().toISOString();

  const matchSkeleton = {
    id: matchId,
    title,
    team_a: teamA,
    team_b: teamB,
    team_a_id: teamADoc ? teamADoc.id : null,
    team_b_id: teamBDoc ? teamBDoc.id : null,
    team_a_short: teamAShort,
    team_b_short: teamBShort,
    team_a_players: teamAPlayers,
    team_b_players: teamBPlayers,
    venue: d.venue || 'Local Cricket Ground',
    format: `${d.oversPerInnings}-over ${d.mode === 'manual' ? 'live match' : 'sim match'}`,
    overs_per_innings: d.oversPerInnings,
    mode: d.mode,
    status: d.status,
    last_seq: 0,
    innings: 1,
    current_over: 1,
    over_started: false,
    created_by: adminUserId || null,
    created_at: now,
    updated_at: now
  };

  matchSkeleton.state_json = createInitialSimState(matchSkeleton, 1);

  try {
    const created = await createMatch(matchSkeleton);
    return created;
  } catch (err) {
    if (err.code === 11000 || err.code === '23505') {
      const dup = new Error(`A match with ID "${matchId}" already exists.`);
      dup.status = 409;
      throw dup;
    }
    throw err;
  }
}

/**
 * recordManualBall(): Admin manually scores a delivery and broadcasts live over WebSockets.
 */
export async function recordManualBall(matchId, payload = {}) {
  const match = await getMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.status = 404;
    throw err;
  }

  const parsed = manualBallSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid delivery payload');
    err.status = 400;
    throw err;
  }

  const d = parsed.data;
  const extraType = d.extraType || null;
  const isIllegal = extraType === 'wide' || extraType === 'noball';
  const legal = !isIllegal;

  let runsOffBat = d.runs;
  let extras = d.extras ?? 0;
  if (extraType === 'wide') {
    extras = Math.max(1, d.extras ?? d.runs ?? 1);
    runsOffBat = 0;
  } else if (extraType === 'noball') {
    extras = Math.max(1, d.extras ?? 1);
    runsOffBat = d.runs;
  } else if (extraType === 'bye' || extraType === 'legbye') {
    extras = Math.max(1, d.extras ?? d.runs ?? 1);
    runsOffBat = 0;
  }
  const totalRuns = runsOffBat + extras;

  let label = String(totalRuns);
  if (d.wicket) label = 'W';
  else if (extraType === 'wide') label = extras > 1 ? `${extras}WD` : 'WD';
  else if (extraType === 'noball') label = runsOffBat > 0 ? `NB+${runsOffBat}` : 'NB';
  else if (extraType === 'legbye') label = `${extras}LB`;
  else if (extraType === 'bye') label = `${extras}B`;

  const outcome = {
    kind: d.wicket ? 'wicket' : extraType || (runsOffBat === 6 ? 'six' : runsOffBat === 4 ? 'four' : 'runs'),
    runs: totalRuns,
    runsOffBat,
    extras,
    extraType,
    legal,
    wicket: d.wicket,
    wicketType: d.wicket ? d.wicketType || 'caught' : null,
    label
  };

  const currentState =
    match.state_json && Object.keys(match.state_json).length > 0
      ? match.state_json
      : createInitialSimState(match, match.innings || 1);

  const { ballData, matchPatch, meta } = applyOutcomeToState(match, currentState, outcome, {
    batter: d.batter || undefined,
    nonStriker: d.nonStriker || undefined,
    bowler: d.bowler || undefined,
    innings: d.innings || undefined,
    over: d.over || undefined,
    commentary: d.commentary || null,
    autoCompleteOnSecondInnings: match.mode === 'manual'
  });

  const { ball, match: updatedMatch } = await saveBall(matchId, ballData, matchPatch);
  await publishBallAndPostHooks(matchId, ball, updatedMatch, meta);

  const recentBalls = await getBallsForMatchInRecentPair(matchId, ball.innings);
  const score = computeScore(recentBalls);

  return { ball, match: updatedMatch, score };
}

export async function updateMatchStatus(matchId, payload = {}) {
  const match = await getMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.status = 404;
    throw err;
  }

  const parsed = updateStatusSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid status update');
    err.status = 400;
    throw err;
  }

  const patch = {};
  if (parsed.data.status) patch.status = parsed.data.status;
  if (parsed.data.mode) patch.mode = parsed.data.mode;

  const updated = await updateMatchFields(matchId, patch);
  bus.publish(matchId, { type: 'match_status', matchId, status: updated.status, mode: updated.mode });
  return updated;
}
