import { llmCall } from './client.js';

// Fast deterministic blocklist catches clear abuse instantly (works even with LLM off).
const ABUSIVE_PATTERNS = [
  /\b(idiot|stupid|moron|loser|scum|trash|garbage)\b/i,
  /\b(hate\s+you|kill\s+yourself|die\s+already|kys)\b/i,
  /\b(fuck|fucking|shit|bitch|bastard|asshole|dick|slut|whore|cunt)\b/i,
  /\b(chutiya|madarchod|behenchod|bhosdike|harami|gaandu|kutta|kamina)\b/i,
  /\b(spam\s+spam|buy\s+crypto|free\s+money|t\.me\/)\b/i
];

function normalizeForFilter(text) {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/\$/g, 's')
    .replace(/[@*#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * moderate(text):
 * 1. Fast regex/word-list filter (zero latency, works offline).
 * 2. Optional LLM safety verdict for nuanced harassment/abuse.
 */
export async function moderate(text) {
  const cleaned = normalizeForFilter(text);

  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(text) || pattern.test(cleaned)) {
      return {
        allowed: false,
        source: 'blocklist',
        reason: 'Message blocked: abusive or disrespectful language is not allowed.'
      };
    }
  }

  // Optional LLM pass for borderline harassment when an API key is configured
  const prompt = [
    'You are a strict live-sports chat moderator.',
    'Classify if the following fan message contains hate speech, harassment, threats, slurs, sexual abuse, or spam.',
    'Friendly cricket banter (e.g. "What a shot!", "Come on India!", "That was a tough over") is ALLOWED.',
    'Reply with ONLY one word: ALLOW or BLOCK.',
    `Message: """${text.replace(/"/g, "'")}"""`
  ].join('\n');

  const verdict = await llmCall(prompt, { maxTokens: 10, temperature: 0, retries: 0 });
  if (verdict && verdict.toUpperCase().includes('BLOCK')) {
    return {
      allowed: false,
      source: 'llm',
      reason: 'Message blocked by AI moderation for violating community guidelines.'
    };
  }

  return { allowed: true, source: verdict ? 'llm' : 'blocklist' };
}
