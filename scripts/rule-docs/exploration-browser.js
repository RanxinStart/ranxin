(() => {
  const workspace=document.getElementById('explore');
  if(!workspace)return;
  const search=document.getElementById('explore-search');
  const topics=Array.from(workspace.querySelectorAll('[data-explore-search]'));
  const groups=Array.from(workspace.querySelectorAll('[data-explore-filter]'));
  const status=document.getElementById('explore-copy-status');
  let group='',statusTimer;
  function filter() {
    const terms=search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let count=0;
    for(const topic of topics){
      topic.hidden=Boolean(group&&topic.dataset.exploreGroup!==group)||!terms.every(term=>topic.dataset.exploreSearch.includes(term));
      if(!topic.hidden)count++;
    }
    for(const button of groups)button.setAttribute('aria-pressed',String(button.dataset.exploreFilter===group));
    const selected=groups.find(button=>button.dataset.exploreFilter===group);
    document.getElementById('explore-group-context').textContent=selected&&selected.dataset.exploreContext||'先看看有哪些可能，再选择值得深入的方向。';
    document.getElementById('explore-count').textContent=count+' 个方向';
    document.getElementById('explore-empty').hidden=count>0;
  }
  for(const button of groups)button.addEventListener('click',()=>{group=button.dataset.exploreFilter;filter();});
  search.addEventListener('input',filter);
  workspace.querySelector('[data-explore-reset]').addEventListener('click',()=>{group='';search.value='';filter();search.focus();});
  function reveal(element) {
    for(let parent=element.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  }
  async function copy(button) {
    const prompt=document.getElementById(button.dataset.copyPrompt);
    const label=button.dataset.copyLabel||(button.dataset.copyLabel=button.textContent);
    clearTimeout(statusTimer);
    button.disabled=true;status.hidden=false;status.textContent='正在复制调研提示词…';
    let copied=false;
    try{if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(prompt.textContent);copied=true;}}catch{}
    if(!copied){
      reveal(prompt);prompt.focus({preventScroll:true});
      const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(prompt);selection.removeAllRanges();selection.addRange(range);
      try{copied=document.execCommand('copy');}catch{}
      if(copied)selection.removeAllRanges();else prompt.scrollIntoView({block:'center'});
    }
    button.disabled=false;
    if(copied){
      button.textContent='已复制';status.textContent='已复制完整提示词。粘贴给 AI 开始调研，候选方向尚未写入规则。';
      setTimeout(()=>{button.textContent=label;},2200);
      statusTimer=setTimeout(()=>{status.hidden=true;},6000);
    }else status.textContent='浏览器未允许自动复制，完整提示词已选中，请按 Ctrl+C 或 ⌘C 复制。';
  }
  for(const button of workspace.querySelectorAll('[data-copy-prompt]'))button.addEventListener('click',()=>copy(button));
  function locate() {
    let id;try{id=decodeURIComponent(location.hash.slice(1));}catch{return;}
    if(!id.startsWith('explore-'))return;
    const target=document.getElementById(id);
    if(!target)return;
    if(target.matches('[data-explore-group]')){
      if(target.hidden){group=target.dataset.exploreGroup;search.value='';filter();}
      target.querySelector('.explore-detail').open=true;
    }else if(target.matches('[data-explore-filter]')){
      group=target.dataset.exploreFilter;search.value='';filter();
      workspace.scrollIntoView({block:'start'});return;
    }
    requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
  }
  window.addEventListener('hashchange',locate);
  filter();locate();
})();
