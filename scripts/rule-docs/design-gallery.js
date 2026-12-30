const galgame=require('./galgame-gallery');
const minimal=require('./minimal-gallery');
const cyberpunk=require('./cyberpunk-gallery');
const hacker=require('./hacker-gallery');
const qzone=require('./qzone-gallery');
const jirai=require('./jirai-ribbon-gallery');
const y2k=require('./anime-choten-y2k-gallery');
const qmo=require('./anime-qmo-game-ui-gallery');
const {DESKTOP_ORIGIN:previewOrigin}=require('../../workbench/shared/ports.ts');
const kinds={grid:['capacity','packing','overview','library','priority'],qzone:['opening','diary','album','reading','states'],hacker:['opening','dialogue','collection','reading','states'],galgame:['opening','dialogue','collection','reading','states'],minimal:['overview','relations','comparison','reading','states'],cyberpunk:['opening','hud','terminal','reading','states'],jirai:['opening','dialogue','collection','reading','states'],y2k:['opening','dialogue','collection','reading','states'],qmo:['opening','dialogue','collection','reading','states']};
const galleryStyle=design=>design.layout==='grid-layout'?'grid':design.layout==='qzone'?'qzone':design.layout==='hacker'?'hacker':design.layout==='cyberpunk'?'cyberpunk':design.layout==='anime-jirai-comic'?'jirai':design.layout==='anime-choten-y2k'?'y2k':design.layout==='anime-qmo-game-ui'?'qmo':['workbench','research-report'].includes(design.layout)?'minimal':'galgame';
const grid={css:'',sample:()=>'<p>交互样张在工作台 Vue 规则库中运行。</p>'};
const renderers={galgame,minimal,cyberpunk,hacker,qzone,jirai,y2k,qmo,grid};

function validateGallery(design,required=false) {
  if(!design.gallery){if(required)throw new Error('Current design needs five distinct samples and a motion demonstration');return new Set();}
  const g=design.gallery,style=galleryStyle(design);
  if(g.schemaVersion!==1||!Array.isArray(g.samples)||g.samples.length<5||!g.motion||!g.motion.description)throw new Error('Design gallery needs five samples and motion context');
  if(required&&!design.usage)throw new Error('Current design needs explicit reference usage');
  if(design.usage&&(design.usage.mode!=='reference'||typeof design.usage.summary!=='string'||!design.usage.summary.trim()))throw new Error('Invalid design reference usage');
  const ids=new Set(['design-motion','design-reference']),used=new Set();
  for(const sample of g.samples){
    const anchor='design-sample-'+sample.id;
    if(!/^[a-z][a-z0-9-]*$/.test(sample.id)||ids.has(anchor)||used.has(sample.kind)||!kinds[style].includes(sample.kind)||!sample.title||!sample.description||!sample.basis)throw new Error('Invalid/duplicate design sample: '+sample.id);
    ids.add(anchor);used.add(sample.kind);
  }
  const fields=style==='galgame'?['fadeMs','breatheMs','textMs']:style==='cyberpunk'?['transitionMs','glitchMs','pulseMs']:['transitionMs'];
  for(const field of fields)if(!Number.isInteger(g.motion[field])||g.motion[field]<1||g.motion[field]>20000)throw new Error('Invalid design motion duration: '+field);
  return ids;
}
function validateDesignReference(doc,text,visual) {
  const prose=text.replace(/^[ \t]*(\x60{3,}|~{3,})[^\r\n]*\r?\n[\s\S]*?^[ \t]*\1[ \t]*$/gm,'').replace(/\x60[^\x60\r\n]*\x60/g,'');
  const anchors=new Set(['design-preview','design-reference','design-motion','palette','typography','source',...validateGallery(visual.design),...visual.sections.map(section=>section.id)]);
  let entry=false;
  for(const match of prose.matchAll(/(?<!!)\[[^\]\r\n]*\]\((<[^>\r\n]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g)){
    const href=match[1].replace(/^<|>$/g,'');
    try{
      const url=new URL(href,previewOrigin);
      if(url.origin!==previewOrigin||url.pathname!=='/rules/'+doc.id)continue;
      if(url.search)throw new Error('Vue preview links must target the current document route');
      const anchor=decodeURIComponent(url.hash.slice(1));
      if(anchor&&!anchors.has(anchor))throw new Error('unknown sample anchor '+anchor);
      if(anchor==='design-preview')entry=true;
    }catch(error){throw new Error('Invalid design Markdown preview link: '+doc.source+' ('+error.message+')');}
  }
  if(!entry)throw new Error('Design Markdown must link its own Vue preview #design-preview: '+doc.source);
}

const css=`
.design-gallery{margin-top:20px;scroll-margin-top:24px}
.design-reference-notice{padding:17px 20px;border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:9px;background:var(--accent-soft);margin-bottom:18px;scroll-margin-top:22px}
.design-reference-notice h2{font:600 16px/1.6 Inter,"Microsoft YaHei",sans-serif}.design-reference-notice p{font-size:12px;line-height:1.9;margin-top:7px;color:var(--ink)}.design-reference-notice a{display:inline-block;font-size:11px;margin-top:8px}
.design-gallery-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:15px;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:18px 20px}
.design-gallery-bar h2{font-size:21px;margin:5px 0 8px}.design-gallery-bar p{font-size:12px;color:var(--muted)}
.design-gallery-actions,.design-theme-controls{display:flex;flex-wrap:wrap;gap:7px}.design-gallery-actions button,.design-theme-controls button{font-size:12px}
.design-theme-controls button[aria-pressed=true]{color:var(--accent);background:var(--accent-soft);border-color:var(--accent)}
.design-gallery-nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 32px}.design-gallery-nav a{padding:8px 12px;border:1px solid var(--line);border-radius:7px;font-size:12px;background:var(--surface)}
.design-example{margin:0 0 32px;scroll-margin-top:20px}.design-example-heading{display:flex;justify-content:space-between;align-items:baseline;gap:15px;margin-bottom:12px}.design-example-heading h3{font-size:20px}.design-example-heading span{font:11px Consolas,monospace;color:var(--accent);margin-right:10px}.design-example-heading a{font:10px Consolas,monospace;color:var(--muted)}
.design-example-note{display:flex;justify-content:space-between;gap:20px;margin:10px 0;color:var(--muted);font-size:11px}.design-example-note span:last-child{flex:none}
.design-motion-note{border:1px solid var(--line);background:var(--surface);padding:18px 22px;border-radius:10px;font-size:12px;color:var(--muted);scroll-margin-top:20px}.design-motion-note h3{color:var(--ink);margin-bottom:8px;font-size:16px}
.demo-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.design-gallery button:disabled{opacity:.6;cursor:default}.design-gallery [aria-pressed=true]{outline-offset:3px}
.design-gallery[data-motion=paused] *,.design-gallery[data-motion=paused] *:before,.design-gallery[data-motion=paused] *:after{animation-play-state:paused!important;transition:none!important}
.design-gallery[data-motion=reduced] *,.design-gallery[data-motion=reduced] *:before,.design-gallery[data-motion=reduced] *:after{animation:none!important;transition:none!important}
.design-demo-dialog{width:min(480px,calc(100% - 32px));height:fit-content;min-height:0;max-height:calc(100dvh - 50px);overflow:auto;padding:28px;border-radius:15px;animation:demo-dialog-in var(--demo-fade,180ms) ease-out}
.design-demo-dialog[open]{display:block}.design-demo-dialog p{font-size:13px;margin:13px 0 24px;color:var(--muted)}.design-demo-dialog .demo-dialog-actions{display:flex;justify-content:flex-end;gap:9px}.design-demo-dialog::backdrop{background:#07111f99;backdrop-filter:blur(6px)}
@keyframes demo-dialog-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@media(max-width:650px){.design-gallery-bar{padding:17px}.design-gallery-actions{width:100%}.design-gallery-nav{flex-wrap:nowrap;overflow:auto;padding-bottom:6px}.design-gallery-nav a{white-space:nowrap}.design-example-heading{align-items:flex-start}.design-example-heading h3{font-size:17px}.design-example-heading a{display:none}.design-example-note{display:block}.design-example-note span{display:block;margin-top:5px}.design-demo-dialog{padding:22px}}
`;
function render(design,esc) {
  const style=galleryStyle(design),g=design.gallery;
  const theme=style==='minimal'?'<div class="design-theme-controls" aria-label="样张配色"><button type="button" data-demo-theme="light" aria-pressed="true">浅色</button><button type="button" data-demo-theme="dark" aria-pressed="false">深色</button></div>':'';
  const variables=style==='galgame'?'--demo-fade:'+g.motion.fadeMs+'ms;--demo-breathe:'+g.motion.breatheMs+'ms;--demo-text:'+g.motion.textMs+'ms':'--demo-fade:'+g.motion.transitionMs+'ms'+(style==='cyberpunk'?';--cyber-glitch:'+g.motion.glitchMs+'ms;--cyber-pulse:'+g.motion.pulseMs+'ms':'');
  const samples=g.samples.map((sample,index)=>'<section class="design-example" id="design-sample-'+esc(sample.id)+'" data-design-sample="'+esc(sample.kind)+'"><header class="design-example-heading"><h3><span>'+String(index+1).padStart(2,'0')+'</span>'+esc(sample.title)+'</h3><a href="#design-sample-'+esc(sample.id)+'">#design-sample-'+esc(sample.id)+'</a></header>'+renderers[style].sample(sample.kind,design,esc)+'<p class="design-example-note"><span>'+esc(sample.description)+'</span><span>依据：'+esc(sample.basis)+'</span></p></section>').join('');
  const usage='<aside class="design-reference-notice" id="design-reference"><h2>可选设计参考 · 按需采用</h2><p>'+esc(design.usage&&design.usage.summary||'按实际页面内容选择适用的构图、组件与动效。')+'</p><p>五个场景用于展示参考范围；实际任务只采用需要的形式。样张中的角色、关系、控件与动画不自动成为业务需求。</p><a href="#source">阅读 Markdown 使用条件 ↗</a></aside>';
  return '<section class="visual-section design-gallery '+(style+'-gallery')+'" id="design-preview" data-visual-type="design" data-gallery-style="'+style+'" data-motion="live" data-demo-theme="light" data-text-ms="'+(g.motion.textMs||0)+'" style="'+variables+'">'+usage+'<div class="design-gallery-bar"><div><p class="eyebrow">DESIGN IN FIVE SCENES / 五个场景的设计样张</p><h2>把理念放进不同的画面里</h2><p data-demo-motion-status>仅在本页演示，不改变规则与业务数据。</p></div>'+theme+'<div class="design-gallery-actions"><button type="button" data-demo-replay>重播演示</button>'+(style==='hacker'?'<button type="button" data-gh-skip>跳过 / 显示终态</button>':'')+'<button type="button" data-demo-pause aria-pressed="false">暂停动效</button></div></div><nav class="design-gallery-nav" aria-label="设计样张">'+g.samples.map((s,i)=>'<a href="#design-sample-'+esc(s.id)+'">'+String(i+1).padStart(2,'0')+' '+esc(s.title)+'</a>').join('')+'</nav>'+samples+'<aside class="design-motion-note" id="design-motion"><h3>动效也属于设计本身</h3><p>'+esc(g.motion.description)+'</p><p>可重播或暂停；系统启用减少动态效果时直接呈现完整内容。所有文字、元素与插画均为形式示意。</p></aside></section>';
}
function style(design){return css+renderers[galleryStyle(design)].css;}
module.exports={validateGallery,validateDesignReference,render,style};
