import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadLocalEnv } from "./local-env.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(scriptDir, "..");
const args = process.argv.slice(2);
const command = args[0] || "help";
const localEnvPath = join(projectDir, "config", "local.env");
const logFilePath = join(projectDir, "runtime", "logs", "hub.jsonl");

function run(executable, childArgs, options = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(executable, childArgs, {
      cwd: projectDir,
      env: { ...process.env, ...options.env },
      stdio: "inherit",
      windowsHide: true
    });
    child.once("error", rejectRun);
    child.once("exit", (code, signal) => resolveRun({ code: code ?? 1, signal }));
  });
}

async function delegateToBash() {
  const result = await run("bash", [join(projectDir, "scripts", "ncc.command"), ...args]);
  process.exitCode = result.code;
}

async function resourceDefaults() {
  return new Promise((resolveResources) => {
    const child = spawn(process.execPath, [join(projectDir, "scripts", "resource-profile.mjs"), "--shell"], {
      cwd: projectDir,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.once("error", () => resolveResources({}));
    child.once("exit", (code) => {
      if (code !== 0) {
        resolveResources({});
        return;
      }
      const values = {};
      for (const line of output.split(/\r?\n/u)) {
        const separator = line.indexOf("=");
        if (separator > 0) values[line.slice(0, separator)] = line.slice(separator + 1);
      }
      resolveResources(values);
    });
  });
}

async function startHub() {
  const localEnv = loadLocalEnv(localEnvPath);
  process.env.NCC_RESOURCE_PROFILE ||= "low";
  const resources = await resourceDefaults();
  const env = { ...process.env, ...localEnv };
  const defaults = {
    CODEX_REMOTE_CONTACT_HOST: "127.0.0.1",
    CODEX_REMOTE_CONTACT_PORT: "3789",
    TEMP: join(projectDir, "runtime", "temp"),
    TMP: join(projectDir, "runtime", "temp"),
    TMPDIR: join(projectDir, "runtime", "temp"),
    CODEX_REMOTE_CONTACT_CODEX_MAX_CONCURRENCY: resources.NCC_CODEX_MAX_CONCURRENCY,
    CODEX_REMOTE_CONTACT_CODEX_MAX_PENDING: resources.NCC_CODEX_MAX_PENDING,
    CODEX_REMOTE_CONTACT_ONEBOT_MAX_CONCURRENCY: resources.NCC_ONEBOT_MAX_CONCURRENCY,
    CODEX_REMOTE_CONTACT_ONEBOT_MAX_PENDING: resources.NCC_ONEBOT_MAX_PENDING,
    CODEX_REMOTE_CONTACT_QQ_IMAGE_MAX_BYTES: resources.NCC_IMAGE_MAX_BYTES,
    CODEX_REMOTE_CONTACT_QQ_COMPRESSED_IMAGE_MAX_EDGE: resources.NCC_COMPRESSED_IMAGE_MAX_EDGE
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (value && !Object.hasOwn(env, key)) env[key] = value;
  }
  console.log("[ncc] Windows 原生启动：只启动桥服务，不启动 NapCat、不登录 QQ。");
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && value !== null) process.env[key] = String(value);
  }
  process.chdir(projectDir);
  await import(pathToFileURL(join(projectDir, "src", "server.js")).href);
}

async function showStatus() {
  const [stateResponse, maintenanceResponse] = await Promise.all([
    fetch("http://127.0.0.1:3789/api/state", { signal: AbortSignal.timeout(5_000) }),
    fetch("http://127.0.0.1:3789/api/maintenance", { signal: AbortSignal.timeout(5_000) })
  ]);
  const state = await stateResponse.json();
  const maintenance = await maintenanceResponse.json();
  const oneBot = maintenance.oneBot || maintenance.onebot || {};
  console.log(`[ncc] Hub HTTP ${stateResponse.status}`);
  console.log(`[ncc] 通道：${JSON.stringify(state.channels || {})}`);
  console.log(`[ncc] 引擎：${state.ai?.engine || "unknown"}，模型：${state.ai?.model || "unknown"}`);
  console.log(`[ncc] OneBot：${oneBot.ok === true ? "connected" : "not connected"}${oneBot.selfId ? `，账号：${oneBot.selfId}${oneBot.nickname ? `（${oneBot.nickname}）` : ""}` : ""}`);
  if (!stateResponse.ok || !maintenanceResponse.ok) process.exitCode = 1;
}

async function showLogs() {
  if (!existsSync(logFilePath)) {
    console.error(`[ncc] 日志文件不存在：${logFilePath}`);
    process.exitCode = 1;
    return;
  }
  const result = await run(process.execPath, [
    join(projectDir, "scripts", "ncc-log-viewer.mjs"),
    logFilePath,
    ...args.slice(1)
  ]);
  process.exitCode = result.code;
}

function showHelp() {
  console.log(`codex-qq-bot ncc

可用命令：
  npm run ncc -- start
  npm run ncc -- status
  npm run ncc -- logs [参数]

Windows 下由 Node 直接运行，不需要 Bash；其他平台继续使用仓库原 Bash 控制器。
`);
}

if (process.platform !== "win32") {
  await delegateToBash();
} else if (command === "start") {
  await startHub();
} else if (command === "status") {
  await showStatus();
} else if (command === "logs") {
  await showLogs();
} else if (command === "help" || command === "--help" || command === "-h") {
  showHelp();
} else {
  console.error(`[ncc] Windows 原生兼容层暂不支持命令：${command}`);
  showHelp();
  process.exitCode = 2;
}
