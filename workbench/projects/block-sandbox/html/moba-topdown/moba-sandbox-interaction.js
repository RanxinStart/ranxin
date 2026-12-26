/* ============================================================
 *  沙盒 · 控制器
 * ------------------------------------------------------------
 *  100 × 100 平面上、没有自然生成的 3D 方块沙盒。
 *  唯一的方块叫「控制器」，贴图全部由 Canvas 程序化绘制。
 *
 *  自定义方块接口（控制台可用）：
 *    Sandbox.registerBlock({ id, name, swatch, paint, material })
 * ============================================================ */
(function () {
  'use strict';

  var T = window.THREE;
  if (!T) {
    console.error('[sandbox] three.js 未加载');
    return;
  }

  /* ---------------- 世界常量 ---------------- */
  var SIZE = 100;          // 平面边长
  var HALF = SIZE / 2;     // -50 ~ 50
  var MAX_Y = 40;          // 最高可叠层数
  var SLAB = 0.6;          // 地面板厚度

  /* ---------------- 小工具 ---------------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function k3(x, y, z) { return x + ',' + y + ',' + z; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function easeOutBack(t) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function inBounds(x, y, z) {
    return x >= -HALF && x < HALF && z >= -HALF && z < HALF && y >= 0 && y <= MAX_Y;
  }

  /* ============================================================
   *  1. 渲染器 / 场景 / 相机
   * ============================================================ */
  var stage = document.getElementById('stage');
  var renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  if ('outputEncoding' in renderer) renderer.outputEncoding = T.sRGBEncoding;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:crosshair';
  stage.appendChild(renderer.domElement);

  var MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

  var scene = new T.Scene();
  scene.fog = new T.Fog(0xe9eff1, 150, 380);

  var camera = new T.PerspectiveCamera(42, 1, 0.1, 900);
  var fitAspect = function () {
    var w = stage.clientWidth || window.innerWidth;
    var h = stage.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  fitAspect();

  /* ---------------- 灯光 ---------------- */
  scene.add(new T.HemisphereLight(0xffffff, 0xccd5d1, 0.50));

  var sun = new T.DirectionalLight(0xfffdf8, 0.64);
  sun.position.set(-58, 96, 46);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -72;
  sun.shadow.camera.right = 72;
  sun.shadow.camera.top = 72;
  sun.shadow.camera.bottom = -72;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);

  var fill = new T.DirectionalLight(0xdce6ff, 0.14);
  fill.position.set(64, 40, -62);
  scene.add(fill);

  /* ============================================================
   *  2. 方块贴图（程序化绘制）
   * ============================================================ */
  var COLS = 3, ROWS = 2;       // 图集 3 × 2
  var CELL = 192;               // 单面像素
  var BLEED = 12;               // 出血，避免 mipmap 串色

  /* ---- 迷宫墙生成（递归回溯） ---- */
  function mazeWalls(n, rnd) {
    var h = [], v = [], r, c;
    for (r = 0; r <= n; r++) { h[r] = []; for (c = 0; c < n; c++) h[r][c] = true; }
    for (r = 0; r < n; r++) { v[r] = []; for (c = 0; c <= n; c++) v[r][c] = true; }

    var seen = {}, stack = [];
    var cx = (rnd() * n) | 0, cy = (rnd() * n) | 0;
    seen[cy * n + cx] = 1;
    stack.push([cx, cy]);

    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (stack.length) {
      var cur = stack[stack.length - 1];
      var x = cur[0], y = cur[1];
      var avail = [];
      for (var i = 0; i < 4; i++) {
        var nx = x + dirs[i][0], ny = y + dirs[i][1];
        if (nx >= 0 && nx < n && ny >= 0 && ny < n && !seen[ny * n + nx]) avail.push(dirs[i]);
      }
      if (!avail.length) { stack.pop(); continue; }
      var d = avail[(rnd() * avail.length) | 0];
      var mx = x + d[0], my = y + d[1];
      if (d[0] === 1) v[y][x + 1] = false;
      else if (d[0] === -1) v[y][x] = false;
      else if (d[1] === 1) h[y + 1][x] = false;
      else h[y][x] = false;
      seen[my * n + mx] = 1;
      stack.push([mx, my]);
    }
    return { h: h, v: v };
  }

  /* ---- 面板里的迷宫线 ---- */
  function drawMaze(ctx, ox, oy, size, rnd, n) {
    var cell = size / n;
    var lw = cell * 0.46;
    var walls = mazeWalls(n, rnd);
    var segs = [], r, c;

    for (r = 0; r <= n; r++)
      for (c = 0; c < n; c++)
        if (walls.h[r][c]) segs.push([ox + c * cell, oy + r * cell, ox + (c + 1) * cell, oy + r * cell]);

    for (r = 0; r < n; r++)
      for (c = 0; c <= n; c++)
        if (walls.v[r][c]) segs.push([ox + c * cell, oy + r * cell, ox + c * cell, oy + (r + 1) * cell]);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 沟槽：比彩线略宽的一层深色，形成凹刻感 */
    ctx.lineWidth = lw + cell * 0.16;
    ctx.strokeStyle = 'rgba(8,5,18,0.92)';
    segs.forEach(function (s) {
      ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke();
    });

    /* 彩线：从左下到右上渐变的蓝紫 / 品红 */
    var grad = ctx.createLinearGradient(ox, oy + size, ox + size, oy);
    grad.addColorStop(0, '#4769bb');
    grad.addColorStop(0.24, '#7a52c6');
    grad.addColorStop(0.52, '#a851c8');
    grad.addColorStop(0.76, '#cf69c2');
    grad.addColorStop(1, '#f0a2da');

    segs.forEach(function (s) {
      var r = rnd();
      ctx.lineWidth = lw;
      if (r < 0.16) ctx.strokeStyle = 'rgba(11,8,24,0.96)';        // 暗色：像被挖掉的沟
      else if (r < 0.24) ctx.strokeStyle = 'rgba(206,208,222,0.82)'; // 浅灰：少量高亮线
      else ctx.strokeStyle = grad;
      ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke();
    });

    /* 极轻的高光，让线看起来是凸起的 */
    segs.forEach(function (s) {
      if (rnd() < 0.45) return;
      ctx.lineWidth = lw * 0.3;
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.moveTo(s[0], s[1] - lw * 0.15);
      ctx.lineTo(s[2], s[3] - lw * 0.15);
      ctx.stroke();
    });
  }

  /* ---- 控制器：一面贴图 ---- */
  function paintController(ctx, info) {
    var S = info.size;
    var rnd = info.rnd;
    var pad = Math.round(S * 0.135);
    var inner = S - pad * 2;

    /* 外框：浅色塑料，斜向渐变 */
    var frame = ctx.createLinearGradient(0, 0, S * 0.9, S);
    frame.addColorStop(0, '#f2f3f8');
    frame.addColorStop(0.44, '#dcdee8');
    frame.addColorStop(1, '#c0c4d3');
    ctx.fillStyle = frame;
    ctx.fillRect(0, 0, S, S);

    /* 外框边缘高光 + 内圈凹槽 */
    ctx.lineWidth = Math.max(2, S * 0.013);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeRect(S * 0.014, S * 0.014, S * 0.972, S * 0.972);

    ctx.lineWidth = Math.max(1, S * 0.007);
    ctx.strokeStyle = 'rgba(116,120,148,0.34)';
    ctx.strokeRect(pad * 0.62, pad * 0.62, S - pad * 1.24, S - pad * 1.24);

    /* 内嵌深色面板 */
    var panel = ctx.createLinearGradient(pad, pad, pad + inner, pad + inner);
    panel.addColorStop(0, '#241e42');
    panel.addColorStop(0.5, '#1a1530');
    panel.addColorStop(1, '#110d20');
    ctx.fillStyle = panel;
    ctx.fillRect(pad, pad, inner, inner);

    /* 面板内容 */
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, pad, inner, inner);
    ctx.clip();

    /* 四边压暗：凹陷感（画在迷宫之前，避免把边缘的线吃掉） */
    var dTop = ctx.createLinearGradient(pad, pad, pad, pad + inner * 0.13);
    dTop.addColorStop(0, 'rgba(0,0,0,0.42)');
    dTop.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dTop;
    ctx.fillRect(pad, pad, inner, inner * 0.2);

    var dLeft = ctx.createLinearGradient(pad, pad, pad + inner * 0.1, pad);
    dLeft.addColorStop(0, 'rgba(0,0,0,0.3)');
    dLeft.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dLeft;
    ctx.fillRect(pad, pad, inner * 0.16, inner);

    drawMaze(ctx, pad, pad, inner, rnd, 6);

    /* 光泽 */
    var gloss = ctx.createLinearGradient(pad, pad, pad + inner * 0.85, pad + inner);
    gloss.addColorStop(0, 'rgba(255,255,255,0.10)');
    gloss.addColorStop(0.4, 'rgba(255,255,255,0.02)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(pad, pad, inner, inner);

    var dBottom = ctx.createLinearGradient(pad, pad + inner, pad, pad + inner * 0.88);
    dBottom.addColorStop(0, 'rgba(255,255,255,0.05)');
    dBottom.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = dBottom;
    ctx.fillRect(pad, pad + inner * 0.88, inner, inner * 0.12);

    ctx.restore();

    /* 面板描边 */
    ctx.lineWidth = Math.max(1, S * 0.005);
    ctx.strokeStyle = 'rgba(255,255,255,0.17)';
    ctx.strokeRect(pad + 1.5, pad + 1.5, inner - 3, inner - 3);

    /* 整面的上下倒角 */
    var topLight = ctx.createLinearGradient(0, 0, 0, S * 0.075);
    topLight.addColorStop(0, 'rgba(255,255,255,0.5)');
    topLight.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topLight;
    ctx.fillRect(0, 0, S, S * 0.075);

    var bottomShade = ctx.createLinearGradient(0, S, 0, S * 0.925);
    bottomShade.addColorStop(0, 'rgba(34,30,62,0.32)');
    bottomShade.addColorStop(1, 'rgba(34,30,62,0)');
    ctx.fillStyle = bottomShade;
    ctx.fillRect(0, S * 0.925, S, S * 0.075);

    /* 方块外轮廓：相邻方块之间留一条细缝 */
    var edge = Math.max(1, S * 0.006);
    ctx.lineWidth = edge;
    ctx.strokeStyle = 'rgba(46,42,72,0.18)';
    ctx.strokeRect(edge / 2, edge / 2, S - edge, S - edge);
  }

  /* ---- 没有 paint 的方块：纯色 + 简单倒角 ---- */
  function defaultPaint(ctx, info) {
    var S = info.size;
    ctx.fillStyle = (info.def && info.def.color) || '#c8ccd4';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(0, 0, S, S * 0.06);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, S * 0.94, S, S * 0.06);
    ctx.strokeStyle = 'rgba(40,46,60,0.16)';
    ctx.lineWidth = Math.max(1, S * 0.006);
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, S - ctx.lineWidth, S - ctx.lineWidth);
  }

  /* ---- 生成 3 × 2 图集 ---- */
  function buildAtlas(def) {
    var cw = CELL + BLEED * 2;
    var canvas = document.createElement('canvas');
    canvas.width = cw * COLS;
    canvas.height = cw * ROWS;
    var ctx = canvas.getContext('2d');

    for (var f = 0; f < 6; f++) {
      var col = f % COLS;
      var row = (f / COLS) | 0;
      var ox = col * cw, oy = row * cw;

      /* 先用外框底色铺满整格，做出血 */
      ctx.save();
      ctx.fillStyle = def.bleed || '#d2d5df';
      ctx.fillRect(ox, oy, cw, cw);
      ctx.translate(ox + BLEED, oy + BLEED);
      ctx.beginPath();
      ctx.rect(0, 0, CELL, CELL);
      ctx.clip();

      var rnd = mulberry32((def.seed || 20261115) + f * 7919);
      ctx.save();
      (def.paint || defaultPaint)(ctx, { size: CELL, face: f, rnd: rnd, def: def });
      ctx.restore();
      ctx.restore();
    }

    var tex = new T.CanvasTexture(canvas);
    if ('encoding' in tex) tex.encoding = T.sRGBEncoding;
    tex.anisotropy = MAX_ANISO;
    tex.needsUpdate = true;
    return { canvas: canvas, tex: tex, cell: cw };
  }

  /* ---- 等轴测小方块图标（给方块栏用） ---- */
  function cubeIcon(atlasCanvas, atlasCell) {
    var S = 96;
    var c = document.createElement('canvas');
    c.width = c.height = S;
    var x = c.getContext('2d');

    /* 顶 / 左 / 右三个面：o 原点、u 横轴、v 纵轴 */
    var faces = [
      { f: 2, o: [7, 34], u: [41, -23], v: [41, 23], shade: 0 },
      { f: 4, o: [7, 34], u: [41, 23], v: [0, 36], shade: 0.16 },
      { f: 0, o: [48, 57], u: [41, -23], v: [0, 36], shade: 0.32 }
    ];

    faces.forEach(function (face) {
      var col = face.f % COLS;
      var row = (face.f / COLS) | 0;
      var sx = col * atlasCell + BLEED;
      var sy = row * atlasCell + BLEED;

      x.save();
      x.setTransform(
        face.u[0] / CELL, face.u[1] / CELL,
        face.v[0] / CELL, face.v[1] / CELL,
        face.o[0], face.o[1]
      );
      x.drawImage(atlasCanvas, sx, sy, CELL, CELL, 0, 0, CELL, CELL);
      x.restore();

      if (face.shade > 0) {
        x.save();
        x.beginPath();
        x.moveTo(face.o[0], face.o[1]);
        x.lineTo(face.o[0] + face.u[0], face.o[1] + face.u[1]);
        x.lineTo(face.o[0] + face.u[0] + face.v[0], face.o[1] + face.u[1] + face.v[1]);
        x.lineTo(face.o[0] + face.v[0], face.o[1] + face.v[1]);
        x.closePath();
        x.fillStyle = 'rgba(18,16,34,' + face.shade + ')';
        x.fill();
        x.restore();
      }
    });

    return c;
  }

  /* ============================================================
   *  3. 方块注册表 —— 自定义方块接口
   * ============================================================ */
  var registry = new Map();
  var activeBlockId = null;
  var listeners = [];
  function onRegistryChange(fn) { listeners.push(fn); }

  /**
   * 注册一种可放置的方块。注册后会自动出现在底部方块栏。
   * @param {Object} def
   *   @param {string}   def.id       唯一标识
   *   @param {string}   def.name     显示名
   *   @param {string}   def.swatch   方块栏主色
   *   @param {Function} def.paint    (ctx, {size, face, rnd, def}) => void，画一面贴图
   *   @param {Object}   def.material 透传给 MeshStandardMaterial
   *   @param {string}   def.bleed    边缘出血色，默认浅灰
   *   @param {number}   def.seed     随机种子
   */
  function registerBlock(def) {
    if (!def || !def.id) throw new Error('registerBlock: 需要 id');
    var entry = Object.assign({
      name: def.id,
      swatch: '#8a5cd6',
      bleed: '#d2d5df',
      seed: 20261115
    }, def);

    entry.atlas = buildAtlas(entry);
    entry.icon = cubeIcon(entry.atlas.canvas, entry.atlas.cell);
    entry.material = new T.MeshStandardMaterial(Object.assign({
      map: entry.atlas.tex,
      roughness: 0.62,
      metalness: 0.04
    }, def.material || {}));

    registry.set(entry.id, entry);
    if (!activeBlockId) activeBlockId = entry.id;
    listeners.forEach(function (fn) { fn(entry); });
    return entry;
  }

  /* ---- 共用的方块几何：把 6 个面重映射到图集 ---- */
  var blockGeo = new T.BoxGeometry(1, 1, 1);
  (function remapUV() {
    var uv = blockGeo.attributes.uv;
    for (var f = 0; f < 6; f++) {
      var col = f % COLS;
      var row = (f / COLS) | 0;
      var u0 = col / COLS;
      var v0 = 1 - (row + 1) / ROWS;
      for (var i = 0; i < 4; i++) {
        var idx = f * 4 + i;
        var u = uv.getX(idx);
        var v = uv.getY(idx);
        uv.setXY(idx, u0 + u / COLS, v0 + v / ROWS);
      }
    }
    uv.needsUpdate = true;
  })();

  /* ============================================================
   *  4. 地面（100 × 100 平板）
   * ============================================================ */
  function makeGroundTexture() {
    var N = 10;            // 贴图内 10 × 10 格
    var PX = 48;           // 每格像素
    var S = N * PX;
    var c = document.createElement('canvas');
    c.width = c.height = S;
    var x = c.getContext('2d');

    /* 底色：很浅的暖灰绿，不抢方块 */
    x.fillStyle = '#e2e6e2';
    x.fillRect(0, 0, S, S);

    /* 极轻的棋盘差，帮助感知尺度 */
    for (var i = 0; i < N; i++) {
      for (var j = 0; j < N; j++) {
        if ((i + j) & 1) {
          x.fillStyle = 'rgba(64,86,78,0.013)';
          x.fillRect(i * PX, j * PX, PX, PX);
        }
      }
    }

    /* 细网格 */
    x.strokeStyle = 'rgba(58,80,72,0.11)';
    x.lineWidth = 1;
    for (var k = 1; k < N; k++) {
      x.beginPath(); x.moveTo(k * PX + 0.5, 0); x.lineTo(k * PX + 0.5, S); x.stroke();
      x.beginPath(); x.moveTo(0, k * PX + 0.5); x.lineTo(S, k * PX + 0.5); x.stroke();
    }

    /* 主网格（贴图边界，每 10 格一条） */
    x.strokeStyle = 'rgba(48,70,62,0.20)';
    x.lineWidth = 2;
    x.strokeRect(1, 1, S - 2, S - 2);

    var tex = new T.CanvasTexture(c);
    if ('encoding' in tex) tex.encoding = T.sRGBEncoding;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(SIZE / N, SIZE / N);
    tex.anisotropy = MAX_ANISO;
    return tex;
  }

  var groundTex = makeGroundTexture();
  groundTex.repeat.set(SIZE / 10, SIZE / 10);

  var groundSideMat = new T.MeshStandardMaterial({ color: 0xbcc4c0, roughness: 0.94, metalness: 0 });
  var groundTopMat = new T.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 });
  var ground = new T.Mesh(
    new T.BoxGeometry(SIZE, SLAB, SIZE),
    [groundSideMat, groundSideMat, groundTopMat, groundSideMat, groundSideMat, groundSideMat]
  );
  ground.position.y = -SLAB / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* 平台边缘线：把 100 × 100 的边界说清楚 */
  (function rim() {
    var y = 0.006;
    var pts = [
      new T.Vector3(-HALF, y, -HALF), new T.Vector3(HALF, y, -HALF),
      new T.Vector3(HALF, y, HALF), new T.Vector3(-HALF, y, HALF),
      new T.Vector3(-HALF, y, -HALF)
    ];
    var g = new T.BufferGeometry().setFromPoints(pts);
    scene.add(new T.Line(g, new T.LineBasicMaterial({ color: 0x9a92b8, transparent: true, opacity: 0.5 })));
  })();

  /* ============================================================
   *  5. 世界状态
   * ============================================================ */
  var blocks = new Map();      // key -> { x, y, z, id, mesh }
  var blockRoot = new T.Group();
  scene.add(blockRoot);

  var tweens = [];
  function tweenScale(mesh, from, to, dur, ease, done) {
    if (dur <= 0) { mesh.scale.setScalar(to); return; }
    tweens.push({ mesh: mesh, t0: performance.now(), dur: dur, from: from, to: to, ease: ease, done: done });
  }
  function updateTweens(now) {
    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      if (!tw.mesh.parent) { tweens.splice(i, 1); continue; }
      var p = clamp((now - tw.t0) / tw.dur, 0, 1);
      tw.mesh.scale.setScalar(tw.from + (tw.to - tw.from) * tw.ease(p));
      if (p >= 1) {
        tweens.splice(i, 1);
        if (tw.done) tw.done();
      }
    }
  }

  function placeBlock(id, x, y, z, opts) {
    opts = opts || {};
    if (!inBounds(x, y, z)) return false;
    var key = k3(x, y, z);
    if (blocks.has(key)) return false;
    var entry = registry.get(id) || registry.get(activeBlockId);
    if (!entry) return false;

    var mesh = new T.Mesh(blockGeo, entry.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    blockRoot.add(mesh);

    blocks.set(key, { x: x, y: y, z: z, id: entry.id, mesh: mesh });

    if (opts.instant) {
      mesh.scale.setScalar(1);
    } else {
      mesh.scale.setScalar(0.7);
      tweenScale(mesh, 0.7, 1, 210, easeOutBack);
    }

    worldChanged();
    return true;
  }

  function removeBlock(x, y, z) {
    var key = k3(x, y, z);
    var rec = blocks.get(key);
    if (!rec) return null;
    blocks.delete(key);
    if (rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
    worldChanged();
    return rec;
  }

  function clearWorld(silent) {
    blocks.forEach(function (rec) {
      if (rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
    });
    blocks.clear();
    history.length = 0;
    updateUndoBtn();
    worldChanged();
    if (!silent) toast('场地已清空');
  }

  /* ---- 撤销 ---- */
  var history = [];
  function pushHistory(a) {
    history.push(a);
    if (history.length > 300) history.shift();
    updateUndoBtn();
  }
  function undo() {
    var a = history.pop();
    if (!a) return;
    if (a.type === 'place') {
      removeBlock(a.x, a.y, a.z);
    } else {
      placeBlock(a.id, a.x, a.y, a.z, { instant: true });
    }
    updateUndoBtn();
    needPick = true;
  }
  function updateUndoBtn() {
    document.getElementById('btnUndo').disabled = history.length === 0;
  }

  /* ---- 本地存档 ---- */
  var STORE_KEY = 'sandbox-controller-world-v1';
  var saveTimer = null;
  function saveNow() {
    try {
      var data = [];
      blocks.forEach(function (r) { data.push([r.id, r.x, r.y, r.z]); });
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) { /* 沙箱环境里可能不可用，忽略 */ }
  }
  function loadWorld() {
    var data = null;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { data = null; }
    if (!Array.isArray(data)) return;
    data.forEach(function (d) {
      if (Array.isArray(d) && d.length === 4) placeBlock(d[0], d[1], d[2], d[3], { instant: true });
    });
  }

  var emptyTip = document.getElementById('emptyTip');
  var countEl = document.getElementById('count');
  function worldChanged() {
    countEl.textContent = blocks.size;
    emptyTip.classList.toggle('hide', blocks.size > 0);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  /* ============================================================
   *  6. 相机控制
   * ============================================================ */
  var camCur = {
    theta: 0.62,
    phi: 0.95,
    radius: 40,
    target: new T.Vector3(0, 1, 0)
  };
  var camGo = {
    theta: camCur.theta,
    phi: camCur.phi,
    radius: camCur.radius,
    target: camCur.target.clone()
  };

  function applyCamera() {
    var sp = new T.Spherical(camCur.radius, camCur.phi, camCur.theta);
    camera.position.setFromSpherical(sp).add(camCur.target);
    camera.lookAt(camCur.target);
  }

  function orbitBy(dx, dy) {
    camGo.theta -= dx * 0.0052;
    camGo.phi = clamp(camGo.phi - dy * 0.0046, 0.17, 1.45);
  }

  var tmpRight = new T.Vector3();
  var tmpFwd = new T.Vector3();
  var panKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
  var heldPanKeys = new Set();

  function panBy(dx, dy) {
    var scale = camGo.radius * 0.0017;
    tmpRight.setFromMatrixColumn(camera.matrixWorld, 0);
    tmpRight.y = 0;
    if (tmpRight.lengthSq() < 1e-6) tmpRight.set(1, 0, 0);
    tmpRight.normalize();

    /* 相机看的是本地 -Z */
    tmpFwd.setFromMatrixColumn(camera.matrixWorld, 2).multiplyScalar(-1);
    tmpFwd.y = 0;
    if (tmpFwd.lengthSq() < 1e-6) tmpFwd.set(0, 0, -1);
    tmpFwd.normalize();

    camGo.target.addScaledVector(tmpRight, -dx * scale);
    camGo.target.addScaledVector(tmpFwd, dy * scale);
    camGo.target.x = clamp(camGo.target.x, -HALF - 10, HALF + 10);
    camGo.target.z = clamp(camGo.target.z, -HALF - 10, HALF + 10);
    camGo.target.y = clamp(camGo.target.y, -1.5, 26);
  }

  function panFromKeys(dt) {
    var right = Number(heldPanKeys.has('KeyD')) - Number(heldPanKeys.has('KeyA'));
    var forward = Number(heldPanKeys.has('KeyW')) - Number(heldPanKeys.has('KeyS'));
    var length = Math.hypot(right, forward);
    if (length === 0) return;
    var distance = 340 * dt / length;
    panBy(-right * distance, forward * distance);
  }

  /* ============================================================
   *  7. 拾取（体素 DDA）
   * ============================================================ */
  var pickBox = new T.Box3(
    new T.Vector3(-HALF, -1, -HALF),
    new T.Vector3(HALF, MAX_Y + 1, HALF)
  );

  function isSolid(x, y, z) {
    if (y < 0) return true;                       // 地面板
    if (y > MAX_Y) return false;
    return blocks.has(k3(x, y, z));
  }

  function pick(origin, dir) {
    var enter = new T.Vector3();

    if (pickBox.containsPoint(origin)) {
      /* 相机常常在包围盒内部，此时直接从原点出发 */
      enter.copy(origin);
      enter.addScaledVector(dir, 1e-4);
    } else {
      var ray = new T.Ray(origin, dir);
      if (!ray.intersectBox(pickBox, enter)) return null;
      enter.addScaledVector(dir, 1e-4);
    }

    var x = Math.floor(enter.x);
    var y = Math.floor(enter.y);
    var z = Math.floor(enter.z);

    var stepX = dir.x > 0 ? 1 : -1;
    var stepY = dir.y > 0 ? 1 : -1;
    var stepZ = dir.z > 0 ? 1 : -1;

    var tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
    var tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
    var tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;

    var tMaxX = dir.x !== 0 ? (stepX > 0 ? (x + 1 - enter.x) : (enter.x - x)) / Math.abs(dir.x) : Infinity;
    var tMaxY = dir.y !== 0 ? (stepY > 0 ? (y + 1 - enter.y) : (enter.y - y)) / Math.abs(dir.y) : Infinity;
    var tMaxZ = dir.z !== 0 ? (stepZ > 0 ? (z + 1 - enter.z) : (enter.z - z)) / Math.abs(dir.z) : Infinity;

    var nx = 0, ny = 1, nz = 0;
    for (var i = 0; i < 512; i++) {
      if (isSolid(x, y, z)) return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
      if (y > MAX_Y || x < -HALF || x >= HALF || z < -HALF || z >= HALF) break;
    }
    return null;
  }

  /* ---- 悬停幽灵方块 ---- */
  var ghost = new T.Group();
  var ghostFill = new T.Mesh(
    blockGeo,
    new T.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.16, depthWrite: false })
  );
  var ghostEdge = new T.LineSegments(
    new T.EdgesGeometry(blockGeo),
    new T.LineBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.85 })
  );
  ghost.add(ghostFill, ghostEdge);
  ghost.scale.setScalar(1.004);
  ghost.visible = false;
  scene.add(ghost);

  function setGhostColor(valid) {
    var c = valid ? 0x8b5cf6 : 0xe46a6a;
    ghostFill.material.color.setHex(c);
    ghostEdge.material.color.setHex(c);
    ghostFill.material.opacity = valid ? 0.16 : 0.09;
  }

  /* ---- 悬停状态 ---- */
  var hover = null;       // 将要放置的位置 { x, y, z, valid }
  var hoverRaw = null;    // 射线命中的格子
  var needPick = false;
  var lastPointer = null;
  var raycaster = new T.Raycaster();
  var ndc = new T.Vector2();

  function doPick() {
    if (!lastPointer || dragging) { hover = null; hoverRaw = null; ghost.visible = false; return; }
    var rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ndc.x = ((lastPointer.x - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((lastPointer.y - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    var hit = pick(raycaster.ray.origin, raycaster.ray.direction);
    hoverRaw = hit;

    if (!hit) {
      hover = null;
      ghost.visible = false;
      return;
    }

    var tx, ty, tz;
    if (hit.y < 0) {
      if (hit.ny !== 1) {                    // 打在地面板侧面 → 不算落点
        hover = null;
        ghost.visible = false;
        return;
      }
      tx = hit.x; ty = 0; tz = hit.z;
    } else {
      tx = hit.x + hit.nx; ty = hit.y + hit.ny; tz = hit.z + hit.nz;
    }

    var valid = inBounds(tx, ty, tz) && !blocks.has(k3(tx, ty, tz));
    hover = { x: tx, y: ty, z: tz, valid: valid };
    setGhostColor(valid);
    ghost.position.set(tx + 0.5, ty + 0.5, tz + 0.5);
    ghost.visible = true;
  }

  /* ============================================================
   *  8. 指针交互
   * ============================================================ */
  var dom = renderer.domElement;
  var ptrs = new Map();
  var pinch = null;
  var dragging = false;
  var multiTouch = false;

  function pointerPos(e) {
    return { x: e.clientX, y: e.clientY };
  }

  dom.addEventListener('pointerdown', function (e) {
    if (dom.setPointerCapture) { try { dom.setPointerCapture(e.pointerId); } catch (err) {} }
    ptrs.set(e.pointerId, {
      x: e.clientX, y: e.clientY,
      moved: 0,
      button: e.button,
      pan: e.button === 1
    });
    dragging = true;

    if (ptrs.size === 2) {
      multiTouch = true;
      var arr = [];
      ptrs.forEach(function (p) { arr.push(p); });
      pinch = {
        dist: Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y),
        mid: { x: (arr[0].x + arr[1].x) / 2, y: (arr[0].y + arr[1].y) / 2 }
      };
    }
    ghost.visible = false;
  });

  dom.addEventListener('pointermove', function (e) {
    lastPointer = pointerPos(e);
    var p = ptrs.get(e.pointerId);

    if (!p) {
      needPick = true;
      return;
    }

    var dx = e.clientX - p.x;
    var dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    p.moved += Math.abs(dx) + Math.abs(dy);

    if (ptrs.size >= 2 && pinch) {
      var arr = [];
      ptrs.forEach(function (q) { arr.push(q); });
      var dist = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y) || 1;
      var mid = { x: (arr[0].x + arr[1].x) / 2, y: (arr[0].y + arr[1].y) / 2 };
      if (pinch.dist > 0) camGo.radius = clamp(camGo.radius * (pinch.dist / dist), 14, 210);
      panBy(mid.x - pinch.mid.x, mid.y - pinch.mid.y);
      pinch.dist = dist;
      pinch.mid = mid;
      return;
    }

    if (p.pan) {
      panBy(dx, dy);
    } else {
      orbitBy(dx, dy);
    }
    needPick = true;
  });

  function endPointer(e) {
    var p = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) { dragging = false; }
    if (!p) return;

    if (p.moved < 7 && e.type === 'pointerup' && !multiTouch) {
      if (p.button === 2) {
        tryRemove();
      } else if (p.button === 0) {
        tryPlace();
      }
    }
    if (ptrs.size === 0) multiTouch = false;
    lastPointer = pointerPos(e);
    needPick = true;
  }

  dom.addEventListener('pointerup', endPointer);
  dom.addEventListener('pointercancel', endPointer);
  dom.addEventListener('pointerleave', function () {
    ghost.visible = false;
    hover = null;
  });
  dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  dom.addEventListener('wheel', function (e) {
    e.preventDefault();
    camGo.radius = clamp(camGo.radius * Math.pow(1.0016, e.deltaY), 14, 210);
  }, { passive: false });

  function tryPlace() {
    doPick();                        // 点击瞬间重算，不依赖上一帧
    if (!hover || !hover.valid) return;
    ghost.visible = true;
    if (blocks.size >= 6000) { toast('方块太多了，先清一点'); return; }
    var pos = hover;
    if (placeBlock(activeBlockId, pos.x, pos.y, pos.z)) {
      pushHistory({ type: 'place', x: pos.x, y: pos.y, z: pos.z, id: activeBlockId });
      needPick = true;
    }
  }

  function tryRemove() {
    doPick();                        // 点击瞬间重算
    if (!hoverRaw || hoverRaw.y < 0) return;
    var rec = removeBlock(hoverRaw.x, hoverRaw.y, hoverRaw.z);
    if (rec) {
      pushHistory({ type: 'remove', x: rec.x, y: rec.y, z: rec.z, id: rec.id });
      needPick = true;
    }
  }

  /* ============================================================
   *  9. UI
   * ============================================================ */
  var paletteEl = document.getElementById('palette');
  var brandMark = document.getElementById('brandMark');
  var toastEl = document.getElementById('toast');
  var toastTimer = null;

  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1600);
  }

  function buildPalette() {
    paletteEl.innerHTML = '';
    registry.forEach(function (entry) {
      var btn = document.createElement('button');
      btn.className = 'pal-item' + (entry.id === activeBlockId ? ' active' : '');
      btn.type = 'button';
      btn.title = entry.name;

      var img = document.createElement('img');
      img.src = entry.icon.toDataURL('image/png');
      img.alt = entry.name;

      var label = document.createElement('span');
      label.textContent = entry.name;

      btn.appendChild(img);
      btn.appendChild(label);
      btn.addEventListener('click', function () {
        activeBlockId = entry.id;
        needPick = true;
        buildPalette();
      });
      paletteEl.appendChild(btn);
    });
  }

  function refreshBrand() {
    var entry = registry.get(activeBlockId);
    if (entry) brandMark.style.backgroundImage = 'url(' + entry.icon.toDataURL('image/png') + ')';
  }

  onRegistryChange(function () {
    buildPalette();
    refreshBrand();
  });

  /* ---- 帮助面板 ---- */
  var sheet = document.getElementById('sheet');
  var codeSample =
    "Sandbox.registerBlock({\n" +
    "  id: 'stone',\n" +
    "  name: '石砖',\n" +
    "  swatch: '#9aa3ac',\n" +
    "  paint(ctx, { size, face, rnd }) {\n" +
    "    ctx.fillStyle = '#9aa3ac';\n" +
    "    ctx.fillRect(0, 0, size, size);\n" +
    "    ctx.strokeStyle = 'rgba(46,56,66,.28)';\n" +
    "    ctx.lineWidth = 4;\n" +
    "    ctx.strokeRect(4, 4, size - 8, size - 8);\n" +
    "  }\n" +
    "});";

  document.getElementById('codeSample').textContent = codeSample;

  function openSheet() {
    heldPanKeys.clear();
    sheet.classList.add('open');
  }
  function closeSheet() { sheet.classList.remove('open'); }

  document.getElementById('btnHelp').addEventListener('click', openSheet);
  document.getElementById('sheetClose').addEventListener('click', closeSheet);
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });

  document.getElementById('btnCopy').addEventListener('click', function () {
    var ok = function () { toast('代码已复制'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(codeSample).then(ok, fallback);
    } else {
      fallback();
    }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = codeSample;
        ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        ok();
      } catch (e) { toast('复制失败，请手动选择'); }
    }
  });

  /* ---- 清空（二次确认，不用系统弹窗） ---- */
  var clearBtn = document.getElementById('btnClear');
  var clearArmed = false;
  var clearTimer = null;
  clearBtn.addEventListener('click', function () {
    if (!blocks.size) { toast('场地已经是空的'); return; }
    if (!clearArmed) {
      clearArmed = true;
      clearBtn.classList.add('danger');
      clearBtn.textContent = '确认清空 ' + blocks.size;
      clearTimer = setTimeout(disarmClear, 3200);
      return;
    }
    clearWorld(false);
    disarmClear();
  });
  function disarmClear() {
    clearArmed = false;
    clearBtn.classList.remove('danger');
    clearBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6V7"/><path d="M6.5 7l.8 12.2A2 2 0 0 0 9.3 21h5.4a2 2 0 0 0 2-1.8L17.5 7"/></svg>';
    if (clearTimer) { clearTimeout(clearTimer); clearTimer = null; }
  }

  document.getElementById('btnUndo').addEventListener('click', undo);

  window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    } else if (e.key === 'Escape') {
      closeSheet();
    } else if (panKeys.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey && !sheet.classList.contains('open')) {
      e.preventDefault();
      if (!e.repeat) heldPanKeys.add(e.code);
    }
  });
  window.addEventListener('keyup', function (e) { heldPanKeys.delete(e.code); });
  window.addEventListener('blur', function () { heldPanKeys.clear(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) heldPanKeys.clear();
  });

  /* ============================================================
   * 10. 主循环
   * ============================================================ */
  var last = performance.now();

  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    panFromKeys(dt);

    /* 相机阻尼 */
    var k = 1 - Math.pow(0.0016, dt);
    var moved = false;
    if (Math.abs(camGo.theta - camCur.theta) > 1e-5) { camCur.theta += (camGo.theta - camCur.theta) * k; moved = true; }
    if (Math.abs(camGo.phi - camCur.phi) > 1e-5) { camCur.phi += (camGo.phi - camCur.phi) * k; moved = true; }
    if (Math.abs(camGo.radius - camCur.radius) > 1e-4) { camCur.radius += (camGo.radius - camCur.radius) * k; moved = true; }
    if (camCur.target.distanceToSquared(camGo.target) > 1e-6) { camCur.target.lerp(camGo.target, k); moved = true; }
    if (moved) { applyCamera(); needPick = true; }

    if (needPick) {
      needPick = false;
      doPick();
    }

    updateTweens(now);
    renderer.render(scene, camera);
  }

  /* ---- 尺寸变化 ---- */
  function onResize() {
    var w = stage.clientWidth || window.innerWidth;
    var h = stage.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    needPick = true;
  }
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(stage);
  window.addEventListener('resize', onResize);

  /* ============================================================
   * 11. 启动
   * ============================================================ */
  registerBlock({
    id: 'controller',
    name: '控制器',
    swatch: '#8a5cd6',
    bleed: '#d2d5df',
    seed: 20261115,
    paint: paintController,
    material: { roughness: 0.58, metalness: 0.06 }
  });

  applyCamera();
  loadWorld();
  buildPalette();
  refreshBrand();
  updateUndoBtn();
  worldChanged();
  requestAnimationFrame(tick);

  /* ============================================================
   * 12. 对外接口
   * ============================================================ */
  window.Sandbox = {
    registerBlock: registerBlock,
    blocks: function () {
      var out = [];
      registry.forEach(function (e) { out.push(e.id); });
      return out;
    },
    select: function (id) {
      if (!registry.has(id)) return false;
      activeBlockId = id;
      buildPalette();
      return true;
    },
    place: function (id, x, y, z) { return placeBlock(id, x, y, z, { instant: true }); },
    remove: function (x, y, z) { return !!removeBlock(x, y, z); },
    clear: function () { clearWorld(true); },
    undo: undo,
    world: function () {
      var out = [];
      blocks.forEach(function (r) { out.push({ id: r.id, x: r.x, y: r.y, z: r.z }); });
      return out;
    },
    size: SIZE,
    height: MAX_Y
  };
})();
