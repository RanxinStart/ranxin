// A semantic illustration of composition freedom, not a library of required layouts.
function render(items,esc){
  const sketches=[
    '<div class="studio-magazine"><span>PRIVATE<br>NOTES.</span><b>01</b><i></i><p>把日常读成一页杂志</p><em>记忆 / 短文 / 时间</em></div>',
    '<div class="studio-radio"><span>SIDE A / MY WORLD</span><div class="studio-disc">○</div><i>▂ ▄ ▆ ▃ ▅ ▂</i><b>给夜晚<br>一个频段。</b></div>',
    '<div class="studio-wall"><div class="studio-paper">今天<br>不想解释。</div><div class="studio-photo">✶</div><div class="studio-ticket">KEEP<br>THIS DAY.</div><span>心事，留在纸片之间。</span></div>'
  ];
  return '<div class="creative-studio"><header><p>SAME CONTENT / DIFFERENT WORLDS</p><h3>同样是私人空间，<br><em>画面可以往不同方向生长。</em></h3><span>一个主题与一组内容 → 多种空间组织</span></header><div class="studio-branches">'+items.map((item,index)=>'<figure><div class="studio-sketch" aria-hidden="true">'+sketches[index%sketches.length]+'</div><figcaption><strong>'+esc(item.title)+'</strong><p>'+esc(item.body)+'</p></figcaption></figure>').join('')+'</div><footer>这里只示意变化的幅度，不指定三种标准答案。真实任务仍从自己的内容与理念出发。</footer></div>';
}
module.exports={render};
