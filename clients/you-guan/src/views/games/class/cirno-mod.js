// =====================================================================
// 游戏编辑器 - RPG Maker MV/MZ 注入脚本
// ---------------------------------------------------------------------
// 此文件由 YouGuan 在启动游戏时复制到游戏 www/ 目录下，
// 并在 www/index.html 顶部以 <script src="cirno-mod.js"></script> 引入。
// 利用 nw.js 自带的 Node.js 起 HTTP 服务（默认 9223 端口），
// 暴露 $gameParty / $gamePlayer / $gameVariables / $gameSwitches 等内部对象。
// 关闭游戏时由 YouGuan 自动复原 index.html 并删除本文件。
// =====================================================================
(function () {
  if (typeof require !== 'function') return; // 非 nw.js 环境直接退出
  var http = require('http');
  var url = require('url');
  var fs = require('fs');
  var path = require('path');

  var CIRNO_PORT = 9223;

  // ─── 辅助：返回 www 目录路径（RPG Maker 资源根目录） ──────────────────────
  // 兼容两种打包模式：
  //   - 标准模式：资源在 gameDir/www/ 下（有 www 文件夹）
  //   - 部署模式：资源直接在 gameDir/ 下（无 www 文件夹，Deployment 打包）
  // 修复 Bug：window.nw.App.dataPath 是 nw.js 用户数据目录，不是游戏根目录
  function getWwwDir() {
    var candidates = [];

    // 1. process.cwd() 通常是游戏启动目录
    if (typeof process !== 'undefined' && process.cwd) {
      candidates.push(process.cwd());
    }

    // 2. 通过 process.execPath 反推（游戏 exe 同级目录）
    try {
      if (typeof process !== 'undefined' && process.execPath) {
        candidates.push(path.dirname(process.execPath));
      }
    } catch (e) {}

    // 3. window.nw.App.dataPath 兜底
    try {
      if (typeof window !== 'undefined' && window.nw && window.nw.App && window.nw.App.dataPath) {
        candidates.push(window.nw.App.dataPath);
      }
    } catch (e) {}

    // 找到第一个包含 RPG Maker 资源的候选
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      try {
        // 标准模式：gameDir/www/data 存在 → www 目录是 gameDir/www
        if (fs.existsSync(path.join(c, 'www', 'data'))) {
          return path.join(c, 'www');
        }
        // 部署模式：gameDir/data 直接存在（无 www 文件夹）→ www 目录就是 gameDir 本身
        if (fs.existsSync(path.join(c, 'data'))) {
          return c;
        }
      } catch (e) {}
    }

    return candidates[0] || '.';
  }

  // ─── 缓存：tileset flags / 地图原始数据 ────────────────────────────────────
  // 避免每次 /maps/:id/blocked 请求都重新读文件
  var tilesetFlagsCache = null;      // Tilesets.json 全量数组
  var mapDataCache = {};              // { mapId: { data, width, height, tilesetId, events, loaded } }

  function loadTilesetsFlags() {
    if (tilesetFlagsCache) return tilesetFlagsCache;
    try {
      var baseDir = getWwwDir();
      var p = path.join(baseDir, 'data','Tilesets.json');
      var content = fs.readFileSync(p, 'utf-8');
      tilesetFlagsCache = JSON.parse(content);
    } catch (e) {
      tilesetFlagsCache = [];
    }
    return tilesetFlagsCache;
  }

  // 读取 MapXXX.json 并缓存
  function loadMapDataFile(mapId) {
    if (mapDataCache[mapId]) return mapDataCache[mapId];
    try {
      var baseDir = getWwwDir();
      var p = path.join(baseDir, 'data','Map' + ('000' + mapId).slice(-3) + '.json');
      var content = fs.readFileSync(p, 'utf-8');
      var m = JSON.parse(content);
      mapDataCache[mapId] = {
        width: m.width || 0,
        height: m.height || 0,
        data: m.data || [],
        tilesetId: m.tilesetId || 0,
        events: (m.events || []).filter(Boolean).map(function (ev) {
          return { id: ev.id, x: ev.x, y: ev.y, name: ev.name || '' };
        }),
        loaded: true
      };
    } catch (e) {
      mapDataCache[mapId] = { loaded: false, error: String(e) };
    }
    return mapDataCache[mapId];
  }

  // 取 tileset flags 数组（对应 $gameMap.tilesetFlags() 的返回值）
  function getTilesetFlagsForMap(mapId) {
    var map = loadMapDataFile(mapId);
    if (!map.loaded) return [];
    var tilesets = loadTilesetsFlags();
    var ts = tilesets[map.tilesetId];
    return (ts && ts.flags) || [];
  }

  // ─── 核心：基于 tileId 与 flags 计算通行性 ─────────────────────────────────
  // 复刻 rpg_objects.js 中 Game_Map.prototype.checkPassage 的逻辑：
  //   var flags = this.tilesetFlags();
  //   var tiles = this.allTiles(x, y);  // = tileEventsXy + layeredTiles
  //   for (var i = 0; i < tiles.length; i++) {
  //     var flag = flags[tiles[i]];
  //     if ((flag & 0x10) !== 0) continue;        // [*] 无效果，跳过
  //     if ((flag & bit) === 0) return true;     // [o] 可通行
  //     if ((flag & bit) === bit) return false;  // [x] 不可通行
  //   }
  //   return false;
  //
  // layeredTiles(x, y) = [tileId(x,y,3), tileId(x,y,2), tileId(x,y,1), tileId(x,y,0)]
  // tileId(x, y, z) = $dataMap.data[(z * height + y) * width + x] || 0
  //
  // 参数 bit = 0x0f 表示「任意方向都不可通行」的位掩码
  function calcBlocked(mapId, bit) {
    var map = loadMapDataFile(mapId);
    if (!map.loaded) return [];
    var flags = getTilesetFlagsForMap(mapId);
    if (!flags.length) return [];

    var w = map.width;
    var h = map.height;
    var data = map.data;
    var blocked = [];

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        // 计算 4 层 tileId（z = 3, 2, 1, 0），与 layeredTiles 顺序一致
        var passable = false;
        for (var z = 3; z >= 0; z--) {
          var tileId = data[(z * h + y) * w + x] || 0;
          var flag = flags[tileId];
          if (flag === undefined) continue;
          if ((flag & 0x10) !== 0) continue;          // [*] 无效果，跳过
          if ((flag & bit) === 0) { passable = true; break; }  // [o] 可通行
          if ((flag & bit) === bit) { passable = false; break; } // [x] 不可通行
        }
        if (!passable) {
          blocked.push({ x: x, y: y });
        }
      }
    }
    return blocked;
  }

  // ─── 翻译：收集 / 应用 / 中间件 ──────────────────────────────────────────────
  // 文本来源：$dataSystem / $dataSystem.terms / $dataActors / $dataClasses / $dataSkills /
  //           $dataItems / $dataWeapons / $dataArmors / $dataStates / $dataEnemies / $dataTroops /
  //           $dataCommonEvents / $dataMapInfos / $dataMap / MapXXX.json
  // 导出/导入格式：{ "原文": "译文", ... }（琪露诺式文本替换）
  //   导出时 value 为空字符串（待翻译）；导入时按"字段值===原文则替换为译文"

  // 共享 key 规范（cirno-trs-core.js，与前端适配层同一份实现）
  // 由 GameItemStart.ts 在注入时把该文件拼在本脚本之前，因此这里是全局变量。
  var TRSC = (typeof CirnoTrsCore !== 'undefined' && CirnoTrsCore) ? CirnoTrsCore : null;
  if (!TRSC) {
    console.error('[Cirno] cirno-trs-core.js 未加载，翻译功能不可用（key 规范缺失）');
  }

  // 当前取词来源标签，用于分级（P0 剧情 / P1 道具技能状态 / P2 敌人敌群）
  var trCurrentSrc = 'database';
  var trPriorityOf = {}; // key -> 'P0' | 'P1' | 'P2'

  function setTrSrc(src) {
    trCurrentSrc = src;
  }

  // 收集一条原文：规范化 → 剪枝 → 去重
  function trPush(out, original) {
    if (!TRSC) return;
    var k = TRSC.toKey(original);
    if (!k) return; // 空 / 纯数字 / hash / 纯符号 → 剪掉
    if (!out.hasOwnProperty(k)) out[k] = ''; // 同原文只保留一个 key，避免重复
    if (!trPriorityOf[k]) trPriorityOf[k] = TRSC.classifySource(trCurrentSrc);
  }

  // 按 key 取译文：先原样命中，再规范化命中（key 在收集时已规范化）
  function trGet(map, value) {
    if (!map || typeof value !== 'string') return '';
    var v = map[value];
    if (typeof v === 'string' && v !== '') return v;
    if (!TRSC) return '';
    var k = TRSC.normalizeKey(value);
    if (k !== value) {
      v = map[k];
      if (typeof v === 'string' && v !== '') return v;
    }
    return '';
  }

  // 遍历 $dataSystem.terms（菜单按钮/战斗命令/系统消息/参数名）收集文本
  // terms 结构：{ basic: [], commands: [], messages: {}, params: [], ... }
  function trCollectTerms(terms, out) {
    if (!terms || typeof terms !== 'object') return;
    for (var grp in terms) {
      if (!terms.hasOwnProperty(grp)) continue;
      var v = terms[grp];
      if (Array.isArray(v)) {
        for (var i = 0; i < v.length; i++) trPush(out, v[i]);
      } else if (typeof v === 'object' && v !== null) {
        for (var k in v) {
          if (v.hasOwnProperty(k)) trPush(out, v[k]);
        }
      } else if (typeof v === 'string') {
        trPush(out, v);
      }
    }
  }

  // 遍历事件命令列表，收集文本命令
  //   401/405/105：显示文章 / 战斗中显示文章 / 滚动文字
  //               → **连续同码合并为一条**，用 '\n' 连接（与 MTool 对齐，避免一句话被拆成多段）
  //   102：Show Choices（parameters[0] 为字符串数组）
  //   301：Battle Processing（parameters[5]=逃跑文本、parameters[6]=失败文本，可空）
  //   303：Name Input（parameters[4]=标题文本）
  //   356：Plugin Command（不收集，避免误翻译脚本指令）
  function trCollectCommands(list, out) {
    if (!list || !list.length) return;
    var i = 0;
    while (i < list.length) {
      var cmd = list[i];
      if (!cmd || !cmd.parameters) { i++; continue; }

      if (TRSC && TRSC.MERGE_CODES[cmd.code]) {
        var runCode = cmd.code;
        var parts = [];
        var j = i;
        while (j < list.length && list[j] && list[j].code === runCode && list[j].parameters) {
          if (typeof list[j].parameters[0] === 'string') parts.push(list[j].parameters[0]);
          j++;
        }
        if (parts.length) {
          setTrSrc('dialogue');
          // 单行也走合并路径，保证「单行 key」与「多行 key」同一套规范化
          trPush(out, TRSC.mergeLines(parts));
        }
        i = j;
        continue;
      }

      if (cmd.code === 102 && Array.isArray(cmd.parameters[0])) {
        setTrSrc('choice');
        for (var ci = 0; ci < cmd.parameters[0].length; ci++) {
          trPush(out, cmd.parameters[0][ci]);
        }
      } else if (cmd.code === 301) {
        // 战斗处理：逃跑文本 parameters[5]、失败文本 parameters[6]
        setTrSrc('battleText');
        trPush(out, cmd.parameters[5]);
        trPush(out, cmd.parameters[6]);
      } else if (cmd.code === 303) {
        // 名称输入：标题文本 parameters[4]
        setTrSrc('nameInput');
        trPush(out, cmd.parameters[4]);
      }
      i++;
    }
  }

  // 遍历事件命令列表，按"原文→译文"全文替换
  // 连续同码（401/405/105）按合并段整段查表 → 命中后按 '\n' 拆回各行
  // 合并段未命中时退化为逐行查表（兼容旧的按行翻译文件 / MTool 的按行 key）
  // 行数不匹配时：多出的行并入最后一行，不足的补空串（不丢字）
  // 返回成功替换的条数
  function trApplyCommands(list, map) {
    if (!list || !list.length || !map) return 0;
    var cnt = 0;
    var i = 0;
    while (i < list.length) {
      var cmd = list[i];
      if (!cmd || !cmd.parameters) { i++; continue; }

      if (TRSC && TRSC.MERGE_CODES[cmd.code]) {
        var runCode = cmd.code;
        var idxs = [];
        var j = i;
        while (j < list.length && list[j] && list[j].code === runCode && list[j].parameters) {
          idxs.push(j);
          j++;
        }

        // 1) 整段合并查表
        if (idxs.length > 1) {
          var texts = [];
          for (var r = 0; r < idxs.length; r++) texts.push(list[idxs[r]].parameters[0]);
          var mergedKey = TRSC.normalizeKey(TRSC.mergeLines(texts));
          var mergedDst = map[mergedKey];
          if (typeof mergedDst === 'string' && mergedDst !== '') {
            var lines = TRSC.splitToLines(mergedDst, idxs.length);
            for (var r2 = 0; r2 < idxs.length; r2++) {
              var cur = list[idxs[r2]].parameters[0];
              if (lines[r2] !== cur) {
                // 不足补空时不要把原本有字的行清掉（会丢原文）
                if (lines[r2] === '' && typeof cur === 'string' && cur !== '') continue;
                list[idxs[r2]].parameters[0] = lines[r2];
                cnt++;
              }
            }
            i = j;
            continue;
          }
        }

        // 2) 逐行兜底
        for (var r3 = 0; r3 < idxs.length; r3++) {
          var orig0 = list[idxs[r3]].parameters[0];
          var dst0 = trGet(map, orig0);
          if (dst0) { list[idxs[r3]].parameters[0] = dst0; cnt++; }
        }
        i = j;
        continue;
      }

      if (cmd.code === 102 && Array.isArray(cmd.parameters[0])) {
        for (var ci = 0; ci < cmd.parameters[0].length; ci++) {
          var orig2 = cmd.parameters[0][ci];
          var dst2 = trGet(map, orig2);
          if (dst2) { cmd.parameters[0][ci] = dst2; cnt++; }
        }
      } else if (cmd.code === 301) {
        // 战斗处理：逃跑文本 parameters[5]、失败文本 parameters[6]
        var d5 = trGet(map, cmd.parameters[5]);
        if (d5) { cmd.parameters[5] = d5; cnt++; }
        var d6 = trGet(map, cmd.parameters[6]);
        if (d6) { cmd.parameters[6] = d6; cnt++; }
      } else if (cmd.code === 303) {
        // 名称输入：标题文本 parameters[4]
        var d4 = trGet(map, cmd.parameters[4]);
        if (d4) { cmd.parameters[4] = d4; cnt++; }
      }
      i++;
    }
    return cnt;
  }

  function currentMapIdSafe() {
    try {
      if (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId) return $gameMap.mapId();
    } catch (e) {}
    if (typeof $dataMap !== 'undefined' && $dataMap && $dataMap.id != null) return $dataMap.id;
    return -1;
  }

  // 收集所有可翻译文本
  // scope: 'current' 仅当前地图 | 'all' 全部地图（读取 MapXXX.json 文件）
  // opts:  { includeNames?: boolean } 变量名/开关名默认**不收**（噪声大、玩家看不到）
  // 返回 { "原文": "", ... }（同原文自动去重）
  function collectAllText(scope, opts) {
    var out = {};
    scope = scope || 'all';
    opts = opts || {};
    var includeNames = opts.includeNames === true;
    trPriorityOf = {};
    setTrSrc('database');

    if (typeof $dataSystem !== 'undefined' && $dataSystem) {
      trPush(out, $dataSystem.gameTitle);
      // terms：菜单按钮/战斗命令/系统消息/参数名（覆盖率提升的关键来源）
      setTrSrc('term');
      trCollectTerms($dataSystem.terms, out);
      if (includeNames) {
        setTrSrc('name');
        var vn = $dataSystem.variables || [];
        for (var vi = 1; vi < vn.length; vi++) {
          if (vn[vi]) trPush(out, vn[vi]);
        }
        var sn = $dataSystem.switches || [];
        for (var si = 1; si < sn.length; si++) {
          if (sn[si]) trPush(out, sn[si]);
        }
      }
    }
    setTrSrc('actor');
    if (typeof $dataActors !== 'undefined' && $dataActors) {
      for (var ai = 1; ai < $dataActors.length; ai++) {
        var a = $dataActors[ai];
        if (!a) continue;
        trPush(out, a.name);
        trPush(out, a.nickname);
        trPush(out, a.profile);
      }
    }
    setTrSrc('class');
    if (typeof $dataClasses !== 'undefined' && $dataClasses) {
      for (var cli = 1; cli < $dataClasses.length; cli++) {
        var cl = $dataClasses[cli];
        if (cl) trPush(out, cl.name);
      }
    }
    setTrSrc('skill');
    if (typeof $dataSkills !== 'undefined' && $dataSkills) {
      for (var ski = 1; ski < $dataSkills.length; ski++) {
        var sk = $dataSkills[ski];
        if (!sk) continue;
        trPush(out, sk.name);
        trPush(out, sk.description);
        trPush(out, sk.message1);
        trPush(out, sk.message2);
      }
    }
    setTrSrc('item');
    if (typeof $dataItems !== 'undefined' && $dataItems) {
      for (var ii = 1; ii < $dataItems.length; ii++) {
        var it = $dataItems[ii];
        if (!it) continue;
        trPush(out, it.name);
        trPush(out, it.description);
      }
    }
    setTrSrc('weapon');
    if (typeof $dataWeapons !== 'undefined' && $dataWeapons) {
      for (var wi = 1; wi < $dataWeapons.length; wi++) {
        var w = $dataWeapons[wi];
        if (!w) continue;
        trPush(out, w.name);
        trPush(out, w.description);
      }
    }
    setTrSrc('armor');
    if (typeof $dataArmors !== 'undefined' && $dataArmors) {
      for (var ari = 1; ari < $dataArmors.length; ari++) {
        var ar = $dataArmors[ari];
        if (!ar) continue;
        trPush(out, ar.name);
        trPush(out, ar.description);
      }
    }
    setTrSrc('state');
    if (typeof $dataStates !== 'undefined' && $dataStates) {
      for (var sti = 1; sti < $dataStates.length; sti++) {
        var st = $dataStates[sti];
        if (!st) continue;
        trPush(out, st.name);
        trPush(out, st.description);
        trPush(out, st.message1);
        trPush(out, st.message2);
        trPush(out, st.message3);
        trPush(out, st.message4);
      }
    }
    setTrSrc('enemy');
    if (typeof $dataEnemies !== 'undefined' && $dataEnemies) {
      for (var eni = 1; eni < $dataEnemies.length; eni++) {
        var en = $dataEnemies[eni];
        if (!en) continue;
        trPush(out, en.name);
      }
    }
    if (typeof $dataTroops !== 'undefined' && $dataTroops) {
      for (var tri = 1; tri < $dataTroops.length; tri++) {
        var tr = $dataTroops[tri];
        if (!tr) continue;
        setTrSrc('troop');
        trPush(out, tr.name);
        if (tr.pages) {
          for (var tp = 0; tp < tr.pages.length; tp++) {
            var tpg = tr.pages[tp];
            if (tpg && tpg.list) trCollectCommands(tpg.list, out);
          }
        }
      }
    }
    if (typeof $dataCommonEvents !== 'undefined' && $dataCommonEvents) {
      for (var cei = 1; cei < $dataCommonEvents.length; cei++) {
        var ce = $dataCommonEvents[cei];
        if (!ce || !ce.list) continue;
        trCollectCommands(ce.list, out);
      }
    }

    // 当前地图事件文本
    if (typeof $dataMap !== 'undefined' && $dataMap && $dataMap.events) {
      for (var ei = 0; ei < $dataMap.events.length; ei++) {
        var ev = $dataMap.events[ei];
        if (!ev || !ev.pages) continue;
        for (var pi = 0; pi < ev.pages.length; pi++) {
          var pg = ev.pages[pi];
          if (!pg || !pg.list) continue;
          trCollectCommands(pg.list, out);
        }
      }
    }

    // 地图名收集：scope=current 仅当前地图，scope=all 所有地图（含 MapXXX.json 事件）
    if (typeof $dataMapInfos !== 'undefined' && $dataMapInfos) {
      var baseDir = getWwwDir();
      var curMapId = currentMapIdSafe();
      for (var mk in $dataMapInfos) {
        if (!$dataMapInfos.hasOwnProperty(mk)) continue;
        var mi = $dataMapInfos[mk];
        if (!mi || mi.id == null) continue;
        setTrSrc('mapName');
        trPush(out, mi.name);
        if (scope !== 'all') continue; // current 模式只收集地图名
        if (mi.id === curMapId) continue; // 当前地图事件已用 $dataMap 收集
        try {
          var mp = path.join(baseDir, 'data','Map' + ('000' + mi.id).slice(-3) + '.json');
          if (!fs.existsSync(mp)) continue;
          var mdata = JSON.parse(fs.readFileSync(mp, 'utf-8'));
          if (mdata && mdata.events) {
            for (var fei = 0; fei < mdata.events.length; fei++) {
              var fev = mdata.events[fei];
              if (!fev || !fev.pages) continue;
              for (var fpi = 0; fpi < fev.pages.length; fpi++) {
                var fpg = fev.pages[fpi];
                if (!fpg || !fpg.list) continue;
                trCollectCommands(fpg.list, out);
              }
            }
          }
        } catch (e) {}
      }
    }

    return out;
  }

  // 带分级的收集结果
  // 返回 { text: {"原文": ""}, priority: {"原文": "P0"|"P1"|"P2"},
  //        counts: { P0: n, P1: n, P2: n }, total: n }
  function collectAllTextDetailed(scope, opts) {
    var text = collectAllText(scope, opts);
    var priority = {};
    var counts = { P0: 0, P1: 0, P2: 0 };
    for (var k in text) {
      if (!text.hasOwnProperty(k)) continue;
      var p = trPriorityOf[k] || 'P1';
      priority[k] = p;
      counts[p] = (counts[p] || 0) + 1;
    }
    return { text: text, priority: priority, counts: counts, total: Object.keys(text).length };
  }
  // ─── 翻译持久化：存储已导入翻译，地图/数据加载后自动重新应用 ────────────────
  // RPG Maker 进入新地图会调用 DataManager.loadMapData 重载 $dataMap，
  // 导致已应用的翻译丢失；这里存储翻译并在关键时机自动重新应用。
  var storedTranslations = null;  // { "原文": "译文", ... }

  // 重新应用已存储的翻译（地图加载后调用，确保新地图事件文本被翻译）
  // 同时刷新 $gameMap 的显示名缓存，让地图名窗口显示翻译后的名称
  function reapplyTranslationsOnMapLoad() {
    if (!storedTranslations) return;
    try {
      // 1. 重新应用 $dataMap 事件命令文本
      if (typeof $dataMap !== 'undefined' && $dataMap && $dataMap.events) {
        for (var ei = 0; ei < $dataMap.events.length; ei++) {
          var ev = $dataMap.events[ei];
          if (!ev || !ev.pages) continue;
          for (var pi = 0; pi < ev.pages.length; pi++) {
            var pg = ev.pages[pi];
            if (pg && pg.list) trApplyCommands(pg.list, storedTranslations);
          }
        }
      }
      // 2. 同步 $gameMap 的 displayName 缓存（RPG Maker 在 Game_Map.setup 时缓存地图名）
      //    修改 $dataMapInfos 后需同步到 $gameMap._displayName 让地图名窗口显示翻译
      if (typeof $gameMap !== 'undefined' && $gameMap && typeof $dataMapInfos !== 'undefined' && $dataMapInfos) {
        try {
          var curId = $gameMap.mapId();
          var info = $dataMapInfos[curId];
          if (info && typeof info.name === 'string') {
            // Game_Map 内部用 _displayName 缓存，直接写入翻译后的名称
            $gameMap._displayName = info.name;
          }
        } catch (e2) {}
      }
      // 3. 触发刷新让新文本立即生效
      if (typeof $gameMap !== 'undefined' && $gameMap && $gameMap.requestRefresh) {
        $gameMap.requestRefresh();
      }
    } catch (e) {
      console.log('[Cirno] 重新应用翻译失败: ' + String(e));
    }
  }

  // 安装地图加载 hook（轮询等待 Game_Map / DataManager 就绪）
  function setupMapLoadHook() {
    if (typeof Game_Map === 'undefined' || !Game_Map.prototype) {
      setTimeout(setupMapLoadHook, 500);
      return;
    }
    if (Game_Map.prototype._cirnoMapHooked) return;
    Game_Map.prototype._cirnoMapHooked = true;

    // hook Game_Map.prototype.setup（每次进入/切换地图都会调用）
    var origSetup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function (mapId) {
      origSetup.call(this, mapId);
      // setup 后 $dataMap 可能还在异步加载，延迟到下一帧重新应用
      var self = this;
      setTimeout(function () { reapplyTranslationsOnMapLoad(); }, 100);
    };
    console.log('[Cirno] Game_Map.prototype.setup hook 已安装');
  }

  // 应用翻译到游戏内存（全文替换：字段值===原文则替换为译文）
  // map: { "原文": "译文", ... }（空译文跳过）
  function applyTranslations(map) {
    var applied = 0;
    var total = 0;
    for (var k in map) { if (map.hasOwnProperty(k) && map[k]) total++; }

    // 辅助：遍历数据数组，对每个 item 的文本字段做"原文→译文"替换
    function applyArr(arr, fields) {
      if (!arr) return;
      for (var j = 1; j < arr.length; j++) {
        var item = arr[j];
        if (!item) continue;
        for (var fi = 0; fi < fields.length; fi++) {
          var f = fields[fi];
          var orig = item[f];
          var tv = trGet(map, orig);
          if (tv) {
            item[f] = tv;
            applied++;
          }
        }
      }
    }

    // 辅助：对 terms 对象（数组/对象混合）做"原文→译文"递归替换
    function applyTerms(terms) {
      if (!terms || typeof terms !== 'object') return;
      for (var grp in terms) {
        if (!terms.hasOwnProperty(grp)) continue;
        var v = terms[grp];
        if (Array.isArray(v)) {
          for (var i = 0; i < v.length; i++) {
            var o = v[i];
            var tvA = trGet(map, o);
            if (tvA) { v[i] = tvA; applied++; }
          }
        } else if (typeof v === 'object' && v !== null) {
          for (var k in v) {
            if (v.hasOwnProperty(k)) {
              var o2 = v[k];
              var tvB = trGet(map, o2);
              if (tvB) { v[k] = tvB; applied++; }
            }
          }
        } else if (typeof v === 'string') {
          var tvC = trGet(map, v);
          if (tvC) { terms[grp] = tvC; applied++; }
        }
      }
    }

    if (typeof $dataSystem !== 'undefined' && $dataSystem) {
      var gt = $dataSystem.gameTitle;
      var tvGt = trGet(map, gt);
      if (tvGt) { $dataSystem.gameTitle = tvGt; applied++; }
      applyTerms($dataSystem.terms);
      var vn2 = $dataSystem.variables || [];
      for (var vi2 = 1; vi2 < vn2.length; vi2++) {
        var tvV = trGet(map, vn2[vi2]);
        if (tvV) { vn2[vi2] = tvV; applied++; }
      }
      var sn2 = $dataSystem.switches || [];
      for (var si2 = 1; si2 < sn2.length; si2++) {
        var tvS = trGet(map, sn2[si2]);
        if (tvS) { sn2[si2] = tvS; applied++; }
      }
    }
    applyArr(typeof $dataActors !== 'undefined' ? $dataActors : null, ['name', 'nickname', 'profile']);
    applyArr(typeof $dataClasses !== 'undefined' ? $dataClasses : null, ['name']);
    applyArr(typeof $dataSkills !== 'undefined' ? $dataSkills : null, ['name', 'description', 'message1', 'message2']);
    applyArr(typeof $dataItems !== 'undefined' ? $dataItems : null, ['name', 'description']);
    applyArr(typeof $dataWeapons !== 'undefined' ? $dataWeapons : null, ['name', 'description']);
    applyArr(typeof $dataArmors !== 'undefined' ? $dataArmors : null, ['name', 'description']);
    applyArr(typeof $dataStates !== 'undefined' ? $dataStates : null, ['name', 'description', 'message1', 'message2', 'message3', 'message4']);
    applyArr(typeof $dataEnemies !== 'undefined' ? $dataEnemies : null, ['name']);
    // 敌群：名称 + 事件命令
    if (typeof $dataTroops !== 'undefined' && $dataTroops) {
      for (var tri2 = 1; tri2 < $dataTroops.length; tri2++) {
        var trp = $dataTroops[tri2];
        if (!trp) continue;
        var tvT = trGet(map, trp.name);
        if (tvT) { trp.name = tvT; applied++; }
        if (trp.pages) {
          for (var tp2 = 0; tp2 < trp.pages.length; tp2++) {
            var tpg2 = trp.pages[tp2];
            if (tpg2 && tpg2.list) applied += trApplyCommands(tpg2.list, map);
          }
        }
      }
    }

    if (typeof $dataCommonEvents !== 'undefined' && $dataCommonEvents) {
      for (var cei2 = 1; cei2 < $dataCommonEvents.length; cei2++) {
        var ce2 = $dataCommonEvents[cei2];
        if (!ce2 || !ce2.list) continue;
        applied += trApplyCommands(ce2.list, map);
      }
    }
    if (typeof $dataMapInfos !== 'undefined' && $dataMapInfos) {
      for (var mk2 in $dataMapInfos) {
        if (!$dataMapInfos.hasOwnProperty(mk2)) continue;
        var mi2 = $dataMapInfos[mk2];
        if (!mi2) continue;
        var tvM = trGet(map, mi2.name);
        if (tvM) { mi2.name = tvM; applied++; }
      }
    }
    if (typeof $dataMap !== 'undefined' && $dataMap && $dataMap.events) {
      for (var ei2 = 0; ei2 < $dataMap.events.length; ei2++) {
        var ev2 = $dataMap.events[ei2];
        if (!ev2 || !ev2.pages) continue;
        for (var pi2 = 0; pi2 < ev2.pages.length; pi2++) {
          var pg2 = ev2.pages[pi2];
          if (!pg2 || !pg2.list) continue;
          applied += trApplyCommands(pg2.list, map);
        }
      }
      try {
        // 同步 $gameMap._displayName 让地图名窗口立即显示翻译
        if (typeof $gameMap !== 'undefined' && $gameMap && typeof $dataMapInfos !== 'undefined' && $dataMapInfos) {
          try {
            var curId3 = $gameMap.mapId();
            var info3 = $dataMapInfos[curId3];
            if (info3 && typeof info3.name === 'string') {
              $gameMap._displayName = info3.name;
            }
          } catch (e3) {}
        }
        if ($gameMap && $gameMap.requestRefresh) $gameMap.requestRefresh();
      } catch (e) {}
    }
    // 存储翻译以便地图重载后自动重新应用
    storedTranslations = map;
    setupMapLoadHook();
    return { applied: applied, total: total };
  }

  // 文本处理中间件：按规则处理文本
  // 规则类型：replace / regex / uppercase / lowercase / trim
  function applyTextRules(text, rules) {
    if (text == null) return text;
    var result = String(text);
    if (!rules || !rules.length) return result;
    for (var ri = 0; ri < rules.length; ri++) {
      var r = rules[ri];
      if (!r || !r.type) continue;
      try {
        if (r.type === 'replace' && r.from != null && r.from !== '') {
          result = result.split(r.from).join(r.replacement != null ? r.replacement : '');
        } else if (r.type === 'regex' && r.pattern) {
          var re = new RegExp(r.pattern, r.flags || 'g');
          result = result.replace(re, r.replacement != null ? r.replacement : '');
        } else if (r.type === 'uppercase') {
          result = result.toUpperCase();
        } else if (r.type === 'lowercase') {
          result = result.toLowerCase();
        } else if (r.type === 'trim') {
          result = result.trim();
        }
      } catch (e) {}
    }
    return result;
  }

  // 存储的文本处理规则（供中间件无参调用时使用）
  var storedTextRules = [];

  // 实时文本捕获日志：hook Game_Message.prototype.add 捕获游戏输出的对话文本
  // 如果设置了中间件规则，日志中显示处理后的文本；开启 liveReplace 时游戏内也显示处理后的文本
  var captureLogs = [];
  var CAPTURE_LOG_MAX = 200;
  var liveReplace = false;

  // 轮询安装 hook（cirno-mod.js 在 <head> 中执行时 Game_Message 尚未定义）
  function setupTextCapture() {
    if (typeof Game_Message === 'undefined' || !Game_Message.prototype) {
      setTimeout(setupTextCapture, 500);
      return;
    }
    if (Game_Message.prototype._cirnoHooked) return;
    Game_Message.prototype._cirnoHooked = true;

    var origAdd = Game_Message.prototype.add;
    Game_Message.prototype.add = function (text, pos) {
      var entry = {
        time: new Date().toISOString(),
        original: String(text || ''),
        processed: '',
        rulesCount: (storedTextRules && storedTextRules.length) || 0,
        error: null
      };
      try {
        if (storedTextRules && storedTextRules.length > 0) {
          var processed = applyTextRules(text, storedTextRules);
          entry.processed = processed;
          if (liveReplace) {
            text = processed;
          }
        }
      } catch (e) {
        entry.error = String(e);
      }
      captureLogs.unshift(entry);
      if (captureLogs.length > CAPTURE_LOG_MAX) captureLogs.length = CAPTURE_LOG_MAX;
      return origAdd.call(this, text, pos);
    };
    console.log('[Cirno] Game_Message.prototype.add hook 已安装');
  }

  setupTextCapture();

  // ─── 游戏内 Toast 提示系统 ──────────────────────────────────────────────────
  // 在游戏画面上方注入 DOM 层 Toast，游戏窗口聚焦时用户直接可见
  // 用于快捷键触发反馈（穿墙/截图）等
  var toastContainer = null;
  var toastTimers = [];

  function ensureToastContainer() {
    if (toastContainer && document.body.contains(toastContainer)) return toastContainer;
    if (typeof document === 'undefined' || !document.body) return null;
    toastContainer = document.createElement('div');
    toastContainer.id = 'cirno-toast-container';
    toastContainer.style.cssText = [
      'position:fixed', 'top:20px', 'left:50%', 'transform:translateX(-50%)',
      'z-index:2147483647', 'pointer-events:none',
      'display:flex', 'flex-direction:column', 'align-items:center', 'gap:8px',
      'font-family:"Microsoft YaHei","Segoe UI",sans-serif',
    ].join(';');
    document.body.appendChild(toastContainer);
    return toastContainer;
  }

  // type: 'info' | 'success' | 'warning' | 'error'
  function showToast(message, type, duration) {
    type = type || 'info';
    duration = duration || 1800;
    var container = ensureToastContainer();
    if (!container) return;
    var toast = document.createElement('div');
    toast.className = 'cirno-toast cirno-toast-' + type;

    // 不同类型样式
    var styles = {
      info: { bg: 'rgba(52, 120, 220, 0.92)', border: 'rgba(120, 180, 255, 0.8)', icon: 'ℹ' },
      success: { bg: 'rgba(34, 160, 100, 0.92)', border: 'rgba(100, 220, 150, 0.8)', icon: '✓' },
      warning: { bg: 'rgba(200, 140, 40, 0.92)', border: 'rgba(255, 200, 100, 0.8)', icon: '⚠' },
      error: { bg: 'rgba(210, 60, 70, 0.92)', border: 'rgba(255, 120, 130, 0.8)', icon: '✕' },
    };
    var s = styles[type] || styles.info;
    toast.style.cssText = [
      'pointer-events:auto',
      'background:' + s.bg,
      'border:1px solid ' + s.border,
      'border-radius:6px',
      'padding:10px 18px 10px 14px',
      'display:flex', 'align-items:center', 'gap:8px',
      'color:#fff', 'font-size:14px', 'font-weight:500',
      'box-shadow:0 4px 20px rgba(0,0,0,0.4)',
      'backdrop-filter:blur(8px)',
      '-webkit-backdrop-filter:blur(8px)',
      'max-width:360px',
      'word-break:break-all',
      'opacity:0',
      'transform:translateY(-12px)',
      'transition:opacity 0.2s ease, transform 0.2s ease',
    ].join(';');

    var iconSpan = document.createElement('span');
    iconSpan.textContent = s.icon;
    iconSpan.style.cssText = 'font-size:16px;font-weight:bold;';
    var msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    toast.appendChild(iconSpan);
    toast.appendChild(msgSpan);
    container.appendChild(toast);

    // 入场动画
    requestAnimationFrame(function () {
      toast.style.opacity = '1';
      toast.style.transform = 'translateY(0)';
    });

    // 退场
    var timer = setTimeout(function () {
      removeToast(toast);
    }, duration);
    toastTimers.push(timer);
  }

  function removeToast(toast) {
    if (!toast || !toast.parentNode) return;
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-12px)';
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 200);
  }

  // ─── 快捷键系统 + 截图捕获 ──────────────────────────────────────────────────
  // 快捷键在游戏窗口内通过 document.addEventListener('keydown') 监听
  // 游戏窗口聚焦时按键即可触发，无需 Tauri globalShortcut
  var shortcutConfig = {
    through: 'F7',       // 穿墙开关
    screenshot: 'F8',    // 截图
    speed: 'F6',         // 游戏加速（避开 RPG Maker F9 调试键）
    win: 'Ctrl+1',       // 战斗胜利
    lose: 'Ctrl+2',      // 战斗失败
    autoDialog: 'Ctrl+3',// 自动对话
  };

  // 键码 → 可读名称映射
  // 注意覆盖标点键：Shift+, = "<"、Shift+. = ">"、Shift+/ = "?" 等
  var KEY_NAMES = {
    112: 'F1', 113: 'F2', 114: 'F3', 115: 'F4', 116: 'F5',
    117: 'F6', 118: 'F7', 119: 'F8', 120: 'F9', 121: 'F10',
    122: 'F11', 123: 'F12',
    32: 'Space', 13: 'Enter', 27: 'Escape', 9: 'Tab',
    192: '`', 189: '-', 187: '=', 220: '\\', 221: ']', 219: '[',
    186: ';', 188: ',', 190: '.', 191: '/', 222: "'",
  };

  function eventToShortcut(e) {
    var parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    var keyName = KEY_NAMES[e.keyCode];
    if (!keyName) {
      if (e.keyCode >= 48 && e.keyCode <= 57) keyName = String(e.keyCode - 48);
      else if (e.keyCode >= 65 && e.keyCode <= 90) keyName = String.fromCharCode(e.keyCode);
      else return null;
    }
    parts.push(keyName);
    return parts.join('+');
  }

  // 待处理截图列表（base64 + 元数据）
  var pendingScreenshots = [];
  var SCREENSHOT_MAX = 12;

  // 切换穿墙
  function toggleThrough() {
    if (typeof $gamePlayer === 'undefined' || !$gamePlayer) return false;
    try {
      $gamePlayer.setThrough(!$gamePlayer._through);
      return $gamePlayer._through;
    } catch (e) {
      console.log('[Cirno] toggleThrough failed: ' + String(e));
      return false;
    }
  }

  // ─── 游戏加速系统 ──────────────────────────────────────────────────────────
  // MV 引擎：修改 SceneManager._deltaTime（固定步长改小 → accumulator 每帧执行多次更新）
  // MZ 引擎：hook SceneManager.updateMain（每帧重复执行 N 次）
  // mode: 'hold' 长按（按住加速，松开恢复）| 'toggle' 切换（按一下开，再按关）
  var speedConfig = { mult: 2, mode: 'hold' };
  var speedActive = false;
  var speedMult = 1;

  // MZ hook 安装（等待 SceneManager 就绪，仅一次）
  function setupSpeedHookMZ() {
    if (typeof SceneManager === 'undefined' || !SceneManager) {
      setTimeout(setupSpeedHookMZ, 1000);
      return;
    }
    if ('_deltaTime' in SceneManager) return; // MV 引擎无需 hook
    if (SceneManager._cirnoSpeedHooked) return;
    SceneManager._cirnoSpeedHooked = true;
    var origUpdateMain = SceneManager.updateMain;
    SceneManager.updateMain = function () {
      origUpdateMain.call(this);
      var n = speedMult | 0;
      for (var i = 1; i < n; i++) {
        origUpdateMain.call(this);
      }
    };
    console.log('[Cirno] MZ 加速 hook 已安装');
  }
  setupSpeedHookMZ();

  function setGameSpeed(mult) {
    speedMult = mult;
    try {
      if (typeof SceneManager !== 'undefined' && SceneManager && '_deltaTime' in SceneManager) {
        // MV：_deltaTime = 1/60/mult → 每秒执行 60*mult 次更新
        SceneManager._deltaTime = (1.0 / 60.0) / mult;
        return true;
      }
    } catch (e) {}
    // MZ：由 hook 读取 speedMult 生效
    return typeof SceneManager !== 'undefined';
  }

  function startSpeed() {
    if (speedActive) return;
    speedActive = true;
    setGameSpeed(speedConfig.mult);
    showToast('加速 x' + speedConfig.mult + ' 已开启', 'info', 1200);
  }

  function stopSpeed() {
    if (!speedActive) return;
    speedActive = false;
    setGameSpeed(1);
    showToast('加速已关闭', 'info', 1200);
  }

  function toggleSpeed() {
    if (speedActive) stopSpeed();
    else startSpeed();
  }

  // ─── 自动对话系统 ──────────────────────────────────────────────────────────
  // 原理：hook Window_Message.prototype.isTriggered，定时器到点时返回 true，
  // 游戏会认为玩家按了确认键，走原生流程推进对话（包括跳过打字机动画）。
  // 选择项窗口（Window_ChoiceList）不受影响，留给玩家手动选择。
  var autoDialogConfig = { interval: 5, on: false };
  var autoDialogTick = false;
  var autoDialogTimer = null;

  // hook 安装（等待 Window_Message 定义就绪，仅一次）
  function setupAutoDialogHook() {
    if (typeof Window_Message === 'undefined') {
      setTimeout(setupAutoDialogHook, 1000);
      return;
    }
    if (Window_Message.prototype._cirnoAutoDialogHooked) return;
    Window_Message.prototype._cirnoAutoDialogHooked = true;
    var origIsTriggered = Window_Message.prototype.isTriggered;
    Window_Message.prototype.isTriggered = function () {
      if (autoDialogTick) {
        autoDialogTick = false; // 消费一次（isTriggered 仅在对话窗口活跃时被调用）
        return true;
      }
      return origIsTriggered.call(this);
    };
    console.log('[Cirno] 自动对话 hook 已安装');
  }
  setupAutoDialogHook();

  function startAutoDialog() {
    if (autoDialogTimer) return;
    autoDialogConfig.on = true;
    autoDialogTimer = setInterval(function () {
      autoDialogTick = true;
    }, autoDialogConfig.interval * 1000);
    showToast('自动对话已开启（每 ' + autoDialogConfig.interval + ' 秒）', 'success', 1800);
  }

  function stopAutoDialog() {
    autoDialogConfig.on = false;
    autoDialogTick = false;
    if (autoDialogTimer) {
      clearInterval(autoDialogTimer);
      autoDialogTimer = null;
    }
    showToast('自动对话已关闭', 'info', 1500);
  }

  function toggleAutoDialog() {
    if (autoDialogConfig.on) stopAutoDialog();
    else startAutoDialog();
  }

  // ─── 战斗快捷控制 ───────────────────────────────────────────────────────────
  function isInBattle() {
    try {
      if (typeof SceneManager === 'undefined' || !SceneManager._scene) return false;
      if (typeof Scene_Battle === 'undefined') return false;
      return SceneManager._scene instanceof Scene_Battle;
    } catch (e) {
      return false;
    }
  }

  // 直接胜利：将敌方全员 HP 归零，由引擎原生 checkBattleEnd 触发胜利流程
  // （经验/金币/掉落正常结算）。直接调 processVictory 存在状态机时序问题：
  // 指令输入阶段调用时 _phase 不匹配，结算流程会被后续 update 覆盖
  function forceBattleWin() {
    if (!isInBattle()) {
      showToast('当前不在战斗中', 'warning', 1500);
      return { success: false, error: 'not in battle' };
    }
    try {
      if (typeof BattleManager === 'undefined' || !BattleManager) {
        return { success: false, error: 'BattleManager not ready' };
      }
      // 敌方全员 HP 归零（隐藏/已死/不死的敌人跳过）
      if (typeof $gameTroop !== 'undefined' && $gameTroop && typeof $gameTroop.members === 'function') {
        var enemies = $gameTroop.members();
        for (var i = 0; i < enemies.length; i++) {
          var en = enemies[i];
          if (en && typeof en.setHp === 'function' && !en.isHidden() && !en.isDead()) {
            en.setHp(0);
          }
        }
      }
      // 走引擎原生全灭检测（时序与正常打死敌人一致）
      if (typeof BattleManager.checkBattleEnd === 'function') {
        BattleManager.checkBattleEnd();
      }
      // 兜底：敌方有不死状态等未触发时，强制走胜利流程
      if (BattleManager._phase) {
        BattleManager.processVictory();
      }
      showToast('战斗胜利！', 'success', 1800);
      return { success: true };
    } catch (e) {
      showToast('战斗胜利失败: ' + String(e), 'error', 2400);
      return { success: false, error: String(e) };
    }
  }

  // 直接失败：将队伍全员 HP 归零，由引擎原生 checkBattleEnd 触发失败流程
  // （可失败战斗回到地图，否则 Game Over）。直接调 processDefeat 存在状态机
  // 时序问题：MZ 中结算流程会被后续 update 覆盖，表现为触发失败却显示胜利
  function forceBattleLose() {
    if (!isInBattle()) {
      showToast('当前不在战斗中', 'warning', 1500);
      return { success: false, error: 'not in battle' };
    }
    try {
      if (typeof BattleManager === 'undefined' || !BattleManager) {
        return { success: false, error: 'BattleManager not ready' };
      }
      // 队伍全员 HP 归零（setHp 内部会 refresh，isAllDead() 变为 true）
      if (typeof $gameParty !== 'undefined' && $gameParty && typeof $gameParty.allMembers === 'function') {
        var members = $gameParty.allMembers();
        for (var j = 0; j < members.length; j++) {
          var mb = members[j];
          if (mb && typeof mb.setHp === 'function' && !mb.isDead()) {
            mb.setHp(0);
          }
        }
      }
      // 走引擎原生全灭检测（时序与正常被打死一致）
      if (typeof BattleManager.checkBattleEnd === 'function') {
        BattleManager.checkBattleEnd();
      }
      // 兜底：队伍有不死状态等未触发时，强制走失败流程
      if (BattleManager._phase) {
        BattleManager.processDefeat();
      }
      showToast('战斗失败...', 'warning', 1800);
      return { success: true };
    } catch (e) {
      showToast('战斗失败操作失败: ' + String(e), 'error', 2400);
      return { success: false, error: String(e) };
    }
  }

  // 获取游戏渲染 Canvas
  function getGameCanvas() {
    if (typeof Graphics !== 'undefined' && Graphics._canvas) return Graphics._canvas;
    var c = document.querySelector('canvas');
    return c || null;
  }

  // 截图并保存到 Assets 目录（游戏详情页图片库）
  function takeScreenshot() {
    try {
      var canvas = getGameCanvas();
      if (!canvas) return { success: false, error: 'canvas not found' };
      var dataUrl = canvas.toDataURL('image/png');
      var base64 = dataUrl.replace(/^data:image\/png;base64,/, '');

      // 计算保存目录：Assets 在 gameDir 的同级
      var baseDir = getWwwDir();
      var gameDir = baseDir;
      if (path.basename(baseDir) === 'www') gameDir = path.dirname(baseDir);
      var assetsDir = path.join(path.dirname(gameDir), 'Assets');

      var fileName = 'screenshot-' + Date.now() + '.png';
      var savedPath = null;

      // 尝试保存到 Assets 目录（游戏详情页会自动读取）
      try {
        if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
        savedPath = path.join(assetsDir, fileName);
        fs.writeFileSync(savedPath, Buffer.from(base64, 'base64'));
      } catch (e) {
        // Assets 目录不可写，回退到 gameDir/screenshots
        try {
          var ssDir = path.join(gameDir, 'screenshots');
          if (!fs.existsSync(ssDir)) fs.mkdirSync(ssDir, { recursive: true });
          savedPath = path.join(ssDir, fileName);
          fs.writeFileSync(savedPath, Buffer.from(base64, 'base64'));
        } catch (e2) {
          savedPath = null;
        }
      }

      var entry = {
        time: new Date().toISOString(),
        dataUrl: dataUrl,
        path: savedPath,
        saved: !!savedPath,
      };
      pendingScreenshots.unshift(entry);
      if (pendingScreenshots.length > SCREENSHOT_MAX) pendingScreenshots.length = SCREENSHOT_MAX;
      return { success: true, entry: entry };
    } catch (e) {
      return { success: false, error: String(e) };
    }
  }

  // 安装快捷键监听（等待 DOM 就绪）
  function setupShortcuts() {
    if (typeof document === 'undefined') {
      setTimeout(setupShortcuts, 500);
      return;
    }
    if (document._cirnoShortcutInstalled) return;
    document._cirnoShortcutInstalled = true;

    document.addEventListener('keydown', function (e) {
      var combo = eventToShortcut(e);
      if (!combo) return;
      if (combo === shortcutConfig.through) {
        e.preventDefault();
        var through = toggleThrough();
        showToast(through ? '穿墙已开启' : '穿墙已关闭', through ? 'success' : 'info', 1500);
      } else if (combo === shortcutConfig.screenshot) {
        e.preventDefault();
        var res = takeScreenshot();
        if (res.success) {
          showToast('截图已保存到游戏详情页', 'success', 1800);
        } else {
          showToast('截图失败: ' + (res.error || '未知错误'), 'error', 2400);
        }
      } else if (combo === shortcutConfig.speed) {
        e.preventDefault();
        if (speedConfig.mode === 'hold') {
          startSpeed(); // 长按模式：按住期间加速（keydown 重复触发由 speedActive 防重入）
        } else {
          toggleSpeed(); // 切换模式：按一下开/关
        }
      } else if (combo === shortcutConfig.win) {
        e.preventDefault();
        forceBattleWin();
      } else if (combo === shortcutConfig.lose) {
        e.preventDefault();
        forceBattleLose();
      } else if (combo === shortcutConfig.autoDialog) {
        e.preventDefault();
        toggleAutoDialog();
      }
    });

    // 长按模式：松开按键恢复原速
    document.addEventListener('keyup', function (e) {
      var combo = eventToShortcut(e);
      if (combo && combo === shortcutConfig.speed && speedConfig.mode === 'hold') {
        stopSpeed();
      }
    });
    console.log('[Cirno] 快捷键已安装: 穿墙=' + shortcutConfig.through + ' 截图=' + shortcutConfig.screenshot);
  }

  setupShortcuts();

  // ─── HTTP 服务器 ────────────────────────────────────────────────────────────
  var server = http.createServer(function (req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    var parsed = url.parse(req.url, true);
    var pathName = parsed.pathname;
    var q = parsed.query;
    function ok(v) { res.end(JSON.stringify({ ok: true, value: v })); }
    function err(m) { res.end(JSON.stringify({ ok: false, error: m })); }
    function okRaw(obj) { res.end('{"ok":true,"value":' + JSON.stringify(obj) + '}'); }

    function readBody(cb) {
      var body = '';
      req.on('data', function (c) { body += c; });
      req.on('end', function () { cb(body); });
    }

    try {
      // ─── 健康检查 / 连接管理 ─────────────────────────────────────────────
      if (pathName === '/ping') return ok('pong');
      if (pathName === '/alive') return ok(typeof $gameParty !== 'undefined' && !!$gameParty);

      // ─── 金币 ──────────────────────────────────────────────────────────
      if (pathName === '/gold') {
        if (req.method === 'GET') return ok(typeof $gameParty !== 'undefined' && $gameParty ? $gameParty._gold : null);
        if (req.method === 'POST') {
          var v = parseInt(q.value, 10);
          if (!isNaN(v) && typeof $gameParty !== 'undefined' && $gameParty) { $gameParty._gold = v; return ok(v); }
          return err('invalid value or party not ready');
        }
      }

      // ─── 玩家位置 / 穿墙 / 瞬移 ──────────────────────────────────────────
      if (pathName === '/player') {
        if (typeof $gamePlayer === 'undefined' || !$gamePlayer) return err('player not ready');
        if (req.method === 'GET') {
          // 注意：RPG Maker MV/MZ 的 Game_Player 继承自 Game_CharacterBase，
          // 而 Game_CharacterBase.initMembers() 不初始化 _mapId 字段
          // （只有 Game_Event / Game_Vehicle 构造时才设置 _mapId）。
          // 因此玩家当前地图 id 必须从 $gameMap.mapId() 获取，
          // 不能用 $gamePlayer._mapId（始终是 undefined）。
          var pMapId = -1;
          try {
            if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.mapId === 'function') {
              pMapId = $gameMap.mapId();
            }
          } catch (e) {}
          // 兜底：从 $dataMap.id 获取
          if (pMapId == null || pMapId < 0) {
            try {
              if (typeof $dataMap !== 'undefined' && $dataMap && $dataMap.id != null) {
                pMapId = $dataMap.id;
              }
            } catch (e) {}
          }
          return okRaw({
            mapId: pMapId,
            x: $gamePlayer._x,
            y: $gamePlayer._y,
            direction: $gamePlayer._direction,
            through: $gamePlayer._through
          });
        }
      }
      if (pathName === '/through') {
        if (req.method === 'POST') {
          var on = q.on === '1' || q.on === 'true';
          if (typeof $gamePlayer !== 'undefined' && $gamePlayer) { $gamePlayer.setThrough(on); return ok(on); }
          return err('player not ready');
        }
      }
      if (pathName === '/teleport') {
        if (req.method === 'POST') {
          var mapId = parseInt(q.mapId, 10), x = parseInt(q.x, 10), y = parseInt(q.y, 10);
          if ([mapId, x, y].some(isNaN)) return err('invalid args');
          if (typeof $gamePlayer !== 'undefined' && $gamePlayer) {
            // 当前地图 id（部分游戏 $gameMap 可能未初始化，需多重防御）
            var currentMapId = -1;
            try {
              if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.mapId === 'function') {
                currentMapId = $gameMap.mapId();
              }
            } catch (e) {}
            // 保留玩家原朝向（避免瞬移后朝下）
            var dir = ($gamePlayer._direction != null) ? $gamePlayer._direction : 2;

            if (currentMapId === mapId) {
              // 同地图瞬移：多重 fallback
              var tpDone = false;
              // 方案 1：locate（标准同步瞬移）
              try {
                if (typeof $gamePlayer.locate === 'function') {
                  $gamePlayer.locate(x, y);
                  tpDone = true;
                }
              } catch (e1) { tpDone = false; }
              // 方案 2：locate 失败 → 直接改坐标
              if (!tpDone) {
                try {
                  $gamePlayer._x = x;
                  $gamePlayer._y = y;
                  tpDone = true;
                } catch (e2) { tpDone = false; }
              }
              // 方案 3：触发刷新让场景立即同步（部分插件会 hook locate 但漏刷事件）
              try {
                if (typeof $gameMap !== 'undefined' && $gameMap) {
                  if (typeof $gameMap.requestRefresh === 'function') $gameMap.requestRefresh();
                }
              } catch (e) {}
              try {
                if (typeof $gamePlayer.refresh === 'function' && !$gamePlayer._refreshing) {
                  $gamePlayer.refresh();
                }
              } catch (e) {}
              // 方案 4：极少数游戏 locate 完全无效 → 用 reserveTransfer 同地图作为兜底
              if (!tpDone) {
                try {
                  $gamePlayer.reserveTransfer(mapId, x, y, dir, 0);
                } catch (e3) {
                  return err('所有瞬移方案失败: ' + String(e3));
                }
              }
            } else {
              // 跨地图瞬移：用 reserveTransfer（让游戏加载新地图）
              try {
                $gamePlayer.reserveTransfer(mapId, x, y, dir, 0);
              } catch (e) {
                return err('reserveTransfer 失败: ' + String(e));
              }
            }
            return ok({ mapId: mapId, x: x, y: y });
          }
          return err('player not ready');
        }
      }

      // ─── 地图不可通行格子（用于渲染建筑/隔挡物） ─────────────────────────
      // GET /maps/:id/blocked 返回 [{x, y}, ...]
      // 支持任意地图：当前地图用 $gameMap.checkPassage，其他地图用文件 + flags 计算
      var blockedMatch = pathName.match(/^\/maps\/(\d+)\/blocked$/);
      if (blockedMatch) {
        var blkId = parseInt(blockedMatch[1], 10);
        var BIT_ALL_DIRS = 0x0f; // 任意方向都不可通行

        // 优先用当前已加载的 $gameMap（保证与游戏内完全一致）
        if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.mapId === 'function' && $gameMap.mapId() === blkId) {
          var blkList = [];
          var blkW = ($dataMap && $dataMap.width) || ($gameMap && $gameMap.width && $gameMap.width()) || 0;
          var blkH = ($dataMap && $dataMap.height) || ($gameMap && $gameMap.height && $gameMap.height()) || 0;
          for (var by = 0; by < blkH; by++) {
            for (var bx = 0; bx < blkW; bx++) {
              if (!$gameMap.checkPassage(bx, by, BIT_ALL_DIRS)) {
                blkList.push({ x: bx, y: by });
              }
            }
          }
          return okRaw(blkList);
        }

        // 非当前地图：基于 MapXX.json + Tilesets.flags 计算
        var blkResult = calcBlocked(blkId, BIT_ALL_DIRS);
        return okRaw(blkResult);
      }

      // ─── 游戏目录路径（供前端文件对话框默认目录使用） ────────────────────
      if (pathName === '/game/path') {
        try {
          var baseDir = getWwwDir();
          // 返回 gameDir（www 的上一级）作为默认目录
          var gameDir = baseDir;
          if (path.basename(baseDir) === 'www') {
            gameDir = path.dirname(baseDir);
          }
          return okRaw({ gameDir: gameDir, wwwDir: baseDir });
        } catch (e) {
          return err('get game path failed: ' + String(e));
        }
      }

      // ─── 地图列表 ──────────────────────────────────────────────────────
      if (pathName === '/maps') {
        if (typeof $dataMapInfos === 'undefined') return err('map infos not loaded');
        var list = [];
        for (var k in $dataMapInfos) {
          if (!$dataMapInfos.hasOwnProperty(k)) continue;
          var m = $dataMapInfos[k];
          if (!m || m.name === undefined) continue;
          list.push({ id: m.id, name: m.name });
        }
        return okRaw(list);
      }

      // ─── 角色列表 ──────────────────────────────────────────────────────
      if (pathName === '/actors') {
        if (typeof $gameParty === 'undefined' || !$gameParty) return err('party not ready');
        var members = $gameParty.members();
        var list2 = members.map(function (a) {
          return {
            id: a.actorId(),
            name: a._name,
            nickname: a._nickname,
            className: a.currentClass() ? a.currentClass().name : null,
            level: a._level,
            hp: a._hp, mp: a._mp, tp: a._tp,
            mhp: a.mhp, mmp: a.mmp,
            params: {
              mhp: a._paramPlus[0], mmp: a._paramPlus[1],
              atk: a._paramPlus[2], def: a._paramPlus[3],
              mat: a._paramPlus[4], mdf: a._paramPlus[5],
              agi: a._paramPlus[6], luk: a._paramPlus[7]
            },
            exp: a._exp
          };
        });
        return okRaw(list2);
      }

      // ─── 修改角色属性 ───────────────────────────────────────────────────
      if (pathName === '/actor') {
        if (req.method !== 'POST') return err('POST only');
        var aid = parseInt(q.id, 10);
        if (isNaN(aid)) return err('invalid actor id');
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var actor = $gameActors.actor(aid);
        if (!actor) return err('actor not found: ' + aid);
        return readBody(function (body) {
          try {
            var patch = JSON.parse(body);
            if (patch.name !== undefined) actor._name = String(patch.name);
            if (patch.nickname !== undefined) actor._nickname = String(patch.nickname);
            if (patch.level !== undefined) {
              var lv = parseInt(patch.level, 10);
              if (!isNaN(lv)) actor.changeLevel(lv, false);
            }
            if (patch.hp !== undefined) { actor._hp = parseInt(patch.hp, 10); }
            if (patch.mp !== undefined) { actor._mp = parseInt(patch.mp, 10); }
            if (patch.tp !== undefined) { actor._tp = parseInt(patch.tp, 10); }
            if (patch.params) {
              for (var k2 in patch.params) {
                var idx = { mhp: 0, mmp: 1, atk: 2, def: 3, mat: 4, mdf: 5, agi: 6, luk: 7 }[k2];
                if (idx !== undefined) {
                  var val2 = parseInt(patch.params[k2], 10);
                  if (!isNaN(val2)) actor.addParam(idx, val2 - (actor._paramPlus[idx] || 0));
                }
              }
            }
            if (patch.exp !== undefined) {
              var e = parseInt(patch.exp, 10);
              if (!isNaN(e)) actor.changeExp(e, false);
            }
            return ok('patched');
          } catch (e) { return err(String(e)); }
        });
      }

      // ─── 背包 ──────────────────────────────────────────────────────────
      if (pathName === '/items') {
        if (typeof $gameParty === 'undefined' || !$gameParty) return err('party not ready');
        if (typeof $dataItems === 'undefined') return err('dataItems not loaded');
        var items = [];
        for (var iid in $gameParty._items) {
          var d = $dataItems[iid];
          items.push({
            id: parseInt(iid, 10),
            name: d ? d.name : '(未知)',
            description: d ? d.description : '',
            count: $gameParty._items[iid],
            kind: 'item'
          });
        }
        for (var wid in $gameParty._weapons) {
          var dw = $dataWeapons ? $dataWeapons[wid] : null;
          items.push({
            id: parseInt(wid, 10),
            name: dw ? dw.name : '(未知武器)',
            description: dw ? dw.description : '',
            count: $gameParty._weapons[wid],
            kind: 'weapon'
          });
        }
        for (var aid2 in $gameParty._armors) {
          var da = $dataArmors ? $dataArmors[aid2] : null;
          items.push({
            id: parseInt(aid2, 10),
            name: da ? da.name : '(未知防具)',
            description: da ? da.description : '',
            count: $gameParty._armors[aid2],
            kind: 'armor'
          });
        }
        return okRaw(items);
      }

      if (pathName === '/item') {
        if (req.method !== 'POST') return err('POST only');
        var itemId = parseInt(q.id, 10);
        var kind = q.kind || 'item';
        var count = parseInt(q.count, 10);
        if (isNaN(itemId) || isNaN(count)) return err('invalid id or count');
        if (typeof $gameParty === 'undefined' || !$gameParty) return err('party not ready');
        if (kind === 'weapon') {
          if ($gameParty._weapons[itemId] === undefined && count <= 0) return ok('skip');
          $gameParty.gainItem($dataWeapons[itemId], count - ($gameParty._weapons[itemId] || 0), false);
        } else if (kind === 'armor') {
          if ($gameParty._armors[itemId] === undefined && count <= 0) return ok('skip');
          $gameParty.gainItem($dataArmors[itemId], count - ($gameParty._armors[itemId] || 0), false);
        } else {
          if ($gameParty._items[itemId] === undefined && count <= 0) return ok('skip');
          $gameParty.gainItem($dataItems[itemId], count - ($gameParty._items[itemId] || 0), false);
        }
        return ok(count);
      }

      // ─── 计时器 ────────────────────────────────────────────────────────
      if (pathName === '/timers') {
        var tmrResult = [];
        if (typeof $gameTimer !== 'undefined' && $gameTimer) {
          tmrResult.push({
            id: 0,
            seconds: $gameTimer._frames ? Math.floor($gameTimer._frames / 60) : 0,
            working: $gameTimer._working || false,
            visible: $gameTimer._visible || false
          });
        }
        return okRaw(tmrResult);
      }

      if (pathName === '/timer') {
        if (req.method !== 'POST') return err('POST only');
        if (typeof $gameTimer === 'undefined' || !$gameTimer) return err('计时器未初始化');
        if (q.seconds !== undefined) {
          $gameTimer._frames = parseInt(q.seconds, 10) * 60;
        }
        if (q.working !== undefined) {
          if (q.working === 'true') $gameTimer.start();
          else $gameTimer.stop();
        }
        if (q.visible !== undefined) {
          $gameTimer._visible = q.visible === 'true';
        }
        return ok({});
      }

      // ─── 系统信息 ──────────────────────────────────────────────────────
      if (pathName === '/system') {
        var sysIsMZ = typeof Utils !== 'undefined' && Utils.RPGMAKER_NAME === 'MZ';
        var sysVersion = sysIsMZ ? 'MZ' : 'MV';
        var sysTitle = (typeof $dataSystem !== 'undefined' && $dataSystem && $dataSystem.gameTitle) || '';
        var sysVolumes = {
          bgm: (typeof AudioManager !== 'undefined' && AudioManager._bgmVolume) || 0,
          bgs: (typeof AudioManager !== 'undefined' && AudioManager._bgsVolume) || 0,
          me: (typeof AudioManager !== 'undefined' && AudioManager._meVolume) || 0,
          se: (typeof AudioManager !== 'undefined' && AudioManager._seVolume) || 0
        };
        return okRaw({
          gameTitle: sysTitle,
          version: sysVersion,
          volumes: sysVolumes,
          subtitlesEnabled: (typeof $gameSystem !== 'undefined' && $gameSystem) ? !!$gameSystem._subtitlesEnabled : false,
          saveslotCount: 20
        });
      }

      if (pathName === '/system/volume') {
        if (req.method !== 'POST') return err('POST only');
        var volKind = q.kind;
        var volVal = parseInt(q.volume, 10);
        if (isNaN(volVal)) return err('invalid volume');
        if (volKind === 'bgm') AudioManager._bgmVolume = volVal;
        else if (volKind === 'bgs') AudioManager._bgsVolume = volVal;
        else if (volKind === 'me') AudioManager._meVolume = volVal;
        else if (volKind === 'se') AudioManager._seVolume = volVal;
        else return err('未知音量类型: ' + volKind);
        if (volKind === 'bgm' && AudioManager._currentBgm) {
          var volBgm = AudioManager._currentBgm;
          AudioManager.playBgm({ name: volBgm.name, volume: volVal, pitch: volBgm.pitch, pan: volBgm.pan });
        } else if (volKind === 'bgs' && AudioManager._currentBgs) {
          var volBgs = AudioManager._currentBgs;
          AudioManager.playBgs({ name: volBgs.name, volume: volVal, pitch: volBgs.pitch, pan: volBgs.pan });
        } else if (volKind === 'me' && AudioManager._currentMe) {
          var volMe = AudioManager._currentMe;
          AudioManager.playMe({ name: volMe.name, volume: volVal, pitch: volMe.pitch, pan: volMe.pan });
        }
        return ok({});
      }

      // ─── 变量 ──────────────────────────────────────────────────────────
      if (pathName === '/variables') {
        var varNames = (typeof $dataSystem !== 'undefined' && $dataSystem && $dataSystem.variables) || [];
        var varValues = (typeof $gameVariables !== 'undefined' && $gameVariables && $gameVariables._data) || [];
        var varResult = [];
        for (var vi = 1; vi < varNames.length; vi++) {
          varResult.push({
            id: vi,
            name: varNames[vi] || '',
            value: varValues[vi] || 0
          });
        }
        for (var vj = varNames.length; vj < varValues.length; vj++) {
          if (varValues[vj] !== 0) {
            varResult.push({ id: vj, name: '', value: varValues[vj] });
          }
        }
        return okRaw(varResult);
      }

      if (pathName === '/variable') {
        if (req.method !== 'POST') return err('POST only');
        if (typeof $gameVariables === 'undefined' || !$gameVariables) return err('variables not ready');
        var varId = parseInt(q.id, 10);
        var varVal = parseInt(q.value, 10);
        if (isNaN(varId) || isNaN(varVal)) return err('invalid id or value');
        $gameVariables.setValue(varId, varVal);
        return ok({});
      }

      // ─── 开关 ──────────────────────────────────────────────────────────
      if (pathName === '/switches') {
        var swNames = (typeof $dataSystem !== 'undefined' && $dataSystem && $dataSystem.switches) || [];
        var swValues = (typeof $gameSwitches !== 'undefined' && $gameSwitches && $gameSwitches._data) || [];
        var swResult = [];
        for (var si = 1; si < swNames.length; si++) {
          swResult.push({
            id: si,
            name: swNames[si] || '',
            value: !!swValues[si]
          });
        }
        for (var sj = swNames.length; sj < swValues.length; sj++) {
          if (swValues[sj]) {
            swResult.push({ id: sj, name: '', value: true });
          }
        }
        return okRaw(swResult);
      }

      if (pathName === '/switch') {
        if (req.method !== 'POST') return err('POST only');
        if (typeof $gameSwitches === 'undefined' || !$gameSwitches) return err('switches not ready');
        var swId = parseInt(q.id, 10);
        if (isNaN(swId)) return err('invalid id');
        $gameSwitches.setValue(swId, q.value === 'true');
        return ok({});
      }

      // ─── 角色技能 ──────────────────────────────────────────────────────
      if (pathName === '/actor/skills') {
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var askId = parseInt(q.id, 10);
        if (isNaN(askId)) return err('invalid actor id');
        var askActor = $gameActors.actor(askId);
        if (!askActor) return err('角色不存在: ' + askId);
        var askResult = (askActor._skills || []).map(function (sid) {
          var skill = (typeof $dataSkills !== 'undefined' && $dataSkills) ? $dataSkills[sid] : null;
          if (!skill) return null;
          return {
            id: sid,
            name: skill.name,
            description: skill.description,
            iconIndex: skill.iconIndex,
            mpCost: skill.mpCost,
            tpCost: skill.tpCost
          };
        }).filter(Boolean);
        return okRaw(askResult);
      }

      if (pathName === '/actor/skill') {
        if (req.method !== 'POST') return err('POST only');
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var askActorId = parseInt(q.actorId, 10);
        var askSkillId = parseInt(q.skillId, 10);
        if (isNaN(askActorId) || isNaN(askSkillId)) return err('invalid actor or skill id');
        var askActor2 = $gameActors.actor(askActorId);
        if (!askActor2) return err('角色不存在: ' + askActorId);
        if (q.action === 'add') {
          askActor2.learnSkill(askSkillId);
        } else if (q.action === 'remove') {
          askActor2.forgetSkill(askSkillId);
        } else {
          return err('未知 action: ' + q.action);
        }
        return ok({});
      }

      // ─── 角色装备 ──────────────────────────────────────────────────────
      if (pathName === '/actor/equips') {
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var aeId = parseInt(q.id, 10);
        if (isNaN(aeId)) return err('invalid actor id');
        var aeActor = $gameActors.actor(aeId);
        if (!aeActor) return err('角色不存在: ' + aeId);
        var aeSlotNames = ['weapon', 'shield', 'head', 'body', 'accessory'];
        var aeResult = [];
        for (var aei = 0; aei < aeSlotNames.length; aei++) {
          var aeItem = aeActor._equips ? aeActor._equips[aei] : null;
          var aeData = null;
          if (aeItem && aeItem._itemId) {
            if (aei === 0) aeData = (typeof $dataWeapons !== 'undefined' && $dataWeapons) ? $dataWeapons[aeItem._itemId] : null;
            else aeData = (typeof $dataArmors !== 'undefined' && $dataArmors) ? $dataArmors[aeItem._itemId] : null;
          }
          aeResult.push({
            slot: aeSlotNames[aei],
            itemId: aeItem ? aeItem._itemId : 0,
            name: aeData ? aeData.name : '(空)',
            iconIndex: aeData ? aeData.iconIndex : 0
          });
        }
        return okRaw(aeResult);
      }

      if (pathName === '/actor/equip') {
        if (req.method !== 'POST') return err('POST only');
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var aeqActorId = parseInt(q.actorId, 10);
        var aeqSlotMap = { 'weapon': 0, 'shield': 1, 'head': 2, 'body': 3, 'accessory': 4 };
        var aeqSlotIdx = aeqSlotMap[q.slot];
        if (aeqSlotIdx === undefined) return err('未知装备槽: ' + q.slot);
        var aeqItemId = parseInt(q.itemId, 10);
        if (isNaN(aeqActorId) || isNaN(aeqItemId)) return err('invalid actor or item id');
        var aeqActor = $gameActors.actor(aeqActorId);
        if (!aeqActor) return err('角色不存在: ' + aeqActorId);
        aeqActor.changeEquip(aeqSlotIdx, aeqItemId === 0 ? null : (aeqSlotIdx === 0 ? $dataWeapons[aeqItemId] : $dataArmors[aeqItemId]));
        return ok({});
      }

      // ─── 角色状态 ──────────────────────────────────────────────────────
      if (pathName === '/actor/states') {
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var astId = parseInt(q.id, 10);
        if (isNaN(astId)) return err('invalid actor id');
        var astActor = $gameActors.actor(astId);
        if (!astActor) return err('角色不存在: ' + astId);
        var astResult = (astActor._states || []).map(function (sid) {
          var state = (typeof $dataStates !== 'undefined' && $dataStates) ? $dataStates[sid] : null;
          if (!state) return null;
          var turns = astActor._stateTurns ? (astActor._stateTurns[sid] || 0) : 0;
          return {
            id: sid,
            name: state.name,
            iconIndex: state.iconIndex,
            priority: state.priority,
            turns: turns
          };
        }).filter(Boolean);
        return okRaw(astResult);
      }

      if (pathName === '/actor/state') {
        if (req.method !== 'POST') return err('POST only');
        if (typeof $gameActors === 'undefined' || !$gameActors) return err('actors not ready');
        var astActorId = parseInt(q.actorId, 10);
        var astStateId = parseInt(q.stateId, 10);
        if (isNaN(astActorId) || isNaN(astStateId)) return err('invalid actor or state id');
        var astActor2 = $gameActors.actor(astActorId);
        if (!astActor2) return err('角色不存在: ' + astActorId);
        if (q.action === 'add') {
          astActor2.addState(astStateId);
        } else if (q.action === 'remove') {
          astActor2.removeState(astStateId);
        } else {
          return err('未知 action: ' + q.action);
        }
        return ok({});
      }

      // ─── 数据库全量 ────────────────────────────────────────────────────
      if (pathName === '/data/items') {
        var diResult = [];
        for (var dii = 1; dii < (typeof $dataItems !== 'undefined' && $dataItems ? $dataItems.length : 0); dii++) {
          var diItem = $dataItems[dii];
          if (!diItem) continue;
          diResult.push({
            id: dii,
            name: diItem.name,
            description: diItem.description,
            iconIndex: diItem.iconIndex,
            price: diItem.price,
            itype: diItem.itypeId
          });
        }
        return okRaw(diResult);
      }

      if (pathName === '/data/weapons') {
        var dwResult = [];
        for (var dwi = 1; dwi < (typeof $dataWeapons !== 'undefined' && $dataWeapons ? $dataWeapons.length : 0); dwi++) {
          var dwItem = $dataWeapons[dwi];
          if (!dwItem) continue;
          dwResult.push({
            id: dwi,
            name: dwItem.name,
            description: dwItem.description,
            iconIndex: dwItem.iconIndex,
            price: dwItem.price,
            params: dwItem.params || {}
          });
        }
        return okRaw(dwResult);
      }

      if (pathName === '/data/armors') {
        var daResult = [];
        for (var dai = 1; dai < (typeof $dataArmors !== 'undefined' && $dataArmors ? $dataArmors.length : 0); dai++) {
          var daItem = $dataArmors[dai];
          if (!daItem) continue;
          daResult.push({
            id: dai,
            name: daItem.name,
            description: daItem.description,
            iconIndex: daItem.iconIndex,
            price: daItem.price,
            atype: daItem.atypeId,
            params: daItem.params || {}
          });
        }
        return okRaw(daResult);
      }

      if (pathName === '/data/skills') {
        var dsResult = [];
        for (var dsi = 1; dsi < (typeof $dataSkills !== 'undefined' && $dataSkills ? $dataSkills.length : 0); dsi++) {
          var dsItem = $dataSkills[dsi];
          if (!dsItem) continue;
          dsResult.push({
            id: dsi,
            name: dsItem.name,
            description: dsItem.description,
            iconIndex: dsItem.iconIndex,
            mpCost: dsItem.mpCost,
            tpCost: dsItem.tpCost,
            scope: dsItem.scope
          });
        }
        return okRaw(dsResult);
      }

      // ─── 地图网格数据 ──────────────────────────────────────────────────
      // /maps/:id/grid 优先用当前已加载的 $dataMap，否则从文件读取
      var gridMatch = pathName.match(/^\/maps\/(\d+)\/grid$/);
      if (gridMatch) {
        var gridId = parseInt(gridMatch[1], 10);
        if (typeof $dataMap !== 'undefined' && $dataMap && typeof $gameMap !== 'undefined' && $gameMap && $gameMap.mapId() === gridId) {
          return okRaw({
            id: gridId,
            width: $dataMap.width || 0,
            height: $dataMap.height || 0,
            data: $dataMap.data || [],
            events: ($dataMap.events || []).filter(Boolean).map(function (ev) {
              return { id: ev.id, x: ev.x, y: ev.y, name: ev.name || '' };
            })
          });
        }
        var gmap = loadMapDataFile(gridId);
        if (!gmap.loaded) return err('加载地图 ' + gridId + ' 失败: ' + (gmap.error || 'unknown'));
        return okRaw({
          id: gridId,
          width: gmap.width,
          height: gmap.height,
          data: gmap.data,
          events: gmap.events
        });
      }

      // ─── 事件管理 ────────────────────────────────────────────────────────
      // GET /events/current  获取当前地图事件列表（含运行时状态：页号/触发器/是否启用）
      if (pathName === '/events/current') {
        if (typeof $dataMap === 'undefined' || !$dataMap || !$dataMap.events) return err('当前地图未加载');
        var evList = [];
        for (var evIdx = 0; evIdx < $dataMap.events.length; evIdx++) {
          var dev = $dataMap.events[evIdx];
          if (!dev) continue;
          var pageInfo = [];
          if (dev.pages) {
            for (var pi3 = 0; pi3 < dev.pages.length; pi3++) {
              var pg3 = dev.pages[pi3];
              pageInfo.push({
                trigger: pg3.trigger,
                priority: pg3.priority,
                moveType: pg3.moveType,
                conditions: {
                  switchValid: pg3.conditions ? pg3.conditions.switchValid : false,
                  switchId: pg3.conditions ? pg3.conditions.switchId : 0,
                  selfSwitchValid: pg3.conditions ? pg3.conditions.selfSwitchValid : false,
                  selfSwitchCh: pg3.conditions ? pg3.conditions.selfSwitchCh : 'A'
                }
              });
            }
          }
          var evInfo = {
            id: dev.id,
            name: dev.name || '',
            x: dev.x,
            y: dev.y,
            pages: pageInfo,
            pageCount: pageInfo.length
          };
          // 运行时状态（需 $gameMap 就绪）
          try {
            if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.event === 'function') {
              var gev = $gameMap.event(dev.id);
              if (gev) {
                evInfo.pageIndex = gev._pageIndex != null ? gev._pageIndex : 0;
                evInfo.trigger = gev._trigger != null ? gev._trigger : -1;
                evInfo.enabled = !gev._erased;
                evInfo.rtX = gev._x;
                evInfo.rtY = gev._y;
              }
            }
          } catch (e) {}
          evList.push(evInfo);
        }
        return okRaw(evList);
      }

      // GET /events/common  获取公共事件列表
      if (pathName === '/events/common') {
        if (typeof $dataCommonEvents === 'undefined' || !$dataCommonEvents) return err('common events not loaded');
        var ceList = [];
        for (var cei3 = 1; cei3 < $dataCommonEvents.length; cei3++) {
          var cce = $dataCommonEvents[cei3];
          if (!cce) continue;
          ceList.push({
            id: cce.id,
            name: cce.name || '',
            trigger: cce.trigger != null ? cce.trigger : 0,
            switchId: cce.switchId || 0,
            cmdCount: cce.list ? cce.list.length : 0
          });
        }
        return okRaw(ceList);
      }

      // POST /event/start?eventId=  启动当前地图事件
      if (pathName === '/event/start') {
        if (req.method !== 'POST') return err('POST only');
        var startEvId = parseInt(q.eventId, 10);
        if (isNaN(startEvId)) return err('invalid eventId');
        if (typeof $gameMap === 'undefined' || !$gameMap || typeof $gameMap.event !== 'function') return err('gameMap not ready');
        try {
          var sev = $gameMap.event(startEvId);
          if (!sev) return err('event ' + startEvId + ' not found');
          if (typeof sev.start === 'function') {
            sev.start();
            return ok({ eventId: startEvId, started: true });
          }
          return err('event has no start method');
        } catch (e) { return err('start failed: ' + String(e)); }
      }

      // POST /event/common/start?id=  预约公共事件
      if (pathName === '/event/common/start') {
        if (req.method !== 'POST') return err('POST only');
        var ceId = parseInt(q.id, 10);
        if (isNaN(ceId)) return err('invalid id');
        if (typeof $gameTemp === 'undefined' || !$gameTemp || typeof $gameTemp.reserveCommonEvent !== 'function') return err('gameTemp not ready');
        try {
          $gameTemp.reserveCommonEvent(ceId);
          return ok({ id: ceId, reserved: true });
        } catch (e) { return err('reserve failed: ' + String(e)); }
      }

      // POST /event/erase?eventId=  擦除事件（临时禁用，本地图切换/刷新后恢复）
      if (pathName === '/event/erase') {
        if (req.method !== 'POST') return err('POST only');
        var eraseId = parseInt(q.eventId, 10);
        if (isNaN(eraseId)) return err('invalid eventId');
        if (typeof $gameMap === 'undefined' || !$gameMap || typeof $gameMap.event !== 'function') return err('gameMap not ready');
        try {
          var eev = $gameMap.event(eraseId);
          if (!eev) return err('event ' + eraseId + ' not found');
          if (typeof eev.erase === 'function') eev.erase();
          return ok({ eventId: eraseId, erased: true });
        } catch (e) { return err('erase failed: ' + String(e)); }
      }

      // POST /event/refresh  刷新事件（重新读取页面条件）
      if (pathName === '/event/refresh') {
        if (req.method !== 'POST') return err('POST only');
        try {
          if (typeof $gameMap !== 'undefined' && $gameMap && typeof $gameMap.requestRefresh === 'function') {
            $gameMap.requestRefresh();
          }
          return ok('refreshed');
        } catch (e) { return err('refresh failed: ' + String(e)); }
      }

      // GET /event/selfswitches?eventId=  获取事件的自开关状态
      if (pathName === '/event/selfswitches') {
        var ssEvId = parseInt(q.eventId, 10);
        if (isNaN(ssEvId)) return err('invalid eventId');
        if (typeof $gameMap === 'undefined' || !$gameMap) return err('gameMap not ready');
        var swKeys = ['A', 'B', 'C', 'D'];
        var swStates = {};
        var mapKey = currentMapIdSafe();
        try {
          for (var si3 = 0; si3 < swKeys.length; si3++) {
            var key = mapKey + ',' + ssEvId + ',' + swKeys[si3];
            swStates[swKeys[si3]] = !!($gameMap._selfSwitches && $gameMap._selfSwitches[key]);
          }
        } catch (e) {}
        return okRaw(swStates);
      }

      // POST /event/selfswitch?eventId=&key=A&value=true  设置自开关
      if (pathName === '/event/selfswitch') {
        if (req.method !== 'POST') return err('POST only');
        var ssEvId2 = parseInt(q.eventId, 10);
        var ssKey = q.key || 'A';
        var ssVal = q.value === 'true' || q.value === '1';
        if (isNaN(ssEvId2)) return err('invalid eventId');
        if (['A', 'B', 'C', 'D'].indexOf(ssKey) < 0) return err('invalid key (A/B/C/D)');
        if (typeof $gameMap === 'undefined' || !$gameMap || typeof $gameMap.setSelfSwitch !== 'function') return err('gameMap not ready');
        try {
          $gameMap.setSelfSwitch(ssEvId2, ssKey, ssVal);
          // 刷新事件让新自开关立即生效
          if (typeof $gameMap.requestRefresh === 'function') $gameMap.requestRefresh();
          return ok({ eventId: ssEvId2, key: ssKey, value: ssVal });
        } catch (e) { return err('setSelfSwitch failed: ' + String(e)); }
      }

      // ─── 存档备份 / 恢复 ────────────────────────────────────────────────
      if (pathName === '/save/backup') {
        if (req.method !== 'POST') return err('POST only');
        try {
          var bos = require('os');
          var bbaseDir = getWwwDir();
          var bsaveDir = path.join(bbaseDir, 'save');
          var bbackupDir = path.join(bos.homedir(), 'YouGuan', 'saves', 'game_' + Date.now());
          if (!fs.existsSync(bsaveDir)) return err('存档目录不存在: ' + bsaveDir);
          fs.mkdirSync(bbackupDir, { recursive: true });
          var bfiles = fs.readdirSync(bsaveDir);
          var bcopied = [];
          bfiles.forEach(function (f) {
            var bsrc = path.join(bsaveDir, f);
            var bdst = path.join(bbackupDir, f);
            var bstat = fs.statSync(bsrc);
            if (bstat.isFile()) {
              fs.copyFileSync(bsrc, bdst);
              bcopied.push(f);
            }
          });
          return okRaw({ backupId: path.basename(bbackupDir), path: bbackupDir, files: bcopied });
        } catch (be) {
          return err('备份失败: ' + String(be));
        }
      }

      if (pathName === '/save/restore') {
        if (req.method !== 'POST') return err('POST only');
        var rbackupId = q.id;
        if (!rbackupId) return err('missing backup id');
        try {
          var ros = require('os');
          var rbaseDir = getWwwDir();
          var rsaveDir = path.join(rbaseDir, 'save');
          var rbackupDir = path.join(ros.homedir(), 'YouGuan', 'saves', rbackupId);
          if (!fs.existsSync(rbackupDir)) return err('备份不存在: ' + rbackupId);
          if (fs.existsSync(rsaveDir)) {
            var rtempDir = rsaveDir + '.prerestore.' + Date.now();
            fs.mkdirSync(rtempDir, { recursive: true });
            fs.readdirSync(rsaveDir).forEach(function (f) {
              var rstat = fs.statSync(path.join(rsaveDir, f));
              if (rstat.isFile()) {
                fs.copyFileSync(path.join(rsaveDir, f), path.join(rtempDir, f));
              }
            });
          }
          var rrestored = [];
          fs.readdirSync(rbackupDir).forEach(function (f) {
            var rsrc = path.join(rbackupDir, f);
            var rdst = path.join(rsaveDir, f);
            var rstat = fs.statSync(rsrc);
            if (rstat.isFile()) {
              fs.copyFileSync(rsrc, rdst);
              rrestored.push(f);
            }
          });
          return okRaw({ restored: rrestored, message: '需要重启游戏生效' });
        } catch (re) {
          return err('恢复失败: ' + String(re));
        }
      }

      // ─── 翻译：导出 / 导入 / 中间件 ────────────────────────────────────
      // GET /translate/export?scope=current|all&names=0|1 导出可翻译文本
      //   names=1 时把变量名/开关名一起收集（默认 0，噪声大）
      if (pathName === '/translate/export') {
        var trScope = q.scope || 'all';
        try {
          var trOut = collectAllText(trScope, { includeNames: q.names === '1' });
          return okRaw(trOut);
        } catch (e) {
          return err('collectAllText 失败: ' + String(e));
        }
      }

      // GET /translate/export/detail?scope=current|all&names=0|1
      //   返回 { text, priority, counts, total }，priority 用于 P0/P1/P2 分级
      if (pathName === '/translate/export/detail') {
        var trScopeD = q.scope || 'all';
        try {
          return okRaw(collectAllTextDetailed(trScopeD, { includeNames: q.names === '1' }));
        } catch (eD) {
          return err('collectAllTextDetailed 失败: ' + String(eD));
        }
      }

      // POST /translate/import  body={ "原文": "译文", ... }  应用翻译到游戏内存
      if (pathName === '/translate/import') {
        if (req.method !== 'POST') return err('POST only');
        return readBody(function (body) {
          try {
            var map = JSON.parse(body);
            if (typeof map !== 'object' || Array.isArray(map)) return err('expected object {original:translated}');
            var res2 = applyTranslations(map);
            return okRaw(res2);
          } catch (e) { return err(String(e)); }
        });
      }

      // POST /translate/process  body={text, rules?}  中间件：处理文本并返回（测试用）
      if (pathName === '/translate/process') {
        if (req.method !== 'POST') return err('POST only');
        return readBody(function (body) {
          try {
            var payload = JSON.parse(body);
            var text = payload.text != null ? payload.text : '';
            var rules = payload.rules || storedTextRules;
            var processed = applyTextRules(text, rules);
            return okRaw({ processed: processed, original: String(text) });
          } catch (e) { return err(String(e)); }
        });
      }

      // GET /translate/logs  获取实时文本捕获日志
      if (pathName === '/translate/logs') {
        return okRaw(captureLogs);
      }

      // POST /translate/clearLogs  清空捕获日志
      if (pathName === '/translate/clearLogs') {
        if (req.method !== 'POST') return err('POST only');
        captureLogs = [];
        return ok('cleared');
      }

      // POST /translate/capture/toggle  切换实时替换开关（开启后游戏内显示处理后的文本）
      if (pathName === '/translate/capture/toggle') {
        liveReplace = !liveReplace;
        return okRaw({ liveReplace: liveReplace });
      }

      // GET /translate/capture/config  获取捕获配置
      if (pathName === '/translate/capture/config') {
        return okRaw({ liveReplace: liveReplace, logCount: captureLogs.length });
      }

      // GET/POST /translate/rules  读取/设置已存储的文本处理规则
      if (pathName === '/translate/rules') {
        if (req.method === 'GET') return okRaw(storedTextRules);
        if (req.method === 'POST') {
          return readBody(function (body) {
            try {
              storedTextRules = JSON.parse(body);
              return okRaw(storedTextRules);
            } catch (e) { return err(String(e)); }
          });
        }
      }

      // POST /translate/clear  清除已存储的翻译（取消自动重新应用）
      if (pathName === '/translate/clear') {
        if (req.method !== 'POST') return err('POST only');
        storedTranslations = null;
        return ok('cleared');
      }

      // GET /translate/status  获取翻译状态
      if (pathName === '/translate/status') {
        return okRaw({
          hasStored: !!storedTranslations,
          storedCount: storedTranslations ? Object.keys(storedTranslations).length : 0
        });
      }

      // ─── 快捷键配置 ──────────────────────────────────────────────────
      // GET /shortcuts  读取快捷键配置
      if (pathName === '/shortcuts' && req.method === 'GET') {
        return okRaw(shortcutConfig);
      }

      // POST /shortcuts?through=F7&screenshot=F8&speed=F6&win=Ctrl+1&lose=Ctrl+2  设置快捷键
      // 注意：url.parse 的 querystring 解码会把 URL 中的 '+' 转为空格
      // （'Ctrl+1' 会解码成 'Ctrl 1'），快捷键名不含空格，此处统一还原为 '+'
      if (pathName === '/shortcuts' && req.method === 'POST') {
        var fixCombo = function (s) { return s ? String(s).replace(/ /g, '+') : s; };
        if (q.through) shortcutConfig.through = fixCombo(q.through);
        if (q.screenshot) shortcutConfig.screenshot = fixCombo(q.screenshot);
        if (q.speed) shortcutConfig.speed = fixCombo(q.speed);
        if (q.win) shortcutConfig.win = fixCombo(q.win);
        if (q.lose) shortcutConfig.lose = fixCombo(q.lose);
        if (q.autoDialog) shortcutConfig.autoDialog = fixCombo(q.autoDialog);
        console.log('[Cirno] 快捷键已更新: 穿墙=' + shortcutConfig.through
          + ' 截图=' + shortcutConfig.screenshot
          + ' 加速=' + shortcutConfig.speed
          + ' 胜利=' + shortcutConfig.win
          + ' 失败=' + shortcutConfig.lose
          + ' 自动对话=' + shortcutConfig.autoDialog);
        return okRaw(shortcutConfig);
      }

      // ─── 游戏加速 ──────────────────────────────────────────────────
      // GET /speed/status  查询加速状态
      if (pathName === '/speed/status' && req.method === 'GET') {
        return okRaw({ active: speedActive, mult: speedConfig.mult, mode: speedConfig.mode });
      }

      // POST /speed/set?mult=2&mode=hold  设置速率与模式（若正在加速立即生效）
      if (pathName === '/speed/set' && req.method === 'POST') {
        var spMult = parseInt(q.mult, 10);
        if (!isNaN(spMult) && spMult >= 1 && spMult <= 10) speedConfig.mult = spMult;
        if (q.mode === 'hold' || q.mode === 'toggle') speedConfig.mode = q.mode;
        if (speedActive) setGameSpeed(speedConfig.mult); // 立即应用新倍率
        return okRaw({ active: speedActive, mult: speedConfig.mult, mode: speedConfig.mode });
      }

      // POST /speed/toggle  切换加速开关
      if (pathName === '/speed/toggle' && req.method === 'POST') {
        toggleSpeed();
        return okRaw({ active: speedActive, mult: speedConfig.mult, mode: speedConfig.mode });
      }

      // POST /speed/off  强制关闭加速（长按模式 UI 同步用）
      if (pathName === '/speed/off' && req.method === 'POST') {
        stopSpeed();
        return okRaw({ active: speedActive, mult: speedConfig.mult, mode: speedConfig.mode });
      }

      // ─── 自动对话 ──────────────────────────────────────────────────
      // GET /autodialog/status  查询自动对话状态
      if (pathName === '/autodialog/status' && req.method === 'GET') {
        return okRaw({ on: autoDialogConfig.on, interval: autoDialogConfig.interval });
      }

      // POST /autodialog/set?interval=5&on=1  设置间隔与开关（interval 可单独设，运行中立即生效）
      if (pathName === '/autodialog/set' && req.method === 'POST') {
        var adInterval = parseInt(q.interval, 10);
        if (!isNaN(adInterval) && adInterval >= 1 && adInterval <= 30) {
          autoDialogConfig.interval = adInterval;
          // 运行中重启定时器使新间隔立即生效
          if (autoDialogTimer) {
            clearInterval(autoDialogTimer);
            autoDialogTimer = setInterval(function () {
              autoDialogTick = true;
            }, autoDialogConfig.interval * 1000);
          }
        }
        if (q.on === '1' || q.on === 'true') {
          if (!autoDialogConfig.on) startAutoDialog();
        } else if (q.on === '0' || q.on === 'false') {
          if (autoDialogConfig.on) stopAutoDialog();
        }
        return okRaw({ on: autoDialogConfig.on, interval: autoDialogConfig.interval });
      }

      // POST /autodialog/toggle  切换自动对话开关
      if (pathName === '/autodialog/toggle' && req.method === 'POST') {
        toggleAutoDialog();
        return okRaw({ on: autoDialogConfig.on, interval: autoDialogConfig.interval });
      }

      // ─── 战斗控制 ──────────────────────────────────────────────────
      // POST /battle/win  立即胜利
      if (pathName === '/battle/win' && req.method === 'POST') {
        var winResult = forceBattleWin();
        if (winResult.success) return okRaw(winResult);
        return err(winResult.error || 'battle win failed');
      }

      // POST /battle/lose  立即失败
      if (pathName === '/battle/lose' && req.method === 'POST') {
        var loseResult = forceBattleLose();
        if (loseResult.success) return okRaw(loseResult);
        return err(loseResult.error || 'battle lose failed');
      }

      // ─── 截图 ──────────────────────────────────────────────────────────
      // POST /screenshot/take  手动触发截图，返回 base64
      if (pathName === '/screenshot/take' && req.method === 'POST') {
        var ssResult = takeScreenshot();
        if (ssResult.success) return okRaw(ssResult.entry);
        return err(ssResult.error || 'screenshot failed');
      }

      // GET /screenshot/list  获取待处理截图列表
      if (pathName === '/screenshot/list' && req.method === 'GET') {
        return okRaw(pendingScreenshots);
      }

      // POST /screenshot/clear  清空待处理截图列表
      if (pathName === '/screenshot/clear' && req.method === 'POST') {
        pendingScreenshots = [];
        return ok('cleared');
      }

      // ─── 任意 JS 执行 ──────────────────────────────────────────────────
      if (pathName === '/eval') {
        if (req.method !== 'POST') return err('POST only');
        return readBody(function (expr) {
          try { var r = (function () { return eval(expr); })(); return okRaw(r); }
          catch (e) { return err(String(e)); }
        });
      }

      err('unknown path: ' + pathName);
    } catch (e) {
      err(String(e));
    }
  });

  server.listen(CIRNO_PORT, '127.0.0.1', function () {
    console.log('[Cirno] HTTP server listening on 127.0.0.1:' + CIRNO_PORT);
  });
  process.on('exit', function () { try { server.close(); } catch (e) {} });
  window.addEventListener('beforeunload', function () { try { server.close(); } catch (e) {} });
})();
