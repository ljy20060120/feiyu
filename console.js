'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = 'D:\\QQ大肥鱼';
const SETTINGS = path.join(ROOT, 'codex-qq-bot', 'data', 'settings.json');
const LIFE = path.join(ROOT, 'codex-qq-bot', 'data', 'qq-bot-life.json');
const LOCALENV = path.join(ROOT, 'codex-qq-bot', 'config', 'local.env');
const MANAGER = path.join(ROOT, '管家.ps1');
const TMP = path.join(ROOT, 'runtime', 'temp');
const DIARY_DIR = path.join(ROOT, '日记');
const DIARY_CFG = path.join(ROOT, 'diary.json');
const LOG_DIR = path.join(ROOT, 'logs', '小鱼日志');
const UI_FILE = path.join(ROOT, 'console-ui.js');
const MEDIA_DIR = path.join(ROOT, 'media');
const MEDIA_CFG = path.join(MEDIA_DIR, 'media.json');
const MEDIA_MCP = path.join(MEDIA_DIR, 'media-mcp.mjs');
const MEDIA_LOG = path.join(ROOT, 'logs', 'media.log');
const MEDIA_DEFAULT = { voice: true, image: true, allowDraw: false, ownerQQ: (process.env.OWNER_QQ || ''), botQQ: (process.env.BOT_QQ || ''), voiceName: 'zh-CN-XiaoyiNeural', maxVoiceChars: 300 };
const PORT = 3790;

function mediaConfig() {
  var d = {};
  Object.keys(MEDIA_DEFAULT).forEach(function (k) { d[k] = MEDIA_DEFAULT[k]; });
  var j = readJson(MEDIA_CFG, null);
  if (j && typeof j === 'object') Object.keys(j).forEach(function (k) { d[k] = j[k]; });
  return d;
}
function writeMediaConfig(patch) {
  var cur = mediaConfig();
  Object.keys(patch || {}).forEach(function (k) { cur[k] = patch[k]; });
  writeJson(MEDIA_CFG, cur);
  return cur;
}
function mediaEvents(limit) {
  var out = [];
  try {
    var lines = fs.readFileSync(MEDIA_LOG, 'utf8').trim().split(/\r?\n/);
    for (var i = lines.length - 1; i >= 0 && out.length < (limit || 8); i--) {
      try { var o = JSON.parse(lines[i]); if (o) out.push(o); } catch (e) {}
    }
  } catch (e) {}
  return out;
}
function mediaState() {
  return {
    config: mediaConfig(),
    events: mediaEvents(8),
    mounted: fs.existsSync(path.join(MEDIA_DIR, 'mcp.json')),
    mcpReady: fs.existsSync(MEDIA_MCP)
  };
}
function runMediaCli(kind, arg, cb) {
  var out = '', err = '', done = false;
  var p = spawn(process.execPath, [MEDIA_MCP, '--cli', kind, arg], { windowsHide: true });
  var timer = setTimeout(function () {
    if (done) return; done = true;
    try { p.kill(); } catch (e) {}
    cb({ ok: false, message: '超时（90 秒）' });
  }, 90000);
  p.stdout.on('data', function (d) { out += d; });
  p.stderr.on('data', function (d) { err += d; });
  p.on('exit', function (code) {
    if (done) return; done = true; clearTimeout(timer);
    if (code === 0) {
      var j = null;
      try { j = JSON.parse(out.trim().split(/\r?\n/).pop()); } catch (e) {}
      cb({ ok: true, message: (j && j.reply) || out.trim() });
    } else {
      cb({ ok: false, message: err.trim() || ('失败 code=' + code) });
    }
  });
}

function readJson(p, fb) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fb; }
}
function writeJson(p, v) {
  try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2), 'utf8'); } catch (e) {}
}
function readSettings() { return readJson(SETTINGS, null); }
function readEnv(key) {
  try {
    var txt = fs.readFileSync(LOCALENV, 'utf8');
    var m = txt.match(new RegExp('^' + key + '=(.*)$', 'm'));
    return m ? m[1].trim() : '';
  } catch (e) { return ''; }
}
function readToken() { return readEnv('ONEBOT_ACCESS_TOKEN'); }
function readCodexPath() {
  var p = readEnv('CODEX_CLI_PATH');
  if (p && fs.existsSync(p)) return p;
  var fb = (process.env.CODEX_BIN || '');
  return fs.existsSync(fb) ? fb : 'codex';
}
function tcpOpen(port) {
  return new Promise(function (resolve) {
    var s = net.connect({ host: '127.0.0.1', port }, function () { s.destroy(); resolve(true); });
    s.on('error', function () { resolve(false); });
    s.setTimeout(1500, function () { s.destroy(); resolve(false); });
  });
}
function httpJson(url) {
  return new Promise(function (resolve) {
    var req = http.get(url, { timeout: 5000 }, function (res) {
      var body = '';
      res.on('data', function (c) { body += c; });
      res.on('end', function () { try { resolve(JSON.parse(body)); } catch (e) { resolve(null); } });
    });
    req.on('error', function () { resolve(null); });
    req.on('timeout', function () { req.destroy(); resolve(null); });
  });
}
function postJson(port, pathname, obj) {
  return new Promise(function (resolve) {
    var payload = JSON.stringify(obj);
    var req = http.request({
      host: '127.0.0.1', port: port, path: pathname, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 8000
    }, function (res) { res.resume(); res.on('end', function () { resolve(res.statusCode); }); });
    req.on('error', function () { resolve(-1); });
    req.on('timeout', function () { req.destroy(); resolve(-2); });
    req.write(payload); req.end();
  });
}
async function getStatus() {
  var s = readSettings() || {};
  var qq = s.qq || {};
  var hub = await tcpOpen(3789);
  var onebot = await tcpOpen(3000);
  var login = null;
  if (onebot) { login = await httpJson('http://127.0.0.1:3000/get_login_info?access_token=' + encodeURIComponent(readToken())); }
  return {
    hub: hub, onebot: onebot,
    account: (login && login.data) ? String(login.data.user_id) : '',
    nickname: (login && login.data) ? login.data.nickname : '',
    proactive: qq.proactive ? !!qq.proactive.enabled : null,
    model: s.ai ? s.ai.model : '',
    groups: qq.allowedGroups ? qq.allowedGroups.length : 0,
    owner: qq.ownerUserIds ? qq.ownerUserIds.join(', ') : '',
    time: new Date().toLocaleTimeString('zh-CN')
  };
}
function runScript(args) {
  return new Promise(function (resolve) {
    var p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', MANAGER].concat(args), { windowsHide: true });
    p.on('exit', function (code) { resolve(code); });
    p.on('error', function () { resolve(-1); });
  });
}
async function doAction(name, minutes) {
  if (name === 'start' || name === 'startfull' || name === 'timed') {
    if (await tcpOpen(3789)) { await runScript(['-Action', 'hubstop']); }
    if (name === 'timed') {
      await runScript(['-Action', 'start', '-Minutes', String(minutes || 60)]);
    } else {
      var a = ['-Action', name];
      if (minutes && minutes > 0) { a.push('-Minutes', String(minutes)); }
      await runScript(a);
    }
    var want = (name === 'startfull');
    for (var i = 0; i < 8; i++) {
      if (await tcpOpen(3789)) {
        await postJson(3789, '/api/qq/bot-settings', { proactiveEnabled: want });
        await postJson(3789, '/api/channel', { channel: 'qq', enabled: true });
        break;
      }
      await new Promise(function (r) { setTimeout(r, 1000); });
    }
    return;
  }
  await runScript(['-Action', name]);
}

/* ---------------- 小鱼日记 ---------------- */
var cfg = readJson(DIARY_CFG, { polish: false, time: '22:00', lastRun: '' });
var job = { running: false, percent: 0, stage: '空闲', error: '', at: '' };

function todayStr(d) {
  d = d || new Date();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}
function diaryFile(date) { return path.join(DIARY_DIR, date + '.md'); }
function polishedFile(date) { return path.join(DIARY_DIR, date + '-润色.md'); }

// 每件事做完，她脑子里会留下想法（thoughts）、也会记下体会（experiences）。
// 把这两样按时间窗挂回对应那件事上，才能读成“做了 → 想了/学到了什么”。
function attachReflections(acts) {
  var life = readJson(LIFE, {}) || {};
  acts.forEach(function (a) { a.notes = []; });
  var pool = [];
  (Array.isArray(life.experiences) ? life.experiences : []).forEach(function (x) {
    pool.push({
      at: new Date(x.at).getTime(),
      text: (x.activity ? x.activity + '：' : '') + (x.summary || '') + (x.detail ? '（' + x.detail + '）' : '')
    });
  });
  (Array.isArray(life.thoughts) ? life.thoughts : []).forEach(function (x) {
    pool.push({ at: new Date(x.at).getTime(), text: '心里想：' + (x.text || '') });
  });
  var spans = acts.map(function (a) {
    return { a: a, s: new Date(a.ts).getTime(), e: new Date(a.endTs || a.ts).getTime() };
  });
  // 一条想法只归给它时间上最贴近的那件事，避免同一段心事被贴到所有活动上
  pool.forEach(function (p) {
    if (!String(p.text).trim() || isNaN(p.at)) return;
    var best = null, bestD = Infinity;
    spans.forEach(function (sp) {
      if (p.at >= sp.s - 5 * 60 * 1000 && p.at <= sp.e + 25 * 60 * 1000) {
        var d = Math.abs(p.at - sp.e);
        if (d < bestD) { bestD = d; best = sp.a; }
      }
    });
    if (best && best.notes.length < 3 && best.notes.indexOf(p.text) < 0) { best.notes.push(p.text); }
  });
  return acts;
}

function collectToday() {
  var date = todayStr();
  var life = readJson(LIFE, {}) || {};
  var thoughts = (life.thoughts || []).filter(function (t) {
    try { return new Date(t.at).toLocaleDateString('sv-SE') === date; } catch (e) { return false; }
  }).map(function (t) {
    return {
      time: new Date(t.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      mood: t.mood || '',
      text: t.text || ''
    };
  });
  var mood = (life.mood && life.mood.text) ? life.mood.text : '';
  var routine = [];
  if (life.routine && Array.isArray(life.routine.segments)) {
    routine = life.routine.segments.map(function (s) { return (s.start || '') + '-' + (s.end || '') + ' ' + (s.activity || ''); });
  }
  return { date: date, thoughts: thoughts, mood: mood, routine: routine, activities: aggregateActivities(date) };
}

function pickField(d, a, b) {
  if (!d) return '';
  if (a && d[a] !== undefined && d[a] !== null) return d[a];
  if (b && d[b] !== undefined && d[b] !== null) return d[b];
  return '';
}

var ACTIVITY_OPS = {
  'memory.life_activity': true,
  'media.tool': true,
  'agent.tool': true,
  'media.update': true,
  'web.search': true,
  'web.fetch': true,
  'search.query': true
};

var TOOL_LABEL = {
  bilibili: 'B站', video: '视频', music: '音乐', audio: '语音', image: '图片', images: '图库',
  chinese_web: '联网搜索', web: '联网搜索', search: '搜索', qq_search: '搜帖子',
  manage: '管理', history: '历史', state: '状态', act: 'QQ 动作', qzone: '空间', parse: '解析'
};
var ACT_LABEL = {
  search: '搜索', info: '看信息', watch: '看视频', list: '翻列表', parse: '解析', detail: '看详情',
  play: '播放', download: '下载', watch_later: '稍后再看'
};

function aggregateActivities(date) {
  var lines = [];
  try { lines = fs.readFileSync(logFile(date), 'utf8').split('\n'); } catch (e) { return []; }
  var groups = {};
  lines.forEach(function (l) {
    if (!l.trim()) return;
    var e;
    try { e = JSON.parse(l); } catch (err) { return; }
    var isSearch = (e.category === 'search' && pickField(e.detail, '查询'));
    if (!e || (!ACTIVITY_OPS[e.op] && !isSearch)) return;
    var key = e.traceId || ('solo-' + e.id);
    var g = groups[key];
    if (!g) {
      g = groups[key] = { start: e.local, end: e.local, ts: e.ts, endTs: e.ts, title: '', ok: true, items: {}, order: [], failed: 0, kind: '', queries: [] };
    }
    g.end = e.local;
    g.endTs = e.ts;
    var d = e.detail || {};
    if (isSearch) {
      var q = String(pickField(d, '查询')).trim();
      if (q) {
        if (!g.qseen) g.qseen = {};
        if (!g.qseen[q]) {
          g.qseen[q] = 1;
          if (g.queries.length < 6) g.queries.push(q);
        }
      }
      g.items['联网搜索'] = Object.keys(g.qseen || {}).length;
      if (g.order.indexOf('联网搜索') < 0) g.order.push('联网搜索');
      return;
    }
    var outcome = pickField(d, '结果', 'outcome') || '';
    if (String(outcome).indexOf('失败') >= 0) { g.ok = false; g.failed += 1; }
    if (e.op === 'memory.life_activity') {
      var kindText = pickField(d, '活动类型', 'activityKind');
      if (kindText) { g.kind = String(kindText); }
      var startAt = pickField(d, '作息时段开始', 'segmentStart');
      if (startAt && !g.title) { g.title = '作息活动 · ' + (kindText || '做事'); }
      if (e.outcome === 'started' && !g.startedAt) { g.startedAt = e.local; }
    }
    var tool = pickField(d, 'tool', '工具名');
    var action = pickField(d, '工具动作', 'action');
    if (tool || action) {
      var label = (TOOL_LABEL[tool] || tool || '工具') + (ACT_LABEL[action] ? '·' + ACT_LABEL[action] : (action ? '·' + action : ''));
      if (!g.items[label]) { g.items[label] = 0; g.order.push(label); }
      g.items[label] += 1;
    }
  });
  var out = [];
  Object.keys(groups).forEach(function (k) {
    var g = groups[k];
    if (!g.order.length && !g.kind) return;
    var itemText = g.order.map(function (n) { return n + ' ×' + g.items[n]; }).join('、');
    out.push({
      start: g.start,
      end: g.end,
      ts: g.ts,
      endTs: g.endTs,
      title: g.title || (g.kind ? '作息活动 · ' + g.kind : (g.queries.length ? '联网搜索' : '一次工具调用')),
      items: itemText,
      queries: g.queries,
      ok: g.ok
    });
  });
  out.sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); });

  // 同一次作息活动会拆成两条：一条“开始做”，一条是它的工具调用。
  // 把紧邻的、只有标题没有动作的那条并进下一条，才能读成一件完整的事。
  var merged = [];
  out.forEach(function (a) {
    var last = merged[merged.length - 1];
    if (last && !last.items && (new Date(a.start) - new Date(last.start)) <= 15 * 60 * 1000) {
      last.items = a.items;
      if (a.queries && a.queries.length) { last.queries = a.queries; }
      last.end = a.end;
      last.endTs = a.endTs;
      last.ok = last.ok && a.ok;
      return;
    }
    merged.push(a);
  });
  return attachReflections(merged);
}

function activityDigest(date, acts) {
  var head = '# ' + date + ' 它做过的事\n\n';
  if (!acts.length) return head + '（今天没有记录到动手做的事。）\n';
  var body = acts.map(function (a) {
    var line = '- ' + a.start + ' → ' + a.end + '｜' + a.title + (a.items ? '｜' + a.items : '') + (a.ok ? '' : '（有失败）');
    if (a.queries && a.queries.length) { line += '\n  - 搜的是：' + a.queries.join('；'); }
    if (a.notes && a.notes.length) { line += '\n  - 做完之后的想法：' + a.notes.join('；'); }
    return line;
  }).join('\n');
  return head + body + '\n';
}

function buildPrompt(data) {
  var lines = [];
  var now = new Date();
  var hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  lines.push('你在写自己今天的日记，用你自己的第一人称。');
  lines.push('要求：口语、松弛、有细节，不要报告腔，不要分点罗列，不要写成"今天做了什么"的流水账；');
  lines.push('写成 3 到 5 段连贯的短文，300 到 600 字；称呼对方为"老大"；');
  lines.push('只输出日记正文，第一行可以是日期标题，除此之外不要任何说明或标记。');
  lines.push('');
  lines.push('【最重要的一条】现在是 ' + hhmm + '，你只能写到这个时刻为止已经发生的事。');
  lines.push('- 还没到的时段一律不写：不要编晚饭、洗漱、睡前、夜里、明天这类尚未发生的情节；');
  lines.push('- 你说不清细节的事就不要写，宁可少写、写得淡一点，也不要凭空补一个场景；');
  lines.push('- 结尾要在当前时刻自然收住（例如"先记到这儿，晚点有新的事我再接着写"），');
  lines.push('  不要写成"一天结束了、我要睡了"这种复盘收尾。');
  lines.push('');
  lines.push('日期：' + data.date + '　当前时间：' + hhmm);
  if (data.mood) lines.push('此刻的心情：' + data.mood);
  if (data.routine.length) {
    lines.push('');
    lines.push('今天的作息轨迹：');
    data.routine.slice(0, 12).forEach(function (r) { lines.push('- ' + r); });
  }
  if (data.activities && data.activities.length) {
    lines.push('');
    lines.push('今天你确实动手做过的事（这些是真实发生的，日记里至少提一两件，写具体一点，不要只写"看了看视频"）：');
    data.activities.forEach(function (a) {
      lines.push('- ' + a.start + '｜' + a.title + (a.items ? '｜' + a.items : '') + (a.ok ? '' : '｜这次没成功'));
      if (a.queries && a.queries.length) { lines.push('  搜的关键词：' + a.queries.join('；')); }
      if (a.notes && a.notes.length) { lines.push('  这件事之后她留下的想法/学到的：' + a.notes.join('；')); }
    });
  }
  lines.push('');
  lines.push('今天脑子里留下的片段（按时间顺序）：');
  if (data.thoughts.length) {
    data.thoughts.forEach(function (t) { lines.push('- ' + t.time + (t.mood ? '｜' + t.mood : '') + '｜' + t.text); });
  } else {
    lines.push('（今天没有留下心事片段，就写成一个安静、很淡的一天。）');
  }
  return lines.join('\n');
}

function runCodex(promptText, timeoutMs) {
  return new Promise(function (resolve) {
    var id = String(Date.now());
    var pin = path.join(TMP, 'diary-prompt-' + id + '.txt');
    var pout = path.join(TMP, 'diary-out-' + id + '.txt');
    try {
      fs.mkdirSync(TMP, { recursive: true });
      fs.writeFileSync(pin, promptText, 'utf8');
    } catch (e) { resolve({ ok: false, error: '写提示词失败' }); return; }
    var exe = readCodexPath();
    var p = spawn(exe, ['exec', '-m', 'deepseek-flash', '--skip-git-repo-check', '--ephemeral', '--approve-for-me', '-o', pout, '-'], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    try { fs.createReadStream(pin).pipe(p.stdin); } catch (e) {}
    var done = false;
    var t = setTimeout(function () {
      if (done) return;
      done = true;
      try { p.kill(); } catch (e) {}
      resolve({ ok: false, error: '模型 4 分钟内没有返回，已中止' });
    }, timeoutMs || 240000);
    p.on('exit', function (code) {
      if (done) return;
      done = true; clearTimeout(t);
      var text = '';
      try { text = fs.readFileSync(pout, 'utf8').trim(); } catch (e) {}
      try { fs.unlinkSync(pin); } catch (e) {}
      try { fs.unlinkSync(pout); } catch (e) {}
      resolve({ ok: code === 0 && !!text, text: text, code: code, error: text ? '' : ('生成失败，退出码 ' + code) });
    });
    p.on('error', function () {
      if (done) return;
      done = true; clearTimeout(t);
      resolve({ ok: false, error: '无法启动 Codex 命令行' });
    });
  });
}

function saveDiary(date, text) {
  try {
    fs.mkdirSync(DIARY_DIR, { recursive: true });
    fs.writeFileSync(polishedFile(date), '# ' + date + ' 小鱼日记 · 润色版\n\n' + text + '\n', 'utf8');
  } catch (e) {}
}

// 零成本版：不调模型，把当天真实做过、真实想过的事按时间拼成第一人称。
function buildPlainDiary(data) {
  var lines = [];
  var now = new Date();
  var hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  lines.push('# ' + data.date + ' 小鱼日记');
  lines.push('');
  lines.push('（今天是进行中的，这一篇写到 ' + hhmm + ' 为止；之后再发生的事会自动接着记进来。）');
  lines.push('');
  if (data.mood) { lines.push('这个点我的心情是「' + data.mood + '」。'); lines.push(''); }
  var acts = data.activities || [];
  if (!acts.length) {
    lines.push('今天我基本没动手做什么，安静待着，翻了翻自己的小心事。');
    lines.push('');
  } else {
    lines.push('今天我做了 ' + acts.length + ' 件事。');
    lines.push('');
    var used = [];
    acts.forEach(function (a, i) {
      var t1 = String(a.start).slice(11, 16);
      var t2 = String(a.end).slice(11, 16);
      var when = (t1 === t2) ? t1 : (t1 + ' 到 ' + t2);
      var title = String(a.title || '');
      if (/^一次工具调用$/.test(title)) { lines.push((i + 1) + '. ' + when + '，我动了下手。'); }
      else { lines.push((i + 1) + '. ' + when + '，我在' + title.replace(/^作息活动 · /, '') + '。'); }
      if (a.items) { lines.push('   具体是：' + a.items + (a.ok ? '。' : '，其中有一次没成。')); }
      if (a.queries && a.queries.length) { lines.push('   我查的是：' + a.queries.join('；') + '。'); }
      (a.notes || []).forEach(function (n) {
        var clean = String(n).replace(/^心里想：/, '我心里想：');
        clean = clean.replace(/[。！？]+$/, '') + '。';
        used.push(String(n).replace(/^心里想：/, ''));
        lines.push('   ' + clean);
      });
      lines.push('');
    });
    acts.length = acts.length;
  }
  var th = data.thoughts || [];
  if (th.length) {
    lines.push('今天脑子里留下的片段（到此刻为止）：');
    th.forEach(function (t) {
      if (used.indexOf(t.text) >= 0) return;
      lines.push('- ' + t.time + '，' + (t.mood ? '心里' + t.mood + '，' : '') + t.text);
    });
    lines.push('');
  }
  var now2 = new Date();
  var hhmm2 = String(now2.getHours()).padStart(2, '0') + ':' + String(now2.getMinutes()).padStart(2, '0');
  lines.push('（这篇是自动记下来的，没有经过润色；只记到 ' + hhmm2 + ' 这一刻，之后再发生的事还没写进来。）');
  if (now2.getHours() >= 22) { lines.push('老大，明天见。'); }
  else { lines.push('现在 ' + hhmm2 + '，先记到这儿，晚点有新的事我接着往下写。'); }
  return lines.join('\n');
}

function readDayFile(p) {
  try { return fs.readFileSync(p, 'utf8').replace(/^#[^\n]*\n+/, '').trim(); } catch (e) { return ''; }
}

function dayContent(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return null;
  return {
    date: date,
    plain: readDayFile(diaryFile(date)),
    polished: readDayFile(polishedFile(date)),
    activity: readDayFile(path.join(DIARY_DIR, '活动-' + date + '.md'))
  };
}

// 把所有日子的日记汇到同一个文件里，方便一次性翻旧日子
function writeArchive() {
  try {
    var days = listDiaryDays().filter(function (d) { return d.diary || d.polished; });
    var md = [];
    md.push('# 小鱼日记 · 合集');
    md.push('');
    md.push('这是所有日子的日记，按日期倒序。「日记」是每天零成本自动记的，「润色版」是调模型写的。');
    md.push('');
    days.forEach(function (d) {
      var c = dayContent(d.date);
      if (!c) return;
      md.push('## ' + d.date);
      md.push('');
      if (c.plain) { md.push(c.plain); md.push(''); }
      if (c.polished) { md.push('> 这一天的润色版：' + d.date + '-润色.md（同目录）'); md.push(''); }
    });
    var text = md.join('\n');
    var file = path.join(DIARY_DIR, '全部日记.md');
    var old = '';
    try { old = fs.readFileSync(file, 'utf8'); } catch (e) {}
    if (old !== text) { fs.mkdirSync(DIARY_DIR, { recursive: true }); fs.writeFileSync(file, text, 'utf8'); }
  } catch (e) {}
}

function writePlainDiary(date) {
  try {
    var data = collectToday();
    if (data.date !== date) return;
    var text = buildPlainDiary(data);
    var file = diaryFile(date);
    var old = '';
    try { old = fs.readFileSync(file, 'utf8'); } catch (e) {}
    if (old !== text) { fs.mkdirSync(DIARY_DIR, { recursive: true }); fs.writeFileSync(file, text, 'utf8'); writeArchive(); }
  } catch (e) {}
}

// 老文件是润色稿，先搬到 -润色.md，腾出 日期.md 给自动日记
function migrateDiaryFiles() {
  try {
    fs.readdirSync(DIARY_DIR).forEach(function (f) {
      var m = f.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
      if (!m) return;
      if (fs.existsSync(polishedFile(m[1]))) return;
      try { fs.renameSync(path.join(DIARY_DIR, f), polishedFile(m[1])); } catch (e) {}
    });
  } catch (e) {}
}

async function generateDiary() {
  if (job.running) return { ok: false, error: '正在生成中' };
  var data = collectToday();
  job = { running: true, percent: 8, stage: '读取今天的心事与流水', error: '', at: new Date().toLocaleTimeString('zh-CN') };
  var timer = setInterval(function () {
    if (job.percent < 88) job.percent = Math.min(88, job.percent + (job.percent < 35 ? 3 : 1));
  }, 1500);
  try {
    job.percent = 22; job.stage = '整理成日记提纲';
    var prompt = buildPrompt(data);
    job.percent = 30; job.stage = '交给小鱼润色';
    var res = await runCodex(prompt, 240000);
    clearInterval(timer);
    if (!res.ok) {
      job.running = false; job.percent = 100; job.stage = '失败'; job.error = res.error || '生成失败';
      return { ok: false, error: job.error };
    }
    job.percent = 94; job.stage = '写入日记文件';
    saveDiary(data.date, res.text);
    writePlainDiary(data.date);
    cfg.lastRun = data.date;
    writeJson(DIARY_CFG, cfg);
    job.percent = 100; job.stage = '完成'; job.error = ''; job.running = false;
    return { ok: true };
  } catch (e) {
    clearInterval(timer);
    job.running = false; job.percent = 100; job.stage = '失败';
    job.error = String(e && e.message ? e.message : e);
    return { ok: false, error: job.error };
  }
}

/* -------- 实时日志落盘（常驻，和润色开关无关） -------- */
var seenIds = new Set();
var logStats = { date: todayStr(), count: 0, lastTs: '', on: false, error: '' };

function logFile(date) { return path.join(LOG_DIR, date + '.jsonl'); }
function countLines(p) {
  try {
    var txt = fs.readFileSync(p, 'utf8');
    return txt.split('\n').filter(function (l) { return l.trim(); }).length;
  } catch (e) { return 0; }
}
function seedSeen() {
  try {
    var files = fs.readdirSync(LOG_DIR).filter(function (f) { return /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f); });
    files.forEach(function (f) {
      try {
        var txt = fs.readFileSync(path.join(LOG_DIR, f), 'utf8');
        txt.split('\n').filter(function (l) { return l.trim(); }).slice(-1000).forEach(function (l) {
          try { var o = JSON.parse(l); if (o.id) seenIds.add(o.id); } catch (e) {}
        });
      } catch (e) {}
    });
  } catch (e) {}
}
async function pullLogs(limit) {
  var res = await httpJson('http://127.0.0.1:3789/api/logs?limit=' + (limit || 200));
  if (!res || !Array.isArray(res.entries)) {
    logStats.on = false;
    logStats.error = 'Hub 未响应';
    return;
  }
  logStats.on = true;
  logStats.error = '';
  var fresh = [];
  res.entries.forEach(function (e) {
    if (!e || !e.id || seenIds.has(e.id)) return;
    seenIds.add(e.id);
    fresh.push(e);
  });
  if (seenIds.size > 5000) seenIds = new Set();
  if (!fresh.length) return;
  fresh.sort(function (a, b) { return new Date(a.ts) - new Date(b.ts); });
  var byDate = {};
  fresh.forEach(function (e) {
    var d = new Date(e.ts);
    var day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (!byDate[day]) byDate[day] = [];
    byDate[day].push(JSON.stringify({
      id: e.id,
      ts: e.ts,
      local: d.toLocaleString('zh-CN', { hour12: false }),
      level: e.level,
      category: e.category,
      op: (e.details && e.details.operation) || '',
      outcome: (e.details && e.details.outcome) || '',
      msg: e.messageZh || e.message || '',
      detail: e.detailsZh || {},
      traceId: e.traceId || null
    }));
  });
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    Object.keys(byDate).forEach(function (day) {
      fs.appendFileSync(logFile(day), byDate[day].join('\n') + '\n', 'utf8');
    });
    logStats.date = todayStr();
    logStats.count = countLines(logFile(logStats.date));
    var last = fresh[fresh.length - 1];
    logStats.lastTs = new Date(last.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    writeDigest(todayStr());
    writePlainDiary(todayStr());
  } catch (err) {
    logStats.error = '写文件失败: ' + (err && err.message ? err.message : err);
  }
}
seedSeen();
logStats.count = countLines(logFile(todayStr()));
migrateDiaryFiles();
pullLogs(1000);
writePlainDiary(todayStr());
writeArchive();
setInterval(function () { pullLogs(200); }, 5000);

function diaryState() {
  var data = collectToday();
  writeDigest(data.date);
  var plain = '';
  try { plain = fs.readFileSync(diaryFile(data.date), 'utf8').replace(/^#[^\n]*\n+/, '').trim(); } catch (e) {}
  var text = '';
  try { text = fs.readFileSync(polishedFile(data.date), 'utf8').replace(/^#[^\n]*\n+/, '').trim(); } catch (e) {}
  return {
    config: { polish: !!cfg.polish, time: cfg.time || '22:00', lastRun: cfg.lastRun || '' },
    job: { running: !!(job.running), percent: Math.round(job.percent || 0), stage: job.stage || '空闲', error: job.error || '' },
    today: { date: data.date, mood: data.mood, thoughts: data.thoughts.slice(-15), count: data.thoughts.length },
    activities: data.activities.slice(-20),
    activityFile: path.join(DIARY_DIR, '活动-' + data.date + '.md'),
    log: { date: logStats.date, count: logStats.count, lastTs: logStats.lastTs, on: logStats.on, error: logStats.error },
    plain: plain,
    hasPolished: !!text,
    text: text,
    codexReady: fs.existsSync(readCodexPath())
  };
}

function writeDigest(date) {
  try {
    var acts = aggregateActivities(date);
    var text = activityDigest(date, acts);
    var file = path.join(DIARY_DIR, '活动-' + date + '.md');
    fs.mkdirSync(DIARY_DIR, { recursive: true });
    var old = '';
    try { old = fs.readFileSync(file, 'utf8'); } catch (e) {}
    if (old !== text) { fs.writeFileSync(file, text, 'utf8'); }
  } catch (e) {}
}

function listDiaryDays() {
  var out = [];
  var map = {};
  try {
    fs.readdirSync(DIARY_DIR).forEach(function (f) {
      var m = f.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
      var p = f.match(/^(\d{4}-\d{2}-\d{2})-润色\.md$/);
      var a = f.match(/^活动-(\d{4}-\d{2}-\d{2})\.md$/);
      var d = m ? m[1] : (p ? p[1] : (a ? a[1] : null));
      if (!d) return;
      var rec = map[d] || (map[d] = { date: d, diary: false, polished: false, activity: false, bytes: 0, logBytes: 0 });
      if (m) rec.diary = true;
      if (p) rec.polished = true;
      if (a) rec.activity = true;
      try { rec.bytes += fs.statSync(path.join(DIARY_DIR, f)).size; } catch (e) {}
      try { rec.logBytes = fs.statSync(path.join(LOG_DIR, d + '.jsonl')).size; } catch (e) {}
    });
  } catch (e) {}
  try {
    fs.readdirSync(LOG_DIR).forEach(function (f) {
      var lm = f.match(/^(\d{4}-\d{2}-\d{2})\.jsonl$/);
      if (!lm) return;
      var rec2 = map[lm[1]] || (map[lm[1]] = { date: lm[1], diary: false, activity: false, bytes: 0, logBytes: 0 });
      try { rec2.logBytes = fs.statSync(path.join(LOG_DIR, f)).size; } catch (e) {}
    });
  } catch (e) {}
  Object.keys(map).forEach(function (k) { out.push(map[k]); });
  out.sort(function (x, y) { return y.date.localeCompare(x.date); });
  return out;
}

function deleteDiaryDays(dates, alsoLogs) {
  var deleted = [], failed = [];
  (dates || []).forEach(function (d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) { failed.push(String(d)); return; }
    var targets = [diaryFile(d), polishedFile(d), path.join(DIARY_DIR, '活动-' + d + '.md')];
    if (alsoLogs) targets.push(path.join(LOG_DIR, d + '.jsonl'));
    var any = false;
    targets.forEach(function (p) {
      try { if (fs.existsSync(p)) { fs.unlinkSync(p); any = true; } } catch (e) { failed.push(d); }
    });
    if (any) deleted.push(d);
  });
  return { deleted: deleted, failed: failed };
}

function pruneDiaryDays(keepDays, alsoLogs) {
  var n = Math.max(0, Math.min(3650, parseInt(keepDays, 10) || 0));
  var cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - n);
  var cut = todayStr(cutoff);
  var old = listDiaryDays().filter(function (r) { return r.date < cut; }).map(function (r) { return r.date; });
  var r2 = deleteDiaryDays(old, alsoLogs);
  r2.cutoff = cut;
  return r2;
}

setInterval(function () {
  if (!cfg.polish || job.running) return;
  var now = new Date();
  var date = todayStr(now);
  if (cfg.lastRun === date) return;
  var hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  if (hhmm >= (cfg.time || '22:00')) { generateDiary(); }
}, 60000);

/* ---------------- 页面 ---------------- */
const HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>大肥鱼 控制台</title>
<style>
:root{--bg:#0f1720;--card:#17222d;--line:#243342;--txt:#e6edf3;--dim:#8b9bad;--ok:#35c48b;--bad:#e0655f;--accent:#3fb9a5}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.6 "Microsoft YaHei",system-ui,sans-serif}
.wrap{max-width:880px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:22px;margin:0 0 4px}
.sub{color:var(--dim);font-size:13px;margin-bottom:22px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:22px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.k{color:var(--dim);font-size:12px;margin-bottom:6px}
.v{font-size:16px;font-weight:600;word-break:break-all}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:2px}
.on{background:var(--ok)}.off{background:var(--bad)}
.sec{font-size:13px;color:var(--dim);margin:26px 0 10px;letter-spacing:.5px}
button{background:#1e2f3c;color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:11px 16px;font-size:14px;cursor:pointer;font-family:inherit}
button:hover{border-color:var(--accent)}
button.p{background:var(--accent);border-color:var(--accent);color:#07120f;font-weight:600}
button.d{color:#f0c9c6}
button:disabled{opacity:.45;cursor:default}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
input[type=number]{background:#0c141b;border:1px solid var(--line);color:var(--txt);border-radius:9px;padding:9px;width:80px;text-align:center;font-family:inherit}
input[type=time]{background:#0c141b;border:1px solid var(--line);color:var(--txt);border-radius:9px;padding:8px;font-family:inherit}
.tip{color:var(--dim);font-size:12.5px;margin-top:14px;line-height:1.7}
.bar{height:8px;background:#0c141b;border-radius:6px;overflow:hidden;margin:14px 0 8px}
.bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#2f9e8a,#3fb9a5);transition:width .4s}
.dtext{white-space:pre-wrap;font-size:14px;line-height:1.9;color:#dbe6ef;margin-top:12px}
.thought{font-size:13px;color:#a9b8c7;border-left:2px solid #2b3d4f;padding:3px 0 3px 10px;margin:9px 0}
.qline{color:#8ea6bb;font-size:12.5px;margin-top:2px}
.dayrow{display:flex;align-items:center;gap:10px;font-size:13px;color:#b9c8d6;padding:6px 0;border-bottom:1px dashed #22303d}
.dayrow input{accent-color:#3fb9a5}
.ck{display:inline-flex;align-items:center;gap:7px;font-size:13px;color:#b9c8d6;cursor:pointer}
.sw{display:inline-block;width:44px;height:24px;border-radius:12px;background:#2b3a48;position:relative;cursor:pointer;vertical-align:middle}
.sw.on{background:var(--accent)}
.sw i{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:.18s}
.sw.on i{left:23px}
.toast{position:fixed;left:50%;transform:translateX(-50%);bottom:26px;background:#1e2f3c;border:1px solid var(--accent);color:#fff;padding:11px 18px;border-radius:10px;font-size:13.5px;opacity:0;pointer-events:none;transition:.25s}
.toast.show{opacity:1}
</style></head><body><div class="wrap">
<h1>大肥鱼 控制台</h1>
<div class="sub">本地管理面板 · 127.0.0.1:${PORT} · 最后刷新 <span id="tm">-</span></div>
<div class="grid">
<div class="card"><div class="k">桥服务 Hub</div><div class="v" id="hub">-</div></div>
<div class="card"><div class="k">QQ / NapCat</div><div class="v" id="qq">-</div></div>
<div class="card"><div class="k">登录账号</div><div class="v" id="acc">-</div></div>
<div class="card"><div class="k">主动接话（空转消耗）</div><div class="v" id="pro">-</div></div>
<div class="card"><div class="k">模型</div><div class="v" id="model">-</div></div>
<div class="card"><div class="k">主人 / 群白名单</div><div class="v" id="wl">-</div></div>
</div>
<div class="sec">操作</div>
<div class="row">
<button class="p" data-a="start">上线 · 省 Token</button>
<button data-a="startfull">上线 · 完整（开主动接话）</button>
<button data-a="hubstop">挂机（只停 Hub）</button>
<button class="d" data-a="stopall">全部下线</button>
</div>
<div class="sec">定时挂机</div>
<div class="row"><input id="min" type="number" min="1" value="60"><span class="tip" style="margin:0">分钟后自动停 Hub</span><button data-a="timed">上线 + 定时挂机</button></div>
<div class="sec">小鱼日记</div>
<div class="card">
<div class="row" style="justify-content:space-between"><span style="font-weight:600">今天这一天（自动记，不花 token）</span><span class="tip" style="margin:0" id="plainat">-</span></div>
<div class="dtext" id="plaintext">今天的自动日记还没写出来。</div>
<div class="tip" style="margin-top:12px" id="logline">实时日志：初始化…</div>
<div class="sec" style="margin-top:20px" id="thsec">今天留下的心事</div>
<div id="thoughts" class="tip">-</div>
<div class="sec" style="margin-top:20px" id="actsec">今天做过的事</div>
<div id="acts" class="tip">-</div>
</div>

<div class="sec" id="polToggle" style="cursor:pointer;user-select:none">小鱼日记 · 润色版（调模型） ▸</div>
<div id="polBox" style="display:none">
<div class="card">
<div class="row"><span class="sw" id="sw"><i></i></span>
<span id="swtxt">每晚自动润色成一篇</span>
<span style="color:var(--dim);margin-left:6px">时间</span><input id="dtime" type="time" value="22:00">
<button id="runtn" class="p">立即生成</button></div>
<div class="bar"><i id="bar"></i></div>
<div class="row" style="justify-content:space-between"><span class="tip" style="margin:0" id="dstage">空闲</span><span id="dpct" style="font-weight:700">0%</span></div>
<div class="dtext" id="dtext">今天的润色版还没生成。</div>
<div class="tip">开关打开后，每天到点会用一次 deepseek-flash 把当天的心事写成一篇第一人称日记（约 3-5k token）。关着就完全不花钱。「立即生成」是一次性的，点一次花一次。</div>
</div>
</div>

<div class="sec">日记归档</div>
<div class="card">
<div class="row">
<span>翻哪一天</span>
<select id="arcDate" style="background:#0c141b;color:#e6edf3;border:1px solid var(--line);border-radius:9px;padding:9px;font-family:inherit"></select>
<button id="arcBtn">查看</button>
<button id="arcAll">看合集</button>
<span class="tip" style="margin:0">全部日记汇总在 <span style="color:#9fb3c6">日记\全部日记.md</span></span>
</div>
<div class="dtext" id="arcBox">选一天，上面就能翻到那天的日记。</div>
</div>
<div class="sec">小鱼的手脚（语音 / 图片）</div>
<div class="card">
<div class="row" style="justify-content:space-between"><span style="font-weight:600">能不能自己发语音、发图片</span><span class="tip" style="margin:0" id="mediatag">读取中…</span></div>
<div class="row" style="margin-top:14px">
<span class="sw" id="mswVoice"><i></i></span><span style="margin-right:6px" id="mvtxt">允许发语音</span>
<span class="sw" id="mswImage" style="margin-left:18px"><i></i></span><span style="margin-right:6px" id="mitxt">允许发图</span>
<span class="sw" id="mswDraw" style="margin-left:18px"><i></i></span><span style="margin-right:6px" id="mdtxt">允许生图</span>
</div>
<div class="row" style="margin-top:14px">
<button id="mtestVoice">测一条语音</button>
<button id="mtestImage">测一张图</button>
<button id="mtestDraw">测一张生图</button>
<span class="tip" style="margin:0" id="mmsg">点一下会真的发到你的 QQ</span>
</div>
<div class="row" style="margin-top:14px">
<input id="arkkey" placeholder="豆包（火山方舟）API Key：填了就用豆包生图" style="flex:1;min-width:260px">
<button id="arkSave">保存 key</button>
</div>
<div id="mevents" class="tip" style="margin-top:12px">-</div>
<div class="tip">语音用 Edge-TTS 在本机合成，免费、不耗模型额度；搜图走百度图片、不要 key；生图默认关闭，打开后走免费接口（画质一般）或你填的豆包 key。三个开关关掉后，小鱼就算想发也会被服务拒绝。改动立即生效，不用重启。</div>
</div>

<div class="sec" id="cleanToggle" style="cursor:pointer;user-select:none">清理日记（按天） ▾</div>
<div id="cleanBox" style="display:none">
<div class="card">
<div class="row">
<span>只保留最近</span><input id="keep" type="number" min="0" max="3650" value="7"><span>天</span>
<button id="prune">清理更早的</button>
<button id="reload2">刷新列表</button>
</div>
<div class="row" style="margin-top:10px">
<label class="ck"><input id="alsolog" type="checkbox"> 连实时流水一起删（logs\小鱼日志）</label>
</div>
<div id="diaryList" class="tip">读取中…</div>
<div class="row" style="margin-top:10px"><button class="d" id="delsel">删除选中的日期</button></div>
<div class="tip">只删「日记」目录下当天的 md 和「活动-当天」md；勾了流水才会动 logs。删掉后再点「立即生成」可以重写当天，但日志没了就只剩心事。</div>
</div>
</div>
</div><div class="toast" id="toast"></div>
<script src="/ui.js"></script>
</body></html>`;

var server = http.createServer(function (req, res) {
  var u = (req.url || '/').split('?')[0];
  function json(code, obj) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  }
  if (u === '/api/status') {
    getStatus().then(function (s) { json(200, s); });
    return;
  }
  if (u === '/api/diary/state') { json(200, diaryState()); return; }
  if (u === '/api/media/state') { json(200, mediaState()); return; }
  if (u === '/api/media/config' && req.method === 'POST') {
    var bm = '';
    req.on('data', function (c) { bm += c; });
    req.on('end', function () {
      var p = {};
      try { p = JSON.parse(bm || '{}'); } catch (e) {}
      var patch = {};
      if (typeof p.voice === 'boolean') patch.voice = p.voice;
      if (typeof p.image === 'boolean') patch.image = p.image;
      if (typeof p.allowDraw === 'boolean') patch.allowDraw = p.allowDraw;
      if (typeof p.arkApiKey === 'string') patch.arkApiKey = p.arkApiKey.trim();
      if (typeof p.arkModel === 'string' && p.arkModel.trim()) patch.arkModel = p.arkModel.trim();
      var next = writeMediaConfig(patch);
      json(200, { ok: true, config: next });
    });
    return;
  }
  if (u === '/api/media/test' && req.method === 'POST') {
    var bt = '';
    req.on('data', function (c) { bt += c; });
    req.on('end', function () {
      var p3 = {};
      try { p3 = JSON.parse(bt || '{}'); } catch (e) {}
      var kind = p3.kind === 'image' ? 'image' : (p3.kind === 'draw' ? 'draw' : 'voice');
      var cfgNow = mediaConfig();
      if (kind === 'voice' && !cfgNow.voice) { json(200, { ok: false, message: '「允许发语音」是关的，先打开开关再测。' }); return; }
      if (kind === 'image' && !cfgNow.image) { json(200, { ok: false, message: '「允许发图」是关的，先打开开关再测。' }); return; }
      if (kind === 'draw' && !cfgNow.allowDraw) { json(200, { ok: false, message: '「允许生图」是关的，先打开开关再测。' }); return; }
      var arg = String(p3.text || '').trim();
      if (!arg) arg = kind === 'voice' ? '老大，我在，声音测试。'
        : (kind === 'draw' ? '一只橘色的小猫蜷在窗台上睡觉，午后阳光，水彩插画风格' : '橘猫 睡觉');
      runMediaCli(kind, arg, function (r) { json(200, r); });
    });
    return;
  }
  if (u === '/api/diary/config' && req.method === 'POST') {
    var b1 = '';
    req.on('data', function (c) { b1 += c; });
    req.on('end', function () {
      try {
        var d = JSON.parse(b1 || '{}');
        if (d.toggle) cfg.polish = !cfg.polish;
        if (typeof d.polish === 'boolean') cfg.polish = d.polish;
        if (d.time && /^[0-2][0-9]:[0-5][0-9]$/.test(d.time)) cfg.time = d.time;
        writeJson(DIARY_CFG, cfg);
      } catch (e) {}
      json(200, { ok: true, config: { polish: !!cfg.polish, time: cfg.time } });
    });
    return;
  }
  if (u === '/api/diary/list') { json(200, { days: listDiaryDays() }); return; }
  if (u === '/api/diary/all') {
    var allText = '';
    try { allText = fs.readFileSync(path.join(DIARY_DIR, '全部日记.md'), 'utf8'); } catch (e) {}
    json(200, { ok: true, text: allText });
    return;
  }
  if (u === '/api/diary/get') {
    var qd = (req.url.split('date=')[1] || '').split('&')[0];
    qd = decodeURIComponent(qd || '');
    var c = dayContent(qd);
    if (!c) { json(400, { ok: false, error: '日期格式要 YYYY-MM-DD' }); return; }
    json(200, { ok: true, date: c.date, plain: c.plain, polished: c.polished, activity: c.activity });
    return;
  }
  if (u === '/api/diary/delete' && req.method === 'POST') {
    var bd = '';
    req.on('data', function (c) { bd += c; });
    req.on('end', function () {
      var p = {};
      try { p = JSON.parse(bd || '{}'); } catch (e) {}
      var rd = deleteDiaryDays(p.dates || [], !!p.alsoLogs);
      var st = diaryState();
      writeArchive();
      json(200, { ok: true, deleted: rd.deleted, failed: rd.failed, days: listDiaryDays(), text: st.text });
    });
    return;
  }
  if (u === '/api/diary/prune' && req.method === 'POST') {
    var bp = '';
    req.on('data', function (c) { bp += c; });
    req.on('end', function () {
      var p2 = {};
      try { p2 = JSON.parse(bp || '{}'); } catch (e) {}
      var rp = pruneDiaryDays(p2.keepDays, !!p2.alsoLogs);
      var st2 = diaryState();
      writeArchive();
      json(200, { ok: true, cutoff: rp.cutoff, deleted: rp.deleted, failed: rp.failed, days: listDiaryDays(), text: st2.text });
    });
    return;
  }
  if (u === '/api/diary/run' && req.method === 'POST') {
    if (job.running) { json(409, { ok: false, error: '正在生成中' }); return; }
    generateDiary();
    json(202, { ok: true });
    return;
  }
  if (u === '/api/action' && req.method === 'POST') {
    var body = '';
    req.on('data', function (c) { body += c; });
    req.on('end', function () {
      var data = {};
      try { data = JSON.parse(body || '{}'); } catch (e) {}
      var name = data.name;
      if (['start', 'startfull', 'hubstop', 'stopall', 'timed'].indexOf(name) < 0) { json(400, { ok: false, msg: 'unknown action' }); return; }
      doAction(name, data.minutes).then(function () { json(200, { ok: true, msg: 'done' }); });
    });
    return;
  }
  if (u === '/ui.js') {
    var js = '/* ui missing */';
    try { js = fs.readFileSync(UI_FILE, 'utf8'); } catch (e) {}
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(js);
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(HTML);
});

server.listen(PORT, '127.0.0.1', function () {
  console.log('大肥鱼控制台已启动: http://127.0.0.1:' + PORT);
  if (process.env.XIAOYU_NO_BROWSER !== '1') {
    spawn('cmd.exe', ['/c', 'start', 'http://127.0.0.1:' + PORT], { windowsHide: true, detached: true }).unref();
  }
});
server.on('error', function (e) {
  if (e.code === 'EADDRINUSE') {
    if (process.env.XIAOYU_NO_BROWSER !== '1') {
      spawn('cmd.exe', ['/c', 'start', 'http://127.0.0.1:' + PORT], { windowsHide: true, detached: true }).unref();
    }
    setTimeout(function () { process.exit(0); }, 800);
    return;
  }
  console.error('控制台启动失败: ' + e.message);
});
