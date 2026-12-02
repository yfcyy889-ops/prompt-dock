/**
 * Stage 2 (async fast-LLM refinement prompt & resilient JSON parser) for
 * Prompt Dock Hybrid Mode. Shared across DSH, cc-haha, Antigravity, and Codex.
 */

import { normalizeSuggestion } from './schema.mjs';

export function buildSuggestionSystemPrompt(maxChoices = 4) {
  const count = Math.min(5, Math.max(2, Number(maxChoices) || 4));
  return [
    'You are an ultra-concise next-turn prompt predictor for an AI assistant composer (like Codex ghost-text + visual-novel / tavern branching choices).',
    'Given the latest user message and assistant reply, predict what the USER would most naturally type next.',
    'Rules:',
    '1. Match the exact language of the conversation (Simplified Chinese if Chinese, English if English).',
    '2. Output ONLY valid JSON with no markdown fences and no extra prose:',
    '{"ghost":"...","options":[{"title":"...","tag":"...","prompt":"..."}]}',
    `3. "ghost": ONE single-line, natural, directly executable next user prompt (10-48 chars in Chinese or 5-16 words in English), phrased in first-person user voice as if typed into the input box.`,
    `4. "options": ${count} distinct branching choices representing genuinely different next moves (e.g. proceed/implement, audit/critique, pivot/simplify, wrap-up/verify).`,
    '   - "title": short button label (4-14 chars in Chinese, 2-4 words in English).',
    '   - "tag": 1-word category tag (e.g. 推进, 验收, 挑刺, 方案, 收口, 续行).',
    '   - "prompt": full ready-to-send user prompt (concise, concrete, referencing actual items from the conversation).',
    '5. Never fabricate file names, metrics, or facts not present in the snippet.',
  ].join('\n');
}

export function buildSuggestionUserInput({
  lastUserText = '',
  lastAssistantText = '',
  turnEndReason = 'stop',
  maxChars = 3200,
} = {}) {
  const userBudget = Math.floor(maxChars * 0.3);
  const assistantBudget = maxChars - userBudget;

  const trimTail = (text, budget) => {
    const clean = String(text || '').trim();
    if (clean.length <= budget) return clean;
    const headLen = Math.floor(budget * 0.35);
    const tailLen = budget - headLen - 16;
    return `${clean.slice(0, headLen)}\n...(omitted)...\n${clean.slice(-tailLen)}`;
  };

  return [
    `[Turn end reason]: ${turnEndReason || 'stop'}`,
    '[Last user message]:',
    trimTail(lastUserText, userBudget) || '(none)',
    '',
    '[Last assistant reply]:',
    trimTail(lastAssistantText, assistantBudget) || '(empty)',
  ].join('\n');
}

function extractBalancedJson(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // 1. Direct JSON parse
  try {
    return JSON.parse(text);
  } catch {
    // fall through
  }

  // 2. Strip ```json ... ``` fence
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // fall through
    }
  }

  // 3. Scan for balanced outer `{ ... }`
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const candidate = text.slice(start, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          // Try stripping trailing commas before } or ]
          try {
            return JSON.parse(candidate.replace(/,\s*([}\]])/g, '$1'));
          } catch {
            return null;
          }
        }
      }
    }
  }
  return null;
}

export function parseLlmSuggestionResponse(rawText, meta = {}) {
  const parsed = extractBalancedJson(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const normalized = normalizeSuggestion(parsed, {
    ...meta,
    source: 'llm',
    refining: false,
  });

  if (!normalized.ghost && normalized.options.length === 0) {
    return null;
  }
  return normalized;
}
