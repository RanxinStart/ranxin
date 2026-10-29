// 二次元·地雷漫画：B5 漫画页 / 右起分格 / 网点 / 竖排拟声词。全部原创 SVG/CSS，不加载远程素材。
const INK='#111014',PAPER='#F7F1EC',WINE='#7B1E3A',PINK='#FF3D7F',GREY='#8E8791',PURPLE='#3A2440';
function defs(id){
  return `<defs>
<pattern id="${id}-dot" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="2.4" cy="2.4" r="1.2" fill="${INK}" opacity=".42"/></pattern>
<pattern id="${id}-dot2" width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="3.4" cy="3.4" r="1.7" fill="${INK}" opacity=".2"/></pattern>
<pattern id="${id}-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 4.5h9" stroke="${INK}" stroke-width="1.6" opacity=".5"/></pattern>
</defs>`;
}
function girl(x,y,s,stroke){
  const rim=stroke?` stroke="${stroke}" stroke-width="1.8"`:'';
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="${INK}"${rim}>
<circle cx="0" cy="-64" r="38"/>
<path d="M-44 -16q8 -48 44 -48t44 48l8 68h-104z"/>
<path d="M-56 52h112l-12 64h-88z"/>
<path d="M-32 116h14l-4 88h-14zM18 116h14l4 88h-14z"/>
<path d="M-42 -78q-42 18 -34 92 14 6 22 -4-2 -52 18 -74zM42 -78q42 18 34 92-14 6 -22 -4 2 -52 -18 -74z"/>
</g>`;
}
function palm(x,y,s,stroke){
  const rim=stroke?` stroke="${stroke}" stroke-width="1.8"`:'';
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="${INK}"${rim}>
<rect x="0" y="0" width="78" height="122" rx="14" transform="rotate(-8)"/>
<path d="M8 0h62l-6 -30h-50z"/>
<rect x="20" y="34" width="38" height="30" fill="${PAPER}"/>
<rect x="26" y="72" width="26" height="6" fill="${PAPER}" opacity=".7"/>
</g>`;
}
function coverArt(id){
  return `<svg class="aj-art" viewBox="0 0 620 780" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="620" height="780" fill="${PAPER}"/>
<rect width="620" height="600" fill="url(#${id}-dot2)"/>
<rect y="350" width="620" height="250" fill="url(#${id}-dot)" opacity=".35"/>
<circle cx="430" cy="152" r="92" fill="${PAPER}" stroke="${INK}" stroke-width="4"/>
<circle cx="430" cy="152" r="92" fill="url(#${id}-dot)" opacity=".4"/>
<path d="M0 540V436h58v104h44V376h66v164h40V452h58v88h46V340h74v200h52V418h60v122h44V366h60v174h36V446h54v94z" fill="${INK}"/>
<g stroke="${INK}" stroke-width="1.4" opacity=".28"><path d="M0 570h620M0 584h620M0 598h620"/></g>
<ellipse cx="268" cy="470" rx="150" ry="112" fill="url(#${id}-hatch)" opacity=".28"/>
${girl(268,600,1)}
<rect y="596" width="620" height="8" fill="${WINE}"/>
<rect y="604" width="620" height="176" fill="${INK}"/>
<rect y="604" width="620" height="176" fill="url(#${id}-dot)" opacity=".16"/>
<g stroke="${PAPER}" stroke-width="2" opacity=".15"><path d="M64 110l-30 64M118 84l-30 64M560 260l-30 64M84 460l-30 64"/></g>
<g fill="${PINK}"><rect x="80" y="506" width="10" height="10"/><rect x="536" y="470" width="8" height="8"/></g>
</svg>`;
}
function nightScene(id){
  return `<svg viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="640" height="420" fill="${PAPER}"/>
<rect width="640" height="300" fill="url(#${id}-dot2)"/>
<circle cx="492" cy="80" r="40" fill="none" stroke="${INK}" stroke-width="2" opacity=".5"/>
<path d="M0 300h52v-96h58v96h40v-146h64v146h50v-70h56v70h44v-120h72v120h58v-54h60v54h44v-94h62v94h36v120H0z" fill="${INK}"/>
<rect y="300" width="640" height="120" fill="${INK}"/>
<rect y="300" width="640" height="120" fill="url(#${id}-dot)" opacity=".22"/>
<rect x="120" y="170" width="7" height="140" fill="${INK}"/>
<path d="M123 173h70" stroke="${INK}" stroke-width="6"/>
<ellipse cx="194" cy="175" rx="19" ry="7" fill="${PAPER}"/>
<path d="M194 181l82 120H112z" fill="${PAPER}" opacity=".12"/>
${girl(452,318,.7,PAPER)}
<g stroke="${PAPER}" stroke-width="2" opacity=".2"><path d="M60 60l-30 62M100 48l-30 62M600 120l-30 62M40 360l-30 62"/></g>
<rect x="286" y="386" width="24" height="8" fill="${WINE}"/>
</svg>`;
}
function storeScene(id){
  return `<svg viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="640" height="420" fill="${PAPER}"/>
<rect width="640" height="420" fill="url(#${id}-dot2)"/>
<rect x="70" y="86" width="500" height="238" fill="${INK}"/>
<rect x="86" y="102" width="468" height="122" fill="${PAPER}"/>
<rect x="86" y="102" width="468" height="122" fill="url(#${id}-hatch)" opacity=".35"/>
<g fill="${INK}" opacity=".55"><rect x="106" y="122" width="100" height="82"/><rect x="224" y="122" width="76" height="82"/><rect x="318" y="122" width="96" height="82"/><rect x="432" y="122" width="104" height="82"/></g>
<rect x="70" y="240" width="500" height="46" fill="${WINE}"/>
<text x="94" y="271" fill="${PAPER}" font-family="Consolas,monospace" font-size="17" letter-spacing="5">24H / 虚构便利店</text>
<rect y="324" width="640" height="96" fill="${INK}"/>
<rect y="324" width="640" height="96" fill="url(#${id}-hatch)" opacity=".25"/>
<rect x="452" y="256" width="18" height="68" fill="${INK}"/>
${palm(534,206,.72)}
<g fill="${PAPER}" opacity=".5"><rect x="132" y="352" width="70" height="5"/><rect x="312" y="376" width="120" height="4"/></g>
</svg>`;
}
function roofScene(id){
  return `<svg viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="640" height="420" fill="${PAPER}"/>
<rect width="640" height="300" fill="url(#${id}-dot2)"/>
<circle cx="138" cy="86" r="34" fill="${PAPER}" stroke="${INK}" stroke-width="2"/>
<path d="M0 296h640v124H0z" fill="${INK}"/>
<g stroke="${INK}" stroke-width="7" fill="none"><path d="M56 296V158h528v138"/><path d="M56 202h528M56 248h528"/><path d="M92 158v-24m150 24v-24m156 24v-24m140 24v-24"/></g>
<path d="M286 190q26 16 52 0" stroke="${PAPER}" stroke-width="5" fill="none" opacity=".8"/>
${girl(436,266,.86,PAPER)}
<g stroke="${INK}" stroke-width="2.4" opacity=".55" fill="none"><path d="M0 56q170 34 300 10t340-14"/><path d="M0 84q200 26 330 6t310-16"/></g>
<rect x="0" y="0" width="640" height="10" fill="${WINE}"/>
</svg>`;
}
function faceArt(id){
  return `<svg viewBox="0 0 420 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="420" height="480" fill="${PAPER}"/>
<rect width="420" height="480" fill="url(#${id}-dot2)"/>
<path d="M0 300q120 -66 230 -76t190 28v228H0z" fill="url(#${id}-hatch)" opacity=".3"/>
<path d="M88 300q-18 -206 122 -210 140 4 122 210l-18 112-36 -76q-34 24 -68 24t-68 -24l-36 76z" fill="${INK}"/>
<path d="M104 214q-52 10 -56 108 22 8 34 -4-10 -58 22 -86zM316 214q52 10 56 108-22 8 -34 -4 10 -58 -22 -86z" fill="${INK}"/>
<ellipse cx="210" cy="256" rx="82" ry="100" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>
<path d="M126 226q6 -104 84 -108 78 4 84 108-18 -46 -52 -52-12 26 -32 34-6 -24 -24 -32-8 30 -60 50z" fill="${INK}"/>
<path d="M154 150q40 -26 96 -14" stroke="${PAPER}" stroke-width="7" fill="none" opacity=".85"/>
<path d="M140 262q26 -18 54 2-24 26 -54 -2z" fill="${INK}"/>
<path d="M226 264q28 -20 54 -2-24 26 -54 2z" fill="${INK}"/>
<path d="M156 264l12 3M248 264l12 2" stroke="${PAPER}" stroke-width="3"/>
<path d="M210 288l-8 16 12 0z" fill="none" stroke="${INK}" stroke-width="3"/>
<ellipse cx="128" cy="304" rx="18" ry="7" fill="#D8A3B4" opacity=".85"/>
<ellipse cx="292" cy="304" rx="18" ry="7" fill="#D8A3B4" opacity=".85"/>
<path d="M196 322q14 10 28 0" stroke="${INK}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
<path d="M118 348q92 42 184 0l24 132h-232z" fill="${INK}"/>
<path d="M176 356l34 30 34 -30" stroke="${PAPER}" stroke-width="6" fill="none"/>
<path d="M210 386l12 12-12 12-12 -12z" fill="${PINK}"/>
<g transform="rotate(16 132 176)" fill="${PAPER}" stroke="${INK}" stroke-width="2"><rect x="124" y="168" width="18" height="6"/><rect x="130" y="162" width="6" height="18"/></g>
<path d="M0 0h420v10H0z" fill="${WINE}"/>
</svg>`;
}
function eyeArt(id){
  return `<svg viewBox="0 0 420 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="420" height="300" fill="${PAPER}"/>
<rect width="420" height="300" fill="url(#${id}-dot)"/>
<path d="M0 0h420v26H0z" fill="${INK}" opacity=".12"/>
<path d="M52 168q80 -92 192 -54 74 26 124 58-58 46 -136 62-104 20 -180 -66z" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>
<path d="M70 158q82 -74 178 -40 54 18 92 42" fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round"/>
<path d="M70 158q82 -74 178 -40 54 18 92 42" fill="none" stroke="${PAPER}" stroke-width="4" opacity=".35"/>
<circle cx="206" cy="188" r="58" fill="${INK}"/>
<circle cx="206" cy="188" r="34" fill="${PAPER}" opacity=".9"/>
<circle cx="206" cy="188" r="18" fill="${INK}"/>
<circle cx="188" cy="170" r="13" fill="${PAPER}"/>
<circle cx="228" cy="204" r="6" fill="${PAPER}" opacity=".8"/>
<path d="M40 132q26 -26 62 -26M52 116l-16 -20M74 108l-8 -24M100 104l2 -24" stroke="${INK}" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M84 236q66 34 148 12" stroke="${INK}" stroke-width="2.4" fill="none" opacity=".5"/>
<g stroke="${INK}" stroke-width="1.6" opacity=".35"><path d="M0 268h420M0 284h420"/></g>
<rect x="0" y="292" width="420" height="8" fill="${WINE}"/>
</svg>`;
}
function backArt(id){
  return `<svg viewBox="0 0 420 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs(id)}
<rect width="420" height="300" fill="${PAPER}"/>
<rect width="420" height="300" fill="url(#${id}-hatch)" opacity=".25"/>
<path d="M60 300q-14 -190 150 -194 164 4 150 194z" fill="${INK}"/>
<path d="M92 300q-4 -60 18 -104-30 -26 -16 -66 22 30 44 34z" fill="${INK}"/>
<path d="M328 300q4 -60 -18 -104 30 -26 16 -66-22 30 -44 34z" fill="${INK}"/>
<path d="M150 126q34 -22 74 -22t74 22" stroke="${PAPER}" stroke-width="6" fill="none" opacity=".55"/>
<path d="M150 168q60 24 120 0" stroke="${PAPER}" stroke-width="3" fill="none" opacity=".35"/>
<path d="M198 224q12 10 24 0" stroke="${PAPER}" stroke-width="5" fill="none"/>
<rect x="196" y="188" width="28" height="28" fill="${PINK}" transform="rotate(45 210 202)"/>
<path d="M0 0h420v8H0z" fill="${WINE}"/>
</svg>`;
}
function sample(kind,d,esc){
  if(kind==='opening')return `<div class="aj-desk aj-desk-cover">
<p class="aj-desk-mark" aria-hidden="true">B5 / 182 × 257 mm</p>
<article class="aj-page aj-cover">
<div class="aj-cover-art" aria-hidden="true">${coverArt('aj-cover')}</div>
<span class="aj-cover-seal" aria-hidden="true">试阅</span>
<span class="aj-cover-sfx" aria-hidden="true">ドン</span>
<div class="aj-cover-title"><p class="aj-cover-tag">地雷系 × 漫画</p><h4>危险地<br><em>可爱。</em></h4><p class="aj-cover-romaji">DANGER / CUTE</p></div>
<p class="aj-cover-foot"><span>RANXIN COMICS</span><span>2026 / 第 01 话</span></p>
<div class="aj-cover-obi"><div class="aj-obi-copy"><b>放学后的走廊</b><span>别靠太近。会被记住的。</span></div><a class="aj-cta" href="#design-sample-dialogue">翻开第一格<span aria-hidden="true">▶</span></a></div>
</article>
<p class="aj-desk-caption">封面样张：纸白书页、墨线分格与网点；角色为原创剪影示意，虚构作品。</p>
</div>`;
  if(kind==='dialogue')return `<div class="aj-desk aj-desk-page">
<article class="aj-page aj-manga">
<header class="aj-page-head"><span>第 01 话 / 放学后的走廊</span><span>02</span></header>
<div class="aj-manga-grid">
<figure class="aj-panel aj-panel-a"><span class="aj-panel-no" aria-hidden="true">01</span>${faceArt('aj-d1')}<span class="aj-name" data-aj-line-name>黑羽</span><div class="aj-balloon aj-balloon-main"><p data-aj-line-text>别靠太近。会被记住的。</p><span class="aj-tail" aria-hidden="true"></span></div></figure>
<figure class="aj-panel aj-panel-b"><span class="aj-panel-no" aria-hidden="true">02</span>${eyeArt('aj-d2')}<div class="aj-balloon aj-balloon-small"><p>……只是提醒你一下。</p><span class="aj-tail aj-tail-l" aria-hidden="true"></span></div></figure>
<figure class="aj-panel aj-panel-c"><span class="aj-panel-no" aria-hidden="true">03</span>${nightScene('aj-d3')}<span class="aj-sfx-vert aj-sfx-vert-c" aria-hidden="true">ザワ</span><p class="aj-caption-box">她把手机收进口袋，走廊只剩冷气声。</p></figure>
<figure class="aj-panel aj-panel-d"><span class="aj-panel-no" aria-hidden="true">04</span>${backArt('aj-d4')}<span class="aj-sfx-vert aj-sfx-vert-d" aria-hidden="true">ピシ</span></figure>
</div>
<div class="aj-page-tabs" aria-label="台词切换示意"><span class="aj-tabs-label">台词 / 页边切换</span>
<button type="button" data-aj-line data-aj-speaker="黑羽" data-aj-copy="别靠太近。会被记住的。" aria-pressed="true"><b>01</b><span>黑羽</span></button>
<button type="button" data-aj-line data-aj-speaker="黑羽" data-aj-copy="喜欢的东西，我会一直盯着。" aria-pressed="false"><b>02</b><span>黑羽</span></button>
<button type="button" data-aj-line data-aj-speaker="旁白" data-aj-copy="她把音量调小，也没有真的走开。" aria-pressed="false"><b>03</b><span>旁白</span></button>
<p class="aj-tabs-note">点击编号切换台词；气泡内完整文字始终可读，不做逐字遮挡。</p>
</div>
<footer class="aj-page-foot"><span>RANXIN COMICS</span><span>02</span></footer>
</article>
<p class="aj-desk-caption">分格样张：右起阅读 01 → 02 → 03 → 04；气泡尾巴指向说话者，拟声词竖排贴在格边。</p>
</div>`;
  if(kind==='collection'){
    const scenes=[['night','夜路','路灯下的第一格，黑与酒红压住整页。'],['store','便利店','纸白与灰粉提供短暂的安全感。'],['roof','天台','晚风把速度线吹成斜向。']];
    const arts=[nightScene,storeScene,roofScene];
    return `<div class="aj-desk aj-desk-sheet">
<div class="aj-sheet">
<div class="aj-sheet-head"><span class="aj-sheet-label">绘コンテ / 分镜稿 · 第 01 话</span><h4>三格，一段没说出口的路。</h4><p>右起阅读；点选右侧缩略分格，左侧展开当前格。画面为原创 SVG 示意。</p></div>
<div class="aj-sheet-body">
<div class="aj-sheet-view" data-aj-art="night">${scenes.map((e,i)=>`<div class="aj-art-layer" data-aj-scene="${e[0]}">${arts[i]('aj-sc'+i)}<span class="aj-art-number">0${i+1}</span></div>`).join('')}<div class="aj-art-caption"><strong data-aj-caption>夜路</strong><span data-aj-caption-note>路灯下的第一格，黑与酒红压住整页。</span></div></div>
<aside class="aj-sheet-thumbs" aria-label="分格选择示意">${scenes.map((e,i)=>`<button type="button" data-aj-panel="${e[0]}" data-aj-caption="${e[1]}" data-aj-note="${e[2]}" aria-pressed="${i===0}"><span class="aj-thumb-img" aria-hidden="true">${arts[i]('aj-th'+i)}</span><span class="aj-thumb-copy"><b>0${i+1}</b><strong>${e[1]}</strong></span></button>`).join('')}</aside>
</div>
<footer class="aj-sheet-foot"><span>分格编号帮助理解顺序，不自动轮播。</span><span>漫画感 ≠ 隐藏正文</span></footer>
</div>
<p class="aj-desk-caption">分镜稿样张：缩略分格也是原创 SVG，选中格用朱色边线标出。</p>
</div>`;
  }
  if(kind==='reading')return `<div class="aj-desk aj-desk-read">
<article class="aj-page aj-essay">
<aside class="aj-essay-margin" aria-hidden="true"><span class="aj-margin-vertical">あとがき / 卷末随笔</span><span class="aj-margin-sfx">ピシ</span><span class="aj-folio">12</span></aside>
<p class="aj-essay-kicker">AFTERWORD / 原稿纸外的一页</p>
<h4>把刺收好，<br>再把话说完。</h4>
<p class="aj-essay-lead">「有些可爱，不需要被所有人看懂。」</p>
<div class="aj-essay-body">
<p><span class="aj-drop">漫</span>画页可以很吵：网点、集中线、粗墨框和竖排拟声词一起挤进第一格。但当内容变成一段较长的说明，页面就该退到卷末随笔的位置，让字先被读完。</p>
<p>纸白承担正文，行距稳定，段落之间留出呼吸。酒红只做章节线与强调，灰粉退成极小的网点，黑色负责字，而不是压住字。</p>
<blockquote>浓烈是入口，清楚才是留下来的理由。</blockquote>
<p>漫画语法仍然可以在场：一条粗线、一个小十字、一枚页脚旁的拟声词。它们不抢正文的位置，也不要求读者先解码装饰，才能理解内容。</p>
</div>
<footer class="aj-essay-foot"><span>12 / 地雷系配色与阅读</span><span>示意短文 · 非真实作品</span></footer>
</article>
<p class="aj-desk-caption">阅读样张：正文不铺网点；漫画语法退到页边、页脚与版心之外。</p>
</div>`;
  return `<div class="aj-desk aj-desk-states">
<div class="aj-test">
<header class="aj-test-head"><span class="aj-test-label">CONTROL TEST / 状态见本</span><h4>可爱，也要按得下去。</h4><p>墨块按钮、硬边焦点与气泡式浮层；切换只改本样张的强调墨色。</p></header>
<div class="aj-test-buttons"><button type="button" class="aj-ink-btn">默认状态</button><button type="button" class="aj-ink-btn aj-ink-btn-hover">悬停示意</button><button type="button" class="aj-ink-btn" aria-pressed="true">当前选中</button><button type="button" class="aj-ink-btn" disabled>不可用 · 示意</button></div>
<div class="aj-test-row"><button type="button" class="aj-ink-btn" data-aj-toggle aria-pressed="false">切换荧光重音</button><button type="button" class="aj-ink-btn" data-demo-open="aj-sample-dialog">打开浮层</button><span class="aj-test-result" data-aj-tone-result aria-live="polite">当前：灰粉基底 · 酒红重音</span></div>
<div class="aj-ink-chips" aria-hidden="true"><span class="aj-chip aj-chip-ink">墨</span><span class="aj-chip aj-chip-wine">朱</span><span class="aj-chip aj-chip-hot">荧光</span></div>
<p class="aj-test-note">切换只改变本样张的强调色，不写入任何业务状态；浮层只演示遮挡与关闭。</p>
</div>
<dialog id="aj-sample-dialog" class="design-demo-dialog aj-dialog" aria-labelledby="aj-dialog-title"><p class="eyebrow">SAMPLE ONLY / 浮层示意</p><h3 id="aj-dialog-title">这一格，先留给你。</h3><p>这里演示粗墨框、纸白表面与酒红标题，形状像一格放大的对白气泡。按钮只关闭样张浮层，不保存任何内容。</p><div class="demo-dialog-actions"><button type="button" class="aj-ink-btn" data-demo-close>再看一会</button><button type="button" class="aj-ink-btn aj-ink-btn-primary" data-demo-close>合上分镜</button></div></dialog>
<p class="aj-desk-caption">控件样张：墨块按钮与墨色试片；焦点、选中、不可用都同时用文字和边框说明。</p>
</div>`;
}
const css=`
.jirai-gallery{--aj-ink:#111014;--aj-paper:#F7F1EC;--aj-grey-pink:#D8A3B4;--aj-wine:#7B1E3A;--aj-purple:#3A2440;--aj-hot-pink:#FF3D7F;--aj-screentone:#8E8791;--aj-gutter:#0E0D10;--aj-note:#4A4048}
.jirai-gallery .aj-desk{position:relative;padding:clamp(18px,3vw,38px);background:radial-gradient(ellipse at 24% 4%,#2C1D26,#141016 62%,#0B090D);border:3px solid var(--aj-ink);box-shadow:10px 10px 0 #1110141F;overflow:hidden}
.jirai-gallery .aj-desk:before{content:'';position:absolute;inset:0;background-image:radial-gradient(#F7F1EC 0.8px,transparent 1.2px);background-size:9px 9px;opacity:.07;pointer-events:none}
.jirai-gallery .aj-desk:after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(58deg,#F7F1EC08 0 1px,transparent 1px 9px);pointer-events:none}
.jirai-gallery .aj-desk-mark{position:absolute;top:10px;right:14px;z-index:2;margin:0;font:700 9px/1.4 Consolas,monospace;letter-spacing:.18em;color:#F7F1EC59}
.jirai-gallery .aj-desk-caption{position:relative;z-index:2;margin:14px 0 0!important;text-align:center;font:11px/1.7 "Microsoft YaHei",sans-serif!important;color:#F7F1EC99}
.jirai-gallery .aj-page{position:relative;z-index:1;max-width:600px;margin:0 auto;background:var(--aj-paper);color:var(--aj-ink);border:1px solid #0F0D11;box-shadow:0 24px 46px -18px #000000B3;animation:aj-print 520ms ease-out both}
.jirai-gallery .aj-page:before{content:'';position:absolute;inset:6px -7px -9px 7px;background:#EDE7E1;border:1px solid #CFC8C2;z-index:-1}
.jirai-gallery .aj-page:after{content:'';position:absolute;inset:0;z-index:4;pointer-events:none;background-image:radial-gradient(#111014 0.5px,transparent 0.9px);background-size:5px 5px;opacity:.05}
.jirai-gallery .aj-cover{aspect-ratio:182/257;overflow:hidden;padding:0}
.jirai-gallery .aj-cover-art{position:absolute;inset:0}
.jirai-gallery .aj-cover-art svg{display:block;width:100%;height:100%}
.jirai-gallery .aj-cover-seal{position:absolute;left:20px;top:20px;z-index:3;width:44px;height:44px;display:grid;place-items:center;border:3px solid var(--aj-paper);color:var(--aj-paper);font:900 13px/1.15 "Microsoft YaHei",sans-serif;writing-mode:vertical-rl;letter-spacing:.1em;transform:rotate(-7deg)}
.jirai-gallery .aj-cover-sfx{position:absolute;left:14px;top:40%;z-index:2;writing-mode:vertical-rl;font:900 clamp(32px,4.6vw,48px)/1 "Yu Gothic","MS Gothic","Microsoft YaHei",sans-serif;letter-spacing:.06em;color:var(--aj-paper);text-shadow:3px 3px 0 var(--aj-ink),-3px 3px 0 var(--aj-ink),3px -3px 0 var(--aj-ink),-3px -3px 0 var(--aj-ink);animation:aj-punch 3.6s ease-in-out infinite}
.jirai-gallery .aj-cover-title{position:absolute;right:16px;top:16px;z-index:3;width:min(45%,196px);padding:10px 10px 12px;background:var(--aj-paper);border:3px solid var(--aj-ink);box-shadow:6px 6px 0 var(--aj-wine);display:grid;justify-items:center;gap:7px}
.jirai-gallery .aj-cover-tag{width:100%;margin:0!important;padding-bottom:6px;border-bottom:2px solid var(--aj-ink);text-align:center;font:900 9px/1.4 "Microsoft YaHei",sans-serif!important;letter-spacing:.16em;color:var(--aj-wine)}
.jirai-gallery .aj-cover-title h4{margin:0!important;writing-mode:vertical-rl;text-align:center;font:900 clamp(32px,5vw,50px)/1.16 "Arial Black","Microsoft YaHei",sans-serif;letter-spacing:.02em;color:var(--aj-ink);text-shadow:3px 3px 0 var(--aj-grey-pink)}
.jirai-gallery .aj-cover-title h4 em{font-style:normal;color:var(--aj-wine);text-shadow:3px 3px 0 var(--aj-grey-pink)}
.jirai-gallery .aj-cover-romaji{margin:0!important;font:700 9px/1.2 Consolas,monospace;letter-spacing:.14em;color:var(--aj-note)}
.jirai-gallery .aj-cover-foot{position:absolute;left:16px;bottom:104px;z-index:2;display:grid;gap:2px;margin:0!important;font:700 8px/1.5 Consolas,monospace;letter-spacing:.1em;color:#F7F1ECB3}
.jirai-gallery .aj-cover-obi{position:absolute;left:0;right:0;bottom:0;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px 15px;background:var(--aj-ink);color:var(--aj-paper);border-top:4px solid var(--aj-wine)}
.jirai-gallery .aj-obi-copy b{display:block;font:900 14px/1.4 "Microsoft YaHei",sans-serif}
.jirai-gallery .aj-obi-copy span{display:block;margin-top:3px;font:11px/1.6 "Microsoft YaHei",sans-serif;color:#F7F1ECB3}
.jirai-gallery .aj-cta{display:inline-flex;align-items:center;gap:6px;flex:none;background:var(--aj-paper);color:var(--aj-ink)!important;border:2px solid var(--aj-paper);box-shadow:4px 4px 0 var(--aj-hot-pink);padding:7px 11px;font:900 11px/1.4 "Microsoft YaHei",sans-serif;text-decoration:none;transition:transform 140ms ease,box-shadow 140ms ease}
.jirai-gallery .aj-cta:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--aj-hot-pink)}
.jirai-gallery .aj-manga{max-width:640px;padding:18px 18px 12px}
.jirai-gallery .aj-page-head{display:flex;justify-content:space-between;gap:10px;margin-bottom:9px;padding-bottom:6px;border-bottom:2px solid var(--aj-ink);font:700 9px/1.4 Consolas,monospace;letter-spacing:.12em;color:var(--aj-note)}
.jirai-gallery .aj-manga-grid{direction:rtl;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1.12fr .88fr;gap:8px;height:clamp(400px,50vw,500px);padding:8px;background:var(--aj-gutter);border:2px solid var(--aj-ink)}
.jirai-gallery .aj-panel{position:relative;direction:ltr;margin:0;overflow:hidden;background:var(--aj-paper);min-width:0}
.jirai-gallery .aj-panel svg{position:absolute;inset:0;display:block;width:100%;height:100%}
.jirai-gallery .aj-panel-no{position:absolute;top:6px;right:6px;z-index:4;padding:2px 4px;background:var(--aj-paper);border:1.5px solid var(--aj-ink);font:900 9px/1 Consolas,monospace;color:var(--aj-ink)}
.jirai-gallery .aj-name{position:absolute;left:9px;top:9px;z-index:4;padding:2px 9px;background:var(--aj-wine);color:var(--aj-paper);border:2px solid var(--aj-ink);font:900 11px/1.3 "Microsoft YaHei",sans-serif;transform:rotate(-1.5deg)}
.jirai-gallery .aj-balloon{position:absolute;left:10px;right:10px;bottom:10px;z-index:3;padding:8px 11px;background:var(--aj-paper);border:2.5px solid var(--aj-ink);border-radius:14px;box-shadow:3px 3px 0 #11101426}
.jirai-gallery .aj-balloon p{margin:0!important;font:700 13px/1.7 "Microsoft YaHei",sans-serif!important;min-height:2.4em}
.jirai-gallery .aj-tail{position:absolute;left:24px;bottom:-9px;width:13px;height:13px;background:var(--aj-paper);border-right:2.5px solid var(--aj-ink);border-bottom:2.5px solid var(--aj-ink);transform:rotate(45deg)}
.jirai-gallery .aj-balloon-small{left:10px;right:auto;top:10px;bottom:auto;width:78%;background:var(--aj-grey-pink);border-radius:12px 12px 12px 3px}
.jirai-gallery .aj-balloon-small p{font-size:11px!important;min-height:0!important}
.jirai-gallery .aj-tail-l{left:auto;right:22px;top:-8px;bottom:auto;border-right:0;border-bottom:0;border-left:2.5px solid var(--aj-ink);border-top:2.5px solid var(--aj-ink)}
.jirai-gallery .aj-caption-box{position:absolute;left:0;top:0;z-index:3;width:fit-content;max-width:88%;margin:0!important;padding:5px 8px;background:var(--aj-paper);border-right:2px solid var(--aj-ink);border-bottom:2px solid var(--aj-ink);font:10px/1.6 "Microsoft YaHei",sans-serif!important;color:var(--aj-ink)}
.jirai-gallery .aj-sfx-vert{position:absolute;z-index:3;writing-mode:vertical-rl;font:900 24px/1 "Yu Gothic","MS Gothic","Microsoft YaHei",sans-serif;letter-spacing:.06em;animation:aj-punch 3.2s ease-in-out infinite}
.jirai-gallery .aj-sfx-vert-c{right:6px;top:30px;color:var(--aj-paper);text-shadow:2px 2px 0 var(--aj-ink),-2px 2px 0 var(--aj-ink),2px -2px 0 var(--aj-ink),-2px -2px 0 var(--aj-ink)}
.jirai-gallery .aj-sfx-vert-d{left:8px;top:18px;color:var(--aj-hot-pink);text-shadow:2px 2px 0 var(--aj-ink),-2px 2px 0 var(--aj-ink),2px -2px 0 var(--aj-ink),-2px -2px 0 var(--aj-ink)}
.jirai-gallery .aj-page-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin-top:9px;padding-top:8px;border-top:2px solid var(--aj-ink)}
.jirai-gallery .aj-tabs-label{font:700 9px/1.4 Consolas,monospace;letter-spacing:.12em;color:var(--aj-note)}
.jirai-gallery .aj-page-tabs button{display:inline-flex;align-items:center;gap:6px;margin:0;padding:4px 9px 4px 4px;background:var(--aj-paper);border:2px solid var(--aj-ink);border-radius:0;box-shadow:3px 3px 0 var(--aj-ink);cursor:pointer;font:700 11px/1.4 "Microsoft YaHei",sans-serif;color:var(--aj-ink);transition:transform 140ms ease,box-shadow 140ms ease}
.jirai-gallery .aj-page-tabs button b{display:grid;place-items:center;width:19px;height:19px;background:var(--aj-ink);color:var(--aj-paper);font:900 10px Consolas,monospace}
.jirai-gallery .aj-page-tabs button:hover{transform:translate(-1px,-1px);box-shadow:4px 4px 0 var(--aj-wine)}
.jirai-gallery .aj-page-tabs button[aria-pressed=true]{background:var(--aj-ink);color:var(--aj-paper);box-shadow:3px 3px 0 var(--aj-wine)}
.jirai-gallery .aj-page-tabs button[aria-pressed=true] b{background:var(--aj-hot-pink);color:var(--aj-ink)}
.jirai-gallery .aj-tabs-note{flex:1 1 100%;margin:1px 0 0!important;font:10px/1.6 "Microsoft YaHei",sans-serif!important;color:var(--aj-note)}
.jirai-gallery .aj-page-foot{display:flex;justify-content:space-between;gap:10px;margin-top:8px;font:700 8px/1.4 Consolas,monospace;letter-spacing:.1em;color:#6E656B}
.jirai-gallery .aj-sheet{position:relative;z-index:1;max-width:760px;margin:0 auto;padding:18px;background:var(--aj-paper);color:var(--aj-ink);border:1px solid #0F0D11;box-shadow:0 22px 42px -18px #000000B3;animation:aj-print 520ms ease-out both}
.jirai-gallery .aj-sheet-head{display:grid;gap:4px;padding-bottom:10px;border-bottom:3px solid var(--aj-ink)}
.jirai-gallery .aj-sheet-label{margin:0!important;font:700 9px/1.5 Consolas,monospace;letter-spacing:.16em;color:var(--aj-wine)}
.jirai-gallery .aj-sheet-head h4{margin:0!important;font:900 clamp(20px,3vw,30px)/1.28 "Arial Black","Microsoft YaHei",sans-serif;letter-spacing:-.02em}
.jirai-gallery .aj-sheet-head p{margin:0!important;font:12px/1.8 "Microsoft YaHei",sans-serif!important;color:var(--aj-note)}
.jirai-gallery .aj-sheet-body{display:grid;grid-template-columns:minmax(0,1fr) 168px;gap:12px;margin-top:14px}
.jirai-gallery .aj-sheet-view{position:relative;overflow:hidden;aspect-ratio:4/3;background:var(--aj-ink);border:3px solid var(--aj-ink)}
.jirai-gallery .aj-art-layer{position:absolute;inset:0;opacity:0;transition:opacity var(--demo-fade,220ms) linear}
.jirai-gallery .aj-art-layer svg{display:block;width:100%;height:100%}
.jirai-gallery .aj-sheet-view[data-aj-art=night] [data-aj-scene=night],.jirai-gallery .aj-sheet-view[data-aj-art=store] [data-aj-scene=store],.jirai-gallery .aj-sheet-view[data-aj-art=roof] [data-aj-scene=roof]{opacity:1}
.jirai-gallery .aj-art-number{position:absolute;top:8px;left:8px;z-index:2;padding:2px 5px;background:var(--aj-wine);color:var(--aj-paper);border:1.5px solid var(--aj-paper);font:900 11px/1 Consolas,monospace}
.jirai-gallery .aj-art-caption{position:absolute;left:0;right:0;bottom:0;z-index:2;display:grid;gap:2px;padding:34px 14px 10px;background:linear-gradient(transparent,#111014EE 42%);color:var(--aj-paper)}
.jirai-gallery .aj-art-caption strong{font:900 19px/1.3 "Arial Black","Microsoft YaHei",sans-serif}
.jirai-gallery .aj-art-caption span{font:11px/1.6 "Microsoft YaHei",sans-serif;color:#F7F1ECCC}
.jirai-gallery .aj-sheet-thumbs{display:grid;gap:9px;align-content:start}
.jirai-gallery .aj-sheet-thumbs button{display:grid;margin:0;padding:0;background:var(--aj-paper);border:2px solid var(--aj-ink);border-radius:0;box-shadow:3px 3px 0 var(--aj-grey-pink);cursor:pointer;text-align:left;color:var(--aj-ink);transition:transform 140ms ease,box-shadow 140ms ease}
.jirai-gallery .aj-sheet-thumbs button:hover{transform:translate(-1px,-1px);box-shadow:4px 4px 0 var(--aj-wine)}
.jirai-gallery .aj-sheet-thumbs button[aria-pressed=true]{border-color:var(--aj-wine);box-shadow:3px 3px 0 var(--aj-hot-pink)}
.jirai-gallery .aj-thumb-img{position:relative;display:block;height:56px;overflow:hidden;background:var(--aj-ink);border-bottom:2px solid var(--aj-ink)}
.jirai-gallery .aj-thumb-img svg{display:block;width:100%;height:100%}
.jirai-gallery .aj-thumb-copy{display:flex;align-items:center;gap:6px;padding:3px 6px}
.jirai-gallery .aj-thumb-copy b{padding:1px 4px;background:var(--aj-ink);color:var(--aj-paper);font:900 10px/1.4 Consolas,monospace}
.jirai-gallery .aj-thumb-copy strong{font:900 11px/1.4 "Microsoft YaHei",sans-serif}
.jirai-gallery .aj-sheet-foot{display:flex;justify-content:space-between;gap:14px;margin-top:14px;padding-top:10px;border-top:2px dotted var(--aj-screentone);font:10px/1.7 "Microsoft YaHei",sans-serif;color:var(--aj-note)}
.jirai-gallery .aj-essay{max-width:620px;padding:30px 32px 20px 46px}
.jirai-gallery .aj-essay-margin{position:absolute;left:0;top:0;bottom:0;width:38px;display:flex;flex-direction:column;justify-content:space-between;align-items:center;padding:14px 0;border-right:2px solid var(--aj-ink);background:#1110140A}
.jirai-gallery .aj-margin-vertical{writing-mode:vertical-rl;font:900 8px/1.5 Consolas,monospace;letter-spacing:.3em;color:var(--aj-wine)}
.jirai-gallery .aj-margin-sfx{writing-mode:vertical-rl;font:900 15px/1 "Yu Gothic","MS Gothic","Microsoft YaHei",sans-serif;letter-spacing:.08em;color:var(--aj-screentone)}
.jirai-gallery .aj-folio{font:900 12px Consolas,monospace;color:var(--aj-ink)}
.jirai-gallery .aj-essay-kicker{margin:0!important;font:700 9px/1.5 Consolas,monospace;letter-spacing:.16em;color:var(--aj-wine)}
.jirai-gallery .aj-essay h4{margin:10px 0 16px!important;font:900 clamp(26px,4.2vw,40px)/1.35 "Arial Black","Microsoft YaHei",sans-serif;letter-spacing:-.03em;color:var(--aj-ink)}
.jirai-gallery .aj-essay-lead{margin:16px 0 20px!important;padding-left:14px;border-left:4px solid var(--aj-hot-pink);font:700 17px/1.9 "KaiTi","STKaiti","SimSun",serif!important;color:var(--aj-wine)}
.jirai-gallery .aj-essay-body{font:13px/2.05 "Microsoft YaHei",sans-serif}
.jirai-gallery .aj-essay-body p{margin:0 0 13px!important;font:13px/2.05 "Microsoft YaHei",sans-serif!important}
.jirai-gallery .aj-drop{float:left;margin:4px 8px 0 0;font:900 40px/1 "Arial Black","Microsoft YaHei",sans-serif;color:var(--aj-wine);text-shadow:2px 2px 0 var(--aj-grey-pink)}
.jirai-gallery .aj-essay-body blockquote{margin:18px 0!important;padding:12px 16px;background:#D8A3B42E;border-left:5px solid var(--aj-ink);font:900 15px/1.8 "Microsoft YaHei",sans-serif!important;color:var(--aj-ink)}
.jirai-gallery .aj-essay-foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:24px;padding-top:12px;border-top:3px solid var(--aj-ink);font:700 9px/1.7 "Microsoft YaHei",sans-serif;color:var(--aj-note)}
.jirai-gallery .aj-test{position:relative;z-index:1;max-width:700px;margin:0 auto;padding:20px;background:var(--aj-paper);color:var(--aj-ink);border:3px solid var(--aj-ink);box-shadow:8px 8px 0 var(--aj-wine);animation:aj-print 520ms ease-out both}
.jirai-gallery .aj-test-head{display:grid;gap:4px;padding-bottom:10px;border-bottom:3px solid var(--aj-ink)}
.jirai-gallery .aj-test-label{margin:0!important;font:700 9px/1.5 Consolas,monospace;letter-spacing:.16em;color:var(--aj-wine)}
.jirai-gallery .aj-test-head h4{margin:0!important;font:900 clamp(22px,3.4vw,32px)/1.3 "Arial Black","Microsoft YaHei",sans-serif;letter-spacing:-.03em}
.jirai-gallery .aj-test-head p{margin:0!important;font:12px/1.8 "Microsoft YaHei",sans-serif!important;color:var(--aj-note)}
.jirai-gallery .aj-test-buttons{display:flex;flex-wrap:wrap;gap:11px;margin-top:18px}
.jirai-gallery .aj-ink-btn{margin:0;padding:8px 13px;background:var(--aj-paper);color:var(--aj-ink);border:2.5px solid var(--aj-ink);border-radius:0;box-shadow:4px 4px 0 var(--aj-ink);cursor:pointer;font:900 12px/1.45 "Microsoft YaHei",sans-serif;transition:transform 140ms ease,box-shadow 140ms ease,background 140ms ease}
.jirai-gallery .aj-ink-btn:hover{background:var(--aj-grey-pink);transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--aj-hot-pink)}
.jirai-gallery .aj-ink-btn[aria-pressed=true]{background:var(--aj-ink);color:var(--aj-paper);box-shadow:4px 4px 0 var(--aj-wine)}
.jirai-gallery .aj-ink-btn:disabled{background:transparent;color:#6E656B;border:2px dashed var(--aj-screentone);box-shadow:none;cursor:default;transform:none}
.jirai-gallery .aj-ink-btn-hover{background:var(--aj-grey-pink);transform:translate(-2px,-2px);box-shadow:6px 6px 0 var(--aj-hot-pink)}
.jirai-gallery .aj-ink-btn-primary{background:var(--aj-wine);color:var(--aj-paper);border-color:var(--aj-ink);box-shadow:4px 4px 0 var(--aj-ink)}
.jirai-gallery .aj-test-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:16px;padding-top:14px;border-top:2px dashed #8E879166}
.jirai-gallery .aj-test-result{font:11px/1.7 "Microsoft YaHei",sans-serif;color:var(--aj-note)}
.jirai-gallery .aj-ink-chips{display:flex;gap:7px;margin-top:16px}
.jirai-gallery .aj-chip{display:grid;place-items:center;width:46px;height:34px;border:2px solid var(--aj-ink);font:900 11px/1 "Microsoft YaHei",sans-serif;color:var(--aj-paper)}
.jirai-gallery .aj-chip-ink{background:var(--aj-ink)}
.jirai-gallery .aj-chip-wine{background:var(--aj-wine)}
.jirai-gallery .aj-chip-hot{background:var(--aj-hot-pink);color:var(--aj-ink)}
.jirai-gallery .aj-test-note{margin:12px 0 0!important;font:10px/1.7 "Microsoft YaHei",sans-serif!important;color:var(--aj-note)}
.jirai-gallery .aj-dialog{position:relative;background:var(--aj-paper);color:var(--aj-ink);border:3px solid var(--aj-ink);border-radius:2px;box-shadow:10px 10px 0 var(--aj-wine)}
.jirai-gallery .aj-dialog h3{margin:6px 0 0;font:900 23px/1.35 "Arial Black","Microsoft YaHei",sans-serif;color:var(--aj-wine)}
.jirai-gallery .aj-dialog p{color:#4A4048}
.jirai-gallery[data-aj-tone=hot] .aj-test{box-shadow:8px 8px 0 var(--aj-hot-pink)}
.jirai-gallery[data-aj-tone=hot] .aj-ink-btn-hover{background:var(--aj-hot-pink);color:var(--aj-ink);box-shadow:6px 6px 0 var(--aj-ink)}
@keyframes aj-print{from{opacity:0;transform:translateY(9px)}to{opacity:1;transform:none}}
@keyframes aj-punch{0%,72%,100%{transform:rotate(-3deg) scale(1)}36%{transform:rotate(2deg) scale(1.06)}}
.jirai-gallery .is-demo-replaying.aj-page,.jirai-gallery .is-demo-replaying.aj-sheet,.jirai-gallery .is-demo-replaying.aj-test{animation:aj-print 520ms ease-out both}
@media(prefers-reduced-motion:reduce){.jirai-gallery *,.jirai-gallery *:before,.jirai-gallery *:after{animation:none!important;transition:none!important}}
@media(max-width:760px){.jirai-gallery .aj-sheet-body{grid-template-columns:minmax(0,1fr)}.jirai-gallery .aj-sheet-thumbs{grid-template-columns:repeat(3,minmax(0,1fr))}.jirai-gallery .aj-thumb-img{height:48px}}
@media(max-width:560px){.jirai-gallery .aj-desk{padding:14px}.jirai-gallery .aj-cover-title{width:44%;right:10px;top:10px;padding:8px}.jirai-gallery .aj-cover-title h4{font-size:clamp(26px,7vw,34px)}.jirai-gallery .aj-cover-sfx{font-size:28px;left:8px}.jirai-gallery .aj-cover-obi{padding:10px 12px 12px}.jirai-gallery .aj-obi-copy b{font-size:12px}.jirai-gallery .aj-obi-copy span{font-size:10px}.jirai-gallery .aj-cta{padding:6px 9px;font-size:10px}.jirai-gallery .aj-cover-foot{bottom:92px;left:12px}.jirai-gallery .aj-manga{padding:12px 12px 10px}.jirai-gallery .aj-manga-grid{height:400px;gap:6px;padding:6px}.jirai-gallery .aj-balloon{padding:6px 9px;border-width:2px}.jirai-gallery .aj-balloon p{font-size:11px!important;min-height:2.2em}.jirai-gallery .aj-name{font-size:9px;padding:1px 7px;left:6px;top:6px}.jirai-gallery .aj-caption-box{font-size:9px!important}.jirai-gallery .aj-sfx-vert{font-size:17px}.jirai-gallery .aj-page-tabs{gap:5px}.jirai-gallery .aj-page-tabs button{padding:3px 6px 3px 3px;font-size:10px}.jirai-gallery .aj-sheet{padding:12px}.jirai-gallery .aj-essay{padding:22px 18px 16px 36px}.jirai-gallery .aj-essay h4{font-size:26px}.jirai-gallery .aj-essay-body p{font-size:12.5px!important}.jirai-gallery .aj-test{padding:14px}.jirai-gallery .aj-desk-caption{text-align:left}}
`;
module.exports={sample,css};
