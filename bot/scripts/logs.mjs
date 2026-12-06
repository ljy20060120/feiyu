import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnv } from "./local-env.mjs";

const projectDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workspaceDir = resolve(projectDir, "..");
const args = process.argv.slice(2);
const errorsOnly = args.includes("--errors");
const tailIndex = args.indexOf("--tail");
const tailCount = tailIndex >= 0 ? Math.max(1, Math.min(2_000, Number(args[tailIndex + 1]) || 120)) : 120;

function optionValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
}

const source = optionValue("--source") || "all";
const secrets = [];
try {
  const env = loadLocalEnv(join(projectDir, "config", "local.env"));
  for (const value of Object.values(env)) {
    if (value && value.length >= 12) secrets.push(value);
  }
} catch {
}

const webUiConfigPath = join(
  workspaceDir,
  "NapCat",
  "NapCat.52230.Shell",
  "versions",
  "9.9.33-52230",
  "resources",
  "app",
  "napcat",
  "config",
  "webui.json"
);
try {
  const webUi = JSON.parse(readFileSync(webUiConfigPath, "utf8"));
  if (webUi.token) secrets.push(String(webUi.token));
} catch {
}

function sanitize(value) {
  let output = String(value || "");
  for (const secret of secrets) {
    if (!secret) continue;
    output = output.replaceAll(secret, "[REDACTED]");
  }
  return output.replace(/\b[a-f0-9]{48,128}\b/giu, "[REDACTED]");
}

function tailLines(path, count) {
  const text = readFileSync(path, "utf8").replace(/\r\n/gu, "\n");
  return text.split("\n").filter(Boolean).slice(-count);
}

function formatHubLine(line) {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return sanitize(line);
  }
  if (errorsOnly && !["warn", "error", "fatal"].includes(String(entry.level))) return null;
  const timestamp = entry.ts ? new Date(entry.ts).toLocaleString("zh-CN", { hour12: false }) : "-";
  const error = entry.details?.error?.message || entry.details?.error?.code || "";
  return sanitize(`${timestamp}  ${String(entry.level || "").toUpperCase().padEnd(5)}  ${entry.category || "-"}  ${entry.message || ""}${error ? `  | ${error}` : ""}`);
}

function hubLogs() {
  const path = join(projectDir, "runtime", "logs", "hub.jsonl");
  try {
    return tailLines(path, tailCount)
      .map(formatHubLine)
      .filter(Boolean)
      .slice(-tailCount);
  } catch {
    return ["[日志] Hub 日志尚不存在。"];
  }
}

function napcatLogs() {
  const logDir = join(workspaceDir, "logs");
  try {
    const files = readdirSync(logDir)
      .filter((name) => name.startsWith("napcat-console-") && name.endsWith(".log"))
      .sort()
      .slice(-2);
    if (!files.length) return ["[日志] NapCat 控制台日志尚不存在。"];
    return files.flatMap((name) => {
      const path = join(logDir, name);
      const lines = tailLines(path, tailCount)
        .map(sanitize)
        .filter((line) => !errorsOnly || /error|warn|fail|失败|错误/i.test(line));
      return [`--- ${name} ---`, ...lines];
    }).slice(-tailCount);
  } catch {
    return ["[日志] NapCat 日志目录尚不存在。"];
  }
}

function bridgeConsoleLogs() {
  const logDir = join(workspaceDir, "logs");
  try {
    const files = readdirSync(logDir)
      .filter((name) => name.startsWith("bridge-console-") && name.endsWith(".log"))
      .sort()
      .slice(-2);
    if (!files.length) return ["[日志] 桥控制台日志尚不存在。"];
    return files.flatMap((name) => {
      const path = join(logDir, name);
      const lines = tailLines(path, tailCount)
        .map(sanitize)
        .filter((line) => !errorsOnly || /error|warn|fail|失败|错误/i.test(line));
      return [`--- ${name} ---`, ...lines];
    }).slice(-tailCount);
  } catch {
    return ["[日志] 桥控制台日志目录尚不存在。"];
  }
}

function launcherLogs() {
  const logDir = join(workspaceDir, "logs");
  try {
    const files = readdirSync(logDir)
      .filter((name) => /^(launcher|napcat-launcher)-.*\.log$/u.test(name))
      .sort()
      .slice(-4);
    if (!files.length) return ["[日志] 一键启动日志尚不存在。"];
    return files.flatMap((name) => {
      const path = join(logDir, name);
      const lines = tailLines(path, tailCount)
        .map(sanitize)
        .filter((line) => !errorsOnly || /error|warn|fail|失败|错误|超时/i.test(line));
      return [`--- ${name} ---`, ...lines];
    }).slice(-tailCount);
  } catch {
    return ["[日志] 一键启动日志目录尚不存在。"];
  }
}

const output = [];
if (source === "all" || source === "launcher") {
  output.push("=== 一键启动日志 ===", ...launcherLogs());
}
if (source === "all" || source === "hub") {
  output.push("=== Hub 日志 ===", ...hubLogs());
  output.push("=== 桥控制台日志 ===", ...bridgeConsoleLogs());
}
if (source === "all" || source === "napcat") {
  output.push("=== NapCat 日志 ===", ...napcatLogs());
}
console.log(output.join("\n"));
