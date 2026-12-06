'use strict';

var busy = false;
var down = false;
var polHead = '小鱼日记 · 润色版（调模型）';
var mediaCfg = { voice: false, image: false };

function $(id) { return document.getElementById(id); }

function setLine(id, ok, onText, offText) {
  var el = $(id);
  el.textContent = '';
  var dot = document.createElement('span');
  dot.className = 'dot ' + (ok ? 'on' : 'off');
  el.appendChild(dot);
  el.appendChild(document.createTextNode(ok ? onText : offText));
}

function toast(msg) {
  var t = $('toast');
  t.textContent = msg;
  t.className = 'toast show';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(function () { t.className = 'toast'; }, 2400);
}

function getJson(url) {
  return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); });
}

function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  }).then(function (r) { return r.json(); });
}

function refresh() {
  getJson('/api/status').then(function (s) {
    setLine('hub', s.hub, '运行中', '未运行');
    setLine('qq', s.onebot, '在线', '未运行');
    $('acc').textContent = s.account ? (s.account + (s.nickname ? '（' + s.nickname + '）' : '')) : '未登录';
    $('pro').textContent = (s.proactive === null || s.proactive === undefined) ? '-' : (s.proactive ? '开（会空转）' : '关');
    $('model').textContent = s.model || '-';
    $('wl').textContent = '群 ' + s.groups + ' 个 / 主人 ' + (s.owner || '-');
    $('tm').textContent = s.time;
  }).catch(function () {});
}

function paint(d) {
  var cfg = d.config || {};
  var job = d.job || {};

  $('sw').className = 'sw' + (cfg.polish ? ' on' : '');
  $('swtxt').textContent = cfg.polish ? '每晚自动润色（已开）' : '每晚自动润色（已关）';
  if (document.activeElement !== $('dtime')) { $('dtime').value = cfg.time || '22:00'; }

  var pct = Math.round(job.percent || 0);
  $('bar').style.width = pct + '%';
  $('dpct').textContent = pct + '%';

  var stage = job.stage || '空闲';
  if (job.error) { stage += '｜' + job.error; }
  if (cfg.lastRun) { stage += '｜上次成稿 ' + cfg.lastRun; }
  $('dstage').textContent = stage;

  polHead = '小鱼日记 · 润色版（调模型） ｜ 开关' + (cfg.polish ? '开' : '关') + (cfg.lastRun ? ' ｜ 上次成稿 ' + cfg.lastRun : '');
  var polBox = $('polBox');
  var polClosed = (polBox.style.display === 'none' || !polBox.style.display);
  $('polToggle').textContent = polHead + (polClosed ? ' ▸' : ' ▴');

  if (d.plain) { $('plaintext').textContent = d.plain; }
  var td = (d.today || {}).date || '';
  if (td) { $('plainat').textContent = '每天自动更新 · ' + td; }
  if (d.text) { $('dtext').textContent = d.text; }
  else { $('dtext').textContent = '今天的润色版还没生成（上面那篇自动日记是免费的，这篇要调模型）。'; }

  var today = d.today || {};
  $('thsec').textContent = '今天留下的心事（' + (today.count || 0) + ' 条）';
  var list = today.thoughts || [];
  var box = $('thoughts');
  box.textContent = '';
  if (!list.length) {
    box.textContent = '今天还没有心事记录。';
  } else {
    for (var i = list.length - 1; i >= 0; i--) {
      var row = document.createElement('div');
      row.className = 'thought';
      row.textContent = list[i].time + ' ｜ ' + list[i].mood + ' — ' + list[i].text;
      box.appendChild(row);
    }
  }

  $('runtn').disabled = !!job.running;

  var acts = d.activities || [];
  $('actsec').textContent = '今天做过的事（' + acts.length + ' 件）';
  var actBox = $('acts');
  actBox.textContent = '';
  if (!acts.length) {
    actBox.textContent = '今天还没有动手做事的记录。';
  } else {
    acts.slice().reverse().forEach(function (a) {
      var row = document.createElement('div');
      row.className = 'thought';
      var head = a.start.slice(11) + ' → ' + a.end.slice(11) + ' ｜ ' + a.title + (a.items ? ' ｜ ' + a.items : '') + (a.ok ? '' : '（有失败）');
      row.textContent = head;
      if (a.queries && a.queries.length) {
        var q = document.createElement('div');
        q.className = 'qline';
        q.textContent = '　搜的是：' + a.queries.join('；');
        row.appendChild(q);
      }
      if (a.notes && a.notes.length) {
        var n = document.createElement('div');
        n.className = 'qline';
        n.textContent = '　做完的想法：' + a.notes.join('；');
        row.appendChild(n);
      }
      actBox.appendChild(row);
    });
  }

  var lg = d.log || {};
  var logLine;
  if (lg.on) {
    logLine = '实时日志：今日已记录 ' + lg.count + ' 条，最新 ' + (lg.lastTs || '-') + '（每 5 秒自动落盘，跟上面开关无关）';
  } else {
    logLine = '实时日志：Hub 未响应' + (lg.error ? '（' + lg.error + '）' : '');
  }
  $('logline').textContent = logLine;
}

function kb(bytes) {
  if (!bytes) return '0';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

function renderDays(days) {
  var box = $('diaryList');
  box.textContent = '';
  var sel = $('arcDate');
  var keep = sel.value;
  sel.textContent = '';
  if (!days.length) {
    box.textContent = '现在一篇日记都还没有。';
    var empty = document.createElement('option');
    empty.textContent = '还没有日记';
    empty.value = '';
    sel.appendChild(empty);
    return;
  }
  days.forEach(function (r) {
    if (r.diary || r.polished) {
      var opt = document.createElement('option');
      opt.value = r.date;
      opt.textContent = r.date + (r.polished ? '（有润色版）' : '');
      sel.appendChild(opt);
    }
    var row = document.createElement('div');
    row.className = 'dayrow';
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = r.date;
    cb.className = 'dayck';
    row.appendChild(cb);
    var txt = document.createElement('span');
    var parts = [r.date];
    parts.push(r.diary ? '自动日记' : '无自动日记');
    if (r.polished) parts.push('润色版');
    if (r.activity) parts.push('活动记录');
    if (r.logBytes) parts.push('流水 ' + kb(r.logBytes));
    parts.push(kb(r.bytes));
    txt.textContent = parts.join('　·　');
    row.appendChild(txt);
    box.appendChild(row);
  });
  if (keep) { sel.value = keep; }
}

function loadDays() {
  return getJson('/api/diary/list').then(function (j) { renderDays(j.days || []); }).catch(function () {});
}

function paintMedia(m) {
  var c = (m && m.config) || {};
  mediaCfg = { voice: !!c.voice, image: !!c.image, allowDraw: !!c.allowDraw };
  $('mswVoice').className = 'sw' + (c.voice ? ' on' : '');
  $('mswImage').className = 'sw' + (c.image ? ' on' : '');
  $('mswDraw').className = 'sw' + (c.allowDraw ? ' on' : '');
  $('mediatag').textContent = '语音' + (c.voice ? '开' : '关')
    + '　｜　发图' + (c.image ? '开' : '关')
    + '　｜　生图' + (c.allowDraw ? '开' : '关');
  var ev = (m && m.events) || [];
  var box = $('mevents');
  box.textContent = '';
  if (!ev.length) {
    box.textContent = '还没有发过东西。';
    return;
  }
  ev.forEach(function (e) {
    var row = document.createElement('div');
    row.className = 'thought';
    var t = (e.ts || '').replace('T', ' ').slice(5, 16);
    var what = e.kind === 'voice' ? '语音' : (e.kind === 'image' ? '图片' : (e.kind || '事件'));
    var txt = t + ' ｜ ' + what;
    if (e.target) txt += ' → ' + e.target;
    if (e.how) txt += '（' + e.how + '）';
    if (e.error) txt += ' ｜ 失败：' + e.error;
    else if (e.ok) txt += ' ｜ 成功';
    row.textContent = txt;
    box.appendChild(row);
  });
}

function load() {
  getJson('/api/diary/state').then(function (d) {
    paint(d);
    if (d.job && d.job.running) {
      if (!down) { down = true; tick(); }
    } else {
      down = false;
    }
  }).catch(function () {});
  getJson('/api/media/state').then(paintMedia).catch(function () {});
  loadDays();
}

function tick() {
  getJson('/api/diary/state').then(function (d) {
    paint(d);
    if (d.job && d.job.running) {
      setTimeout(tick, 900);
    } else {
      down = false;
      toast('生成结束');
    }
  }).catch(function () { setTimeout(tick, 1500); });
}

function bindActions() {
  $('sw').onclick = function () {
    postJson('/api/diary/config', { toggle: true }).then(function () {
      load();
      toast('开关已切换');
    });
  };

  $('dtime').onchange = function () {
    var v = this.value;
    postJson('/api/diary/config', { time: v }).then(function () {
      toast('已保存 ' + v);
    });
  };

  $('runtn').onclick = function () {
    postJson('/api/diary/run', {}).then(function (j) {
      if (j.ok) { toast('开始生成…'); down = false; tick(); }
      else { toast(j.error || '启动失败'); }
    });
  };

  $('reload2').onclick = function () { loadDays(); };

  function showArchive(res) {
    if (!res || !res.ok) { $('arcBox').textContent = '没读到这一天的日记。'; return; }
    var parts = [];
    if (res.plain) { parts.push('【自动日记】\n' + res.plain); }
    if (res.polished) { parts.push('【润色版】\n' + res.polished); }
    if (res.activity) { parts.push('【那天做过的事】\n' + res.activity); }
    $('arcBox').textContent = parts.length ? parts.join('\n\n') : '这一天还没有日记。';
  }

  $('arcBtn').onclick = function () {
    var d = $('arcDate').value;
    if (!d) { toast('还没有可翻的日期'); return; }
    $('arcBox').textContent = '读取中…';
    getJson('/api/diary/get?date=' + encodeURIComponent(d)).then(showArchive).catch(function () { $('arcBox').textContent = '读取失败'; });
  };

  $('arcAll').onclick = function () {
    getJson('/api/diary/all').then(function (r) {
      $('arcBox').textContent = (r && r.text) ? r.text : '合集还没生成。';
    }).catch(function () { $('arcBox').textContent = '读取失败'; });
  };

  var LABEL = { voice: '发语音', image: '发图', allowDraw: '生图' };

  function mediaToggle(key) {
    var patch = {};
    patch[key] = !mediaCfg[key];
    postJson('/api/media/config', patch).then(function (r) {
      if (r && r.config) { paintMedia({ config: r.config }); }
      toast(LABEL[key] + '已' + (r.config[key] ? '打开' : '关闭') + '，立即生效');
      getJson('/api/media/state').then(paintMedia).catch(function () {});
    }).catch(function () { toast('保存失败'); });
  }

  $('mswVoice').onclick = function () { mediaToggle('voice'); };
  $('mswImage').onclick = function () { mediaToggle('image'); };
  $('mswDraw').onclick = function () { mediaToggle('allowDraw'); };

  $('mtestVoice').onclick = function () {
    $('mmsg').textContent = '正在合成语音…';
    postJson('/api/media/test', { kind: 'voice', text: '老大，我在这儿，这是语音测试。' }).then(function (r) {
      $('mmsg').textContent = r.message || (r.ok ? '已发出' : '失败');
      toast(r.ok ? '语音已发到你 QQ' : (r.message || '发送失败'));
      getJson('/api/media/state').then(paintMedia).catch(function () {});
    }).catch(function () { $('mmsg').textContent = '请求失败'; });
  };

  $('mtestImage').onclick = function () {
    $('mmsg').textContent = '正在搜图并发送…';
    postJson('/api/media/test', { kind: 'image', text: '橘猫 睡觉' }).then(function (r) {
      $('mmsg').textContent = r.message || (r.ok ? '已发出' : '失败');
      toast(r.ok ? '图片已发到你 QQ' : (r.message || '发送失败'));
      getJson('/api/media/state').then(paintMedia).catch(function () {});
    }).catch(function () { $('mmsg').textContent = '请求失败'; });
  };

  $('mtestDraw').onclick = function () {
    $('mmsg').textContent = '正在生成图片…';
    postJson('/api/media/test', { kind: 'draw', text: '一只橘色的小猫蜷在窗台上睡觉，午后阳光，水彩插画风格' }).then(function (r) {
      $('mmsg').textContent = r.message || (r.ok ? '已发出' : '失败');
      toast(r.ok ? '生图已发到你 QQ' : (r.message || '生成失败'));
      getJson('/api/media/state').then(paintMedia).catch(function () {});
    }).catch(function () { $('mmsg').textContent = '请求失败'; });
  };

  $('arkSave').onclick = function () {
    var key = $('arkkey').value.trim();
    postJson('/api/media/config', { arkApiKey: key }).then(function (r) {
      toast(key ? '已保存，之后生图走豆包' : '已清空，生图改走免费接口');
      getJson('/api/media/state').then(paintMedia).catch(function () {});
    }).catch(function () { toast('保存失败'); });
  };

  $('cleanToggle').onclick = function () {    var box = $('cleanBox');
    var hidden = box.style.display === 'none' || !box.style.display;
    box.style.display = hidden ? 'block' : 'none';
    this.textContent = hidden ? '清理日记（按天） ▴' : '清理日记（按天） ▾';
    if (hidden) { loadDays(); }
  };

  $('polToggle').onclick = function () {
    var box = $('polBox');
    var hidden = box.style.display === 'none' || !box.style.display;
    box.style.display = hidden ? 'block' : 'none';
    this.textContent = polHead + (hidden ? ' ▴' : ' ▸');
  };

  $('prune').onclick = function () {
    var keep = parseInt($('keep').value, 10);
    if (isNaN(keep) || keep < 0) { toast('天数要填 0 或更大的整数'); return; }
    var alsoLogs = $('alsolog').checked;
    var warn = '将删除「保留最近 ' + keep + ' 天」之前的全部日记' + (alsoLogs ? '，连实时流水一起删（不可恢复）' : '（不可恢复）') + '。确定吗？';
    if (!window.confirm(warn)) return;
    postJson('/api/diary/prune', { keepDays: keep, alsoLogs: alsoLogs }).then(function (r) {
      renderDays(r.days || []);
      if (r.text === '') { $('dtext').textContent = '今天的日记还没生成。'; }
      toast(r.deleted && r.deleted.length ? ('已删除 ' + r.deleted.length + ' 天：' + r.deleted.join('、')) : '没有需要删的日期');
    });
  };

  $('delsel').onclick = function () {
    var picked = [];
    Array.prototype.forEach.call(document.querySelectorAll('.dayck'), function (cb) {
      if (cb.checked) picked.push(cb.value);
    });
    if (!picked.length) { toast('先勾选要删的日期'); return; }
    var alsoLogs2 = $('alsolog').checked;
    if (!window.confirm('确定删除这 ' + picked.length + ' 天吗：' + picked.join('、') + (alsoLogs2 ? '（含实时流水，不可恢复）' : '（不可恢复）'))) return;
    postJson('/api/diary/delete', { dates: picked, alsoLogs: alsoLogs2 }).then(function (r) {
      renderDays(r.days || []);
      if (r.text === '') { $('dtext').textContent = '今天的日记还没生成。'; }
      toast(r.deleted && r.deleted.length ? ('已删除 ' + r.deleted.length + ' 天') : '没有可删的文件');
    });
  };

  var btns = document.querySelectorAll('button[data-a]');
  Array.prototype.forEach.call(btns, function (btn) {
    btn.onclick = function () {
      if (busy) return;
      busy = true;
      var name = btn.getAttribute('data-a');
      var minutes = parseInt($('min').value, 10) || 60;
      toast('正在执行，请稍候…');
      postJson('/api/action', { name: name, minutes: minutes }).then(function (r) {
        setTimeout(function () {
          refresh();
          busy = false;
          toast(r && r.ok ? '已执行' : '执行失败');
        }, 3000);
      }).catch(function () {
        busy = false;
        toast('执行失败');
      });
    };
  });
}

bindActions();
refresh();
load();
setInterval(refresh, 5000);
setInterval(function () { if (!down) load(); }, 20000);
