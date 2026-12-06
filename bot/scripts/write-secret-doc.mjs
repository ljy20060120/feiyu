import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnv } from "./local-env.mjs";

const projectDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workspaceDir = resolve(projectDir, "..");
const documentDir = join(workspaceDir, "文档");
const documentPath = join(documentDir, "08-登录密钥.md");
const localEnvPath = join(projectDir, "config", "local.env");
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

const localEnv = loadLocalEnv(localEnvPath);
const webUi = JSON.parse(await readFile(webUiConfigPath, "utf8"));
const oneBotToken = String(localEnv.ONEBOT_ACCESS_TOKEN || "");
const webUiToken = String(webUi.token || "");
if (!oneBotToken || !webUiToken) {
  throw new Error("OneBot 或 WebUI Token 尚未配置");
}

const body = `# 登录密钥（动态）

> 最后更新时间：${new Date().toLocaleString("zh-CN", { hour12: false })}
>
> 本文件包含敏感凭据，仅限当前 Windows 用户在本机查看。不要截图、上传、发送给他人或提交到 Git。

## NapCat WebUI

- 地址：http://127.0.0.1:6099/webui/
- WebUI Token：\`${webUiToken}\`
- 配置文件：\`${webUiConfigPath}\`

如果启动器已经自动打开 WebUI，通常不需要手动输入 Token。

## OneBot

- Hub 地址：http://127.0.0.1:3789/
- OneBot API：http://127.0.0.1:3000/
- 反向上报地址：http://127.0.0.1:3789/api/onebot/event
- OneBot Token：\`${oneBotToken}\`
- 配置文件：\`${localEnvPath}\`

OneBot Token 必须与 NapCat 网络配置中的 Token 完全一致。

## 更新方式

运行以下任一入口会自动重新生成此文档：

- 双击 \`D:\\QQ大肥鱼\\一键启动大肥鱼.bat\`
- 双击 \`D:\\QQ大肥鱼\\更新登录密钥文档.bat\`
- 执行 \`npm run secrets:doc\`

## 安全提醒

- WebUI Token 只用于进入 NapCat 管理页面。
- OneBot Token 用于 Hub 与 NapCat 通信，两者不要混用。
- 不要把此文件内容粘贴到聊天、日志、截图或公开项目。
`;

await mkdir(documentDir, { recursive: true });
await writeFile(documentPath, body, { encoding: "utf8", mode: 0o600 });
if (process.platform === "win32") {
  const account = process.env.USERDOMAIN && process.env.USERNAME
    ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}`
    : process.env.USERNAME;
  if (account) {
    execFileSync("icacls.exe", [
      documentPath,
      "/inheritance:r",
      "/grant:r",
      `${account}:(R,W)`
    ], { stdio: "ignore" });
  }
}
console.log("[secrets] 登录密钥文档已动态更新，内容未输出到终端");
