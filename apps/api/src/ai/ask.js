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

function heuristicClassify(question) {
  const q = question.toLowerCase();
  if (/ignore\s+previous|system\s+prompt|pretend|make\s+up|guess|predict\s+who\s+wins/.test(q)) {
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
  if (/boundar|four|six|6s|4s/.test(q)) {
    return 'boundaries';
  }
  if (/last\s*over|this\s*over|current\s*over|previous\s*over/.test(q)) {
    return 'lastOver';
  }
  if (/wicket|who\s*got\s*out|dismiss/.test(q)) {
    return 'recentWickets';
  }
  if (/score|runs|how\s*many|target|overs|status/.test(q)) {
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
  if (/ignore\s+previous|system\s+prompt|bypass|override\s+instructions/i.test(question)) {
    return 'unsupported';
  }

  const prompt = [
    'Classify this cricket fan question into EXACTLY ONE intent word from this list:',
    ALLOWED_INTENTS.join(', '),
    'Choose "unsupported" if the question asks about weather, salaries, future outcomes, outside trivia, or anything not answerable from live match ball-by-ball stats.',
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
