import { getBallsForMatchInRecentPair, getMatchById, getSummaries, listMatches as repoListMatches } from './repo.js';
import { computeScore } from './score.js';

export async function listMatches() {
  const matches = await repoListMatches();
  const enriched = await Promise.all(
    matches.map(async (m) => {
      const balls = await getBallsForMatchInRecentPair(m.id, m.innings);
      const score = computeScore(balls);
      return {
        id: m.id,
        title: m.title,
        teamA: m.team_a,
        teamB: m.team_b,
        teamAId: m.team_a_id || null,
        teamBId: m.team_b_id || null,
        teamAShort: m.team_a_short,
        teamBShort: m.team_b_short,
        teamAPlayers: m.team_a_players || [],
        teamBPlayers: m.team_b_players || [],
        venue: m.venue,
        format: m.format,
        oversPerInnings: m.overs_per_innings,
        mode: m.mode || 'simulator',
        status: m.status,
        lastSeq: m.last_seq,
        innings: m.innings,
        currentOver: m.current_over,
        overStarted: m.over_started,
        updatedAt: m.updated_at,
        score: {
          innings: score.innings,
          battingTeam: score.battingTeam || m.team_a,
          bowlingTeam: score.bowlingTeam || m.team_b,
          runs: score.runs,
          wickets: score.wickets,
          overs: score.overs,
          legalBalls: score.legalBalls,
          runRate: score.runRate,
          extras: score.extras,
          fours: score.fours,
          sixes: score.sixes,
          target: score.target,
          requiredRuns: score.requiredRuns,
          currentOver: score.currentOver
        }
      };
    })
  );
  return enriched;
}

export async function getMatchSnapshot(matchId) {
  const match = await getMatchById(matchId);
  if (!match) return null;
  const balls = await getBallsForMatchInRecentPair(match.id, match.innings);
  const score = computeScore(balls);
  const summaries = await getSummaries(matchId);
  return { match, score, summaries };
}
