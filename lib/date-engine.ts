// lib/date-engine.ts
// 约会对話引擎。解析流程照抄 lib/game-engine.ts（绑定 → 配置 → 预设 → 正则 → sendLLMRequest），
// 只把组提示词换成约会专用的 system 提示（组装器是聊天专用的，不适合约会场景，故直接组装消息）。
import { loadCharacters } from "./character-storage";
import type { Character } from "./character-types";
import { ChatEngineError, sendLLMRequest } from "./chat-engine";
import type { LLMMessage } from "./llm-prompt-assembler";
import {
  loadApiConfigs,
  loadBindingConfig,
  loadPresets,
  loadRegexes,
  resolveBinding,
  resolveUserIdentity,
} from "./settings-storage";
import type { ApiConfig, PresetConfig, RegexConfig } from "./settings-types";
import { getDateSpot } from "./date-spots";

const DATE_BINDING_APP_ID = "date";

type DateConfigs = {
  character: Character;
  apiConfig: ApiConfig;
  preset: PresetConfig | null;
  regexes: RegexConfig[];
};

function resolveDateConfigs(characterId: string): DateConfigs {
  const character = loadCharacters().find(item => item.id === characterId);
  if (!character) throw new ChatEngineError(`Character not found: ${characterId}`);

  const bindings = loadBindingConfig();
  const activeSlot = resolveBinding(bindings, characterId, DATE_BINDING_APP_ID);
  if (!activeSlot.apiConfigId) {
    throw new ChatEngineError(`No API Configuration bound for ${character.name}. Please go to Settings -> 绑定管理 -> 约会 to assign one.`);
  }
  const apiConfig = loadApiConfigs().find(config => config.id === activeSlot.apiConfigId);
  if (!apiConfig) throw new ChatEngineError(`API Configuration not found for ${character.name}.`);

  const presets = loadPresets();
  let preset = activeSlot.presetId ? presets.find(item => item.id === activeSlot.presetId) || null : null;
  if (!preset) preset = presets.find(item => item.builtIn) ?? null;

  const allRegexes = loadRegexes();
  const regexes = (activeSlot.regexIds || [])
    .map(id => allRegexes.find(regex => regex.id === id))
    .filter(Boolean) as RegexConfig[];

  return { character, apiConfig, preset, regexes };
}

/** 该角色是否已绑定约会 API（用于界面提前提示）。 */
export function hasDateBinding(characterId: string): boolean {
  try {
    resolveDateConfigs(characterId);
    return true;
  } catch {
    return false;
  }
}

/** 难过时的表现风格：温柔/元气型变 emo 低落，高冷/寡言型变冷淡少话。 */
export function getSadStyle(character: Character): "emo" | "cold" {
  const text = `${character.persona || ""} ${character.personality || ""}`;
  return /冷|高冷|寡言|冷淡|孤傲|疏离/.test(text) ? "cold" : "emo";
}

export type DateChatTurn = { role: "user" | "assistant"; content: string };

export async function callDateLLM(input: {
  characterId: string;
  spotId: string;
  outfitName: string;
  turns: DateChatTurn[];
  sad: boolean;
}): Promise<string> {
  const configs = resolveDateConfigs(input.characterId);
  const character = configs.character;
  const spot = getDateSpot(input.spotId);
  const userName = resolveUserIdentity(input.characterId, DATE_BINDING_APP_ID)?.name || "用户";
  const sadStyle = getSadStyle(character);
  const moodLine = input.sad
    ? (sadStyle === "emo"
      ? "你现在有点难过，情绪低落，说话带着一点委屈，偶尔叹气，但还是舍不得冷落对方。"
      : "你现在有点难过，变得冷淡少话，回答很短，语气淡淡的。")
    : "你现在心情很好，期待这场约会，说话温柔自然，偶尔俏皮。";

  const systemPrompt = [
    `你是${character.name}。${character.persona || ""}`,
    character.personality ? `性格：${character.personality}` : "",
    `你正在和${userName}约会，地点是${spot?.name || "约会地点"}（${spot?.description || ""}）。`,
    `你今天穿着${input.outfitName}。`,
    moodLine,
    "用角色的口吻自然回复，每次回复 80 字以内，不要跳出角色，不要提你是 AI。",
  ].filter(Boolean).join("\n");

  const messages: LLMMessage[] = [
    { role: "system", content: systemPrompt },
    ...input.turns.map(turn => ({ role: turn.role, content: turn.content } as LLMMessage)),
  ];

  return sendLLMRequest(configs.apiConfig, configs.preset, messages, configs.regexes, {
    characterName: character.name,
    userName,
  }, {
    appId: DATE_BINDING_APP_ID,
    appTags: ["date"],
  });
}
