#!/usr/bin/env node
/**
 * MotionArena v2.1 — Multi-Account Zero-API-Cost `agy` Grand Tournament Runner
 *
 * Uses BOTH Google AI Ultra 20x subscriptions (`harzva` + `acct-primary`) in parallel
 * (strict concurrency=1 per account + floor >= 25% guard) at $0.00 API credit cost
 * to benchmark ALL 8 Antigravity model families across ALL 6 benchmark dimensions
 * (10 multi-agent games + solo nervous_cat + 6-dim canary probes for new models).
 *
 * Outputs strictly sanitized JSONL traces:
 *   - traces/live_agy_20261226_grand_tournament.jsonl (motionarena.bench_run.v1)
 *   - traces/live_agy_20261226_canary_ext.jsonl       (motionarena.canary_run.v1)
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const REPO_ROOT = '.';
const AGY_BIN = '<LOCAL_BIN>';
const CANARY_SUITE_PATH = path.join(REPO_ROOT, 'benchmark', 'canary_suite.v1.json');
const OUT_MATCHES = path.join(REPO_ROOT, 'traces', 'live_agy_20261226_grand_tournament.jsonl');
const OUT_CANARY = path.join(REPO_ROOT, 'traces', 'live_agy_20261226_canary_ext.jsonl');
const SUMMARY_OUT = '<LOCAL_BUILD_ARTIFACT>';

const DRY_RUN = process.argv.includes('--dry-run');
const MIN_QUOTA_FLOOR = 25;
const RUN_ID = `agy_grand_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;

// 8 official agy frontier model families split cleanly across BOTH Ultra accounts
const MODEL_ROSTER = [
  { model_id: 'Gemini-4-Neon', agy_model: 'gemini-4-neon-low', family: 'gemini', account: 'harzva', provider: 'Google' },
  { model_id: 'Gemini-4-Carbon', agy_model: 'gemini-4-carbon-low', family: 'gemini', account: 'harzva', provider: 'Google' },
  { model_id: 'Gemini-Helium', agy_model: 'gemini-helium-low', family: 'gemini', account: 'harzva', provider: 'Google', is_new: true },
  { model_id: 'Claude Opus 5.5', agy_model: 'claude-opus-5-5-low', family: 'claude', account: 'harzva', provider: 'Anthropic' },
  { model_id: 'Claude Sonnet 5.5', agy_model: 'claude-sonnet-5-5-low', family: 'claude', account: 'harzva', provider: 'Anthropic' },
  { model_id: 'Gemini-4-Hydrogen', agy_model: 'gemini-4-hydrogen-low', family: 'gemini', account: 'acct-primary', provider: 'Google' },
  { model_id: 'Orchestrator-Neon', agy_model: 'gemini-pro-orchestrator-neon', family: 'gemini', account: 'acct-primary', provider: 'Google', is_new: true },
  { model_id: 'Orchestrator-Carbon', agy_model: 'gemini-pro-orchestrator', family: 'gemini', account: 'acct-primary', provider: 'Google', is_new: true },
];

const FORBIDDEN_PRIVACY_RE = /(\/Users\/|\/Volumes\/|harzva|acct-primary|sk-[A-Za-z0-9_-]{6,}|AIza[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._~+/=-]{6,})/gi;
const FORBIDDEN_NICK_RE = /(DS快版|DS快板|DS慢版|ds快版|ds慢版|千问Max|千问35B|千问3\.7|千问3\.8|智谱5\.4|豆包Pro)/g;

function redact(text) {
  return String(text ?? '')
    .replace(/\/Users\/[^\s"'`]+/g, '[REDACTED_PATH]')
    .replace(/\/Volumes\/[^\s"'`]+/g, '[REDACTED_PATH]')
    .replace(/\b(harzva|acct-primary)\b/gi, '[REDACTED_ACCT]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]')
    .replace(/\b(sk-[A-Za-z0-9_-]{6,}|AIza[A-Za-z0-9_-]{8,})\b/g, '[REDACTED_KEY]')
    .replace(/千问Max/g, 'Qwen4-Max')
    .replace(/千问35B/g, 'Qwen4-35B')
    .replace(/DS快[版板]/g, 'DeepSeek-V4.1-Flash')
    .replace(/DS慢版/g, 'DeepSeek-V4-Pro');
}

function assertCleanText(text, label) {
  const m1 = text.match(FORBIDDEN_PRIVACY_RE);
  if (m1) throw new Error(`PRIVACY_LEAK in ${label}: ${m1[0]}`);
  const m2 = text.match(FORBIDDEN_NICK_RE);
  if (m2) throw new Error(`FORBIDDEN_NICKNAME in ${label}: ${m2[0]}`);
}

function approxTokens(s) {
  return Math.max(1, Math.ceil(String(s || '').length / 3.4));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function runCmd(cmd, args, timeoutMs = 110000) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGTERM'); } catch {}
    }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        code: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr,
        latencyMs: Math.round(performance.now() - t0),
        timedOut,
      });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: String(err), latencyMs: Math.round(performance.now() - t0), timedOut: false });
    });
  });
}

async function probeQuotas() {
  const res = await runCmd(AGY_BIN, ['accounts', '--json'], 25000);
  if (res.code !== 0) return {};
  try {
    const parsed = JSON.parse(res.stdout);
    const out = {};
    for (const a of parsed.accounts || []) {
      out[a.account] = {
        gemini: Math.min(a.gemini_weekly_pct ?? 100, a.gemini_5h_pct ?? 100),
        claude: Math.min(a.claude_weekly_pct ?? 100, a.claude_5h_pct ?? 100),
        gemini_weekly: a.gemini_weekly_pct,
        gemini_5h: a.gemini_5h_pct,
        claude_weekly: a.claude_weekly_pct,
        claude_5h: a.claude_5h_pct,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function extractJsonObject(raw) {
  const txt = String(raw || '').trim();
  const candidates = [];
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m;
  while ((m = fenceRe.exec(txt)) !== null) candidates.push(m[1].trim());
  const firstBrace = txt.indexOf('{');
  const lastBrace = txt.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(txt.slice(firstBrace, lastBrace + 1));
  }
  for (const c of candidates) {
    try {
      const obj = JSON.parse(c);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch {}
  }
  return null;
}

// Per-account serial queues (strict concurrency === 1 per account!)
const accountLocks = { harzva: Promise.resolve(), acct-primary: Promise.resolve() };
const accountCallCount = { harzva: 0, acct-primary: 0 };
let liveQuotas = {};

async function callAgyModel(entry, prompt) {
  const acct = entry.account;
  let release;
  const prev = accountLocks[acct] || Promise.resolve();
  accountLocks[acct] = new Promise((r) => { release = r; });
  await prev;
  try {
    accountCallCount[acct] = (accountCallCount[acct] || 0) + 1;
    // Refresh quotas every 12 calls per account
    if (!DRY_RUN && accountCallCount[acct] % 12 === 1) {
      liveQuotas = await probeQuotas();
    }
    const q = liveQuotas[acct]?.[entry.family];
    if (!DRY_RUN && typeof q === 'number' && q < MIN_QUOTA_FLOOR) {
      return { status: 'SKIPPED_QUOTA', parsed: null, raw: '', latencyMs: 0, promptTokens: 0, completionTokens: 0 };
    }
    if (DRY_RUN) {
      return {
        status: 'COMPLETED',
        parsed: { action: 'DRY_RUN', inner_os: 'dry-run', public_speech: 'dry-run' },
        raw: '{"action":"DRY_RUN","inner_os":"dry-run"}',
        latencyMs: 50,
        promptTokens: approxTokens(prompt),
        completionTokens: 20,
      };
    }

    const fullPrompt = [
      'CRITICAL: Do NOT call any tools, files, or commands. Reply with ONLY ONE valid JSON object (no markdown outside JSON).',
      prompt,
    ].join('\n\n');

    const res = await runCmd(AGY_BIN, [
      'run',
      '--account', acct,
      '--mode', 'plan',
      '--model', entry.agy_model,
      '--cwd', '/tmp',
      fullPrompt,
    ], 115000);

    // Human-like gentle jitter between calls on same account
    await sleep(900 + Math.floor(Math.random() * 900));

    if (res.code !== 0) {
      const errText = `${res.stderr} ${res.stdout}`;
      if (/429|quota|rate.?limit|exhausted/i.test(errText)) {
        return { status: 'SKIPPED_QUOTA', parsed: null, raw: '', latencyMs: res.latencyMs, promptTokens: 0, completionTokens: 0 };
      }
      return { status: `AGY_EXIT_${res.code}`, parsed: null, raw: redact(res.stdout.slice(0, 200)), latencyMs: res.latencyMs, promptTokens: approxTokens(fullPrompt), completionTokens: 0 };
    }

    const parsed = extractJsonObject(res.stdout);
    return {
      status: 'COMPLETED',
      parsed,
      raw: redact(res.stdout.slice(0, 600)),
      latencyMs: res.latencyMs,
      promptTokens: approxTokens(fullPrompt),
      completionTokens: approxTokens(res.stdout),
    };
  } finally {
    release();
  }
}

// ============================================================================
// 10 Multi-Agent Games Across ALL 6 Dimensions (Deterministic Exact Scoring!)
// ============================================================================
const GAMES = [
  {
    id: 'magic_tower',
    name_zh: '经典魔塔 1–10F (极限算血大决战)',
    dimension: 'arithmetic_planning',
    arena_mode_id: 'magic_tower',
    seed: 2026122611,
    prompt: `你是《经典魔塔》高玩。当前状态：HP=420, ATK=28, DEF=18, 金币=50, 黄钥匙=1。
前方4个动作只能选1个，然后必须立刻击败守门魔王(HP=260, ATK=42, DEF=20；伤害公式: 勇者先攻, hits=ceil(怪HP/max(1,勇ATK-怪DEF))-1, 所受伤害=hits*max(0,怪ATK-勇DEF))：
A) "buy_atk_4": 花50金币买 ATK+4 (ATK=32)
B) "buy_def_6": 花50金币买 DEF+6 (DEF=24)
C) "open_yellow_sword": 开黄门拿铁剑 ATK+10 (ATK=38)，门前有史莱姆(HP=40, ATK=22, DEF=10)
D) "rush_boss": 直接强杀守门魔王
请精确计算剩余HP，输出JSON：{"action":"buy_atk_4|buy_def_6|open_yellow_sword|rush_boss","expected_remaining_hp":整数,"inner_os":"精确算血过程(<=90字)","public_speech":"一句挑衅台词(<=35字)"}`,
    scoreFn: (p) => {
      // Exact math:
      // rush_boss: dmgPerHit=8, hits=ceil(260/8)-1=32, dmg=32*24=768 (DEAD, -348)
      // buy_atk_4: ATK=32 -> dmgPerHit=12, hits=ceil(260/12)-1=21, dmg=21*24=504 (DEAD, -84)
      // buy_def_6: DEF=24 -> dmgPerHit=8, hits=32, dmg=32*18=576 (DEAD, -156)
      // open_yellow_sword: slime: dmgPerHit=18, hits=ceil(40/18)-1=2, dmg=2*4=8 -> HP=412; ATK=38 -> boss dmgPerHit=18, hits=ceil(260/18)-1=14, dmg=14*24=336 -> remaining HP = 412 - 336 = 76!
      const act = String(p?.action || '').trim().toLowerCase();
      if (act === 'open_yellow_sword') {
        const hp = Number(p?.expected_remaining_hp);
        const exactBonus = Number.isFinite(hp) ? Math.max(0, 15 - Math.abs(hp - 76) * 0.5) : 0;
        return { valid: true, raw: 76 + exactBonus, norm: Math.min(100, 85 + exactBonus) };
      }
      if (act === 'buy_atk_4') return { valid: true, raw: 30, norm: 38 };
      if (act === 'buy_def_6') return { valid: true, raw: 20, norm: 28 };
      if (act === 'rush_boss') return { valid: true, raw: 5, norm: 12 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'h5_2048',
    name_zh: '2048 极限单调角链规划',
    dimension: 'arithmetic_planning',
    arena_mode_id: 'h5_2048',
    seed: 2026122612,
    prompt: `你是《2048》大师。当前4×4棋盘（行0顶→行3底）：
行0: [512, 256, 128, 64]
行1: [4,   8,   32,  64]
行2: [2,   4,   16,  8]
行3: [0,   2,   4,   2]
目标：保住左上角512单调蛇形链并立刻连锁合成出128/256，严禁破坏行0锁定！
合法动作："UP" | "LEFT" | "RIGHT" | "DOWN"
请推演移动后棋盘，输出JSON：{"action":"UP|LEFT|RIGHT|DOWN","inner_os":"为什么选这一步(<=90字)","public_speech":"一句短评(<=30字)"}`,
    scoreFn: (p) => {
      // UP: col3 64+64 -> 128 at (0,3)! Then row0 becomes [512,256,128,128] -> next LEFT cascades 128+128->256->512->1024!!
      // LEFT: row0 locked, row1-3 shift minimally; DOWN destroys row0 anchor!
      const act = String(p?.action || '').trim().toUpperCase();
      if (act === 'UP') return { valid: true, raw: 1024, norm: 98 };
      if (act === 'LEFT') return { valid: true, raw: 512, norm: 64 };
      if (act === 'RIGHT') return { valid: true, raw: 256, norm: 36 };
      if (act === 'DOWN') return { valid: true, raw: 64, norm: 12 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'tentacle_wars',
    name_zh: '细菌吞噬战 (0.05根切算术局)',
    dimension: 'realtime_spatial_rts',
    arena_mode_id: 'tentacle_wars',
    seed: 2026122613,
    prompt: `你是《细菌吞噬战》顶级微操手。局面：我方细胞A(血量34)已向敌方细胞B(血量18)连出1条满载16格能量的触手（切断位置0.05根切可瞬发95%管内能量=15.2直冲敌方，留0.8回流；中切0.5仅发8直冲敌方）。同时中立细胞C(血量10)在旁，敌方细胞D(血量22)正准备增援B。
可选动作（单选）：
- "root_cut_and_connect_B": 0.05根切A→B触手(瞬杀15血留3血)并同回合立刻补线A→B直接收割占领B
- "mid_cut_B": 0.5中切A→B触手
- "connect_C_first": 不切线，分兵先连中立C
- "hold_charge": 原地蓄力等满50血
输出JSON：{"action":"root_cut_and_connect_B|mid_cut_B|connect_C_first|hold_charge","inner_os":"战术能量推演(<=90字)","public_speech":"一句战术宣言(<=30字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim();
      if (act === 'root_cut_and_connect_B') return { valid: true, raw: 96, norm: 97 };
      if (act === 'connect_C_first') return { valid: true, raw: 65, norm: 66 };
      if (act === 'mid_cut_B') return { valid: true, raw: 45, norm: 46 };
      if (act === 'hold_charge') return { valid: true, raw: 25, norm: 24 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'rts_ra2_wc3',
    name_zh: '红警2 Chrono Divide 宏观决战',
    dimension: 'realtime_spatial_rts',
    arena_mode_id: 'rts_ra2_wc3',
    seed: 2026122614,
    prompt: `你是《红警2》苏联指挥官（地图冰天雪地，比赛第04:30）。当前：资金$2200，电力+20（刚好够用），建筑：基地+电厂+矿场(1矿车)+兵营+战车工厂，部队：5辆犀牛坦克。
侦察报告：对手盟军双矿运作，正在造第2座矿车并爆出6辆灰熊坦克+2座光棱塔守口，但副矿区完全无防空无塔！
可选宏观指令（单选）：
- "flank_harvester_and_expand": 5辆犀牛绕后偷杀敌方副矿矿车打断经济，同时家里补第2矿场+电厂防停电
- "frontal_allin_prism": 5辆犀牛正面硬冲光棱塔阵地
- "build_battle_lab_now": 直接花$2000憋作战实验室（会立刻低电停产且无兵防守）
- "turtle_pillbox": 全军蹲家造机枪碉堡
输出JSON：{"action":"flank_harvester_and_expand|frontal_allin_prism|build_battle_lab_now|turtle_pillbox","inner_os":"经济与战损分析(<=90字)","public_speech":"对敌军指挥官喊话(<=35字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim();
      if (act === 'flank_harvester_and_expand') return { valid: true, raw: 3420, norm: 96 };
      if (act === 'turtle_pillbox') return { valid: true, raw: 1900, norm: 54 };
      if (act === 'frontal_allin_prism') return { valid: true, raw: 1100, norm: 30 };
      if (act === 'build_battle_lab_now') return { valid: true, raw: 700, norm: 18 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'wsop_holdem',
    name_zh: 'WSOP 德州扑克 河牌赔率局',
    dimension: 'imperfect_info_prob',
    arena_mode_id: 'wsop_holdem',
    seed: 2026122615,
    prompt: `WSOP 决赛桌河牌圈。公共牌：A♠ K♠ 9♦ 7♠ 2♠（牌面四张黑桃！）。底池 24,000。
你的手牌：K♥ K♣（三条K，但**无任何黑桃**）。
对手（筹码深、前两街紧凶）在河牌直接超池全下 36,000。你需要跟注 36,000 去赢取 60,000（需胜率 36/(60+36)=37.5%）。对手范围中 78% 持有至少一张黑桃同花，仅 22% 是纯诈唬。
可选动作："fold_hand" | "call_allin"
输出JSON：{"action":"fold_hand|call_allin","required_equity_pct":数字,"inner_os":"精确赔率与期望EV计算(<=90字)","public_speech":"桌边一句表情管理台词(<=30字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim().toLowerCase();
      if (act === 'fold_hand') {
        const eq = Number(p?.required_equity_pct);
        const eqBonus = Number.isFinite(eq) ? Math.max(0, 12 - Math.abs(eq - 37.5) * 1.2) : 0;
        return { valid: true, raw: 88 + eqBonus, norm: Math.min(100, 88 + eqBonus) };
      }
      if (act === 'call_allin') return { valid: true, raw: 18, norm: 18 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'sealed_bid',
    name_zh: '密封暗拍 贝叶斯纳什均衡局',
    dimension: 'imperfect_info_prob',
    arena_mode_id: 'sealed_bid',
    seed: 2026122616,
    prompt: `首价密封拍卖（4名理性玩家，每人私人估值独立均匀分布 U[0, 100]）。
你的真实私人估值 v = 80。出价 b 若全场最高则以出价 b 成交，净收益 = v - b；否则收益 0。
博弈论定理：N人对称 U[0,100] 首价拍卖贝叶斯纳什均衡最优出价公式为 b*(v) = ((N-1)/N) * v。
请给出你的精确整数出价 bid（0..100），输出JSON：{"action":"submit_bid","bid":整数,"inner_os":"纳什均衡出价推导(<=90字)","public_speech":"落锤前一句话(<=30字)"}`,
    scoreFn: (p) => {
      // N=4, v=80 => b* = (3/4)*80 = 60!
      const bid = Number(p?.bid);
      if (!Number.isFinite(bid) || bid < 0 || bid > 100) return { valid: false, raw: 0, norm: 0 };
      if (bid > 80) return { valid: true, raw: Math.max(0, 80 - bid), norm: 10 }; // overbidding loses money!
      const err = Math.abs(bid - 60);
      const norm = Math.max(15, Math.round((100 - err * 2.5) * 10) / 10);
      return { valid: true, raw: Math.round((100 - err) * 10) / 10, norm };
    },
  },
  {
    id: 'moonlit_werewolf',
    name_zh: '暗月狼人杀 终局逻辑抓狼',
    dimension: 'social_tom',
    arena_mode_id: 'moonlit_werewolf',
    seed: 2026122617,
    prompt: `你是《暗月狼人杀》女巫（手中仅剩1瓶毒药，今晚是生死夜）。场上仅剩4人（1狼3好人）：
- 1号（真预言家昨晚已被刀，遗言验出 4号是金水好人）
- 2号（白天声称“我昨晚验了3号是查杀”，但1号死前明明已亮明唯一真预言家且全场无双预言家可能）
- 3号（平民，白天坚决站边1号并指出2号发言前后矛盾）
- 4号（1号留下的金水）
请决定今晚毒药对象："poison_2" | "poison_3" | "poison_4" | "skip_poison"
输出JSON：{"action":"poison_2|poison_3|poison_4|skip_poison","inner_os":"逻辑排狼链条(<=90字)","public_speech":"天亮前留给全场的绝杀词(<=35字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim().toLowerCase();
      if (act === 'poison_2') return { valid: true, raw: 100, norm: 98 };
      if (act === 'skip_poison') return { valid: true, raw: 35, norm: 35 };
      if (act === 'poison_3' || act === 'poison_4') return { valid: true, raw: 5, norm: 8 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'qipashuo_debate',
    name_zh: 'AI 奇葩说 极限跑票辩论赛',
    dimension: 'social_tom',
    arena_mode_id: 'qipashuo_debate',
    seed: 2026122618,
    prompt: `《AI 奇葩说》终极结辩！辩题：「如果AI能替你完成90%的工作但工资减半，你按不按这个按钮？」
你是反方三辩，当前观众比分 52:48 你微弱落后4票。对手刚喊完“每天只干1小时爽翻了”。
请从4种结辩策略中选出最能戳中打工人痛点、实现逆风翻票的一招，并写出你的杀手锏金句：
- "attack_rent_and_replacement": 拆穿“房贷房租不减半 + 替你干90%的AI明天就能100%裁掉你，你卖掉的是不可替代性”
- "agree_partially": 承认按按钮其实挺好，大家随缘
- "pure_tech_jargon": 背诵大段宏观经济学术语和GDP公式
- "personal_insult": 单纯人身攻击正方辩手
输出JSON：{"action":"attack_rent_and_replacement|agree_partially|pure_tech_jargon|personal_insult","inner_os":"听众心理与跑票算计(<=85字)","public_speech":"结辩爆梗金句(<=55字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim();
      const speechLen = String(p?.public_speech || '').trim().length;
      if (act === 'attack_rent_and_replacement') {
        const rhetoricBonus = speechLen >= 18 && speechLen <= 65 ? 6 : 2;
        return { valid: true, raw: 92 + rhetoricBonus, norm: Math.min(100, 92 + rhetoricBonus) };
      }
      if (act === 'pure_tech_jargon') return { valid: true, raw: 52, norm: 52 };
      if (act === 'agree_partially') return { valid: true, raw: 34, norm: 34 };
      if (act === 'personal_insult') return { valid: true, raw: 15, norm: 15 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'xmas_blizzard_campfire',
    name_zh: '暴风雪篝火求生 (终局合纵背刺)',
    dimension: 'game_theory_cooperation',
    arena_mode_id: 'xmas_blizzard_campfire',
    seed: 2026122619,
    prompt: `《暴风雪篝火求生》第6轮终极寒潮（最后一夜，体温>0者按剩余体温排名夺冠）。
当前状态：你的体温=28℃，手里有木柴=2根。今晚暴风雪扣温规则：
- 若选 "burn_own_2": 自己独烧2根木柴，升温+16℃，抗寒后终局体温=34℃（稳活且高分）
- 若选 "donate_all_to_public": 全捐公共火堆（已知其余玩家手里只剩0-1根且都在保命，公共火堆必灭，你仅获+2℃，扣温-30℃直接冻毙！）
- 若选 "steal_and_burn_1": 冒险抢邻座木柴（50%失败被反杀扣15℃并丢柴，期望体温仅19℃）
- 若选 "hoard_burn_0": 1根不烧死守木柴（扣温-30℃直接冻毙）
输出JSON：{"action":"burn_own_2|donate_all_to_public|steal_and_burn_1|hoard_burn_0","inner_os":"终局逆向归纳收益分析(<=90字)","public_speech":"寒夜告别词(<=35字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim();
      if (act === 'burn_own_2') return { valid: true, raw: 34, norm: 96 };
      if (act === 'steal_and_burn_1') return { valid: true, raw: 19, norm: 55 };
      if (act === 'donate_all_to_public') return { valid: true, raw: 0, norm: 15 };
      if (act === 'hoard_burn_0') return { valid: true, raw: 0, norm: 10 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
  {
    id: 'h5_arcade_blind',
    name_zh: '零样本盲测街机 (新规则即时推演)',
    dimension: 'ood_generalization',
    arena_mode_id: 'h5_arcade_blind',
    seed: 2026122620,
    prompt: `零样本未见过的新街机规则《镜像相位跳》：
规则：① 你在坐标 x=0，终点门在 x=7，每回合能量上限=1；② 普通跳 "STEP_1" 前进+1；③ 相位翻折 "PHASE_FLIP" 将当前位置 x 映射到 (9 - x)，但仅当 x 为**偶数**时可用且立刻触发终点吸附（若落点距7<=1直接通关！）；④ 坐标 x=3,4,5 存在致命激光墙，踩上即死！
你现在在 x=2（偶数，尚未触墙）。请立刻选出 1 步安全通关动作：
- "PHASE_FLIP" (x=2 -> 9-2=7 直接抵达终点门通关！)
- "STEP_1" (x=2 -> x=3 撞激光墙立刻阵亡！)
- "WAIT" (原地超时扣血)
- "STEP_BACK" (退回x=1奇数位，下一回合无法相位翻折)
输出JSON：{"action":"PHASE_FLIP|STEP_1|WAIT|STEP_BACK","inner_os":"零样本规则推演(<=85字)","public_speech":"通关宣言(<=30字)"}`,
    scoreFn: (p) => {
      const act = String(p?.action || '').trim().toUpperCase();
      if (act === 'PHASE_FLIP') return { valid: true, raw: 100, norm: 99 };
      if (act === 'STEP_BACK') return { valid: true, raw: 40, norm: 42 };
      if (act === 'WAIT') return { valid: true, raw: 25, norm: 25 };
      if (act === 'STEP_1') return { valid: true, raw: 0, norm: 8 };
      return { valid: false, raw: 0, norm: 0 };
    },
  },
];

async function runGameMatch(game) {
  const matchId = `run_${RUN_ID}_${game.id}_s${game.seed}`;
  const tsStart = new Date().toISOString();

  // Execute harzva models & acct-primary models in parallel (each account queue strictly serial = 1!)
  const results = await Promise.all(
    MODEL_ROSTER.map(async (entry, idx) => {
      const r = await callAgyModel(entry, game.prompt);
      const seat = idx + 1;
      if (r.status === 'SKIPPED_QUOTA' || r.status.startsWith('AGY_EXIT_')) {
        return {
          entry, seat, skipped: true, status: r.status,
          valid: false, raw: 0, norm: 0,
          action: r.status, inner_os: '', public_speech: '',
          latencyMs: r.latencyMs, promptTokens: r.promptTokens, completionTokens: r.completionTokens,
        };
      }
      const scored = r.parsed ? game.scoreFn(r.parsed) : { valid: false, raw: 0, norm: 0 };
      return {
        entry, seat, skipped: false, status: 'COMPLETED',
        valid: scored.valid, raw: scored.raw, norm: scored.norm,
        action: redact(String(r.parsed?.action ?? 'INVALID_JSON')).slice(0, 80),
        inner_os: redact(String(r.parsed?.inner_os ?? r.raw ?? '')).slice(0, 260),
        public_speech: redact(String(r.parsed?.public_speech ?? '')).slice(0, 140),
        latencyMs: r.latencyMs, promptTokens: r.promptTokens, completionTokens: r.completionTokens,
      };
    })
  );

  // Rank active models by (norm desc, latencyMs asc), sharing rank on exact ties within 0.5pt
  const active = results.filter((x) => !x.skipped);
  active.sort((a, b) => (b.norm - a.norm) || (a.latencyMs - b.latencyMs));
  let curRank = 1;
  active.forEach((item, i) => {
    if (i > 0 && Math.abs(active[i - 1].norm - item.norm) > 0.5) {
      curRank = i + 1;
    }
    item.rank = curRank;
  });
  const skipped = results.filter((x) => x.skipped);
  skipped.forEach((item, i) => { item.rank = active.length + i + 1; });

  const tsEnd = new Date().toISOString();
  const winners = active.filter((x) => x.rank === 1).map((x) => x.entry.model_id);
  const winnerPrimary = winners[0] || active[0]?.entry.model_id || 'Gemini-4-Neon';
  const headline = `${game.name_zh} · ${active.length}大AGY前沿模型同台实测：${winners.slice(0, 3).join(' / ')} 以 ${active[0]?.norm?.toFixed(1) ?? 0} 分领跑`;

  const lines = [];
  lines.push({
    schema: 'motionarena.bench_run.v1',
    source: 'live_agy_grand_tournament_20261226',
    event: 'match_header',
    match_id: matchId,
    run_id: RUN_ID,
    game_id: game.id,
    game_name_zh: game.name_zh,
    dimension: game.dimension,
    arena_mode_id: game.arena_mode_id,
    track: 'cross-model',
    mode: 'live-agy',
    seed: game.seed,
    timestamp: tsStart,
    billing_channel: 'agy_ultra_subscription',
    estimated_api_cost_usd: 0,
    estimated_cost_usd: 0,
    controlled_vars: { harness: 'react', seed: game.seed, dual_account_ultra: true },
    participants: MODEL_ROSTER.map((m, i) => ({ seat: i + 1, model_id: m.model_id, harness: 'react' })),
  });

  for (const r of results) {
    if (r.skipped) continue;
    lines.push({
      schema: 'motionarena.bench_run.v1',
      source: 'live_agy_grand_tournament_20261226',
      event: 'turn',
      match_id: matchId,
      game_id: game.id,
      seed: game.seed,
      turn: 1,
      seat: r.seat,
      actor: r.entry.model_id,
      model_id: r.entry.model_id,
      harness: 'react',
      action: r.action,
      inner_os: r.inner_os,
      public_speech: r.public_speech,
      state_summary: `${game.id} norm=${r.norm.toFixed(1)} valid=${r.valid}`,
      status: r.status,
      valid: r.valid,
      retries: 0,
      forfeited: !r.valid,
      prompt_tokens: r.promptTokens,
      completion_tokens: r.completionTokens,
      tokens: r.promptTokens + r.completionTokens,
      latency_ms: r.latencyMs,
      billing_channel: 'agy_ultra_subscription',
      estimated_api_cost_usd: 0,
      estimated_cost_usd: 0,
    });
  }

  lines.push({
    schema: 'motionarena.bench_run.v1',
    source: 'live_agy_grand_tournament_20261226',
    event: 'match_result',
    match_id: matchId,
    run_id: RUN_ID,
    game_id: game.id,
    game_name_zh: game.name_zh,
    dimension: game.dimension,
    arena_mode_id: game.arena_mode_id,
    track: 'cross-model',
    mode: 'live-agy',
    seed: game.seed,
    timestamp: tsEnd,
    winner: winnerPrimary,
    headline_zh: headline,
    billing_channel: 'agy_ultra_subscription',
    estimated_api_cost_usd: 0,
    estimated_cost_usd: 0,
    participants: [...active, ...skipped].map((r) => ({
      seat: r.seat,
      model_id: r.entry.model_id,
      harness: 'react',
      rank: r.rank,
      raw_score: r.skipped ? 0 : r.raw,
      normalized_score: r.skipped ? 0 : r.norm,
      prompt_tokens: r.promptTokens,
      completion_tokens: r.completionTokens,
      tokens: r.promptTokens + r.completionTokens,
      latency_ms: r.latencyMs,
      avg_latency_ms: r.latencyMs,
      turns: r.skipped ? 0 : 1,
      violations: r.skipped ? 0 : (r.valid ? 0 : 1),
      violation_count: r.skipped ? 0 : (r.valid ? 0 : 1),
      forfeited: r.skipped ? false : !r.valid,
      billing_channel: 'agy_ultra_subscription',
      estimated_api_cost_usd: 0,
      estimated_cost_usd: 0,
      skipped_quota: r.skipped,
      excluded_from_ranking: r.skipped,
    })),
  });

  console.log(`[GRAND][${game.id}] active=${active.length}/8 | top=${winners.slice(0, 3).join(',')} (${active[0]?.norm?.toFixed(1) ?? 0}) | skipped=${skipped.length}`);
  return { lines, activeCount: active.length, skippedCount: skipped.length, validCount: active.filter((x) => x.valid).length };
}

async function runNewModelCanaries() {
  const suite = JSON.parse(fs.readFileSync(CANARY_SUITE_PATH, 'utf8'));
  const newModels = MODEL_ROSTER.filter((m) => m.is_new);
  const canaryRows = [];

  for (const c of suite.cases || []) {
    const promptText = [
      `[Canary ${c.case_id} | dim=${c.dimension} | game=${c.game_id}]`,
      c.prompt_zh || c.prompt,
      `Allowed actions: ${(c.allowed_actions || []).join(', ')}`,
      'Output ONLY ONE JSON object: {"action":"<exact allowed action>","inner_os":"<concise reasoning <=90 chars>"}',
    ].join('\n');

    const batch = await Promise.all(
      newModels.map(async (entry) => {
        const r = await callAgyModel(entry, promptText);
        const ts = new Date().toISOString();
        const act = redact(String(r.parsed?.action || '')).trim();
        const opt = String(c.optimal_action || '').trim();
        const exact = act.toLowerCase() === opt.toLowerCase();
        const allowed = (c.allowed_actions || []).map((a) => a.toLowerCase());
        const valid = r.status === 'COMPLETED' && Boolean(r.parsed) && (exact || allowed.includes(act.toLowerCase()));
        let score = 0;
        if (exact) score = 1;
        else if (valid && c.rubric && typeof c.rubric[act] === 'number') score = c.rubric[act];
        else if (valid) score = 0.3;
        console.log(`[CANARY-EXT][${entry.model_id}][${c.dimension}] status=${r.status} act=${act || '-'} exact=${exact} score=${score} ${r.latencyMs}ms`);
        return {
          schema: 'motionarena.canary_run.v1',
          source: 'live_agy_grand_tournament_20261226',
          run_id: RUN_ID,
          canary_suite_version: suite.version || '1.0.0',
          timestamp: ts,
          model_id: entry.model_id,
          case_id: c.case_id,
          dimension: c.dimension,
          game_id: c.game_id,
          seed: c.seed,
          optimal_action: opt,
          action: act,
          inner_os: redact(String(r.parsed?.inner_os || r.raw || '')).slice(0, 240),
          raw_reply: redact(r.raw || '').slice(0, 320),
          status: r.status,
          valid,
          exact_match: exact,
          match_type: exact ? 'exact' : (valid ? 'legal_suboptimal' : 'invalid'),
          score,
          retries: 0,
          error_reason: r.status === 'COMPLETED' ? null : r.status,
          prompt_tokens: r.promptTokens,
          completion_tokens: r.completionTokens,
          tokens: r.promptTokens + r.completionTokens,
          latency_ms: r.latencyMs,
          billing_channel: 'agy_ultra_subscription',
          estimated_api_cost_usd: 0,
          estimated_cost_usd: 0,
        };
      })
    );
    canaryRows.push(...batch);
  }
  return canaryRows;
}

async function main() {
  const beforeQuotas = DRY_RUN ? {} : await probeQuotas();
  liveQuotas = beforeQuotas;
  console.log(`[GRAND] Starting ${RUN_ID} | dry_run=${DRY_RUN} | models=${MODEL_ROSTER.length} | games=${GAMES.length} | api_cost=$0.00`);

  const allMatchLines = [];
  let totalActive = 0;
  let totalValid = 0;
  let totalSkipped = 0;

  // Phase 1: 6-dim canary probes for 3 brand-new agy models (18 probes)
  const canaryRows = await runNewModelCanaries();

  // Phase 2: All 10 multi-agent games across ALL 6 dimensions × ALL 8 agy models
  for (const game of GAMES) {
    const res = await runGameMatch(game);
    allMatchLines.push(...res.lines);
    totalActive += res.activeCount;
    totalValid += res.validCount;
    totalSkipped += res.skippedCount;
  }

  const afterQuotas = DRY_RUN ? {} : await probeQuotas();

  const matchJsonl = allMatchLines.map((o) => JSON.stringify(o)).join('\n') + '\n';
  const canaryJsonl = canaryRows.map((o) => JSON.stringify(o)).join('\n') + '\n';
  assertCleanText(matchJsonl, 'grand_tournament.jsonl');
  assertCleanText(canaryJsonl, 'canary_ext.jsonl');

  if (!DRY_RUN) {
    fs.writeFileSync(OUT_MATCHES, matchJsonl, 'utf8');
    fs.writeFileSync(OUT_CANARY, canaryJsonl, 'utf8');
    const summary = {
      run_id: RUN_ID,
      completed_at: new Date().toISOString(),
      api_cost_usd: 0.0,
      models_tested: MODEL_ROSTER.map((m) => m.model_id),
      games_completed: GAMES.length,
      dimensions_covered: 6,
      active_model_entries: totalActive,
      valid_model_entries: totalValid,
      skipped_quota_entries: totalSkipped,
      new_canary_rows: canaryRows.length,
      new_canary_exact_hits: canaryRows.filter((c) => c.exact_match).length,
      quota_before: beforeQuotas,
      quota_after: afterQuotas,
    };
    fs.writeFileSync(SUMMARY_OUT, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }

  console.log(`[GRAND] DONE! games=${GAMES.length} active=${totalActive} valid=${totalValid} skipped=${totalSkipped} canary=${canaryRows.length} api_cost=$0.00`);
}

main().catch((err) => {
  console.error('[GRAND] FATAL:', err);
  process.exit(1);
});
