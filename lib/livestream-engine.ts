// lib/livestream-engine.ts
// 直播间回弹幕引擎。解析流程照抄 lib/game-engine.ts（绑定 → 配置 → 预设 → 正则 → sendLLMRequest），
// 回复直接组装消息（组装器是聊天专用的，不适合直播间弹幕场景）。
import { loadCharacters } from "./character-storage";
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

const LIVE_BINDING_APP_ID = "livestream";

type LiveConfigs = {
  apiConfig: ApiConfig;
  preset: PresetConfig | null;
  regexes: RegexConfig[];
};

function resolveLiveConfigs(characterId: string): LiveConfigs {
  const character = loadCharacters().find(item => item.id === characterId);
  if (!character) throw new ChatEngineError(`Character not found: ${characterId}`);

  const bindings = loadBindingConfig();
  const activeSlot = resolveBinding(bindings, characterId, LIVE_BINDING_APP_ID);
  if (!activeSlot.apiConfigId) {
    throw new ChatEngineError(`No API Configuration bound for ${character.name}. Please go to Settings -> 绑定管理 -> 直播间 to assign one.`);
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

  return { apiConfig, preset, regexes };
}

export function hasLivestreamBinding(characterId: string): boolean {
  try {
    resolveLiveConfigs(characterId);
    return true;
  } catch {
    return false;
  }
}

/** 角色回一条弹幕。上下文带最近 5 条弹幕 + 直播标题，回复 40 字以内。 */
export async function callLivestreamLLM(input: {
  characterId: string;
  title: string;
  recentDanmaku: string[];
  userDanmaku: string;
}): Promise<string> {
  const configs = resolveLiveConfigs(input.characterId);
  const character = loadCharacters().find(item => item.id === input.characterId);
  if (!character) throw new ChatEngineError(`Character not found: ${input.characterId}`);
  const userName = resolveUserIdentity(input.characterId, LIVE_BINDING_APP_ID)?.name || "用户";

  const systemPrompt = [
    `你是${character.name}，正在直播间直播。${character.persona || ""}`,
    character.personality ? `性格：${character.personality}` : "",
    `直播间标题：${input.title}。`,
    `最近的弹幕：${input.recentDanmaku.slice(-5).join(" / ") || "暂无"}`,
    `现在要回观众 ${userName} 发的这条弹幕：“${input.userDanmaku}”。`,
    "用角色的口吻自然回复，40 字以内，热情一点，不要跳出角色，不要提你是 AI。",
  ].filter(Boolean).join("\n");

  const messages: LLMMessage[] = [{ role: "system", content: systemPrompt }];
  return sendLLMRequest(configs.apiConfig, configs.preset, messages, configs.regexes, {
    characterName: character.name,
    userName,
  }, {
    appId: LIVE_BINDING_APP_ID,
    appTags: ["livestream"],
  });
}
