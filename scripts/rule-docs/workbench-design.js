// Included only in workbench design samples; other documents keep their theme.
const css=`
html[data-kind=design]{color-scheme:light dark;--bg:light-dark(#f7f8fa,#11161e);--surface:light-dark(#ffffff,#19212c);--soft:light-dark(#edf1f5,#232e3c);--ink:light-dark(#1f2c3b,#e7eef7);--muted:light-dark(#586b7f,#a4b6ca);--line:light-dark(#d8e1e9,#38485a);--accent:light-dark(#225d74,#8ed1e8);--accent-soft:light-dark(#e0f0f5,#233f4c);--good:light-dark(#246049,#9ddab9);--bad:light-dark(#a72e42,#ffabba);--warn:light-dark(#815817,#e6c18a)}
html[data-kind=design] h1,html[data-kind=design] h2{font-family:Inter,"Microsoft YaHei",system-ui,sans-serif}
.workbench-sample{border:1px solid var(--line);border-radius:15px;background:var(--surface);overflow:hidden}
.workbench-sample-heading{padding:26px;background:var(--accent-soft);border-bottom:1px solid var(--line)}
.workbench-sample-heading h2{font-size:clamp(24px,3vw,34px);margin:8px 0 12px}
.workbench-sample-heading>p:last-child{color:var(--muted);font-size:14px;max-width:65ch}
.workbench-sample-body{padding:24px}
.workbench-path{display:flex;align-items:stretch;gap:10px;margin:20px 0 24px}
.workbench-path>div{flex:1;min-width:0;border:1px solid var(--line);border-radius:10px;padding:17px;background:var(--bg)}
.workbench-arrow{display:flex;align-items:center;color:var(--muted);font-size:23px}
.workbench-path strong{display:block;font-size:16px;margin:7px 0}
.workbench-path p{color:var(--muted);font-size:12px}
.workbench-path .step{font:11px Consolas,monospace;color:var(--accent)}
.workbench-views{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
.workbench-views article{border:1px solid var(--line);border-radius:11px;padding:20px}
.workbench-views h3{margin:10px 0;font-size:18px}
.workbench-views p{font-size:13px;color:var(--muted)}
.workbench-views details{margin:15px 0;font-size:12px;color:var(--muted)}
.workbench-views summary{cursor:pointer;color:var(--accent)}
.workbench-views details p{margin-top:10px}
.workbench-views a{display:inline-block;margin-top:14px;font-size:13px;padding:7px 11px;border:1px solid var(--line);border-radius:7px;background:var(--accent-soft)}
.type-sample.mono .sample{font:20px/1.7 Consolas,monospace;overflow-wrap:anywhere}
@media(max-width:650px){.workbench-path{flex-direction:column}.workbench-path>.workbench-arrow{justify-content:center;transform:rotate(90deg)}.workbench-views{grid-template-columns:1fr}.workbench-sample-heading,.workbench-sample-body{padding:18px}}
`;
function preview(d,esc) {
  return '<section class="visual-section" id="design-preview" data-visual-type="design"><div class="workbench-sample"><header class="workbench-sample-heading"><p class="eyebrow">VISUAL MINIMALISM / 高可视化极简</p><h2>'+esc(d.title)+'</h2><p>'+esc(d.subtitle)+'</p></header><div class="workbench-sample-body"><p class="eyebrow">'+esc(d.pathTitle)+'</p><div class="workbench-path">'+d.workflow.map((item,i)=>(i?'<span class="workbench-arrow" aria-hidden="true">→</span>':'')+'<div><span class="step">'+String(i+1).padStart(2,'0')+'</span><strong>'+esc(item.title)+'</strong><p>'+esc(item.body)+'</p></div>').join('')+'</div><div class="workbench-views">'+d.views.map(item=>'<article><span class="pill">'+esc(item.label)+'</span><h3>'+esc(item.title)+'</h3><p>'+esc(item.body)+'</p><details><summary>查看呈现方式</summary><p>'+esc(item.detail)+'</p></details>'+(item.href?'<a href="'+esc(item.href)+'">'+esc(item.action)+' ↗</a>':'')+'</article>').join('')+'</div></div></div><p class="design-caption">'+esc(d.caption)+'</p></section>';
}
module.exports={css,preview};
