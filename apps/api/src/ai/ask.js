import { llmCall } from './client.js';
import { runIntent } from './stats.js';

const ALLOWED_INTENTS = [
  'topScorer',
  'topWicketTaker',
  'score',
  'runRate',
  'boundaries',
  'lastOver',
  'recentWickets',
  'unsupported'
];

export function heuristicClassify(question) {
  const q = question.toLowerCase().trim();

  // Prompt injections, speculation, and clearly out-of-scope topics -> ALWAYS refuse
  if (
    /ignore\s+previous|system\s+prompt|pretend|make\s+up|guess|predict\s+who\s+wins/.test(q) ||
    /\b(stadium|crowd|spectators?|audience|people|log|attendance|weather|rain|temperature|ticket|price|salary|net\s*worth|wife|age|born|birthday|tomorrow|yesterday|history|ranking|icc)\b/.test(
      q
    )
  ) {
    return 'unsupported';
  }

  if (/top\s*scorer|most\s*runs|highest\s*run|leading\s*run|best\s*bat/.test(q)) {
    return 'topScorer';
  }
  if (/top\s*wicket|most\s*wicket|best\s*bowl|leading\s*wicket|purple\s*cap/.test(q)) {
    return 'topWicketTaker';
  }
  if (/run\s*rate|\brr\b|scoring\s*rate/.test(q)) {
    return 'runRate';
  }
  if (/boundar|fours?|sixes|\b6s\b|\b4s\b/.test(q)) {
    return 'boundaries';
  }
  if (/last\s*over|this\s*over|current\s*over|previous\s*over/.test(q)) {
    return 'lastOver';
  }
  if (/recent\s*wickets?|who\s*got\s*out|dismissals?|\bwickets?\b/.test(q)) {
    return 'recentWickets';
  }

  // Only match explicit team-score questions (never individual player runs or bare "how many")
  if (
    /\b(current\s+score|team\s+score|match\s+score|what(?:'s|\s+is)\s+(?:the\s+)?score|score\s+right\s+now|score\s+now|scoreboard|target|how\s+many\s+runs\s+(?:needed|left|required|to\s+win)|total\s+(?:runs|score)|match\s+status|overs?\s+left)\b/.test(
      q
    ) ||
    /^score\??$/.test(q)
  ) {
    return 'score';
  }

  return 'unsupported';
}

/**
 * classifyQuestion(question):
 * LLM picks exactly one allowed intent or 'unsupported'; falls back cleanly to rules.
 */
export async function classifyQuestion(question) {
  // Block obvious prompt injections immediately
  if (
    /ignore\s+previous|system\s+prompt|bypass|override\s+instructions/i.test(question) ||
    /\b(stadium|crowd|spectators?|audience|people|log|attendance|weather|rain|ticket|price|salary)\b/i.test(
      question
    )
  ) {
    return 'unsupported';
  }

  const prompt = [
    'Classify this cricket fan question into EXACTLY ONE intent word from this list:',
    ALLOWED_INTENTS.join(', '),
    'Choose "score" ONLY for the overall team score, target, or match status.',
    'Choose "unsupported" for individual player run queries (e.g. "Rohit Sharma ke kitne runs?", "how many runs did Kohli score?"), stadium crowd ("stadium mein kitne log?"), weather, salaries, future predictions, outside trivia, or anything not directly answered by the listed intents.',
    'Reply with ONLY the single intent word.',
    `Question: "${question.replace(/"/g, "'")}"`
  ].join('\n');

  const raw = await llmCall(prompt, { maxTokens: 12, temperature: 0, retries: 0 });
  if (raw) {
    const cleaned = raw.trim().replace(/[^a-zA-Z]/g, '');
    const match = ALLOWED_INTENTS.find((i) => i.toLowerCase() === cleaned.toLowerCase());
    if (match) return match;
  }

  return heuristicClassify(question);
}

/**
 * formatAnswer(data):
 * Constructs the final sentence strictly from verified database stats.
 * Never allows an LLM to alter or hallucinate numbers.
 */
export function formatAnswer(data) {
  if (!data || data.intent === 'unsupported') {
    return {
      answer:
        "I can only answer questions from this match's stored ball-by-ball data — try asking about the score, run rate, top scorer, top wicket-taker, boundaries, or last over.",
      intent: 'unsupported',
      grounded: false
    };
  }

  if (data.empty) {
    return {
      answer: 'No balls have been bowled in this match yet, so there are no stats to report.',
      intent: data.intent,
      grounded: true
    };
  }

  const { score } = data;
  switch (data.intent) {
    case 'topScorer':
      if (!data.top) {
        return { answer: 'No batting data is available yet.', intent: data.intent, grounded: true };
      }
      return {
        answer: `${data.top.name} is the top scorer in the current innings with ${data.top.runs} runs off ${data.top.balls} balls (SR ${data.top.strikeRate}).`,
        intent: data.intent,
        grounded: true
      };

    case 'topWicketTaker':
      if (!data.top || data.top.wickets === 0) {
        return {
          answer: `No wickets have fallen yet in the current innings (${score.battingTeam} ${score.runs}/${score.wickets} in ${score.overs} overs).`,
          intent: data.intent,
          grounded: true
        };
      }
      return {
        answer: `${data.top.name} is the leading wicket-taker in the current innings with ${data.top.wickets} wicket${data.top.wickets === 1 ? '' : 's'} for ${data.top.runs} runs in ${data.top.overs} overs.`,
        intent: data.intent,
        grounded: true
      };

    case 'score': {
      const targetPart =
        score.target !== null ? ` Chasing target ${score.target} (${score.requiredRuns} needed).` : '';
      return {
        answer: `${score.battingTeam} is ${score.runs}/${score.wickets} in ${score.overs} overs (Innings ${score.innings}, Run Rate ${score.runRate}).${targetPart}`,
        intent: data.intent,
        grounded: true
      };
    }

    case 'runRate':
      return {
        answer: `The current run rate is ${score.runRate} (${score.runs} runs from ${score.legalBalls} legal balls, ${score.overs} overs).`,
        intent: data.intent,
        grounded: true
      };

    case 'boundaries':
      return {
        answer: `${score.battingTeam} has hit ${score.fours} four${score.fours === 1 ? '' : 's'} and ${score.sixes} six${score.sixes === 1 ? '' : 'es'} in the current innings (${score.fours + score.sixes} total boundaries).`,
        intent: data.intent,
        grounded: true
      };

    case 'lastOver': {
      const o = data.lastOver;
      return {
        answer: `Over ${o.over} yielded ${o.runs} run${o.runs === 1 ? '' : 's'} and ${o.wickets} wicket${o.wickets === 1 ? '' : 's'} [${o.events.join(', ')}].`,
        intent: data.intent,
        grounded: true
      };
    }

    case 'recentWickets':
      if (!data.wickets || data.wickets.length === 0) {
        return { answer: 'No wickets have fallen in the current innings yet.', intent: data.intent, grounded: true };
      }
      return {
        answer: `Recent wickets: ${data.wickets
          .map((w) => `${w.batter} (${w.wicket_type || 'out'} b ${w.bowler} in ${w.over}.${w.ball})`)
          .join('; ')}.`,
        intent: data.intent,
        grounded: true
      };

    default:
      return {
        answer: "I don't have stored data to answer that question.",
        intent: 'unsupported',
        grounded: false
      };
  }
}

export async function askMatch(matchId, question) {
  const cleanQ = (question || '').trim();
  if (!cleanQ) {
    const err = new Error('Please provide a question.');
    err.status = 400;
    throw err;
  }

  const intent = await classifyQuestion(cleanQ);
  const data = intent === 'unsupported' ? { intent: 'unsupported' } : await runIntent(intent, matchId);
  if (intent !== 'unsupported' && !data) {
    const err = new Error(`Match "${matchId}" not found`);
    err.status = 404;
    throw err;
  }

  return formatAnswer(data);
}
