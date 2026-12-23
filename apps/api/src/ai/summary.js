import { getMemory, isMongo, stripId } from '../db/index.js';
import { Summary } from '../models/index.js';
import { getAllBallsForInnings } from '../matches/repo.js';
import { summarizeInnings } from '../matches/score.js';
import { llmCall } from './client.js';

/**
 * summariseInnings(matchId, innings):
 * G2: Generates 3 factual highlights when an innings concludes.
 * Numbers are computed in code first; LLM only polishes wording if available.
 */
export async function summariseInnings(matchId, innings) {
  const balls = await getAllBallsForInnings(matchId, innings);
  if (balls.length === 0) return null;

  const s = summarizeInnings(balls);
  const topBat = [...s.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...s.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

  const baseHighlights = [
    `${s.battingTeam} posted ${s.runs}/${s.wickets} in ${s.overs} overs (RR ${s.runRate}).`,
    topBat
      ? `Top knock: ${topBat.name} scored ${topBat.runs} (${topBat.balls}b, SR ${topBat.strikeRate}).`
      : `Boundary tally: ${s.fours} fours and ${s.sixes} sixes.`,
    topBowl && topBowl.wickets > 0
      ? `Best bowling: ${topBowl.name} took ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs.`
      : `Extras conceded: ${s.extras} with ${s.fours} fours and ${s.sixes} sixes.`
  ];

  let summaryText = `${s.battingTeam} finished innings ${innings} at ${s.runs}/${s.wickets} (${s.overs} ov).`;
  const aiLine = await llmCall(
    `Write a single 20-word cricket innings wrap sentence keeping these exact numbers unchanged:\n${baseHighlights.join(
      ' '
    )}`,
    { maxTokens: 60, temperature: 0.3, retries: 0 }
  );
  if (aiLine && aiLine.includes(String(s.runs))) {
    summaryText = aiLine.trim();
  }

  if (isMongo()) {
    const doc = await Summary.findOneAndUpdate(
      { match_id: matchId, innings },
      {
        $set: {
          text: summaryText,
          highlights: baseHighlights
        },
        $setOnInsert: {
          match_id: matchId,
          innings,
          created_at: new Date().toISOString()
        }
      },
      { upsert: true, new: true, lean: true }
    );
    return stripId(doc);
  }

  return getMemory().upsertSummary({
    match_id: matchId,
    innings,
    text: summaryText,
    highlights: baseHighlights
  });
}
