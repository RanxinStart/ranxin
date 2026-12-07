const decode=value=>value.replace(/&(?:amp|quot|apos|lt|gt|#39);/g,entity=>({'&amp;':'&','&quot;':'"','&apos;':"'",'&#39;':"'",'&lt;':'<','&gt;':'>'}[entity]));
function anchorIds(html){return [...html.matchAll(/<[a-z][^>]*\sid="([^"]+)"/gi)].map(match=>decode(match[1]));}

function validateNavigation(pages,{documentIds,historyTargets=[],explorationDocument,categoryIds=[]},readTarget) {
  const allowed=new Set([...pages.keys(),...historyTargets]);
  const cache=new Map(pages),ids=new Map();let links=0;
  const get=file=>{if(!cache.has(file))cache.set(file,readTarget(file));return cache.get(file);};
  function anchors(file){
    if(!ids.has(file)){
      const values=anchorIds(get(file));
      if(new Set(values).size!==values.length)throw new Error('Duplicate HTML anchor: '+file);
      ids.set(file,new Set(values));
    }return ids.get(file);
  }
  const routes=new Set(['directory',...categoryIds.map(id=>'catalog-'+id)]);
  for(const [file,html] of pages){
    anchors(file);
    const cards=[...html.matchAll(/\sdata-document="([^"]+)"/g)].map(match=>decode(match[1]));
    if(file==='docs/rules/html/index.html'){
      if(cards.length!==documentIds.length||documentIds.some(id=>cards.filter(value=>value===id).length!==1))throw new Error('Directory omits or duplicates a registered document: '+file);
    }else if(cards.length)throw new Error('Document page duplicates the central directory: '+file);
    const hrefs=[...html.matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map(match=>decode(match[1]));
    let hasExploration=false;
    for(const href of hrefs){
      if(/^[a-z][a-z0-9+.-]*:/i.test(href)||href.startsWith('//'))continue;
      let url,target,fragment;
      try{url=new URL(href,'https://rule-docs.invalid/'+file);target=decodeURIComponent(url.pathname.slice(1));fragment=decodeURIComponent(url.hash.slice(1));}
      catch{throw new Error('Invalid local HTML link: '+file+' -> '+href);}
      if(!allowed.has(target))throw new Error('HTML link has no registered output: '+file+' -> '+href);
      get(target);
      if(fragment&&!anchors(target).has(fragment)&&!(pages.has(target)&&routes.has(fragment)))throw new Error('Missing cross-page HTML anchor: '+file+' -> '+href);
      if(explorationDocument&&target==='docs/rules/html/'+explorationDocument+'.html'&&fragment==='explore')hasExploration=true;
      links++;
    }
    if(explorationDocument&&!hasExploration)throw new Error('Exploration entry missing from latest page: '+file);
  }
  return links;
}
module.exports={anchorIds,validateNavigation};
