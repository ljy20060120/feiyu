import { access, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnv } from "./local-env.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(scriptDir, "..");
const requiredEnv = [
  "CODEX_CLI_PATH",
  "CODEX_REMOTE_CONTACT_AGENT_ENGINE",
  "CODEX_REMOTE_CONTACT_CODEX_MODEL",
  "CODEX_REMOTE_CONTACT_REASONING_EFFORT",
  "ONEBOT_API_BASE",
  "ONEBOT_ACCESS_TOKEN",
  "CODEX_REMOTE_CONTACT_QQ_PROACTIVE",
  "CODEX_REMOTE_CONTACT_AGENT_LEAN_CONTEXT"
];
const requiredSettings = [
  ["qq", "ownerUserIds"],
  ["qq", "allowedGroups"],
  ["ai", "model"],
  ["branding", "assistantName"],
  ["branding", "ownerLabel"],
  ["branding", "assistantMentions"]
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function isPlaceholder(value) {
  return /^<[^<>]+>$/u.test(String(value || "").trim());
}

const localEnvPath = join(projectDir, "config", "local.env");
const settingsPath = join(projectDir, "data", "settings.json");
const documentDir = resolve(projectDir, "..", "文档");

const env = loadLocalEnv(localEnvPath);
for (const key of requiredEnv) {
  assert(Object.hasOwn(env, key), `local.env 缺少 ${key}`);
}

assert(env.CODEX_REMOTE_CONTACT_AGENT_ENGINE === "codex", "AGENT_ENGINE 必须为 codex");
assert(env.CODEX_REMOTE_CONTACT_REASONING_EFFORT === "low", "REASONING_EFFORT 必须为 low");
assert(env.CODEX_REMOTE_CONTACT_QQ_PROACTIVE === "1", "QQ_PROACTIVE 必须为 1");
assert(env.CODEX_REMOTE_CONTACT_AGENT_LEAN_CONTEXT === "0", "AGENT_LEAN_CONTEXT 必须为 0");
assert(/^http:\/\/127\.0\.0\.1:3000\/?$/u.test(env.ONEBOT_API_BASE), "ONEBOT_API_BASE 必须是本机 3000 端口");

const settings = JSON.parse(await readFile(settingsPath, "utf8"));
for (const [parent, child] of requiredSettings) {
  assert(settings?.[parent] && Object.hasOwn(settings[parent], child), `settings.json 缺少 ${parent}.${child}`);
}
assert(Array.isArray(settings.qq.ownerUserIds), "qq.ownerUserIds 必须是数组");
assert(Array.isArray(settings.qq.allowedGroups), "qq.allowedGroups 必须是数组");
assert(Array.isArray(settings.branding.assistantMentions), "branding.assistantMentions 必须是数组");
assert(String(settings.branding.assistantName || "").trim(), "branding.assistantName 不能为空");
assert(String(settings.branding.ownerLabel || "").trim(), "branding.ownerLabel 不能为空");
assert(settings.branding.assistantMentions.some((item) => String(item || "").trim()), "branding.assistantMentions 不能为空");

const placeholders = [
  ["主人 QQ", settings.qq.ownerUserIds.length === 1 && isPlaceholder(settings.qq.ownerUserIds[0])],
  ["允许群号", settings.qq.allowedGroups.length === 1 && /^<允许群号/u.test(settings.qq.allowedGroups[0])],
  ["DeepSeek 模型 ID", isPlaceholder(env.CODEX_REMOTE_CONTACT_CODEX_MODEL) && isPlaceholder(settings.ai.model)],
  ["OneBot Token", isPlaceholder(env.ONEBOT_ACCESS_TOKEN)],
  ["Codex 路径", isPlaceholder(env.CODEX_CLI_PATH)]
];

const expectedDocuments = [
  "01-部署说明.md",
  "02-配置说明.md",
  "03-人设设定.md",
  "04-常用命令.md",
  "05-排障速查.md",
  "06-项目说明.md",
  "07-使用说明.md",
  "08-登录密钥.md"
];
for (const name of expectedDocuments) {
  await access(join(documentDir, name));
}

console.log("[verify:windows] local.env 字段齐全");
console.log("[verify:windows] settings.json 字段齐全并已安全解析");
console.log("[verify:windows] 8 份项目文档齐全");
console.log(`[verify:windows] 待填写占位符：${placeholders.filter(([, present]) => present).map(([name]) => name).join("、") || "无"}`);
console.log("[verify:windows] 未输出 Token、API Key 或其他秘密值");
