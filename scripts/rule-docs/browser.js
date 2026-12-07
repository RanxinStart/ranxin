(() => {
  const dialog=document.getElementById('rule-directory');
  const directoryLink=document.querySelector('[data-directory-link]');
  function locateContentAnchor() {
    if(!location.hash)return;
    let id;try{id=decodeURIComponent(location.hash.slice(1));}catch{return;}
    if(id==='directory'||id.startsWith('catalog-'))return;
    const target=document.getElementById(id);
    if(!target)return;
    if(target.tagName==='DETAILS')target.open=true;
    for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
    requestAnimationFrame(()=>target.scrollIntoView({block:'start',behavior:'instant'}));
  }
  if(!dialog){
    document.addEventListener('keydown',event=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&directoryLink){event.preventDefault();location.href=directoryLink.href;}
    });
    window.addEventListener('hashchange',locateContentAnchor);
    locateContentAnchor();
    return;
  }
  const search=document.getElementById('directory-search');
  const rows=Array.from(dialog.querySelectorAll('[data-search]'));
  const groups=Array.from(dialog.querySelectorAll('[data-category-group]'));
  const categoryButtons=Array.from(dialog.querySelectorAll('button[data-category]'));
  const results=document.getElementById('directory-results');
  let category='',rootCategory='';

  function filter() {
    const terms=search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let count=0,versions=0;
    for(const row of rows){
      const belongs=!category||row.dataset.categoryIds.split(' ').includes(category);
      row.hidden=!belongs||!terms.every(term=>row.dataset.search.includes(term));
      if(!row.hidden){count++;versions+=Number(row.dataset.versionCount);}
      const history=row.querySelector('.directory-versions');
      if(history)history.open=!row.hidden&&terms.some(term=>term==='历史'||term==='备用');
    }
    for(const group of groups){
      const visible=Array.from(group.querySelectorAll('[data-search]')).filter(row=>!row.hidden).length;
      group.hidden=visible===0;
      group.querySelector('.directory-group-count').textContent=visible;
    }
    for(const button of categoryButtons){
      const active=button.closest('.directory-categories')?button.dataset.category===rootCategory:button.dataset.category===category;
      button.setAttribute('aria-pressed',String(active));
    }
    for(const topics of dialog.querySelectorAll('[data-subcategory-root]'))topics.hidden=topics.dataset.subcategoryRoot!==rootCategory||!topics.children.length;
    document.getElementById('directory-all').setAttribute('aria-pressed',String(!category));
    const selected=categoryButtons.find(button=>button.dataset.category===category);
    const scope=selected?(selected.dataset.categoryPath||selected.dataset.categoryTitle):'全部分类';
    document.getElementById('directory-scope').textContent=scope+(terms.length?' · 搜索结果':'');
    const context=document.getElementById('directory-scope-context');
    context.textContent=selected&&selected.dataset.categoryDescription||'';
    context.hidden=!context.textContent;
    document.getElementById('directory-count').textContent=count+' 份文档 · '+versions+' 个版本';
    document.getElementById('directory-empty').hidden=count>0;
  }
  function choose(id) {
    const button=categoryButtons.find(button=>button.dataset.category===id);
    category=button?button.dataset.category:'';
    rootCategory=button?button.dataset.rootCategory:'';
    filter();results.scrollTop=0;
  }
  function open(){if(!dialog.open)dialog.showModal();search.focus();filter();}
  document.getElementById('open-directory').addEventListener('click',open);
  document.getElementById('close-directory').addEventListener('click',()=>dialog.close());
  for(const button of dialog.querySelectorAll('[data-category]'))button.addEventListener('click',event=>{event.preventDefault();choose(button.dataset.category);});
  document.getElementById('directory-all').addEventListener('click',()=>choose(''));
  document.getElementById('directory-reset').addEventListener('click',()=>{search.value='';choose('');search.focus();});
  search.addEventListener('input',()=>{filter();results.scrollTop=0;});
  search.addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      const first=rows.find(row=>!row.hidden);
      if(first)first.querySelector('[data-document-link]').click();
    }
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&dialog.open){event.preventDefault();dialog.close();return;}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();open();}
  });
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  function locate() {
    if(!location.hash)return;
    let id;try{id=decodeURIComponent(location.hash.slice(1));}catch{return;}
    if(id==='directory'||id.startsWith('catalog-')){
      choose(id.startsWith('catalog-')?id.slice(8):'');open();return;
    }
    locateContentAnchor();
  }
  window.addEventListener('hashchange',locate);
  locate();
  if(document.documentElement.dataset.kind==='index')open();
})();
