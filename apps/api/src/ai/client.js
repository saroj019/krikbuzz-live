import { config } from '../config.js';

/**
 * llmCall(prompt, options):
 * Single wrapper for Gemini / Groq / OpenAI-compatible APIs with strict timeout,
 * bounded retries, and safe null fallback when unconfigured or unavailable.
 */
export async function llmCall(prompt, { maxTokens = 160, temperature = 0.3, retries = 1 } = {}) {
  if (!config.aiApiKey || config.aiProvider === 'none') {
    return null;
  }

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), config.aiTimeoutMs);

    try {
      let text = null;
      if (config.aiProvider === 'gemini') {
        text = await callGemini(prompt, maxTokens, temperature, controller.signal);
      } else if (config.aiProvider === 'groq') {
        const invalidForGroq =
          !config.aiModel ||
          /^(gemini|gpt-|o\d)/i.test(config.aiModel) ||
          /llama-3\.1-8b-instant|llama-3\.3-70b-versatile/i.test(config.aiModel);
        const model = invalidForGroq ? 'openai/gpt-oss-20b' : config.aiModel;
        text = await callOpenAiCompatible(
          'https://api.groq.com/openai/v1/chat/completions',
          model,
          prompt,
          maxTokens,
          temperature,
          controller.signal,
          { isGroq: true }
        );
      } else if (config.aiProvider === 'openai') {
        const model =
          config.aiModel && !/^(gemini|llama)/i.test(config.aiModel)
            ? config.aiModel
            : 'gpt-4o-mini';
        text = await callOpenAiCompatible(
          'https://api.openai.com/v1/chat/completions',
          model,
          prompt,
          maxTokens,
          temperature,
          controller.signal
        );
      }

      if (text) return text.trim();
    } catch (err) {
      if (attempt === retries) {
        console.warn(`[ai] llmCall failed (${config.aiProvider}):`, err.message);
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return null;
}

async function callGemini(prompt, maxTokens, temperature, signal) {
  const model = config.aiModel || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(config.aiApiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens
      }
    })
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
}

async function callOpenAiCompatible(
  url,
  model,
  prompt,
  maxTokens,
  temperature,
  signal,
  { isGroq = false } = {}
) {
  const isReasoningModel = /gpt-oss/i.test(model);
  const body = {
    model,
    messages: [{ role: 'user', content: prompt }],
    temperature
  };

  if (isGroq && isReasoningModel) {
    body.reasoning_effort = 'low';
    body.max_completion_tokens = Math.max(maxTokens, 256);
  } else {
    body.max_tokens = maxTokens;
  }

  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.aiApiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`LLM HTTP ${res.status} (${model}): ${errBody.slice(0, 140)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || null;
}
