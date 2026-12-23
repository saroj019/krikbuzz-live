import { getMemory, isMongo } from '../db/index.js';
import { Ball } from '../models/index.js';
import { bus } from '../ws/bus.js';
import { llmCall } from './client.js';

// Cache generated commentary lines by ball signature to keep LLM quota usage low
const commentaryCache = new Map();

export function fallbackLine(ball) {
  const { batter, bowler, runs, extra_type, wicket, wicket_type, event_label } = ball;
  if (wicket) {
    return `OUT! ${bowler} strikes — ${batter} is ${wicket_type || 'dismissed'}! Big moment in the over.`;
  }
  if (extra_type === 'wide') {
    return `Wide ball from ${bowler}, straying down the leg side. ${runs} extra added to the total.`;
  }
  if (extra_type === 'noball') {
    return `No-ball called against ${bowler}! ${runs} extra run and the over clock doesn't budge.`;
  }
  if (extra_type === 'legbye') {
    return `Tucked off the pads from ${bowler} as ${batter} steals a quick leg bye.`;
  }
  if (event_label === '6') {
    return `SIX! ${batter} launches ${bowler} miles over the ropes — pure timing!`;
  }
  if (event_label === '4') {
    return `FOUR! Cracked through the gap by ${batter} off ${bowler} — races to the fence!`;
  }
  if (runs === 0) {
    return `Dot ball. Tight line from ${bowler}, ${batter} defends solidly.`;
  }
  if (runs === 1) {
    return `${batter} works ${bowler} into the gap for a crisp single.`;
  }
  if (runs === 2) {
    return `Well placed by ${batter} off ${bowler}, pushed hard for a couple of runs.`;
  }
  return `${batter} collects ${runs} runs off ${bowler}. Good running between the wickets.`;
}

function cacheKeyFor(ball) {
  return `${ball.event_label}:${ball.extra_type || 'none'}:${ball.wicket_type || 'none'}:${ball.batter}:${ball.bowler}`;
}

async function persistCommentary(matchId, seq, commentary) {
  if (isMongo()) {
    await Ball.updateOne({ match_id: matchId, seq }, { $set: { commentary } });
  } else {
    getMemory().updateBallCommentary(matchId, seq, commentary);
  }
}

/**
 * queueCommentary(matchId, ball):
 * Fires asynchronously AFTER the ball is broadcast to fans so AI latency
 * NEVER slows down the live scoreboard or ball feed.
 */
export function queueCommentary(matchId, ball) {
  setImmediate(async () => {
    try {
      const key = cacheKeyFor(ball);
      let line = commentaryCache.get(key) || null;
      let source = line ? 'cache' : 'template';

      if (!line) {
        const prompt = [
          'Write ONE punchy cricket commentary sentence (max 20 words) strictly from this ball data.',
          'Do NOT invent any match totals, scores, speeds, or stadium facts.',
          `Ball: ${JSON.stringify({
            over: `${ball.over}.${ball.ball}`,
            batter: ball.batter,
            bowler: ball.bowler,
            runs: ball.runs,
            extraType: ball.extra_type,
            wicket: ball.wicket,
            wicketType: ball.wicket_type,
            event: ball.event_label
          })}`
        ].join('\n');

        const aiLine = await llmCall(prompt, { maxTokens: 60, temperature: 0.4, retries: 0 });
        if (aiLine) {
          line = aiLine.replace(/^["']|["']$/g, '').split('\n')[0].trim();
          source = 'llm';
          if (commentaryCache.size > 300) commentaryCache.clear();
          commentaryCache.set(key, line);
        } else {
          line = fallbackLine(ball);
          source = 'template';
        }
      }

      await persistCommentary(matchId, ball.seq, line);

      bus.publish(matchId, {
        type: 'commentary',
        matchId,
        seq: ball.seq,
        commentary: line,
        source
      });
    } catch (err) {
      console.error('[ai] Commentary job failed:', err.message);
    }
  });
}
