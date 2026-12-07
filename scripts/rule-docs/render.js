const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {renderExploration}=require('./exploration-render');
const workbenchDesign=require('./workbench-design');
const designGallery=require('./design-gallery');
const creativeStudio=require('./creative-studio');
const esc=value=>String(value==null?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(from,to)=>path.posix.relative(path.posix.dirname(from.replace(/\\/g,'/')),to.replace(/\\/g,'/'));
const asItems=items=>items.map(item=>typeof item==='string'?{title:item,body:''}:item);
function renderSection(s) {
  const items=asItems(s.items||[]);let content='';
  if(s.type==='studio')content=creativeStudio.render(items,esc);
  else if(s.type==='flow')content='<div class="flow">'+items.map((x,i)=>(i?'<span class="flow-arrow" aria-hidden="true">→</span>':'')+'<div class="flow-node"><span class="step">'+String(i+1).padStart(2,'0')+'</span><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p></div>').join('')+'</div>';
  else if(s.type==='layers')content='<div class="layer-grid">'+items.map(x=>'<div class="layer"><strong>'+esc(x.title)+'</strong><p>'+esc(x.body)+'</p><div class="boundary">'+esc(x.boundary)+'</div></div>').join('')+'</div>';
  else if(s.type==='compare')content='<div class="compare">'+items.map(x=>'<div class="compare-col '+(x.kind==='bad'?'bad':'good')+'"><h3>'+esc(x.title)+'</h3><ul>'+(x.points||[]).map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul></div>').join('')+'</div>';
  else if(s.type==='conditions')content='<div class="conditions">'+items.map(x=>'<div class="condition-row"><span class="when">'+esc(x.when||x.title)+'</span><span aria-hidden="true">→</span><span class="outcome">'+esc(x.action||x.body)+'<span class="evidence">'+esc(x.evidence||'')+'</span></span></div>').join('')+'</div>';
  else if(s.type==='commands')content='<div class="command-list">'+items.map(x=>'<div class="command"><span>'+esc(x.title)+'</span><div><code>'+esc(x.command||x.body)+'</code><p>'+esc(x.note)+'</p></div></div>').join('')+'</div>';
  else content='<div class="principles">'+items.map(x=>'<div class="principle"><h3>'+esc(x.title)+'</h3><p>'+esc(x.body)+'</p></div>').join('')+'</div>';
  return '<section class="visual-section" id="'+esc(s.id)+'" data-visual-type="'+esc(s.type)+'"><div class="section-heading"><h2>'+esc(s.title)+'</h2><a href="#'+esc(s.id)+'">#'+esc(s.id)+'</a></div>'+content+(s.note?'<p class="section-note">'+esc(s.note)+'</p>':'')+'</section>';
}
function designContent(v,out) {
  const d={...v.design};
  if(d.illustration)d.illustration=link(out,d.illustration);
  const hero='<section class="visual-section" id="design-preview" data-visual-type="design"><div class="design-hero"><div class="hero-copy"><p class="eyebrow">DESIGN IN PRACTICE / 设计样张</p><h2>'+esc(d.title)+'</h2><p>'+esc(d.subtitle)+'</p><div class="sample-dialog"><div class="speaker">RANXIN · 设计约定</div><p>'+esc(d.dialogue)+'</p></div><div class="sample-options"><span class="sample-option">阅读这个世界</span><span class="sample-option">留下新的约定</span></div></div></div><p class="design-caption">'+esc(d.caption)+'</p></section>';
  const palette='<section class="visual-section" id="palette" data-visual-type="palette"><div class="section-heading"><h2>配色表 · 看见设计变量</h2><a href="#palette">#palette</a></div><div class="palette">'+d.palette.map(c=>'<div class="swatch"><div class="swatch-color" style="background:'+esc(c.value)+'"></div><div class="swatch-label">'+esc(c.label)+'<code>'+esc(c.value)+'</code><code>'+esc(c.token||'示意取样')+'</code></div></div>').join('')+'</div><p class="section-note">'+esc(d.paletteNote||'色值对应当前 Markdown 中的设计 Token。')+'</p></section>';
  const type='<section class="visual-section" id="typography" data-visual-type="typography"><div class="section-heading"><h2>字体层次 · 同一段文字的角色</h2><a href="#typography">#typography</a></div><div class="type-samples">'+d.typography.map(t=>'<div class="type-sample '+esc(t.role)+'"><p class="eyebrow">'+esc(t.label)+'</p><p class="sample">'+esc(t.sample)+'</p><p class="muted">'+esc(t.reason)+'</p></div>').join('')+'</div><p class="section-note">字体使用系统已安装的候选；不下载外部字体或素材。</p></section>';
  return (d.gallery?designGallery.render(d,esc):d.layout==='workbench'?workbenchDesign.preview({...d,views:d.views.map(item=>({...item,href:item.href?link(out,item.href):undefined}))},esc):hero)+palette+type;
}
function sourceContent(source) {
  let fenced=false;const seen=new Set();
  const body=source.split(/\r?\n/).map((line,i)=>{
    if(/^\s*(\x60{3,}|~{3,})/.test(line)){fenced=!fenced;return esc(line);}
    if(!fenced&&/^#{1,6}\s/.test(line)){
      const text=line.replace(/^#{1,6}\s+/,'').replace(/^[§\d.\s]+/,'');
      let id='source-'+crypto.createHash('sha1').update(text).digest('hex').slice(0,8);
      const base=id;let n=2;while(seen.has(id))id=base+'-'+n++;seen.add(id);
      return '<span class="source-line" id="'+id+'" data-source-line="'+(i+1)+'">'+esc(line)+'</span>';
    }return esc(line);
  }).join('\n');
  return '<details class="source" id="source"><summary>完整 Markdown 原文与源章节</summary><pre>'+body+'</pre></details>';
}
function createRenderer() {
  const template=fs.readFileSync(path.join(__dirname,'page.html'),'utf8');
  const css=fs.readFileSync(path.join(__dirname,'theme.css'),'utf8');
  const js=fs.readFileSync(path.join(__dirname,'browser.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'exploration-browser.js'),'utf8');
  const designJs=fs.readFileSync(path.join(__dirname,'hacker-gallery-browser.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'design-gallery-browser.js'),'utf8');
  function directory(ctx,out) {
    function card(r) {
      const old=r.history||[],status=r.status==='停用'?'停用':r.status.includes('参考')?'参考':'启用';
      const search=[r.title,r.source,r.purpose,r.status,r.version,...r.categoryPath,...old.map(h=>h.source+' '+h.version),old.length?'历史 备用':''].join(' ').toLocaleLowerCase();
      const versions=old.length?'<details class="directory-versions"><summary>'+(old.length+1)+' 个版本</summary><div><span>历史 / 备用，不自动执行</span>'+old.map(h=>'<a href="'+esc(link(out,h.html))+'">v'+esc(h.version)+'<span>'+esc(h.source)+'</span></a>').join('')+'</div></details>':'<span class="directory-version-count">1 个版本</span>';
      return '<article class="directory-card directory-row" data-search="'+esc(search)+'" data-document="'+esc(r.id)+'" data-category-ids="'+esc(r.categoryIds.join(' '))+'" data-version-count="'+(old.length+1)+'"><div class="directory-card-top"><span class="directory-topic">'+esc(r.categoryPath.slice(1).join(' / ')||r.categoryPath[0])+'</span><span class="directory-status" data-status="'+esc(status)+'">'+esc(status)+'</span></div><h4><a href="'+esc(link(out,r.output))+'" data-document-link>'+esc(r.title)+'</a></h4><p class="directory-purpose" title="'+esc(r.purpose)+'">'+esc(r.purpose)+'</p><div class="directory-card-bottom"><span class="directory-current-version">v'+esc(r.version)+'</span>'+versions+'</div><p class="directory-path" title="'+esc(r.source)+'">'+esc(r.source)+'</p></article>';
    }
    return ctx.categories.map(c=>{
      const rows=ctx.rows.filter(r=>r.rootId===c.id).sort((a,b)=>a.categoryOrder-b.categoryOrder);
      return '<section class="directory-group" id="catalog-'+esc(c.id)+'" data-category-group="'+esc(c.id)+'"><header class="directory-group-heading"><div><h3>'+esc(c.title)+' <span class="directory-group-count">'+rows.length+'</span></h3><p>'+esc(c.description)+'</p></div><a href="#catalog-'+esc(c.id)+'" data-category="'+esc(c.id)+'" data-root-category="'+esc(c.id)+'">进入分类 ↗</a></header><div class="directory-grid">'+rows.map(card).join('')+'</div></section>';
    }).join('');
  }
  function categoryNavigation(ctx) {
    const count=id=>ctx.rows.filter(r=>r.categoryIds.includes(id)).length;
    const cards=ctx.categories.map((c,i)=>'<button type="button" class="directory-category" data-category="'+esc(c.id)+'" data-root-category="'+esc(c.id)+'" data-category-title="'+esc(c.title)+'" aria-pressed="false"><span class="directory-category-index">'+String(i+1).padStart(2,'0')+'</span><span class="directory-category-label">'+esc(c.title)+'</span><span class="directory-category-count">'+count(c.id)+'</span><span class="directory-category-description">'+esc(c.description)+'</span></button>').join('');
    function topics(nodes,root,trail){return nodes.map(c=>{
      const labels=[...trail,c.title];
      return '<button type="button" data-category="'+esc(c.id)+'" data-root-category="'+esc(root)+'" data-category-title="'+esc(c.title)+'" data-category-path="'+esc(labels.join(' / '))+'" data-category-description="'+esc(c.description)+'" title="'+esc(c.description)+'" aria-pressed="false">'+esc('　'.repeat(trail.length-1)+c.title)+' <span>'+count(c.id)+'</span></button>'+topics(c.children,root,labels);
    }).join('');}
    const subcategories=ctx.categories.map(c=>'<div class="directory-subcategory-group" data-subcategory-root="'+esc(c.id)+'" hidden>'+topics(c.children,c.id,[c.title])+'</div>').join('');
    return {cards,subcategories};
  }
  function directoryDialog(ctx,out,exploration,categories) {
    const total=ctx.rows.length+' 份文档 · '+ctx.categories.length+' 个分类 · '+ctx.rows.reduce((n,r)=>n+1+(r.history||[]).length,0)+' 个版本';
    return `<dialog id="rule-directory" aria-labelledby="directory-title">
      <div class="directory-top"><div><p class="eyebrow">与你的 AI 一起维护</p><h2 id="directory-title">规则目录 <span>${esc(total)}</span></h2></div><div class="directory-top-actions">${exploration}<button id="close-directory" type="button" aria-label="关闭规则目录">关闭 <kbd>Esc</kbd></button></div></div>
      <div class="directory-search-bar"><label class="search-label" for="directory-search">查找文档</label><input id="directory-search" type="search" autocomplete="off" placeholder="搜索分类、文档、用途或路径，例如：鉴权、备用、AGENTS"><button id="directory-all" type="button" aria-pressed="true">全部分类</button></div>
      <nav class="directory-categories" aria-label="规则大类">${categories.cards}</nav>
      <nav class="directory-subcategories" aria-label="分类细分">${categories.subcategories}</nav>
      <div class="directory-results-heading"><div><p id="directory-scope">全部分类</p><p id="directory-scope-context" class="muted" hidden></p></div><p id="directory-count" class="muted" aria-live="polite"></p></div>
      <div id="directory-results" class="directory-results" tabindex="0" aria-label="分类文档">${directory(ctx,out)}<div id="directory-empty" class="directory-empty" hidden><h3>没有找到匹配文档</h3><p>可以缩短关键词，或返回全部分类继续查找。</p><button id="directory-reset" type="button">清除搜索，查看全部</button></div></div>
      <p class="directory-hint">按分类查阅，旧版本收在所属文档中。启停、修订与设计选用通过对话进行。<span>搜索后按 Enter 打开首份文档 · Ctrl K 打开目录</span></p>
    </dialog>`;
  }
  function page(values,ctx,out) {
    const categories=categoryNavigation(ctx);
    const exploration=ctx.explorationDocument?'<a class="exploration-entry" href="'+esc(link(out,'docs/rules/html/'+ctx.explorationDocument+'.html'))+'#explore">拓展指引 <span aria-hidden="true">↗</span></a>':'';
    const isIndex=values.ID==='index';
    const directoryTrigger=isIndex?'<button id="open-directory" type="button" aria-haspopup="dialog">规则目录 <kbd>Ctrl K</kbd></button>':'<a class="directory-entry" data-directory-link href="'+esc(link(out,'docs/rules/html/index.html'))+'#directory">规则目录 <kbd>Ctrl K</kbd></a>';
    const directoryMarkup=isIndex?directoryDialog(ctx,out,exploration,categories):'';
    const data={...values,CSS:css+(values.DESIGN_CSS||''),JS:js+(values.DESIGN_JS||''),EXPLORATION_ENTRY:exploration,DIRECTORY_TRIGGER:directoryTrigger,DIRECTORY_DIALOG:directoryMarkup,HOME:link(out,'docs/rules/html/index.html')};
    return template.replace(/\{\{([A-Z_]+)\}\}/g,(_,key)=>data[key]===undefined?'':data[key]);
  }
  function relatedTopics(doc,ctx,out) {
    const row=ctx.rows.find(row=>row.id===doc.id);
    if(ctx.associationPolicy!==1||!row||!row.topics.length)return '';
    const guide='docs/rules/html/'+ctx.explorationDocument+'.html';
    return '<section class="visual-section" id="related-topics" data-visual-type="relations"><div class="section-heading"><h2>相关探索方向</h2><a href="#related-topics">#related-topics</a></div><p class="section-note">文档关联自动同步到探索指引与调研提示词；关联表示值得核对，不代表主题已被完整约定。</p><div class="related-topic-links">'+ctx.explorationTopics.filter(topic=>row.topics.includes(topic.id)).map(topic=>'<a href="'+esc(link(out,guide))+'#explore-'+esc(topic.id)+'">'+esc(topic.title)+' ↗</a>').join('')+'</div></section>';
  }
  function render(doc,visual,source,record,ctx,out,archived=false) {
    const history=(ctx.states[doc.id]&&ctx.states[doc.id].history)||[];
    const versions='<details class="version-menu"><summary>v'+esc(record.version)+(archived?' · 历史':' · 最新')+'</summary><div><a href="'+esc(link(out,'docs/rules/html/'+doc.id+'.html'))+'">查看最新</a>'+history.slice().reverse().map(v=>'<a href="'+esc(link(out,v.html))+'">v'+esc(v.version)+'</a>').join('')+'</div></details>';
    const heading='<header class="document-heading"><p class="eyebrow">'+esc(doc.category)+' / '+esc(visual.kind==='design'?'设计理念的实际样张':visual.kind==='exploration'?'还可以和 AI 约定什么':'规则如何起作用')+'</p><h1>'+esc(doc.title)+'</h1><p class="lede">'+esc(visual.intro)+'</p><div class="doc-meta"><span class="pill">v'+esc(record.version)+'</span><span>'+esc(archived?'历史 / 备用，不自动执行':doc.enabled===false?'停用':doc.status)+'</span><span>'+esc(doc.source)+'</span></div></header>';
    const content=heading+(visual.warning?'<aside class="warning">'+esc(visual.warning)+'</aside>':'')+(visual.kind==='design'?designContent(visual,out):visual.kind==='exploration'?renderExploration(doc,visual,ctx,out):'')+visual.sections.map(renderSection).join('')+relatedTopics(doc,ctx,out)+sourceContent(source);
    const designCss=visual.kind==='design'?(visual.design.layout==='workbench'?workbenchDesign.css:'')+(visual.design.gallery?designGallery.style(visual.design):''):'';
    return page({TITLE:esc(doc.title+' · v'+record.version),KIND:visual.kind,FLAVOR:visual.flavor||'',DESIGN_CSS:designCss,DESIGN_JS:visual.kind==='design'&&visual.design.gallery?designJs:'',SOURCE_HASH:record.sourceHash,VISUAL_HASH:record.visualHash,ID:doc.id,VERSION:record.version,CONTENT:content,VERSIONS:versions,FOOTER:esc('源文件：'+doc.source+' · 文档 ID：'+doc.id+' · '+(archived?'归档快照':'最新展示')+' · 源哈希 '+record.sourceHash.slice(0,12))},ctx,out);
  }
  function index(ctx) {
    return page({TITLE:'规则目录',KIND:'index',FLAVOR:'',SOURCE_HASH:'',VISUAL_HASH:'',ID:'index',VERSION:'',VERSIONS:'',CONTENT:'<section class="index-intro"><p class="eyebrow">AI MAINTAINS / YOU DECIDE</p><h1>规则有自己的样子。</h1><p>搜索目录，进入每份独立文档。工程规则展示边界与执行路径，设计规则直接呈现视觉理念。</p></section>',FOOTER:'规则维护通过对话完成 · 每份 Markdown 都有独立展示'},ctx,'docs/rules/html/index.html');
  }return {render,index};
}
module.exports={createRenderer};
