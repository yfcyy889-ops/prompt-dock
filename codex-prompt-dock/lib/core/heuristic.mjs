/**
 * Stage 1 (0ms local heuristic engine) for Prompt Dock Hybrid Mode.
 * Extracts immediate ghost text + tavern-style branching choices directly from
 * the completed turn's assistant/user text and termination reason — zero API
 * cost, zero blocking latency, works offline.
 */

import { normalizeSuggestion } from './schema.mjs';

function detectLanguage(text) {
  const sample = String(text || '');
  const cjkCount = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinCount = (sample.match(/[A-Za-z]/g) || []).length;
  if (cjkCount >= 6 || (cjkCount > 0 && cjkCount * 3 >= latinCount)) return 'zh';
  return 'en';
}

function stripMarkdownDecor(line) {
  return String(line || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^\s*(?:[-*+•]|(?:\d+[.)、])|(?:[A-Da-d][.)、])|(?:方案\s*[A-D1-4][：:.]?)|(?:选项\s*[A-D1-4][：:.]?))\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactTitle(text, maxChars = 18) {
  const clean = stripMarkdownDecor(text).replace(/[：:。！？!?，,；;]+$/, '');
  const split = clean.split(/[：:—–\-（(]/)[0]?.trim() || clean;
  if (split.length <= maxChars) return split;
  return `${split.slice(0, maxChars - 1)}…`;
}

/**
 * Extract explicit next-step / branch options if the assistant ended with a
 * numbered list, A/B/C plan list, or "下一步 / 选项 / Next steps" section.
 */
function extractExplicitOptions(assistantText, lang) {
  if (!assistantText) return [];
  // Strip fenced code blocks (including truncated unclosed fences) before scanning for lists
  const withoutCode = String(assistantText).replace(/```[\s\S]*?(?:```|$)/g, '\n');
  const lines = withoutCode.replace(/\r\n?/g, '\n').split('\n');
  const tailLines = lines.slice(-45);

  // Locate a tail cue section if present
  const cueRe = /(?:下一步|接下来|选项|方案|可以选|建议|请问|你想|哪[个种条]|next\s*step|option|choose|would you like|which approach)/i;
  let startIdx = -1;
  for (let i = tailLines.length - 1; i >= 0; i -= 1) {
    if (cueRe.test(tailLines[i])) {
      startIdx = i;
      break;
    }
  }

  const scanLines = startIdx >= 0 ? tailLines.slice(startIdx) : tailLines.slice(-16);
  const bulletRe = /^\s*(?:(?:\d+[.)、])|(?:[A-Da-d][.)、])|(?:[-*+•]\s+)|(?:方案\s*[A-D1-4])|(?:选项\s*[A-D1-4]))/;
  const extracted = [];

  for (const rawLine of scanLines) {
    if (!bulletRe.test(rawLine)) continue;
    const cleaned = stripMarkdownDecor(rawLine);
    if (cleaned.length < 4 || cleaned.length > 180) continue;
    if (/^(?:https?:\/\/|file:\/\/)/i.test(cleaned)) continue;
    extracted.push(cleaned);
    if (extracted.length >= 4) break;
  }

  if (extracted.length < 2) return [];

  return extracted.map((item, idx) => {
    const title = compactTitle(item, lang === 'zh' ? 16 : 26);
    const prompt = lang === 'zh'
      ? (item.length <= 42 ? `按这个继续：${item}` : `就按这个方向执行：${item.slice(0, 120)}`)
      : (item.length <= 60 ? `Proceed with: ${item}` : `Go with this direction: ${item.slice(0, 120)}`);
    return {
      id: `ext-${idx + 1}`,
      title,
      tag: lang === 'zh' ? `选项 ${idx + 1}` : `Opt ${idx + 1}`,
      prompt,
    };
  });
}

function classifyContext(assistantText, lastUserText, turnEndReason) {
  const combined = `${lastUserText || ''}\n${assistantText || ''}`;
  const reason = String(turnEndReason || '').toLowerCase();

  if (reason.includes('max') || reason.includes('length')) return 'truncated';
  if (reason.includes('error') || reason.includes('fail') || /(?:报错|错误|异常|失败|崩溃|超时|卡住|failed|exception|traceback|timeout|crash|exit code [1-9])/i.test(assistantText || '')) {
    return 'error';
  }
  if (/(?:方案|设计|架构|对比|选哪|是否|确认|plan|proposal|trade-?off|which option|\?|？)/i.test((assistantText || '').slice(-500))) {
    return 'decision';
  }
  if (/(?:已修改|已创建|已完成|实现|写入|编辑|patched|edited|created|implemented|commit|diff|测试通过|tests?\s+pass)/i.test(combined)) {
    return 'code_done';
  }
  return 'general';
}

function buildContextTemplates(kind, lang) {
  if (lang === 'en') {
    switch (kind) {
      case 'truncated':
        return {
          ghost: 'Continue from where you stopped without repeating previous output',
          options: [
            { id: 'c1', title: 'Continue seamlessly', tag: 'Resume', prompt: 'Continue from where you stopped without repeating previous output.' },
            { id: 'c2', title: 'Summarize remaining', tag: 'Brief', prompt: 'Summarize the remaining part concisely in bullet points.' },
            { id: 'c3', title: 'Verify current state', tag: 'Check', prompt: 'Check the current workspace state and confirm nothing is half-written.' },
          ],
        };
      case 'error':
        return {
          ghost: 'Root-cause this error and apply the minimal safe fix',
          options: [
            { id: 'e1', title: 'Fix root cause', tag: 'Fix', prompt: 'Diagnose the root cause of this error, apply a clean fix, and re-run the failing check.' },
            { id: 'e2', title: 'Explain why first', tag: 'Analyze', prompt: 'Explain the exact root cause and two fix options before editing files.' },
            { id: 'e3', title: 'Add regression test', tag: 'Test', prompt: 'Write a regression test reproducing this failure first, then fix it.' },
          ],
        };
      case 'decision':
        return {
          ghost: 'Go with the recommended option and implement the MVP first',
          options: [
            { id: 'd1', title: 'Build recommended MVP', tag: 'Execute', prompt: 'Go with the recommended option and build a clean working MVP now.' },
            { id: 'd2', title: 'Stress-test trade-offs', tag: 'Critique', prompt: 'Challenge the assumptions and list hidden risks or edge cases for each option.' },
            { id: 'd3', title: 'Simpler alternative', tag: 'Simplify', prompt: 'Propose a leaner version with half the complexity and zero extra dependencies.' },
          ],
        };
      case 'code_done':
        return {
          ghost: 'Run the test suite and check for edge cases or blind spots',
          options: [
            { id: 'k1', title: 'Run tests & checks', tag: 'Verify', prompt: 'Run all relevant unit tests and static checks, and report the exact output.' },
            { id: 'k2', title: 'Adversarial review', tag: 'Review', prompt: 'Critically review the changes for edge cases, silent failures, and regressions.' },
            { id: 'k3', title: 'Polish & refine UX', tag: 'Polish', prompt: 'Refine ergonomics and visual polish without breaking existing behavior.' },
            { id: 'k4', title: 'Prepare handoff', tag: 'Summary', prompt: 'Summarize what changed, what was tested, and what still needs manual verification.' },
          ],
        };
      default:
        return {
          ghost: 'Continue to the next concrete step',
          options: [
            { id: 'g1', title: 'Continue next step', tag: 'Next', prompt: 'Continue to the next concrete step.' },
            { id: 'g2', title: 'Check blind spots', tag: 'Audit', prompt: 'Check for edge cases, missing assumptions, or unverified points.' },
            { id: 'g3', title: 'Turn into action plan', tag: 'Plan', prompt: 'Turn this into a concise step-by-step execution checklist.' },
          ],
        };
    }
  }

  switch (kind) {
    case 'truncated':
      return {
        ghost: '接着刚才中断的地方继续，不要重复前面内容',
        options: [
          { id: 'c1', title: '无缝接着写', tag: '续行', prompt: '接着刚才中断的地方继续，不要重复前面已经输出的内容。' },
          { id: 'c2', title: '精简收尾', tag: '速览', prompt: '用简洁要点把剩余未讲完的部分直接收尾。' },
          { id: 'c3', title: '核对残留状态', tag: '检查', prompt: '检查当前文件或命令是否有半截未写完的残留状态。' },
        ],
      };
    case 'error':
      return {
        ghost: '定位根因并做最小化修复，然后重跑验证',
        options: [
          { id: 'e1', title: '定位根因并修复', tag: '排障', prompt: '定位这个报错的根本原因，做最小化修复并重跑验证。' },
          { id: 'e2', title: '先讲原因别改', tag: '分析', prompt: '先别改代码，解释清楚报错根因和两种修复方案再等我拍板。' },
          { id: 'e3', title: '补负向回归测试', tag: '测试', prompt: '先写一条能稳定复现该问题的负向测试，再修复并通过测试。' },
          { id: 'e4', title: '换备选路线', tag: '绕开', prompt: '如果当前路径受阻，给我一个更稳妥的备选方案。' },
        ],
      };
    case 'decision':
      return {
        ghost: '按推荐方案直接开做第一版可用原型',
        options: [
          { id: 'd1', title: '按推荐直接开做', tag: '执行', prompt: '就按你最推荐的方案直接开始实现第一版可用原型。' },
          { id: 'd2', title: '细挖风险与盲区', tag: '挑刺', prompt: '先别急着动手，把这几个方案的暗坑、边界和长期维护成本挑出来讲透。' },
          { id: 'd3', title: '给更轻量精简版', tag: '极简', prompt: '有没有复杂度减半、零额外依赖的更轻量落地做法？' },
          { id: 'd4', title: '把细节先定死', tag: '细化', prompt: '把交互细节、数据结构和文件清单先列成明确规格再开工。' },
        ],
      };
    case 'code_done':
      return {
        ghost: '跑一遍测试并自查有没有边界漏洞或未验项',
        options: [
          { id: 'k1', title: '跑全量测试验证', tag: '验收', prompt: '运行全部相关单测与静态检查，分清已实测证据和未验实机项。' },
          { id: 'k2', title: '独立挑刺查盲区', tag: '复核', prompt: '跳出刚才思路独立复核一遍：有没有边界漏判、静默吞错或兼容隐患？' },
          { id: 'k3', title: '继续打磨体验', tag: '优化', prompt: '再打磨一下交互顺手度和边界体验，保持现有功能零回退。' },
          { id: 'k4', title: '整理阶段交接', tag: '收口', prompt: '汇总本次改动文件、实测结果、残余盲区与下一步建议。' },
        ],
      };
    default:
      return {
        ghost: '按这个方向继续推进下一步',
        options: [
          { id: 'g1', title: '继续推进下一步', tag: '推进', prompt: '按这个方向继续推进下一步。' },
          { id: 'g2', title: '挑刺检查盲区', tag: '核查', prompt: '没问题了吗？帮我排查一下遗漏前提、边界情况和潜在风险。' },
          { id: 'g3', title: '落成可执行清单', tag: '落地', prompt: '把刚才的内容整理成可直接执行的具体步骤与文件清单。' },
          { id: 'g4', title: '换个思路对比', tag: '发散', prompt: '换一个不同视角，有没有更直接、更省事的做法？' },
        ],
      };
  }
}

export function extractHeuristicSuggestions({
  sessionId = '',
  turn = 0,
  lastUserText = '',
  lastAssistantText = '',
  turnEndReason = 'stop',
  maxChoices = 4,
  revision = 1,
  refining = false,
} = {}) {
  const lang = detectLanguage(`${lastAssistantText}\n${lastUserText}`);
  const kind = classifyContext(lastAssistantText, lastUserText, turnEndReason);
  const explicit = extractExplicitOptions(lastAssistantText, lang);
  const template = buildContextTemplates(kind, lang);

  let options;
  let ghost;

  if (explicit.length >= 2) {
    // Combine extracted turn-specific choices with 1 complementary audit/critique choice
    const combined = [...explicit];
    const fallbackComplement = template.options.find(
      (opt) => !combined.some((c) => c.prompt === opt.prompt),
    );
    if (fallbackComplement && combined.length < maxChoices) {
      combined.push(fallbackComplement);
    }
    options = combined.slice(0, maxChoices);
    ghost = options[0].prompt;
  } else {
    options = template.options.slice(0, maxChoices);
    ghost = template.ghost;
  }

  return normalizeSuggestion(
    { ghost, options },
    {
      sessionId,
      turn,
      source: 'heuristic',
      refining,
      revision,
      model: '',
    },
  );
}
