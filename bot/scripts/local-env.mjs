import { readFileSync } from "node:fs";

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseLocalEnv(text) {
  const values = Object.create(null);
  for (const [index, rawLine] of String(text).split(/\r?\n/u).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const assignment = line.startsWith("export ") ? line.slice(7).trim() : line;
    const equals = assignment.indexOf("=");
    if (equals <= 0) {
      throw new Error(`config/local.env 第 ${index + 1} 行缺少 KEY=VALUE 格式`);
    }
    const key = assignment.slice(0, equals).trim();
    if (!KEY_PATTERN.test(key)) {
      throw new Error(`config/local.env 第 ${index + 1} 行变量名无效`);
    }
    let value = assignment.slice(equals + 1).trim();
    if (
      value.length >= 2
      && ((value.startsWith("\"") && value.endsWith("\""))
        || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

export function loadLocalEnv(path) {
  return parseLocalEnv(readFileSync(path, "utf8"));
}
