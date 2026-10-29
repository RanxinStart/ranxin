// 二次元·Q 萌游戏 UI：奶油糖果色 / 厚描边圆角 / 养成与抽卡界面。全部原创 SVG/CSS，不加载远程素材。
const INK='#3A2B45',HAIR='#513A63';
function face(variant,accent){
  const ears=variant==='cat'?`<path d="M44 46 30 16 66 30Z" fill="${accent}" stroke="${INK}" stroke-width="5"/><path d="M156 46 170 16 134 30Z" fill="${accent}" stroke="${INK}" stroke-width="5"/><path d="M46 40 38 24 58 32Z" fill="#FFE9EF"/><path d="M154 40 162 24 142 32Z" fill="#FFE9EF"/>`:'';
  const buns=variant==='bun'?`<circle cx="34" cy="48" r="22" fill="${accent}" stroke="${INK}" stroke-width="5"/><circle cx="166" cy="48" r="22" fill="${accent}" stroke="${INK}" stroke-width="5"/><circle cx="34" cy="48" r="9" fill="#FFFFFF" opacity=".55"/><circle cx="166" cy="48" r="9" fill="#FFFFFF" opacity=".55"/>`:'';
  const pin=variant==='star'?`<path d="M144 24l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2z" fill="${accent}" stroke="${INK}" stroke-width="4"/>`:'';
  return `<svg viewBox="0 0 200 200" role="img" aria-label="原创 Q 版角色示意">
<circle cx="100" cy="104" r="70" fill="#FFE9EF" stroke="${INK}" stroke-width="6"/>
<path d="M30 96a70 70 0 0 1 140 0c0 8-6 11-13 7-8-13-19-6-27-2-10-15-25-8-32-2-11-15-24-8-32-2-9-5-16 0-22 6-7 3-14 1-14-7Z" fill="${HAIR}" stroke="${INK}" stroke-width="5"/>
${ears}${buns}${pin}
<ellipse cx="74" cy="112" rx="15" ry="19" fill="${INK}"/><ellipse cx="126" cy="112" rx="15" ry="19" fill="${INK}"/>
<circle cx="69" cy="105" r="5.5" fill="#FFFFFF"/><circle cx="121" cy="105" r="5.5" fill="#FFFFFF"/>
<circle cx="79" cy="119" r="3" fill="${accent}" opacity=".9"/><circle cx="131" cy="119" r="3" fill="${accent}" opacity=".9"/>
<ellipse cx="58" cy="134" rx="13" ry="7" fill="#FF9FBC" opacity=".85"/><ellipse cx="142" cy="134" rx="13" ry="7" fill="#FF9FBC" opacity=".85"/>
<path d="M93 136q7 8 14 0" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M88 148q12 9 24 0" stroke="${accent}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>
</svg>`;
}
function mascot(){
  return `<svg viewBox="0 0 220 300" role="img" aria-label="原创 Q 版角色与棒棒糖示意">
<ellipse cx="110" cy="286" rx="66" ry="12" fill="${INK}" opacity=".14"/>
<rect x="142" y="176" width="9" height="86" rx="4" fill="#FFF6E5" stroke="${INK}" stroke-width="3"/>
<path d="M146 178c-22 0-34-16-34-34 0-17 12-29 26-29 6-9 22-9 28 2 14 2 22 15 20 30-2 16-14 31-40 31Z" fill="#FF7EA8" stroke="${INK}" stroke-width="5"/>
<path d="M132 148c0-9 6-15 14-15 8 0 14 6 14 15" fill="none" stroke="#FFFFFF" stroke-width="4" opacity=".7"/>
<path d="M64 196h92l12 78H52z" fill="#FFD75E" stroke="${INK}" stroke-width="6"/>
<path d="M84 196h52l-6 40h-40z" fill="#FFFFFF" stroke="${INK}" stroke-width="4"/>
<path d="M52 200c-14 6-20 22-16 38" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/>
<path d="M172 200c14 6 20 22 16 38" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/>
<rect x="74" y="272" width="24" height="20" rx="9" fill="#FFB27D" stroke="${INK}" stroke-width="4"/>
<rect x="122" y="272" width="24" height="20" rx="9" fill="#FFB27D" stroke="${INK}" stroke-width="4"/>
<g transform="translate(0 -6)">${face('bun','#6FD3FF')}</g>
</svg>`;
}
function skyScape(){
  return `<svg viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<rect width="640" height="400" fill="#FFF6E5"/>
<circle cx="520" cy="72" r="46" fill="#FFD75E" stroke="${INK}" stroke-width="3"/>
<g fill="#FFFFFF" stroke="${INK}" stroke-width="3"><path d="M76 150c0-26 22-46 48-42 8-22 44-26 56-4 22-8 44 8 42 30 20 2 30 16 26 32H70c-6-6-2-16 6-16Z"/><path d="M430 196c0-22 18-38 40-35 7-18 37-21 47-3 18-6 36 7 35 25 16 2 25 13 21 26h-150c-5-5-1-13 7-13Z"/></g>
<path d="M0 306c62-38 120-14 176 6 72 26 132-16 210-10 62 5 116 28 254 4v94H0z" fill="#7FE3B0" stroke="${INK}" stroke-width="4"/>
<g stroke="${INK}" stroke-width="3"><path d="M96 314v30M96 314c-12-8-22-8-28-2M96 314c12-8 22-8 28-2" fill="#FF7EA8"/><path d="M420 330v26M420 330c-11-7-20-7-26-1M420 330c11-7 20-7 26-1" fill="#A98CFF"/></g>
<g fill="#FF7EA8"><path d="M188 92l4 10 11 2-8 8 2 11-9-5-9 5 2-11-8-8 11-2z"/><path d="M356 60l3 7 8 1-6 6 2 8-7-4-7 4 2-8-6-6 8-1z"/></g>
<g fill="${INK}" opacity=".35"><circle cx="286" cy="150" r="3"/><circle cx="300" cy="166" r="2"/><circle cx="272" cy="172" r="2"/></g>
</svg>`;
}
function roomScape(){
  return `<svg viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<rect width="640" height="360" fill="#FDEFF3"/>
<rect y="252" width="640" height="108" fill="#FFD75E" stroke="${INK}" stroke-width="4"/>
<g stroke="${INK}" stroke-width="3" fill="#FFFFFF"><rect x="72" y="60" width="150" height="120" rx="26"/><path d="M84 120h126M84 152h126" opacity=".5"/></g>
<g stroke="${INK}" stroke-width="3" fill="#A98CFF"><rect x="420" y="86" width="132" height="156" rx="22"/><rect x="436" y="106" width="100" height="60" rx="16" fill="#FFF6E5"/></g>
<g fill="#FF7EA8"><circle cx="270" cy="78" r="18" stroke="${INK}" stroke-width="3"/><circle cx="318" cy="106" r="13" stroke="${INK}" stroke-width="3"/></g>
<path d="M0 252c90-20 150 6 220 0s110-24 190-6 170 18 230 0v114H0z" fill="#FFB27D" opacity=".4"/>
</svg>`;
}
function sample(kind){
  if(kind==='opening')return `<div class="qm-home demo-enter"><div class="qm-sky" aria-hidden="true">${skyScape()}</div><div class="qm-hud" aria-hidden="true"><span class="qm-coin">♢ 1280</span><span class="qm-coin qm-coin-heart">♥ 5</span><span class="qm-lv">Lv.12 · 糖果见习生</span></div><div class="qm-hero"><p class="qm-stamp">RANXIN / QMO STUDY · 虚构界面示意</p><h4>糖果小镇<br><em>今日营业中</em></h4><p class="qm-hero-sub">把任务做成贴纸，<br>把成长画成一颗会弹的糖。</p><div class="qm-hero-cta"><a class="qm-btn qm-btn-main" href="#design-sample-dialogue">开始养成 <span aria-hidden="true">→</span></a><span class="qm-btn qm-btn-ghost">领取登录奖励</span></div></div><div class="qm-mascot"><span class="qm-spark" aria-hidden="true">✦</span>${mascot()}<p class="qm-bubble-tip">今天也要一起完成委托哦！</p></div><div class="qm-dock" role="group" aria-label="主界面入口示意"><span class="qm-dock-item">✦<b>任务</b></span><span class="qm-dock-item">♥<b>好感</b></span><span class="qm-dock-item">▤<b>图鉴</b></span><span class="qm-dock-item">⚙<b>设置</b></span></div></div>`;
  if(kind==='dialogue')return `<div class="qm-talk demo-enter"><aside class="qm-portrait"><span class="qm-affection" aria-hidden="true">♡♡♡♡<i>♡</i></span><div class="qm-portrait-frame">${face('bun','#FF7EA8')}</div><p class="qm-portrait-name">桃子 · 甜点部</p><p class="qm-portrait-note">原创角色示意</p></aside><div class="qm-talk-main"><div class="qm-bubble"><span class="qm-name">桃子</span><p>今天的委托…可以陪我去买草莓吗？只、只有一个人的话，会有点紧张。</p><span class="qm-pop" aria-hidden="true">好感 +3</span></div><div class="qm-choices gal-choice-group" role="group" aria-label="对话选项示意"><button type="button" class="qm-choice" data-demo-choice aria-pressed="true">当然，现在就去。</button><button type="button" class="qm-choice" data-demo-choice aria-pressed="false">先做完手上的任务吧。</button><button type="button" class="qm-choice" data-demo-choice aria-pressed="false">草莓…其实我更喜欢布丁。</button></div><p class="qm-choice-result" data-demo-choice-result aria-live="polite">示意回应：当然，现在就去。</p><div class="qm-affbar"><span>好感度</span><div class="qm-meter" aria-hidden="true"><i style="width:68%"></i></div><b>68 / 100</b></div></div></div>`;
  if(kind==='collection'){
    const cards=[['ssr','star','星光桃子','限定 · 甜点师','#FF7EA8','★★★★★','NEW'],['sr','cat','薄荷猫娘','常驻 · 咖啡店员','#7FE3B0','★★★★',''],['r','star','柠檬学徒','常驻 · 见习生','#FFD75E','★★★','']];
    return `<div class="qm-gacha demo-enter"><header class="qm-tabs"><span class="qm-tab is-on">限定卡池</span><span class="qm-tab">图鉴</span><span class="qm-pity" aria-hidden="true">保底 72 / 90</span></header><div class="qm-card-grid">${cards.map(([tier,variant,name,role,accent,stars,tag])=>`<article class="qm-card qm-card-${tier}"><div class="qm-card-top">${tag?`<span class="qm-new">${tag}</span>`:'<span class="qm-chip">已获得</span>'}<span class="qm-stars" aria-label="稀有度示意">${stars}</span></div><div class="qm-card-art">${face(variant,accent)}</div><h5>${name}</h5><p>${role}</p></article>`).join('')}<article class="qm-card qm-card-lock"><div class="qm-card-top"><span class="qm-chip">未解锁</span></div><div class="qm-card-art qm-card-lock-art" aria-hidden="true">?</div><h5>？？？</h5><p>图鉴待解锁</p></article></div><aside class="qm-pull"><p class="qm-pull-kicker">PULL / 祈愿示意</p><p class="qm-pull-title">本次十连</p><p class="qm-pull-note">1 张 SSR · 3 张 SR · 6 张 R（虚构结果）</p><details class="qm-pull-detail"><summary>查看十连结果</summary><div class="qm-pull-dots" aria-hidden="true"><i class="qm-dot-ssr"></i><i class="qm-dot-sr"></i><i class="qm-dot-sr"></i><i class="qm-dot-sr"></i><i></i><i></i><i></i><i></i><i></i><i></i></div><p>结果只是静态示意，不消耗资源，也不写入数据。</p></details><button type="button" class="qm-btn qm-btn-main qm-btn-wide">十连祈愿 · 10 星屑</button><p class="qm-disclaimer">按钮不执行抽卡，仅展示外观。</p></aside></div>`;
  }
  if(kind==='reading')return `<div class="qm-story demo-enter"><div class="qm-story-head"><span class="qm-tab is-on">第三章</span><span class="qm-progress" aria-hidden="true">阅读进度 03 / 12</span></div><article class="qm-paper"><p class="qm-kicker">STORY LOG / 旅行手账 · 虚构文本</p><h4>把今天，装进一颗糖里。</h4><p class="qm-lead">“任务完成以后，小镇会亮起一排小灯。”</p><p>奶油色的路一直铺到镇口。桃子把委托单折成四折，塞进围裙口袋，又偷偷在背面画了一颗歪掉的星星。</p><p>她说，成长这种东西，不应该只有经验条。于是我们在任务面板旁边加了一页手账：今天走了多少步，遇见谁，有没有把想说的话说完。</p><blockquote>进度条负责告诉玩家走到哪里，手账负责提醒为什么出发。</blockquote><p>长文区域回到干净的白纸与稳定行距。糖纸、贴纸与爱心停在页边，不压住一行正文，也不要求读者先解开装饰才能读下去。</p><footer><span>03 / 糖果小镇的傍晚</span><span>示意短文 · 非真实作品</span></footer></article><aside class="qm-story-side"><span class="qm-sticker qm-sticker-a">KEEP<br>GOING</span><span class="qm-sticker qm-sticker-b">+1<br>HEART</span><span class="qm-doodle" aria-hidden="true">✿</span></aside></div>`;
  return `<div class="qm-controls demo-enter"><div class="qm-controls-main"><p class="qm-kicker">CONTROLS / 控件与浮层</p><h4>软糖也会回应手指。</h4><p class="qm-controls-desc">厚描边、饱满圆角与下沉反馈共同说明状态；选中、焦点与不可用都能被形状和文字同时读出。</p><div class="qm-btn-row"><button type="button" class="qm-btn">默认状态</button><button type="button" class="qm-btn qm-btn-hover">悬停示意</button><button type="button" class="qm-btn" aria-pressed="true">当前选中</button><button type="button" class="qm-btn" disabled>不可用 · 示意</button></div><div class="qm-seg" role="group" aria-label="视图切换示意"><label><input type="radio" name="qm-seg"><span>卡片</span></label><label><input type="radio" name="qm-seg" checked><span>列表</span></label><label><input type="radio" name="qm-seg"><span>手账</span></label></div><div class="qm-switch-row"><label class="qm-switch"><input type="checkbox"><span class="qm-switch-track" aria-hidden="true"></span><span class="qm-switch-label">夜间灯光</span></label><button type="button" class="qm-btn qm-btn-ghost" data-demo-open="qm-sample-dialog">打开确认浮层</button></div><div class="qm-gauges"><div class="qm-gauge"><span>体力</span><div class="qm-meter qm-meter-heart" aria-hidden="true"><i style="width:76%"></i></div><b>38 / 50</b></div><div class="qm-gauge"><span>经验</span><div class="qm-meter" aria-hidden="true"><i style="width:44%"></i></div><b>Lv.12</b></div></div><p class="qm-note">开关与分栏只改变本样张的外观，不改变任何业务状态。</p></div><aside class="qm-controls-side"><div class="qm-frame">${face('cat','#A98CFF')}</div><p class="qm-side-tip">HOVER / PRESSED / DISABLED</p><div class="qm-pull-dots" aria-hidden="true"><i class="qm-dot-ssr"></i><i class="qm-dot-sr"></i><i class="qm-dot-sr"></i><i></i><i></i></div></aside><dialog id="qm-sample-dialog" class="design-demo-dialog qm-dialog" aria-labelledby="qm-dialog-title"><span class="qm-dialog-badge">CONFIRM / 示意浮层</span><h3 id="qm-dialog-title">要现在出发吗？</h3><p>这里演示厚描边圆角、糖果色按钮与遮挡关系。确认不会保存任何内容，也不会消耗资源。</p><div class="demo-dialog-actions"><button type="button" class="qm-btn qm-btn-ghost" data-demo-close>再想想</button><button type="button" class="qm-btn qm-btn-main" data-demo-close>现在出发</button></div></dialog></div>`;
}
const css=`
.qmo-gallery{--qm-cream:#FFF6E5;--qm-milk:#FFFFFF;--qm-ink:#3A2B45;--qm-straw:#FF7EA8;--qm-sky:#6FD3FF;--qm-mint:#7FE3B0;--qm-lemon:#FFD75E;--qm-grape:#A98CFF;--qm-peach:#FFB27D;--qm-soft:#F3E3C8;--qm-deep:#5B4368}
.qmo-gallery .qm-home *,.qmo-gallery .qm-talk *,.qmo-gallery .qm-gacha *,.qmo-gallery .qm-story *,.qmo-gallery .qm-controls *{box-sizing:border-box}
.qmo-gallery p{margin:8px 0}
.qmo-gallery :focus-visible{outline:3px solid var(--qm-sky);outline-offset:3px}
.qmo-gallery .qm-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:10px 18px;background:var(--qm-milk);color:var(--qm-ink);border:4px solid var(--qm-ink);border-radius:999px;font:900 13px/1.5 "Arial Rounded MT Bold","Hiragino Maru Gothic ProN","Microsoft YaHei",sans-serif;box-shadow:0 5px 0 #3A2B4533;cursor:pointer;text-decoration:none;transition:transform 150ms ease,box-shadow 150ms ease,background 150ms ease}
.qmo-gallery .qm-btn:hover{background:var(--qm-lemon);transform:translateY(-2px);box-shadow:0 7px 0 #3A2B4533}
.qmo-gallery .qm-btn:active{transform:translateY(3px);box-shadow:0 2px 0 #3A2B4533}
.qmo-gallery .qm-btn[aria-pressed=true]{background:var(--qm-sky);box-shadow:inset 0 3px 0 #FFFFFF,0 5px 0 #3A2B4533}
.qmo-gallery .qm-btn:disabled{background:#E7DECD;color:#9A8FA8;border-color:#B4A8BF;box-shadow:none;cursor:default}
.qmo-gallery .qm-btn-main{background:var(--qm-straw);color:var(--qm-milk);box-shadow:0 5px 0 #C4597E}
.qmo-gallery .qm-btn-main:hover{background:var(--qm-sky);color:var(--qm-ink);box-shadow:0 7px 0 #3A2B4533}
.qmo-gallery .qm-btn-ghost{background:var(--qm-milk)}
.qmo-gallery .qm-btn-wide{width:100%}
.qmo-gallery .qm-tab{display:inline-flex;align-items:center;padding:5px 14px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:999px;font:900 11px/1.5 "Microsoft YaHei",sans-serif;color:var(--qm-ink)}
.qmo-gallery .qm-tab.is-on{background:var(--qm-lemon);box-shadow:0 3px 0 #3A2B4522}
.qmo-gallery .qm-kicker,.qmo-gallery .qm-stamp,.qmo-gallery .qm-pull-kicker{font:700 9px/1.7 Consolas,monospace!important;letter-spacing:.16em;color:#8A6E9C;margin:0 0 8px!important}
.qmo-gallery .qm-home{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);grid-template-rows:auto 1fr auto;gap:14px 18px;padding:20px 22px 18px;background:linear-gradient(180deg,#FFF6E5,#FBE9D6);border:5px solid var(--qm-ink);border-radius:30px;box-shadow:10px 10px 0 #FF7EA838;color:var(--qm-ink)}
.qmo-gallery .qm-sky{position:absolute;inset:0;z-index:-1;opacity:.9}
.qmo-gallery .qm-sky svg{display:block;width:100%;height:100%}
.qmo-gallery .qm-hud{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px;position:relative;z-index:1}
.qmo-gallery .qm-coin{display:inline-flex;align-items:center;gap:5px;padding:4px 12px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:999px;font:900 11px/1.5 Consolas,"Microsoft YaHei",monospace;box-shadow:0 3px 0 #3A2B4522}
.qmo-gallery .qm-coin-heart{background:#FFE3EC;color:#B14467}
.qmo-gallery .qm-lv{margin-left:auto;font:900 10px/1.5 "Microsoft YaHei",sans-serif;color:#7C5E8C;letter-spacing:.06em}
.qmo-gallery .qm-hero{position:relative;z-index:1;align-self:center;padding:6px 0}
.qmo-gallery .qm-hero h4{font:900 clamp(34px,6vw,62px)/1.08 "Arial Rounded MT Bold","Hiragino Maru Gothic ProN","Microsoft YaHei",sans-serif;letter-spacing:-.02em;margin:6px 0 12px;color:var(--qm-ink);text-shadow:3px 3px 0 #FFFFFF}
.qmo-gallery .qm-hero h4 em{font-style:normal;color:var(--qm-straw);text-shadow:3px 3px 0 #FFFFFF,0 6px 0 #FF7EA826}
.qmo-gallery .qm-hero-sub{font:14px/1.9 "Microsoft YaHei",sans-serif!important;color:#6C5279;max-width:26ch}
.qmo-gallery .qm-hero-cta{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:16px}
.qmo-gallery .qm-mascot{position:relative;z-index:1;display:grid;place-items:center;align-content:end;padding-bottom:8px}
.qmo-gallery .qm-mascot svg{display:block;width:min(230px,86%);height:auto;filter:drop-shadow(0 8px 0 #3A2B4522);animation:qm-bob 3.2s ease-in-out infinite}
.qmo-gallery .qm-spark{position:absolute;top:6%;right:16%;font:900 26px/1 "Arial Rounded MT Bold",sans-serif;color:var(--qm-lemon);text-shadow:2px 2px 0 var(--qm-ink);animation:qm-twinkle 2.6s ease-in-out infinite}
.qmo-gallery .qm-bubble-tip{position:absolute;left:50%;bottom:2%;transform:translateX(-50%);white-space:nowrap;padding:5px 11px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:999px;font:900 10px/1.5 "Microsoft YaHei",sans-serif!important;box-shadow:0 4px 0 #3A2B4522;margin:0!important}
.qmo-gallery .qm-dock{grid-column:1/-1;position:relative;z-index:1;display:flex;justify-content:center;gap:10px;padding:8px;background:#FFE9EF;border:3px solid var(--qm-ink);border-radius:22px}
.qmo-gallery .qm-dock-item{display:grid;place-items:center;gap:1px;min-width:62px;padding:6px 8px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:16px;font:900 15px/1 "Arial Rounded MT Bold",sans-serif;color:var(--qm-grape)}
.qmo-gallery .qm-dock-item b{font:900 10px/1.6 "Microsoft YaHei",sans-serif;color:var(--qm-ink)}
.qmo-gallery .qm-talk{display:grid;grid-template-columns:190px minmax(0,1fr);gap:16px;align-items:start;padding:20px;background:linear-gradient(135deg,#FDEFF3,#FFF6E5 55%,#EDE6FF);border:5px solid var(--qm-ink);border-radius:30px;box-shadow:10px 10px 0 #A98CFF33;color:var(--qm-ink)}
.qmo-gallery .qm-portrait{display:grid;justify-items:center;gap:8px;padding:12px;background:#FFE9EF;border:4px solid var(--qm-ink);border-radius:24px}
.qmo-gallery .qm-affection{font:900 15px/1 "Arial Rounded MT Bold",sans-serif;color:var(--qm-straw);letter-spacing:.08em;text-shadow:1px 1px 0 #FFFFFF}
.qmo-gallery .qm-affection i{color:#E6D3E9;font-style:normal}
.qmo-gallery .qm-portrait-frame{width:100%;padding:6px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:20px}
.qmo-gallery .qm-portrait-frame svg{display:block;width:100%;height:auto}
.qmo-gallery .qm-portrait-name{font:900 13px/1.6 "Microsoft YaHei",sans-serif!important;margin:0!important}
.qmo-gallery .qm-portrait-note{font:10px/1.6 "Microsoft YaHei",sans-serif!important;color:#9C86AB;margin:0!important}
.qmo-gallery .qm-talk-main{min-width:0;display:grid;gap:12px}
.qmo-gallery .qm-bubble{position:relative;padding:16px 18px 18px;background:var(--qm-milk);border:4px solid var(--qm-ink);border-radius:24px;box-shadow:0 6px 0 #3A2B4522}
.qmo-gallery .qm-bubble:before{content:'';position:absolute;left:-18px;top:34px;width:16px;height:16px;background:var(--qm-milk);border-left:4px solid var(--qm-ink);border-bottom:4px solid var(--qm-ink);transform:rotate(45deg)}
.qmo-gallery .qm-bubble p{font:14px/1.95 "Microsoft YaHei",sans-serif!important;margin:6px 0 0!important;color:#4A3556}
.qmo-gallery .qm-name{display:inline-block;padding:2px 12px;background:var(--qm-straw);color:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:999px;font:900 11px/1.6 "Microsoft YaHei",sans-serif}
.qmo-gallery .qm-pop{position:absolute;right:14px;top:-14px;padding:3px 10px;background:var(--qm-lemon);border:3px solid var(--qm-ink);border-radius:999px;font:900 10px/1.5 "Microsoft YaHei",sans-serif;transform:rotate(5deg);animation:qm-heart 2.2s ease-in-out infinite}
.qmo-gallery .qm-choices{display:grid;gap:8px}
.qmo-gallery .qm-choice{padding:10px 16px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:18px;font:700 13px/1.7 "Microsoft YaHei",sans-serif;color:var(--qm-ink);cursor:pointer;text-align:left;transition:transform 140ms ease,background 140ms ease,box-shadow 140ms ease}
.qmo-gallery .qm-choice:hover{background:#FFE9EF;transform:translateX(3px)}
.qmo-gallery .qm-choice[aria-pressed=true]{background:var(--qm-mint);box-shadow:inset 0 0 0 2px #FFFFFF,0 4px 0 #3A2B4522}
.qmo-gallery .qm-choice-result{font:900 10px/1.7 "Microsoft YaHei",sans-serif!important;color:#7C5E8C;margin:0!important}
.qmo-gallery .qm-affbar{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding-top:4px;font:900 10px/1.6 "Microsoft YaHei",sans-serif;color:#7C5E8C}
.qmo-gallery .qm-meter{height:16px;padding:2px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:999px;overflow:hidden}
.qmo-gallery .qm-meter i{display:block;height:100%;background:linear-gradient(90deg,var(--qm-sky),var(--qm-mint));border-radius:999px;transition:width 260ms ease}
.qmo-gallery .qm-meter-heart i{background:linear-gradient(90deg,var(--qm-straw),var(--qm-lemon))}
.qmo-gallery .qm-gacha{display:grid;grid-template-columns:minmax(0,1fr) 232px;gap:16px;padding:18px;background:linear-gradient(160deg,#EDE6FF,#FFF6E5 60%);border:5px solid var(--qm-ink);border-radius:30px;box-shadow:10px 10px 0 #6FD3FF33;color:var(--qm-ink)}
.qmo-gallery .qm-tabs{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.qmo-gallery .qm-pity{margin-left:auto;padding:3px 11px;background:#FFE9EF;border:3px dashed var(--qm-straw);border-radius:999px;font:900 10px/1.6 Consolas,"Microsoft YaHei",monospace;color:#A64565}
.qmo-gallery .qm-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-content:start}
.qmo-gallery .qm-card{position:relative;display:grid;gap:6px;padding:12px;background:var(--qm-milk);border:4px solid var(--qm-ink);border-radius:24px;box-shadow:0 6px 0 #3A2B4522;transition:transform 160ms ease,box-shadow 160ms ease}
.qmo-gallery .qm-card:hover{transform:translateY(-4px) rotate(-1deg);box-shadow:0 10px 0 #3A2B4522}
.qmo-gallery .qm-card-ssr{background:linear-gradient(180deg,#FFF6E5,#FFE3EC)}
.qmo-gallery .qm-card-sr{background:linear-gradient(180deg,#F0FBF5,#DDF7E9)}
.qmo-gallery .qm-card-lock{background:#EEE8E0;border-style:dashed}
.qmo-gallery .qm-card-top{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:24px}
.qmo-gallery .qm-new{padding:1px 8px;background:var(--qm-straw);color:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:999px;font:900 9px/1.6 Consolas,monospace;transform:rotate(-6deg)}
.qmo-gallery .qm-chip{padding:1px 8px;background:#FFF6E5;border:2px solid #9C86AB;border-radius:999px;font:700 9px/1.6 "Microsoft YaHei",sans-serif;color:#7C5E8C}
.qmo-gallery .qm-stars{font:900 11px/1 Consolas,monospace;color:#E8A33C;letter-spacing:.06em}
.qmo-gallery .qm-card-art{display:grid;place-items:center;padding:6px;background:#FFF6E5;border:3px solid var(--qm-ink);border-radius:18px;overflow:hidden}
.qmo-gallery .qm-card-art svg{display:block;width:100%;height:auto;max-width:130px}
.qmo-gallery .qm-card-lock-art{font:900 34px/1 "Arial Rounded MT Bold",sans-serif;color:#B4A8BF;padding:24px 0}
.qmo-gallery .qm-card h5{font:900 14px/1.5 "Microsoft YaHei",sans-serif;margin:2px 0 0}
.qmo-gallery .qm-card p{font:10px/1.6 "Microsoft YaHei",sans-serif;margin:0;color:#7C5E8C}
.qmo-gallery .qm-pull{display:grid;align-content:start;gap:8px;padding:14px;background:var(--qm-milk);border:4px solid var(--qm-ink);border-radius:24px}
.qmo-gallery .qm-pull-title{font:900 18px/1.4 "Arial Rounded MT Bold","Microsoft YaHei",sans-serif!important;margin:0!important}
.qmo-gallery .qm-pull-note{font:11px/1.8 "Microsoft YaHei",sans-serif!important;color:#7C5E8C;margin:0!important}
.qmo-gallery .qm-pull-detail{border:3px dashed #C9B6D6;border-radius:16px;padding:8px 10px;background:#FFF9EE}
.qmo-gallery .qm-pull-detail summary{font:900 10px/1.7 "Microsoft YaHei",sans-serif;cursor:pointer;color:#6C5279}
.qmo-gallery .qm-pull-detail p{font:10px/1.7 "Microsoft YaHei",sans-serif!important;color:#7C5E8C;margin:6px 0 0!important}
.qmo-gallery .qm-pull-dots{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.qmo-gallery .qm-pull-dots i{width:14px;height:14px;background:#D9CEE4;border:2px solid var(--qm-ink);border-radius:5px}
.qmo-gallery .qm-pull-dots .qm-dot-sr{background:var(--qm-mint)}
.qmo-gallery .qm-pull-dots .qm-dot-ssr{background:var(--qm-lemon);box-shadow:0 0 0 2px #FFD75E55}
.qmo-gallery .qm-disclaimer{font:9px/1.7 "Microsoft YaHei",sans-serif!important;color:#9C86AB;margin:0!important}
.qmo-gallery .qm-story{display:grid;grid-template-columns:minmax(0,1fr) 104px;gap:14px;align-items:start;padding:18px;background:linear-gradient(180deg,#FFF6E5,#F6ECDD);border:5px solid var(--qm-ink);border-radius:30px;box-shadow:10px 10px 0 #7FE3B033;color:var(--qm-ink)}
.qmo-gallery .qm-story-head{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px}
.qmo-gallery .qm-progress{font:900 10px/1.6 Consolas,"Microsoft YaHei",monospace;color:#7C5E8C}
.qmo-gallery .qm-paper{padding:24px 26px 20px;background:var(--qm-milk);border:4px solid var(--qm-ink);border-radius:26px;min-width:0}
.qmo-gallery .qm-paper h4{font:900 clamp(26px,4.4vw,40px)/1.3 "Arial Rounded MT Bold","Microsoft YaHei",sans-serif;letter-spacing:-.02em;margin:8px 0 14px}
.qmo-gallery .qm-lead{font:900 15px/1.9 "Microsoft YaHei",sans-serif!important;color:#B14467;background:#FFF0F4;border:3px solid var(--qm-straw);border-radius:16px;padding:10px 14px;margin:0 0 16px!important}
.qmo-gallery .qm-paper p{font:13px/2.05 "Microsoft YaHei",sans-serif;color:#4A3556;margin:0 0 12px}
.qmo-gallery .qm-paper blockquote{margin:16px 0;padding:12px 16px;background:#EDE6FF;border:3px solid var(--qm-grape);border-radius:18px;font:900 14px/1.85 "Microsoft YaHei",sans-serif;color:#4B3370}
.qmo-gallery .qm-paper footer{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:16px;padding-top:10px;border-top:3px dashed #E3D3C4;font:700 9px/1.7 "Microsoft YaHei",sans-serif;color:#8A6E9C}
.qmo-gallery .qm-story-side{display:grid;gap:10px;justify-items:center;align-content:start}
.qmo-gallery .qm-sticker{display:grid;place-items:center;width:78px;padding:8px 4px;border:3px solid var(--qm-ink);border-radius:14px;font:900 9px/1.5 "Arial Rounded MT Bold",sans-serif;text-align:center;box-shadow:0 4px 0 #3A2B4522}
.qmo-gallery .qm-sticker-a{background:var(--qm-lemon);transform:rotate(-7deg)}
.qmo-gallery .qm-sticker-b{background:var(--qm-mint);transform:rotate(6deg)}
.qmo-gallery .qm-doodle{font:900 34px/1 Georgia,serif;color:var(--qm-grape)}
.qmo-gallery .qm-controls{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;padding:18px;background:linear-gradient(150deg,#EDE6FF,#FFF6E5 65%);border:5px solid var(--qm-ink);border-radius:30px;box-shadow:10px 10px 0 #FF7EA833;color:var(--qm-ink)}
.qmo-gallery .qm-controls-main{padding:18px;background:var(--qm-milk);border:4px solid var(--qm-ink);border-radius:24px;min-width:0}
.qmo-gallery .qm-controls-main h4{font:900 clamp(24px,3.6vw,34px)/1.35 "Arial Rounded MT Bold","Microsoft YaHei",sans-serif;letter-spacing:-.02em;margin:0 0 8px}
.qmo-gallery .qm-controls-desc{font:12px/1.9 "Microsoft YaHei",sans-serif;color:#6C5279;max-width:46ch;margin:0 0 14px}
.qmo-gallery .qm-btn-row{display:flex;flex-wrap:wrap;gap:8px}
.qmo-gallery .qm-btn-hover{background:var(--qm-lemon)!important;transform:translateY(-2px);box-shadow:0 7px 0 #3A2B4533!important}
.qmo-gallery .qm-seg{display:inline-flex;flex-wrap:wrap;gap:0;margin-top:14px;padding:4px;background:#F3E3C8;border:3px solid var(--qm-ink);border-radius:999px}
.qmo-gallery .qm-seg label{cursor:pointer}
.qmo-gallery .qm-seg input{position:absolute;opacity:0;width:1px;height:1px}
.qmo-gallery .qm-seg span{display:block;padding:5px 16px;border-radius:999px;font:900 11px/1.6 "Microsoft YaHei",sans-serif;color:#7C5E8C;transition:background 140ms ease,color 140ms ease}
.qmo-gallery .qm-seg input:checked+span{background:var(--qm-sky);color:var(--qm-ink);box-shadow:inset 0 -3px 0 #FFFFFF66}
.qmo-gallery .qm-seg input:focus-visible+span{outline:3px solid var(--qm-ink);outline-offset:2px}
.qmo-gallery .qm-switch-row{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:14px;padding-top:12px;border-top:3px dashed #E3D3C4}
.qmo-gallery .qm-switch{display:inline-flex;align-items:center;gap:8px;cursor:pointer}
.qmo-gallery .qm-switch input{position:absolute;opacity:0;width:1px;height:1px}
.qmo-gallery .qm-switch-track{position:relative;width:46px;height:26px;background:#D9CEE4;border:3px solid var(--qm-ink);border-radius:999px;transition:background 160ms ease}
.qmo-gallery .qm-switch-track:before{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;background:var(--qm-milk);border:2px solid var(--qm-ink);border-radius:50%;transition:transform 160ms ease}
.qmo-gallery .qm-switch input:checked+.qm-switch-track{background:var(--qm-mint)}
.qmo-gallery .qm-switch input:checked+.qm-switch-track:before{transform:translateX(20px)}
.qmo-gallery .qm-switch input:focus-visible+.qm-switch-track{outline:3px solid var(--qm-sky);outline-offset:2px}
.qmo-gallery .qm-switch-label{font:900 11px/1.6 "Microsoft YaHei",sans-serif;color:#6C5279}
.qmo-gallery .qm-gauges{display:grid;gap:8px;margin-top:14px}
.qmo-gallery .qm-gauge{display:grid;grid-template-columns:34px minmax(0,1fr) 56px;align-items:center;gap:9px;font:900 9px/1.6 "Microsoft YaHei",sans-serif;color:#7C5E8C}
.qmo-gallery .qm-gauge b{text-align:right;font:900 9px/1.6 Consolas,monospace}
.qmo-gallery .qm-note{font:10px/1.7 "Microsoft YaHei",sans-serif;color:#8A6E9C;margin:12px 0 0}
.qmo-gallery .qm-controls-side{display:grid;gap:10px;justify-items:center;align-content:start;padding:14px;background:#FFF6E5;border:4px solid var(--qm-ink);border-radius:24px}
.qmo-gallery .qm-frame{width:66%;padding:6px;background:var(--qm-milk);border:3px solid var(--qm-ink);border-radius:50%;overflow:hidden}
.qmo-gallery .qm-frame svg{display:block;width:100%;height:auto}
.qmo-gallery .qm-side-tip{font:900 8px/1.6 Consolas,monospace!important;letter-spacing:.08em;color:#8A6E9C;text-align:center;margin:0!important}
.qmo-gallery .qm-dialog{background:var(--qm-milk);color:var(--qm-ink);border:5px solid var(--qm-ink);border-radius:26px;padding:22px 22px 20px;box-shadow:10px 10px 0 #FF7EA8}
.qmo-gallery .qm-dialog-badge{display:inline-block;padding:2px 10px;background:var(--qm-lemon);border:3px solid var(--qm-ink);border-radius:999px;font:900 9px/1.6 Consolas,monospace;letter-spacing:.08em}
.qmo-gallery .qm-dialog h3{font:900 22px/1.4 "Arial Rounded MT Bold","Microsoft YaHei",sans-serif;margin:10px 0 8px}
.qmo-gallery .qm-dialog p{font:12px/1.85 "Microsoft YaHei",sans-serif;color:#6C5279;margin:0 0 16px}
.qmo-gallery .qm-dialog .demo-dialog-actions{display:flex;justify-content:flex-end;gap:9px}
@keyframes qm-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
@keyframes qm-twinkle{0%,100%{opacity:.4;transform:scale(.85) rotate(-8deg)}50%{opacity:1;transform:scale(1.15) rotate(6deg)}}
@keyframes qm-heart{0%,100%{transform:rotate(5deg) scale(1)}50%{transform:rotate(1deg) scale(1.08)}}
@media(prefers-reduced-motion:reduce){.qmo-gallery .qm-home *,.qmo-gallery .qm-talk *,.qmo-gallery .qm-gacha *,.qmo-gallery .qm-story *,.qmo-gallery .qm-controls *{animation:none!important;transition:none!important}}
@media(max-width:860px){.qmo-gallery .qm-home{grid-template-columns:minmax(0,1fr);padding:16px}.qmo-gallery .qm-mascot{order:-1;padding-bottom:0}.qmo-gallery .qm-mascot svg{width:min(190px,58%)}.qmo-gallery .qm-talk{grid-template-columns:minmax(0,1fr);padding:14px}.qmo-gallery .qm-portrait{grid-template-columns:78px minmax(0,1fr);align-items:center;justify-items:start}.qmo-gallery .qm-portrait-frame{width:78px;grid-row:1/3}.qmo-gallery .qm-bubble:before{display:none}.qmo-gallery .qm-gacha{grid-template-columns:minmax(0,1fr)}.qmo-gallery .qm-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.qmo-gallery .qm-story{grid-template-columns:minmax(0,1fr)}.qmo-gallery .qm-story-side{grid-auto-flow:column;justify-content:start;justify-items:start}.qmo-gallery .qm-controls{grid-template-columns:minmax(0,1fr)}.qmo-gallery .qm-controls-side{display:none}}
@media(max-width:520px){.qmo-gallery .qm-home{padding:12px;border-radius:24px}.qmo-gallery .qm-hero h4{font-size:32px}.qmo-gallery .qm-dock{gap:6px;padding:6px}.qmo-gallery .qm-dock-item{min-width:52px;padding:5px 6px}.qmo-gallery .qm-lv{width:100%;margin-left:0}.qmo-gallery .qm-mascot svg{width:min(160px,66%)}.qmo-gallery .qm-bubble-tip{font-size:9px!important;white-space:normal;text-align:center;width:calc(100% - 20px);bottom:-4px}.qmo-gallery .qm-mascot{padding-bottom:26px}.qmo-gallery .qm-gacha{padding:12px}.qmo-gallery .qm-card-grid{grid-template-columns:minmax(0,1fr)}.qmo-gallery .qm-paper{padding:16px 14px}.qmo-gallery .qm-paper h4{font-size:24px}.qmo-gallery .qm-paper footer{display:block}.qmo-gallery .qm-paper footer span{display:block;margin-top:4px}.qmo-gallery .qm-controls{padding:12px}.qmo-gallery .qm-controls-main{padding:14px}.qmo-gallery .qm-btn{padding:8px 12px;font-size:11px}.qmo-gallery .qm-choices .qm-choice{font-size:12px;padding:9px 12px}.qmo-gallery .qm-affbar{grid-template-columns:minmax(0,1fr);gap:5px}.qmo-gallery .qm-affbar b{text-align:left}}
`;
module.exports={sample,css};
