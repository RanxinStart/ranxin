// =====================================================================
// Cirno 翻译键规范（TrsCore）—— 注入脚本与前端适配层共用的唯一实现
// ---------------------------------------------------------------------
// 为什么必须共用：
//   MTool 在游戏进程里「原地改写文本缓冲区」，它的 key 必须与游戏内字符串
//   逐字节相等才能命中。YouGuan 的 key 也必须与 MTool 的 key 逐字节相等，
//   否则导入 7550 条会命中 0 条。因此「提取时怎么生成 key」与「回写时怎么
//   查 key」必须是同一个函数，不能一边 TS 一边 JS 各写一份。
//
// 加载方式（两种，同一份文件）：
//   1) 游戏内：GameItemStart.ts 用 ?raw 读本文件，拼在 cirno-mod.js 之前
//      一起写入 www/cirno-mod.js（经典脚本，无 import/export）。
//   2) 前端：import '@/views/games/class/cirno-trs-core.js'（副作用导入）后
//      读取 globalThis.CirnoTrsCore。
//
// 因此本文件 **禁止** 出现 import / export 语句。
// =====================================================================
(function (root) {
  'use strict';

  // 连续同码合并的指令码：401 显示文章 / 405 战斗中显示文章 / 105 滚动文字
  var MERGE_CODES = { 401: true, 405: true, 105: true };

  // ─── 1. key 规范化 ───────────────────────────────────────────────────────
  // 只做「无损」规范化：统一换行 + 去掉首尾空白（含全角空格 U+3000 / BOM / NBSP）。
  // 不剥控制码、不压中间空格——任何有损改动都会让 key 与游戏内字符串对不上。
  var TRIM_HEAD = /^[\s\u3000\uFEFF\xA0]+/;
  var TRIM_TAIL = /[\s\u3000\uFEFF\xA0]+$/;

  function normalizeKey(s) {
    if (s == null) return '';
    var t = String(s);
    if (t.indexOf('\r') >= 0) t = t.replace(/\r\n?/g, '\n');
    return t.replace(TRIM_HEAD, '').replace(TRIM_TAIL, '');
  }

  // ─── 2. 剪枝 ─────────────────────────────────────────────────────────────
  // 与 MTool 的取词剪枝对齐，但有一条**故意不同**：
  //   MTool 丢弃 length < 2 的串；我们保留单字（「男」「女」「樹」是合法短词）。
  //   只剪「完全没有文字成分」的串（纯标点 / 纯符号）。
  var RE_PURE_NUM = /^[0-9]+$/;
  var RE_LONG_HEX = /^[0-9a-fA-F]{38,}$/;
  var RE_HASH32 = /^[0-9a-zA-Z]{32}$/;
  var RE_SPRINTF = /^sprintf\(\s*["']/;

  function hasTextChar(s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0x30 && c <= 0x39) return true;        // 0-9
      if (c >= 0x41 && c <= 0x5a) return true;        // A-Z
      if (c >= 0x61 && c <= 0x7a) return true;        // a-z
      if (c >= 0x3041 && c <= 0x30ff) {               // 平假名 / 片假名
        // 排除中黑（U+30FB）与浊点（U+309B/309C）：它们常被拼成「・・・」这类纯符号行
        if (c === 0x30fb || c === 0x309b || c === 0x309c) continue;
        return true;
      }
      if (c >= 0x3400 && c <= 0x4dbf) return true;    // CJK 扩展A
      if (c >= 0x4e00 && c <= 0x9fff) return true;    // CJK 统一表意
      if (c >= 0xac00 && c <= 0xd7af) return true;    // 谚文
      if (c >= 0xd800 && c <= 0xdbff) return true;    // 代理对（扩展B+），按有文字处理
      if (c >= 0xff10 && c <= 0xff19) return true;    // 全角数字
      if (c >= 0xff21 && c <= 0xff3a) return true;    // 全角大写
      if (c >= 0xff41 && c <= 0xff5a) return true;    // 全角小写
    }
    return false;
  }

  function isPrunableKey(s) {
    if (!s) return true;
    if (RE_PURE_NUM.test(s)) return true;
    if (RE_LONG_HEX.test(s)) return true;
    if (RE_HASH32.test(s)) return true;
    if (RE_SPRINTF.test(s)) return true;
    if (!hasTextChar(s)) return true;                 // 纯标点 / 纯符号 / 纯空白
    return false;
  }

  // 收集入口：规范化 + 剪枝，返回 '' 表示丢弃
  function toKey(s) {
    var k = normalizeKey(s);
    if (isPrunableKey(k)) return '';
    return k;
  }

  // ─── 3. 乱码检出 ─────────────────────────────────────────────────────────
  // MTool 的译文有 79.9% 混入 CJK 扩展A 区字符（编码/字库转换 bug），实测分布
  // 在「0%」与「≥5%」之间有干净空隙，故阈值取 2% 即可，不会误杀正常译文。
  var GARBLE_DEFAULT_THRESHOLD = 0.02;

  function isGarbleCode(c) {
    return (c >= 0x3400 && c <= 0x4dbf) || (c >= 0xe000 && c <= 0xf8ff);
  }

  function detectGarbled(s, threshold) {
    var t = s == null ? '' : String(s);
    if (!t) return { ratio: 0, garbled: false, count: 0 };
    var bad = 0;
    for (var i = 0; i < t.length; i++) {
      if (isGarbleCode(t.charCodeAt(i))) bad++;
    }
    var ratio = bad / t.length;
    var th = typeof threshold === 'number' ? threshold : GARBLE_DEFAULT_THRESHOLD;
    return { ratio: ratio, garbled: ratio >= th, count: bad };
  }

  // ─── 4. 多行合并 / 拆回 ──────────────────────────────────────────────────
  // 采集：把连续同码指令的 parameters[0] 用 '\n' 拼成一条 key。
  function mergeLines(lines) {
    if (!lines || !lines.length) return '';
    var parts = [];
    for (var i = 0; i < lines.length; i++) parts.push(lines[i] == null ? '' : String(lines[i]));
    return parts.join('\n');
  }

  // 回写：按 '\n' 拆回 n 行。
  // 行数不匹配时**不允许丢字**：多出的行合并进最后一行，不足的补空串。
  function splitToLines(text, n) {
    if (n <= 0) return [];
    var parts = text == null ? [] : String(text).split('\n');
    if (parts.length === n) return parts;
    if (parts.length < n) {
      while (parts.length < n) parts.push('');
      return parts;
    }
    var head = parts.slice(0, n - 1);
    head.push(parts.slice(n - 1).join('\n'));
    return head;
  }

  // ─── 5. 分级 ─────────────────────────────────────────────────────────────
  // P0 剧情对话（401/405/105 合并段、102 选项、301/303 提示）
  // P1 道具/技能/状态/角色/职业/术语/系统消息/地图名
  // P2 敌人 / 敌群（战斗中出现频率低，且多为专有名词）
  function classifySource(src) {
    var s = String(src || '');
    if (s === 'dialogue' || s === 'choice' || s === 'battleText' || s === 'nameInput') return 'P0';
    if (s === 'enemy' || s === 'troop') return 'P2';
    return 'P1';
  }

  var PRIORITY_LABELS = { P0: '剧情对话', P1: '道具技能状态', P2: '敌人敌群' };

  var api = {
    MERGE_CODES: MERGE_CODES,
    normalizeKey: normalizeKey,
    isPrunableKey: isPrunableKey,
    toKey: toKey,
    hasTextChar: hasTextChar,
    detectGarbled: detectGarbled,
    isGarbleCode: isGarbleCode,
    mergeLines: mergeLines,
    splitToLines: splitToLines,
    classifySource: classifySource,
    PRIORITY_LABELS: PRIORITY_LABELS,
    GARBLE_DEFAULT_THRESHOLD: GARBLE_DEFAULT_THRESHOLD,
    version: '1.0.0',
  };

  if (typeof module === 'object' && module && module.exports) module.exports = api; // node 测试用
  root.CirnoTrsCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
