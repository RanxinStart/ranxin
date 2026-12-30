#!/usr/bin/env bun
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const http=require('node:http');
const {execFileSync}=require('node:child_process');
const {createRenderer}=require('./rule-docs/render');
const {classify}=require('./rule-docs/catalog');
const {validateExploration}=require('./rule-docs/exploration');
const {validateAssociations}=require('./rule-docs/associations');
const {validateNavigation}=require('./rule-docs/navigation');
const {validateGallery,validateDesignReference}=require('./rule-docs/design-gallery');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const json=value=>JSON.stringify(value,null,2)+'\n';
function nextVersion(current,major=false){const [a,b]=current.split('.').map(Number);return major?(a+1)+'.0':a+'.'+(b+1);}
function safePath(root,relative) {
  if(typeof relative!=='string'||path.isAbsolute(relative)||relative.includes('\0'))throw new Error('Invalid project path');
  const target=path.resolve(root,relative);
  const inside=p=>{const r=path.relative(root,p);return r!== '..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r);};
  if(!inside(target))throw new Error('Path leaves project: '+relative);
  let existing=target;while(!fs.existsSync(existing))existing=path.dirname(existing);
  if(!inside(fs.realpathSync(existing)))throw new Error('Symlink leaves project: '+relative);
  if(fs.existsSync(target)&&fs.lstatSync(target).isSymbolicLink())throw new Error('Refusing symlink: '+relative);
  return target;
}
function discover(root) {
  let files;
  try {files=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard','--','AGENTS.md','AGENTS.override.md','**/AGENTS.md','**/AGENTS.override.md','docs/**/*.md'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).split('\0').filter(Boolean);}
  catch {
    files=[];const skip=new Set(['.git','node_modules','target','dist','.venv','.mimocode']);
    function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(skip.has(e.name)||e.isSymbolicLink())continue;const p=path.join(dir,e.name),rel=path.relative(root,p).replace(/\\/g,'/');if(e.isDirectory())walk(p);else if(/^AGENTS(?:\.override)?\.md$/.test(e.name)||(rel.startsWith('docs/')&&rel.endsWith('.md')))files.push(rel);}}
    walk(root);
  }
  return files.filter(f=>!f.startsWith('docs/rules/history/')&&!f.includes('/node_modules/'));
}
function readInputs(root) {
  const read=relative=>fs.readFileSync(safePath(root,relative),'utf8');
  const catalogText=read('docs/rules/catalog.json');
  const catalog=JSON.parse(catalogText),visuals=JSON.parse(read('docs/rules/visuals.json'));
  const stateFile=safePath(root,'docs/rules/state.json');
  const knownState=fs.existsSync(stateFile)?JSON.parse(fs.readFileSync(stateFile,'utf8')):null;
  if(catalog.schemaVersion!==1||!Array.isArray(catalog.documents)||!catalog.documents.length)throw new Error('Invalid rule catalog');
  if(knownState&&knownState.associationPolicy===1&&catalog.associationPolicy!==1)throw new Error('Cannot silently disable established document association checks');
  if(knownState&&knownState.designPresentationPolicy===1&&catalog.designPresentationPolicy!==1)throw new Error('Cannot silently disable established design presentation checks');
  if(catalog.designPresentationPolicy!==undefined&&catalog.designPresentationPolicy!==1)throw new Error('Unknown design presentation policy');
  classify(catalog);
  const ids=new Set(),sources=new Set();
  function visualFor(key,source) {
    if(!source.endsWith('.md'))throw new Error('Rule source must be Markdown: '+source);
    const text=read(source),v=visuals[key];let sourceHash=hash(text);
    if(!v)throw new Error(source+': semantic visualization is missing or stale; review the full Markdown and update its visual, not only the hash');
    if(v.reviewedSourceHash!==sourceHash){
      const lf=text.replace(/\r\n?/g,'\n');
      if(![hash(lf),hash(lf.replace(/\n/g,'\r\n'))].includes(v.reviewedSourceHash))throw new Error(source+': semantic visualization is missing or stale; review the full Markdown and update its visual, not only the hash');
      sourceHash=v.reviewedSourceHash;
    }
    if(!['rule','design','reference','preference','local','workflow','exploration'].includes(v.kind)||!v.intro||!Array.isArray(v.sections)||v.sections.length<2)throw new Error(key+': visual needs a kind, an introduction and at least two semantic sections');
    const anchors=new Set(['source','related-topics']);
    if(v.kind==='design'){
      if(v.flavor&&!['legacy','current'].includes(v.flavor))throw new Error(key+': invalid design flavor');
      if(!v.design||!Array.isArray(v.design.palette)||v.design.palette.length<3||!Array.isArray(v.design.typography)||!v.design.typography.length)throw new Error(key+': design needs palette and typography');
      if(v.design.layout!==undefined&&!['workbench','grid-layout','research-report','cyberpunk','hacker','qzone','anime-jirai-comic','anime-choten-y2k','anime-qmo-game-ui'].includes(v.design.layout))throw new Error(key+': invalid design layout');
      if(v.design.layout==='workbench'&&!v.design.gallery&&(!Array.isArray(v.design.workflow)||v.design.workflow.length<2||!Array.isArray(v.design.views)||!v.design.views.length))throw new Error(key+': workbench design needs workflow and views');
      for(const c of v.design.palette)if(!/^#[0-9a-f]{6}$/i.test(c.value))throw new Error(key+': invalid palette value');
      for(const a of ['design-preview','palette','typography'])anchors.add(a);
      for(const a of validateGallery(v.design))anchors.add(a);
    }
    if(v.kind==='exploration')for(const anchor of validateExploration(v.exploration,new Set(catalog.documents.map(d=>d.id))))anchors.add(anchor);
    for(const s of v.sections){if(!/^[a-z][a-z0-9-]*$/.test(s.id)||anchors.has(s.id)||!s.title||!Array.isArray(s.items)||!s.items.length||!['flow','layers','compare','conditions','commands','principles','studio'].includes(s.type))throw new Error(key+': invalid visual section '+s.id);anchors.add(s.id);}
    return {text,visual:v,sourceHash,visualHash:hash(JSON.stringify(v))};
  }
  const inputs=new Map();
  for(const d of catalog.documents){
    if(!/^[a-z][a-z0-9-]*$/.test(d.id)||ids.has(d.id)||!d.title||!d.category||!d.status||typeof d.enabled!=='boolean'||sources.has(d.source))throw new Error('Invalid/duplicate document: '+d.id);
    ids.add(d.id);sources.add(d.source);
    const input=visualFor(d.id,d.source);input.imports=[];
    if(input.visual.kind==='design'&&catalog.designPresentationPolicy===1){validateGallery(input.visual.design,true);validateDesignReference(d,input.text,input.visual);}
    for(const old of d.imports||[]){
      if(sources.has(old.source)||!/^[1-9]\d*\.\d+$/.test(old.version))throw new Error('Invalid legacy import for '+d.id);
      sources.add(old.source);input.imports.push({...old,...visualFor(old.visual,old.source)});
    }
    if(d.initialVersion&&!/^[1-9]\d*\.\d+$/.test(d.initialVersion))throw new Error('Invalid initial version');
    inputs.set(d.id,input);
  }
  if(catalog.explorationDocument&&(!inputs.has(catalog.explorationDocument)||inputs.get(catalog.explorationDocument).visual.kind!=='exploration'))throw new Error('Exploration entry must reference an exploration document');
  for(const f of discover(root))if(!sources.has(f))throw new Error('Markdown has no registered Vue visual: '+f);
  const associations=validateAssociations(catalog,inputs);
  return {catalog,inputs,associations,catalogHash:hash(catalogText)};
}
function readState(root,required) {
  const p=safePath(root,'docs/rules/state.json');
  if(!fs.existsSync(p)){if(required)throw new Error('Rule versions have not been synchronized');return {schemaVersion:1,documents:{}};}
  const state=JSON.parse(fs.readFileSync(p,'utf8'));
  if(state.schemaVersion!==1||!state.documents)throw new Error('Invalid rule version state');
  return state;
}
function verifyHistory(root,state) {
  for(const [id,d] of Object.entries(state.documents))for(const r of d.history){
    if(!/^[1-9]\d*\.\d+$/.test(r.version))throw new Error('Invalid historical version: '+id);
    const records=[[r.md,r.mdHash||r.sourceHash],[r.visual,r.snapshotVisualHash]];
    if(r.html)records.push([r.html,r.htmlHash]);
    for(const [file,expected] of records){
      const p=safePath(root,file);
      if(!fs.existsSync(p)||hash(fs.readFileSync(p))!==expected)throw new Error('Immutable history missing or changed: '+file);
    }
  }
}
function record(version,input,source) {
  return {version,source,sourceHash:input.sourceHash,mdHash:hash(input.text),visualHash:input.visualHash,createdAt:new Date().toISOString()};
}
function assignPaths(id,r,includeHtml=true) {
  const base='docs/rules/history/'+id+'/'+r.version;
  return includeHtml?{...r,md:base+'.md',html:base+'.html',visual:base+'.visual.json'}:{...r,md:base+'.md',visual:base+'.visual.json'};
}
function context(catalog,state,inputs) {
  const rows=[],classification=classify(catalog);
  for(const doc of catalog.documents){
    const d=state.documents[doc.id],current=d.history.find(r=>r.version===d.currentVersion);
    const category=classification.byDocument.get(doc.id);
    rows.push({id:doc.id,...category,title:doc.title,source:doc.source,purpose:doc.purpose,status:doc.enabled?doc.status:'停用',version:current.version,topics:doc.associations&&doc.associations.topics,output:'docs/rules/html/'+doc.id+'.html',history:d.history.filter(r=>r.version!==d.currentVersion).slice().reverse()});
  }return {rows,categories:classification.tree,states:state.documents,associationPolicy:catalog.associationPolicy,explorationDocument:catalog.explorationDocument,explorationTopics:catalog.explorationDocument?inputs.get(catalog.explorationDocument).visual.exploration.topics:[]};
}
function atomicWrite(root,relative,content,immutable=false) {
  const p=safePath(root,relative);
  if(fs.existsSync(p)){
    const actual=fs.readFileSync(p);if(actual.equals(Buffer.from(content)))return false;
    if(immutable)throw new Error('Refusing to overwrite historical snapshot: '+relative);
  }
  fs.mkdirSync(path.dirname(p),{recursive:true});
  const temp=p+'.tmp-'+crypto.randomBytes(5).toString('hex');
  try{fs.writeFileSync(temp,content,{flag:'wx'});fs.renameSync(temp,p);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
  return true;
}
function syncInternal(root,majorIds=[],{includeHtml=false}={}) {
  const {catalog,inputs,catalogHash}=readInputs(root);
  const state=readState(root,false);verifyHistory(root,state);
  for(const id of majorIds)if(!inputs.has(id))throw new Error('Unknown major-version document: '+id);
  const pending=[],updates=[];
  for(const doc of catalog.documents){
    const input=inputs.get(doc.id);
    const d=state.documents[doc.id]||{currentVersion:null,history:[]};state.documents[doc.id]=d;
    for(const old of input.imports){
      const previous=d.history.find(r=>r.source===old.source);
      if(previous){if(previous.sourceHash!==old.sourceHash)throw new Error('Historical source changed; restore/branch explicitly: '+old.source);continue;}
      if(d.history.some(r=>r.version===old.version))throw new Error('Legacy version collision: '+doc.id);
      const r=assignPaths(doc.id,record(old.version,old,old.source),includeHtml);d.history.push(r);
      pending.push({doc:{...doc,source:old.source},input:old,r});
    }
    const old=d.history.find(r=>r.version===d.currentVersion);
    const changed=!old||old.sourceHash!==input.sourceHash||old.visualHash!==input.visualHash;
    if(majorIds.includes(doc.id)&&!changed)throw new Error('No semantic/source change to justify a major version: '+doc.id);
    if(changed){
      const version=old?nextVersion(old.version,majorIds.includes(doc.id)):(doc.initialVersion||'1.0');
      if(d.history.some(r=>r.version===version))throw new Error('Version already exists: '+doc.id+' '+version);
      const r=assignPaths(doc.id,record(version,input,doc.source),includeHtml);d.history.push(r);d.currentVersion=version;
      pending.push({doc,input,r});updates.push(doc.id+' → '+version);
    }
  }
  state.catalogHash=catalogHash;
  if(catalog.associationPolicy!==undefined)state.associationPolicy=catalog.associationPolicy;
  if(catalog.designPresentationPolicy!==undefined)state.designPresentationPolicy=catalog.designPresentationPolicy;
  const renderer=includeHtml?createRenderer():null,ctx=includeHtml?context(catalog,state,inputs):null,writes=[];
  for(const {doc,input,r} of pending){
    const visual=json(input.visual);r.snapshotVisualHash=hash(visual);
    writes.push([r.md,input.text,true],[r.visual,visual,true]);
    if(includeHtml){
      const html=renderer.render(doc,input.visual,input.text,r,ctx,r.html,true);
      r.htmlHash=hash(html);
      writes.push([r.html,html,true]);
    }
  }
  if(includeHtml){
    for(const doc of catalog.documents){
      const d=state.documents[doc.id],r=d.history.find(v=>v.version===d.currentVersion),input=inputs.get(doc.id);
      writes.push(['docs/rules/html/'+doc.id+'.html',renderer.render(doc,input.visual,input.text,r,ctx,'docs/rules/html/'+doc.id+'.html'),false]);
    }
    writes.push(['docs/rules/html/index.html',renderer.index(ctx),false]);
  }
  for(const [file,content,immutable] of writes){
    if(immutable&&fs.existsSync(safePath(root,file))&&!fs.readFileSync(safePath(root,file)).equals(Buffer.from(content)))throw new Error('Historical collision before writing: '+file);
  }
  let changedFiles=0;for(const w of writes)if(atomicWrite(root,...w))changedFiles++;
  if(atomicWrite(root,'docs/rules/state.json',json(state)))changedFiles++;
  console.log(updates.length?'Rule versions: '+updates.join(', '):'No document version changes.');
  console.log((includeHtml?'Rendered legacy HTML and ':'Synchronized Vue rule data/pages and ')+changedFiles+' files updated.');
}
function syncHtmlLegacy(root,majorIds=[]) {
  const lock=safePath(root,'docs/rules/.sync.lock');
  let handle;
  try{handle=fs.openSync(lock,'wx');}catch(error){if(error.code==='EEXIST')throw new Error('Another rule render owns docs/rules/.sync.lock; verify no render is running before removing a stale lock');throw error;}
  try{fs.writeFileSync(handle,String(process.pid));return syncInternal(root,majorIds,{includeHtml:true});}
  finally{fs.closeSync(handle);fs.unlinkSync(lock);}
}
function syncVue(root,majorIds=[]) {
  const lock=safePath(root,'docs/rules/.sync.lock');
  let handle;
  try{handle=fs.openSync(lock,'wx');}catch(error){if(error.code==='EEXIST')throw new Error('Another rule sync owns docs/rules/.sync.lock; verify no sync is running before removing a stale lock');throw error;}
  try{fs.writeFileSync(handle,String(process.pid));return syncCurrentRules(root,majorIds);}
  finally{fs.closeSync(handle);fs.unlinkSync(lock);}
}
function checkHtmlLegacy(root) {
  const {catalog,inputs,associations,catalogHash}=readInputs(root),state=readState(root,true);
  verifyHistory(root,state);
  if(state.catalogHash!==catalogHash)throw new Error('Rule catalog changed without regenerating HTML');
  const renderer=createRenderer(),ctx=context(catalog,state,inputs),pages=new Map();
  for(const doc of catalog.documents){
    const d=state.documents[doc.id];if(!d)throw new Error('No version for '+doc.id);
    const r=d.history.find(v=>v.version===d.currentVersion),input=inputs.get(doc.id);
    if(!r||r.sourceHash!==input.sourceHash||r.visualHash!==input.visualHash)throw new Error('Source/visual changed without a new HTML version: '+doc.id);
    for(const old of input.imports)if(!d.history.some(v=>v.source===old.source&&v.sourceHash===old.sourceHash))throw new Error('Legacy source differs from archive: '+old.source);
    const output='docs/rules/html/'+doc.id+'.html',expected=renderer.render(doc,input.visual,input.text,r,ctx,output),p=safePath(root,output);
    if(!fs.existsSync(p)||fs.readFileSync(p,'utf8')!==expected)throw new Error('Missing/stale latest HTML: '+output);
    pages.set(output,expected);
  }
  const index=safePath(root,'docs/rules/html/index.html');
  if(!fs.existsSync(index)||fs.readFileSync(index,'utf8')!==renderer.index(ctx))throw new Error('Missing/stale searchable catalog HTML');
  pages.set('docs/rules/html/index.html',fs.readFileSync(index,'utf8'));
  for(const file of fs.readdirSync(safePath(root,'docs/rules/html')))if(file.endsWith('.html')&&!pages.has('docs/rules/html/'+file))throw new Error('Orphan latest HTML has no registered document: '+file);
  const categories=classify(catalog);
  const historyTargets=Object.values(state.documents).flatMap(doc=>doc.history.map(r=>r.html));
  const links=validateNavigation(pages,{documentIds:catalog.documents.map(doc=>doc.id),historyTargets,explorationDocument:catalog.explorationDocument,categoryIds:[...categories.nodes.keys()]},file=>fs.readFileSync(safePath(root,file),'utf8'));
  if(associations.enabled)console.log('Rule associations OK: '+associations.documents+' reviewed documents, '+associations.edges+' topic links, '+associations.excluded+' explicit exclusions; '+links+' local HTML links/anchors verified.');
  console.log('Rule visuals OK: '+catalog.documents.length+' current documents, source/visual hashes, latest HTML and immutable history verified.');
}
function syncCurrentRules(root,majorIds) {
  const {catalog,inputs,catalogHash}=readInputs(root);
  const previous=readState(root,false);
  const major=new Set(majorIds);
  for(const id of major)if(!inputs.has(id))throw new Error('Unknown major-version document: '+id);

  const documents={};
  const updates=[];
  for(const doc of catalog.documents){
    const input=inputs.get(doc.id);
    const prior=previous.documents[doc.id];
    // Read the archived format during migration without resetting version numbers.
    const old=prior?.history ? prior.history.find(entry=>entry.version===prior.currentVersion) : prior;
    const changed=!old||old.source!==doc.source||old.sourceHash!==input.sourceHash||old.visualHash!==input.visualHash;
    if(major.has(doc.id)&&!changed)throw new Error('No semantic/source change to justify a major version: '+doc.id);
    const currentVersion=old
      ? (changed ? nextVersion(prior.currentVersion,major.has(doc.id)) : prior.currentVersion)
      : (doc.initialVersion||'1.0');
    documents[doc.id]={currentVersion,source:doc.source,sourceHash:input.sourceHash,visualHash:input.visualHash};
    if(changed)updates.push(doc.id+' → '+currentVersion);
  }

  const state={schemaVersion:1,documents,catalogHash};
  for(const key of ['associationPolicy','designPresentationPolicy']){
    if(catalog[key]!==undefined)state[key]=catalog[key];
  }
  atomicWrite(root,'docs/rules/state.json',json(state));
  console.log(updates.length?'Rule versions: '+updates.join(', '):'No document version changes.');
}

function checkVue(root) {
  const {catalog,inputs,associations,catalogHash}=readInputs(root),state=readState(root,true);
  if(state.catalogHash!==catalogHash)throw new Error('Rule catalog changed without synchronizing Vue rule data');
  if(Object.keys(state.documents).length!==catalog.documents.length)throw new Error('Rule version index differs from the catalog');
  for(const doc of catalog.documents){
    const current=state.documents[doc.id],input=inputs.get(doc.id);
    if(!current||current.history||!/^[1-9]\d*\.\d+$/.test(current.currentVersion)||current.source!==doc.source||current.sourceHash!==input.sourceHash||current.visualHash!==input.visualHash){
      throw new Error('Source/visual changed without synchronizing Vue rule data: '+doc.id);
    }
  }
  const requiredVueFiles=[
    'workbench/web/src/views/RuleLibraryView.vue',
    'workbench/web/src/components/rules/RuleDocumentView.vue',
    'workbench/web/src/components/rules/RuleSection.vue',
    'workbench/web/src/components/rules/RuleDesign.vue',
    'workbench/web/src/components/rules/RuleExploration.vue',
  ];
  for(const file of requiredVueFiles)if(!fs.existsSync(safePath(root,file)))throw new Error('Vue rules reader component is missing: '+file);
  if(associations.enabled)console.log('Rule associations OK: '+associations.documents+' reviewed documents, '+associations.edges+' topic links, '+associations.excluded+' explicit exclusions.');
  console.log('Vue rules OK: '+catalog.documents.length+' current documents and version records verified.');
}
function serve(root,port) {
  const base=safePath(root,'docs/rules');
  const server=http.createServer((req,res)=>{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    try{
      const url=new URL(req.url,'http://127.0.0.1'),rel=decodeURIComponent(url.pathname).replace(/^\/+/,'')||'html/index.html';
      if(!rel.startsWith('html/')&&!rel.startsWith('history/')){res.writeHead(404);res.end();return;}
      const p=safePath(base,rel);if(!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);res.end();return;}
      res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.json')?'application/json; charset=utf-8':p.endsWith('.png')?'image/png':p.endsWith('.jpg')||p.endsWith('.jpeg')?'image/jpeg':p.endsWith('.webp')?'image/webp':p.endsWith('.svg')?'image/svg+xml':'text/plain; charset=utf-8');
      if(req.method==='HEAD')res.end();else {const stream=fs.createReadStream(p);stream.on('error',()=>{if(!res.headersSent)res.writeHead(500);res.end();});stream.pipe(res);}
    }catch{res.writeHead(400);res.end();}
  });
  server.on('error',error=>{console.error(error.message);process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>console.log('Rules preview: http://127.0.0.1:'+server.address().port+'/html/index.html'));
  return server;
}
if(require.main===module){
  const args=process.argv.slice(2),command=args.shift()||'check';let root=path.resolve(__dirname,'..');const major=[];
  try{
    for(let i=0;i<args.length;i++){if(args[i]==='--root')root=path.resolve(args[++i]);else if(args[i]==='--major')major.push(args[++i]);else throw new Error('Unknown argument: '+args[i]);}
    root=fs.realpathSync(root);
    if(command==='sync')syncVue(root,major);
    else if(command==='check')checkVue(root);
    else throw new Error('Expected sync or check');
  }catch(error){console.error('Rule documents: '+error.message);process.exitCode=1;}
}
module.exports={sync:syncVue,check:checkVue,syncVue,checkVue,syncLegacy:syncHtmlLegacy,checkLegacy:checkHtmlLegacy,nextVersion,safePath,serve,discover};
