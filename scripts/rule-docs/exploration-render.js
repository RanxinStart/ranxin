const path=require('node:path');
const {buildPrompt,customTopic}=require('./exploration');
const esc=value=>String(value==null?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(from,to)=>path.posix.relative(path.posix.dirname(from),to);

function renderExploration(doc,visual,ctx,out) {
  const guide=visual.exploration;
  const groups=new Map(guide.groups.map(group=>[group.id,group]));
  const rows=new Map(ctx.rows.map(row=>[row.id,row]));
  function prompt(topic,group,related) {
    return '<details class="explore-prompt"><summary>查看完整调研提示词</summary><pre id="prompt-'+esc(topic.id)+'" tabindex="0">'+esc(buildPrompt(topic,group,related,doc.source))+'</pre></details>';
  }
  function copy(topic){return '<button type="button" class="explore-copy" data-copy-prompt="prompt-'+esc(topic.id)+'">复制调研提示词 <span aria-hidden="true">↗</span></button>';}
  const navigation='<nav class="explore-groups" aria-label="探索方向"><button type="button" id="explore-all" data-explore-filter="" aria-pressed="true">全部方向 <span>'+guide.topics.length+'</span></button>'+guide.groups.map(group=>'<button type="button" id="explore-group-'+esc(group.id)+'" data-explore-filter="'+esc(group.id)+'" data-explore-context="'+esc(group.description)+'" aria-pressed="false">'+esc(group.title)+' <span>'+guide.topics.filter(t=>t.group===group.id).length+'</span></button>').join('')+'</nav>';
  const topics=guide.topics.map(topic=>{
    const group=groups.get(topic.group),related=ctx.associationPolicy===1?ctx.rows.filter(row=>row.topics.includes(topic.id)):(topic.references||[]).map(id=>rows.get(id)).filter(Boolean);
    const terms=[group.title,topic.title,topic.intro,...topic.angles,...topic.questions,...related.map(row=>row.title+' '+row.source)].join(' ').toLocaleLowerCase();
    const references=related.length?'<div class="explore-references"><p>可先核对的文档 · 关联不代表已经完整约定</p>'+related.map(row=>'<a href="'+esc(link(out,row.output))+'">'+esc(row.title)+'<span>v'+esc(row.version)+' · '+esc(row.status)+'</span></a>').join('')+'</div>':'<p class="explore-unlinked">尚未关联文档，调研时仍须检索现有约定。</p>';
    return '<article class="explore-topic" id="explore-'+esc(topic.id)+'" data-explore-group="'+esc(topic.group)+'" data-explore-search="'+esc(terms)+'"><div class="explore-topic-meta"><span>'+esc(group.title)+'</span><span>'+(related.length?related.length+' 份相关文档':'待讨论方向')+'</span></div><h3><a href="#explore-'+esc(topic.id)+'">'+esc(topic.title)+'</a></h3><p class="explore-intro">'+esc(topic.intro)+'</p><ul class="explore-angles">'+topic.angles.map(angle=>'<li>'+esc(angle)+'</li>').join('')+'</ul><div class="explore-topic-actions">'+copy(topic)+'<a class="explore-anchor" href="#explore-'+esc(topic.id)+'" aria-label="定位'+esc(topic.title)+'">#'+esc(topic.id)+'</a></div><details class="explore-detail"><summary>思考问题、资料方向与提示词</summary><div class="explore-detail-body"><div class="explore-discussion"><h4>可以和 AI 讨论</h4><ul>'+topic.questions.map(question=>'<li>'+esc(question)+'</li>').join('')+'</ul><h4>调研时关注</h4><p>'+esc(topic.research)+'</p></div><div class="explore-background">'+references+prompt(topic,group,related)+'</div></div></details></article>';
  }).join('');
  const customGroup={title:'开放方向',description:'大纲可以继续生长，先描述想改变的行为，再决定归属。'};
  const custom='<section class="explore-custom" id="explore-custom"><div><p class="eyebrow">大纲之外，也可以继续生长</p><h3>没有合适的方向？</h3><p>直接把想法告诉 AI，或复制通用提示词，让 AI 帮你梳理新的主题。</p></div>'+copy(customTopic)+prompt(customTopic,customGroup,[])+'</section>';
  return '<section id="explore" class="exploration-workspace" data-visual-type="exploration"><div class="explore-start"><div><p class="eyebrow">'+guide.groups.length+' 个领域 / '+guide.topics.length+' 个讨论入口</p><h2>下一条规则，从哪里开始？</h2><p>这里展示可探索的方向。复制提示词发给 AI，结合已有约定调研与比较；选定后再形成完整规则。</p></div><ol class="explore-steps"><li>选方向</li><li>复制给 AI</li><li>讨论取舍</li><li>选定后成文</li></ol></div><div class="explore-toolbar"><label for="explore-search">寻找想约定的事情</label><input id="explore-search" type="search" autocomplete="off" placeholder="例如：对话风格、技术选型、测试、记忆"></div>'+navigation+'<div class="explore-scope"><p id="explore-group-context">先看看有哪些可能，再选择值得深入的方向。</p><p id="explore-count" aria-live="polite">'+guide.topics.length+' 个方向</p></div><div class="explore-grid">'+topics+'</div><div id="explore-empty" class="directory-empty" hidden><h3>还没有这个方向</h3><p>试试其他关键词，或使用下方通用提示词扩展大纲。</p><button type="button" data-explore-reset>清除筛选</button></div>'+custom+'<p id="explore-copy-status" role="status" aria-live="polite" hidden></p></section>';
}
module.exports={renderExploration};
