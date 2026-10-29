(() => {
  for(const gallery of document.querySelectorAll('.design-gallery')){
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const pause=gallery.querySelector('[data-demo-pause]');
    const status=gallery.querySelector('[data-demo-motion-status]');
    const writers=new Map();let paused=false;
    const moving=()=>!paused&&!reduced.matches;
    const ghost=initGhostGallery(gallery,moving);
    function finish(writer){clearTimeout(writer.timer);writer.el.textContent=writer.text;writer.el.closest('.gal-dialogue-box').dataset.typing='false';}
    function type(writer){
      clearTimeout(writer.timer);
      const box=writer.el.closest('.gal-dialogue-box');box.querySelector('.demo-sr-only').textContent=writer.text;
      if(!moving()){finish(writer);return;}
      writer.el.textContent='';box.dataset.typing='true';let count=0;
      const characters=Array.from(writer.text);
      function step(){if(!moving()){finish(writer);return;}count++;writer.el.textContent=characters.slice(0,count).join('');if(count<characters.length)writer.timer=setTimeout(step,Number(gallery.dataset.textMs));else box.dataset.typing='false';}
      writer.timer=setTimeout(step,Number(gallery.dataset.textMs));
    }
    function replay(element){
      element.classList.remove('is-demo-replaying');
      if(!moving())return;
      // A layout read separates the old and new animation, including repeated clicks.
      void element.offsetWidth;element.classList.add('is-demo-replaying');
    }
    function syncMotion(){
      gallery.dataset.motion=reduced.matches?'reduced':paused?'paused':'live';
      if(!moving())gallery.classList.remove('qq-replaying');
      pause.disabled=reduced.matches;pause.setAttribute('aria-pressed',String(paused));
      pause.textContent=reduced.matches?'系统已减少动效':paused?'启用动效':'暂停动效';
      status.textContent=reduced.matches?'已遵循系统的减少动态效果偏好，文字完整显示。':paused?'动效已暂停，文字完整显示。':'样张动效已启用；重播、选择和浮层均只影响本页示意。';
      if(!moving()&&ghost)ghost.finish();
      if(!moving())for(const writer of writers.values())finish(writer);
    }
    for(const el of gallery.querySelectorAll('[data-demo-typewriter]'))writers.set(el,{el,text:el.dataset.fullText,initial:el.dataset.fullText,timer:null});
    pause.addEventListener('click',()=>{paused=!paused;syncMotion();});
    reduced.addEventListener('change',syncMotion);syncMotion();
    function replayAll(){
      if(ghost)ghost.replay();
      if(gallery.dataset.galleryStyle==='qzone'&&moving()){gallery.classList.remove('qq-replaying');void gallery.offsetWidth;gallery.classList.add('qq-replaying');}
      if(moving())for(const animation of gallery.getAnimations({subtree:true}))if(typeof animation.animationName==='string')animation.currentTime=0;
      for(const el of gallery.querySelectorAll('.demo-enter,.gal-paper'))replay(el);
      for(const writer of writers.values())type(writer);
      if(!moving())status.textContent='当前使用静态展示；启用动效后可重播。';
    }
    gallery.querySelector('[data-demo-replay]').addEventListener('click',replayAll);
    for(const button of gallery.querySelectorAll('[data-demo-skip]'))button.addEventListener('click',()=>{for(const writer of writers.values())finish(writer);});
    for(const button of gallery.querySelectorAll('[data-demo-next]'))button.addEventListener('click',()=>{
      for(const writer of writers.values()){writer.text=writer.text===writer.initial?'「不必急着翻页，故事也可以在这里停留片刻。」':writer.initial;type(writer);}
    });
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        if(writers.has(entry.target))type(writers.get(entry.target));else replay(entry.target);
        observer.unobserve(entry.target);
      }
    },{threshold:.15});
    for(const el of gallery.querySelectorAll('[data-demo-typewriter],.demo-enter'))observer.observe(el);
    for(const button of gallery.querySelectorAll('[data-demo-replay-dialogue]'))button.addEventListener('click',()=>{
      const example=gallery.querySelector('[data-design-sample=dialogue]');example.scrollIntoView({block:'start',behavior:moving()?'smooth':'instant'});
      for(const el of example.querySelectorAll('.demo-enter'))replay(el);for(const writer of writers.values())type(writer);
    });
    for(const choices of gallery.querySelectorAll('.gal-choice-group')){
      const buttons=Array.from(choices.querySelectorAll('[data-demo-choice]'));
      for(const button of buttons)button.addEventListener('click',()=>{for(const other of buttons)other.setAttribute('aria-pressed',String(other===button));choices.querySelector('[data-demo-choice-result]').textContent='示意回应：'+button.textContent+'。';});
      choices.addEventListener('keydown',event=>{
        if(!['ArrowDown','ArrowUp'].includes(event.key))return;
        const index=buttons.indexOf(document.activeElement);if(index<0)return;
        event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
      });
    }
    for(const menu of gallery.querySelectorAll('.gal-menu'))menu.addEventListener('keydown',event=>{
      if(!['ArrowDown','ArrowUp'].includes(event.key))return;
      const buttons=Array.from(menu.querySelectorAll('button:not(:disabled)')),index=buttons.indexOf(document.activeElement);
      if(index<0)return;event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
    });
    for(const button of gallery.querySelectorAll('[data-demo-cg]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-demo-cg]'))other.setAttribute('aria-pressed',String(other===button));
      for(const slide of gallery.querySelectorAll('[data-demo-cg-slide]')){const active=slide.dataset.demoCgSlide===button.dataset.demoCg;slide.dataset.active=String(active);slide.setAttribute('aria-hidden',String(!active));}
    });
    const chapterTitles=['把星光写进序章','沿着月光继续走','把回声留给明天'],chapterLabels=['序章 · 相遇','第一章 · 月光','第二章 · 回声'];
    for(const button of gallery.querySelectorAll('[data-demo-chapter]'))button.addEventListener('click',()=>{
      const index=Number(button.dataset.demoChapter);for(const other of gallery.querySelectorAll('[data-demo-chapter]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-demo-chapter-title]').textContent=chapterTitles[index];gallery.querySelector('[data-demo-chapter-label]').textContent=chapterLabels[index];replay(gallery.querySelector('.gal-paper'));
    });
    for(const button of gallery.querySelectorAll('[data-demo-theme]'))button.addEventListener('click',()=>{
      gallery.dataset.demoTheme=button.dataset.demoTheme;for(const other of gallery.querySelectorAll('[data-demo-theme]'))other.setAttribute('aria-pressed',String(other===button));
    });
    for(const button of gallery.querySelectorAll('[data-minimal-element]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-minimal-element]'))other.setAttribute('aria-pressed',String(other===button));gallery.querySelector('[data-minimal-element-title]').textContent='元素 '+button.dataset.minimalElement;
    });
    for(const button of gallery.querySelectorAll('[data-minimal-compare]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-minimal-compare]'))other.setAttribute('aria-pressed',String(other===button));gallery.querySelector('[data-minimal-compare-result]').textContent='当前示意：构图 '+button.dataset.minimalCompare+'。两种形式不代表业务优先级。';
    });
    for(const button of gallery.querySelectorAll('[data-minimal-transition]'))button.addEventListener('click',()=>{
      const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));gallery.querySelector('[data-minimal-motion]').classList.toggle('is-highlighted',active);gallery.querySelector('[data-minimal-motion-label]').textContent=active?'强调呈现':'默认呈现';
    });
    for(const button of gallery.querySelectorAll('[data-demo-replay-transition]'))button.addEventListener('click',()=>replay(gallery.querySelector('[data-minimal-motion]')));
    const qqHome=gallery.querySelector('.qq-home');
    if(qqHome)qqHome.addEventListener('animationend',()=>gallery.classList.remove('qq-replaying'));
    for(const button of gallery.querySelectorAll('[data-qq-photo]'))button.addEventListener('click',()=>{
      const label=button.lastElementChild?button.lastElementChild.textContent:button.textContent;
      const art=gallery.querySelector('[data-qq-art]');art.dataset.qqArt=button.dataset.qqPhoto;art.setAttribute('aria-label',label+' / 原创图形');
      gallery.querySelector('[data-qq-caption]').textContent=label+' · 原创 SVG 图形';
      for(const other of gallery.querySelectorAll('[data-qq-photo]'))other.setAttribute('aria-pressed',String(other===button));
    });
    for(const button of gallery.querySelectorAll('[data-qq-player]'))button.addEventListener('click',()=>{
      const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));
      const console=button.closest('.qx-boombox');if(console)console.dataset.display=active?'active':'idle';
      button.textContent=active?'Ⅱ 返回静止展示态':'▷ 切换播放展示态';
      gallery.querySelector('[data-qq-player-status]').textContent=active?'当前：播放外观展示 · 无音频':'当前：静止展示 · 无音频';
    });
    for(const button of gallery.querySelectorAll('[data-cyber-toggle]'))button.addEventListener('click',()=>{
      const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));gallery.querySelector('[data-cyber-result]').textContent=active?'当前呈现：强调状态':'当前呈现：默认状态';
    });
    for(const button of gallery.querySelectorAll('[data-j3-object]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-j3-object]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-j3-object-name]').textContent=button.dataset.j3Name;
      gallery.querySelector('[data-j3-object-copy]').textContent=button.dataset.j3Copy;
      gallery.querySelector('[data-j3-object-note]').textContent=button.dataset.j3Note;
    });
    for(const button of gallery.querySelectorAll('[data-j3-letter-note]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-j3-letter-note]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-j3-note-status]').textContent='当前纸条：'+button.dataset.j3LetterNote;
      gallery.querySelector('[data-j3-note-preview]').textContent=button.dataset.j3LetterNote;
    });
    for(const button of gallery.querySelectorAll('[data-aj-line]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-aj-line]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-aj-line-name]').textContent=button.dataset.ajSpeaker;
      gallery.querySelector('[data-aj-line-text]').textContent=button.dataset.ajCopy;
    });
    for(const button of gallery.querySelectorAll('[data-aj-panel]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-aj-panel]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-aj-art]').dataset.ajArt=button.dataset.ajPanel;
      gallery.querySelector('[data-aj-caption]').textContent=button.dataset.ajCaption;
      gallery.querySelector('[data-aj-caption-note]').textContent=button.dataset.ajNote;
    });
    for(const button of gallery.querySelectorAll('[data-aj-toggle]'))button.addEventListener('click',()=>{
      const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));
      gallery.dataset.ajTone=active?'hot':'soft';
      gallery.querySelector('[data-aj-tone-result]').textContent=active?'当前：荧光粉重音 · 高刺激':'当前：灰粉基底 · 酒红重音';
    });
    for(const button of gallery.querySelectorAll('[data-y2-line]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-y2-line]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-y2-line-name]').textContent=button.dataset.y2Speaker;
      gallery.querySelector('[data-y2-line-text]').textContent=button.dataset.y2Copy;
    });
    for(const button of gallery.querySelectorAll('[data-y2-icon]'))button.addEventListener('click',()=>{
      for(const other of gallery.querySelectorAll('[data-y2-icon]'))other.setAttribute('aria-pressed',String(other===button));
      gallery.querySelector('[data-y2-preview]').dataset.y2Preview=button.dataset.y2Icon;
      gallery.querySelector('[data-y2-file-title]').textContent=button.dataset.y2Title;
      gallery.querySelector('[data-y2-file-note]').textContent=button.dataset.y2Note;
      gallery.querySelector('[data-y2-file-path]').textContent=button.dataset.y2Path;
    });
    for(const button of gallery.querySelectorAll('[data-y2-toggle]'))button.addEventListener('click',()=>{
      const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));
      gallery.dataset.y2Mode=active?'yandere':'sugar';
      gallery.querySelector('[data-y2-mode-result]').textContent=active?'当前：病娇模式 · 心跳过热':'当前：糖衣模式 · 甜度正常';
    });
    for(const button of gallery.querySelectorAll('[data-demo-open]'))button.addEventListener('click',()=>{const dialog=document.getElementById(button.dataset.demoOpen);if(!dialog.open)dialog.showModal();});
    for(const button of gallery.querySelectorAll('[data-demo-close]'))button.addEventListener('click',()=>button.closest('dialog').close());
    window.addEventListener('pagehide',()=>{if(ghost)ghost.finish();for(const writer of writers.values())finish(writer);});
  }
})();
