function initGhostGallery(gallery,moving){
  if(gallery.dataset.galleryStyle!=='hacker')return null;
  let job=null,timer=null;
  const boot=gallery.querySelector('[data-gh-boot]'),code=gallery.querySelector('[data-gh-code]'),progress=gallery.querySelector('[data-gh-progress]');
  const bootLines=boot.textContent.split('\n'),target='GH0ST-L1NE-84';
  function finish(){clearTimeout(timer);if(job)job.end();job=null;gallery.dataset.ghBusy='false';}
  function run(frames,ms,draw,end){
    finish();job={end};
    if(!moving()){finish();return;}
    gallery.dataset.ghBusy='true';let frame=0;
    function step(){if(!moving()){finish();return;}draw(frame);if(++frame>frames){finish();return;}timer=setTimeout(step,ms);}
    step();
  }
  function replay(){run(bootLines.length,240,i=>{boot.textContent=bootLines.slice(0,i).join('\n');},()=>{boot.textContent=bootLines.join('\n');});}
  for(const button of gallery.querySelectorAll('[data-gh-run]'))button.addEventListener('click',()=>{
    if(button.dataset.ghRun==='boot'){replay();return;}
    run(40,40,i=>{const n=Math.floor(target.length*i/40);code.textContent=target.slice(0,n)+'?#01'.repeat(4).slice(0,target.length-n);const bars=Math.round(i/2);progress.textContent='['+'#'.repeat(bars)+'-'.repeat(20-bars)+'] '+Math.round(i*2.5)+'%';},()=>{code.textContent=target;progress.textContent='[####################] 100%';});
  });
  const replies=['100 PRINT "暗号正确。线路已接通。"','200 REM 对面没有声音，只有轻轻的电流声。','300 END / READY.'];
  for(const button of gallery.querySelectorAll('[data-gh-choice]'))button.addEventListener('click',()=>{
    finish();for(const other of gallery.querySelectorAll('[data-gh-choice]'))other.setAttribute('aria-pressed',String(other===button));gallery.querySelector('[data-gh-reply]').textContent=replies[Number(button.dataset.ghChoice)]+' · 虚构示意';
  });
  const pictures=[gallery.querySelector('[data-gh-picture]').textContent,'     _..-----.._\n  .-\'   .--.    \'-.\n (     ( @@ )      )\n  \'-..__\'--\'__..-\'',' .-------------------.\n | READY.            |\n | LOAD "GHOST",8,1   |\n | > _               |\n \'-------------------\'\n      /_________\\'];
  for(const button of gallery.querySelectorAll('[data-gh-art]'))button.addEventListener('click',()=>{
    finish();const index=Number(button.dataset.ghArt),el=gallery.querySelector('[data-gh-picture]'),lines=pictures[index].split('\n');
    for(const other of gallery.querySelectorAll('[data-gh-art]'))other.setAttribute('aria-pressed',String(other===button));
    gallery.querySelector('[data-gh-load]').textContent='LOAD "'+button.textContent+'",8,1';el.setAttribute('aria-label',button.textContent+' 的 ASCII 图形');
    run(lines.length,40,i=>{el.textContent=lines.slice(0,i).join('\n');},()=>{el.textContent=pictures[index];});
  });
  for(const button of gallery.querySelectorAll('[data-gh-theme]'))button.addEventListener('click',()=>{
    gallery.dataset.ghTheme=button.dataset.ghTheme;
    for(const other of gallery.querySelectorAll('[data-gh-theme]'))other.setAttribute('aria-pressed',String(other===button));
  });
  gallery.querySelector('[data-gh-skip]').addEventListener('click',finish);
  return {finish,replay};
}
