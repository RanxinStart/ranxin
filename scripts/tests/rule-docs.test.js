const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {syncLegacy:sync,checkLegacy:check,syncVue,checkVue,nextVersion,safePath,serve}=require('../rule-docs');
const {classify}=require('../rule-docs/catalog');
const {validateExploration,buildPrompt}=require('../rule-docs/exploration');
const {validateNavigation}=require('../rule-docs/navigation');
const {checkStaged}=require('../check-staged-ai-rules');
const {installHook}=require('../install-ai-rules-hook');
const {validateGallery}=require('../rule-docs/design-gallery');
const designGallery=require('../rule-docs/design-gallery');
const {execFileSync}=require('node:child_process');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');

test('illustrated design assets resolve in latest and historical pages and serve as images',async t=>{
  const f=galleryFixture(t,'anime-jirai-comic');
  const dir=path.join(f.root,'docs/rules/html/assets');fs.mkdirSync(dir,{recursive:true});
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5xkAAAAASUVORK5CYII=','base64');
  fs.writeFileSync(path.join(dir,'hero.png'),png);
  f.visuals.fixture.design.illustration='docs/rules/html/assets/hero.png';
  f.visuals.fixture.design.gallery.motion={description:'Single print reveal',transitionMs:180};
  f.review();sync(f.root);check(f.root);
  assert.match(fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8'),/src="assets\/hero.png"/);
  assert.match(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8'),/src="\.\.\/\.\.\/html\/assets\/hero.png"/);
  const server=serve(f.root,0);await new Promise(resolve=>server.listening?resolve():server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/html/assets/hero.png');
  assert.equal(res.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),png);
});

test('composition studio participates in document generation and escapes supplied prose',t=>{
  const f=fixture(t);
  f.visuals.fixture.sections.push({id:'creative-freedom',title:'Composition freedom',type:'studio',items:[{title:'<img src=x onerror=alert(1)>',body:'An editorial interpretation & its reading path.'},{title:'Broadcast',body:'A different spatial metaphor.'},{title:'Wall',body:'Fragments connected through material.'}]});
  f.review();sync(f.root);check(f.root);
  const html=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8');
  assert.match(html,/data-visual-type="studio"/);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html,/<img src=x onerror=/);
  const before=fs.readFileSync(path.join(f.root,'docs/rules/state.json'),'utf8');
  sync(f.root);assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/state.json'),'utf8'),before);
});
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'ranxin-rule-docs-'));
  t.after(()=>{const resolved=path.resolve(root),base=path.resolve(os.tmpdir());assert.equal(path.dirname(resolved),base);assert.ok(path.basename(resolved).startsWith('ranxin-rule-docs-'));fs.rmSync(resolved,{recursive:true,force:true});});
  fs.mkdirSync(path.join(root,'docs/rules'),{recursive:true});
  const source='# Test rule\n\n## Action\nKeep data.\n';
  const catalog={schemaVersion:1,documents:[{id:'fixture',source:'docs/rule.md',title:'Fixture rule',category:'Tests',purpose:'Verify the rule lifecycle',enabled:true,status:'启用'}]};
  const visuals={fixture:{kind:'rule',reviewedSourceHash:hash(source),intro:'Keep existing data safe.',sections:[{id:'flow',title:'Work',type:'flow',items:[{title:'Read',body:'Understand before changing'},{title:'Verify',body:'Check the result'}]},{id:'limits',title:'Limits',type:'compare',items:[{title:'Allowed',kind:'good',points:['Preserve data']},{title:'Forbidden',kind:'bad',points:['Delete without scope']}]}]}};
  const write=(relative,content)=>fs.writeFileSync(path.join(root,relative),typeof content==='string'?content:JSON.stringify(content,null,2)+'\n');
  write('docs/rule.md',source);write('docs/rules/catalog.json',catalog);write('docs/rules/visuals.json',visuals);
  const state=()=>JSON.parse(fs.readFileSync(path.join(root,'docs/rules/state.json'),'utf8'));
  const review=()=>{visuals.fixture.reviewedSourceHash=hash(fs.readFileSync(path.join(root,'docs/rule.md')));write('docs/rules/visuals.json',visuals);};
  return {root,source,catalog,visuals,write,state,review};
}
test('Vue rule sync versions semantic data without rewriting legacy HTML',t=>{
  const f=fixture(t);
  assert.equal(require('../rule-docs').sync,syncVue);
  const legacyPage='<h1>Frozen legacy page</h1>';
  fs.mkdirSync(path.join(f.root,'docs/rules/html'),{recursive:true});
  f.write('docs/rules/html/fixture.html',legacyPage);
  f.write('docs/rules/html/index.html','<h1>Frozen legacy index</h1>');
  for(const file of [
    'workbench/web/src/views/RuleLibraryView.vue',
    'workbench/web/src/components/rules/RuleDocumentView.vue',
    'workbench/web/src/components/rules/RuleSection.vue',
    'workbench/web/src/components/rules/RuleDesign.vue',
    'workbench/web/src/components/rules/RuleExploration.vue',
  ]){
    fs.mkdirSync(path.dirname(path.join(f.root,file)),{recursive:true});
    f.write(file,'<template />');
  }
  syncVue(f.root);checkVue(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.0');
  assert.equal(f.state().documents.fixture.history,undefined);
  const statePath=path.join(f.root,'docs/rules/state.json');
  const initial=fs.readFileSync(statePath,'utf8');
  syncVue(f.root);
  assert.equal(fs.readFileSync(statePath,'utf8'),initial);

  f.visuals.fixture.intro='The rule includes an explicit new condition.';
  f.review();
  assert.throws(()=>checkVue(f.root),/changed without synchronizing/);
  syncVue(f.root);checkVue(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.1');

  f.write('docs/rule.md',f.source+'\nA new condition.\n');
  f.review();syncVue(f.root,['fixture']);checkVue(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'2.0');
  assert.equal(fs.existsSync(path.join(f.root,'docs/rules/history')),false);
  assert.equal(fs.existsSync(path.join(f.root,'workbench/web/src/generated/rules')),false);
  assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8'),legacyPage);
  assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/html/index.html'),'utf8'),'<h1>Frozen legacy index</h1>');
});
test('first render creates matching source, visual and HTML snapshots',t=>{
  const f=fixture(t);sync(f.root);check(f.root);
  const d=f.state().documents.fixture;assert.equal(d.currentVersion,'1.0');assert.equal(d.history.length,1);
  assert.equal(fs.readFileSync(path.join(f.root,d.history[0].md),'utf8'),f.source);
  assert.match(fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8'),/data-visual-type="flow"/);
});
test('an unchanged render is idempotent and does not add versions',t=>{
  const f=fixture(t);sync(f.root);const before=fs.readFileSync(path.join(f.root,'docs/rules/state.json'),'utf8');
  sync(f.root);assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/state.json'),'utf8'),before);
});
test('changing one document updates only its page and the central directory',t=>{
  const f=fixture(t);
  const otherSource='# Other rule\n\nKeep this unchanged.\n';
  f.write('docs/other.md',otherSource);
  f.catalog.documents.push({id:'other',source:'docs/other.md',title:'Other rule',category:'Tests',purpose:'An unrelated rule',enabled:true,status:'启用'});
  f.visuals.other={...structuredClone(f.visuals.fixture),reviewedSourceHash:hash(otherSource)};
  f.write('docs/rules/catalog.json',f.catalog);f.write('docs/rules/visuals.json',f.visuals);
  f.review();sync(f.root);check(f.root);
  const otherPage=path.join(f.root,'docs/rules/html/other.html');
  const otherBefore=fs.readFileSync(otherPage,'utf8');
  const fixturePage=path.join(f.root,'docs/rules/html/fixture.html');
  const fixtureBefore=fs.readFileSync(fixturePage,'utf8');
  const indexPage=path.join(f.root,'docs/rules/html/index.html');
  const indexBefore=fs.readFileSync(indexPage,'utf8');
  assert.doesNotMatch(fixtureBefore,/id="directory-results"/);
  assert.match(fixtureBefore,/href="index\.html#directory"/);
  assert.match(indexBefore,/id="directory-results"/);
  f.write('docs/rule.md',f.source+'\nA new exception.\n');
  f.visuals.fixture.sections[1].items[0].points.push('Review the exception.');
  f.review();sync(f.root);check(f.root);
  assert.equal(fs.readFileSync(otherPage,'utf8'),otherBefore);
  assert.notEqual(fs.readFileSync(fixturePage,'utf8'),fixtureBefore);
  assert.notEqual(fs.readFileSync(indexPage,'utf8'),indexBefore);
});
test('changed Markdown is blocked until its semantic visual is reviewed',t=>{
  const f=fixture(t);sync(f.root);f.write('docs/rule.md',f.source+'\nNew exception.\n');
  assert.throws(()=>sync(f.root),/stale/);assert.throws(()=>check(f.root),/stale/);
  assert.equal(f.state().documents.fixture.currentVersion,'1.0');
  f.visuals.fixture.sections[1].items[0].points.push('Explicit exception');f.review();sync(f.root);check(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.1');
  assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.md'),'utf8'),f.source);
});
test('a visual-only revision creates a new minor version',t=>{
  const f=fixture(t);sync(f.root);f.visuals.fixture.intro='A clearer account of the same rule.';f.review();sync(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.1');check(f.root);
});
test('a major rewrite moves 1.x to 2.0 and keeps the earlier pair',t=>{
  const f=fixture(t);sync(f.root);f.write('docs/rule.md','# New principle\n\nA new contract.\n');f.visuals.fixture.intro='New principle';f.review();
  sync(f.root,['fixture']);assert.equal(f.state().documents.fixture.currentVersion,'2.0');assert.ok(fs.existsSync(path.join(f.root,'docs/rules/history/fixture/1.0.html')));check(f.root);
});
test('minor versions are integer components, not decimals',()=>{
  assert.equal(nextVersion('1.9'),'1.10');assert.equal(nextVersion('1.10',true),'2.0');
});
test('Git-equivalent CRLF/LF conversion does not invent a revision',t=>{
  const f=fixture(t);sync(f.root);f.write('docs/rule.md',f.source.replace(/\n/g,'\r\n'));
  sync(f.root);check(f.root);assert.equal(f.state().documents.fixture.currentVersion,'1.0');
  f.visuals.fixture.intro='Same source, clearer visual';f.write('docs/rules/visuals.json',f.visuals);
  sync(f.root);check(f.root);assert.equal(f.state().documents.fixture.currentVersion,'1.1');
});
test('missing or manually edited latest HTML is rejected and repaired without source version inflation',t=>{
  const f=fixture(t);sync(f.root);
  const output=path.join(f.root,'docs/rules/html/fixture.html');
  fs.unlinkSync(output);assert.throws(()=>check(f.root),/latest HTML/);sync(f.root);
  fs.appendFileSync(output,'tampered');assert.throws(()=>check(f.root),/latest HTML/);sync(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.0');check(f.root);
});
test('historical HTML and Markdown cannot be silently overwritten',t=>{
  const f=fixture(t);sync(f.root);
  const old=path.join(f.root,'docs/rules/history/fixture/1.0.html');fs.appendFileSync(old,'tampered');
  assert.throws(()=>check(f.root),/Immutable history/);assert.throws(()=>sync(f.root),/Immutable history/);
  assert.ok(fs.readFileSync(old,'utf8').endsWith('tampered'));
});
test('an unregistered Markdown document blocks a successful render',t=>{
  const f=fixture(t);sync(f.root);f.write('docs/new.md','# Unregistered');
  assert.throws(()=>sync(f.root),/no registered Vue visual/);assert.equal(f.state().documents.fixture.history.length,1);
});
test('major increments require an actual source or semantic change',t=>{
  const f=fixture(t);sync(f.root);assert.throws(()=>sync(f.root,['fixture']),/No semantic\/source change/);
  assert.throws(()=>sync(f.root,['unknown']),/Unknown major/);
});
test('status changes update the view without rewriting the document version',t=>{
  const f=fixture(t);sync(f.root);f.catalog.documents[0].enabled=false;f.write('docs/rules/catalog.json',f.catalog);
  assert.throws(()=>check(f.root),/catalog changed/);sync(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.0');assert.match(fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8'),/停用/);check(f.root);
});
test('classification changes regroup latest pages without changing document versions',t=>{
  const f=fixture(t);sync(f.root);
  const old=fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8');
  f.catalog.categories=[{id:'engineering',title:'Engineering',description:'System contracts',children:[{id:'data',title:'Data',description:'Data boundaries',children:[{id:'migrations',title:'Migrations',description:'Replay safely'}]}]}];
  f.catalog.documents[0].categoryId='migrations';f.write('docs/rules/catalog.json',f.catalog);
  assert.throws(()=>check(f.root),/catalog changed/);sync(f.root);check(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.0');
  assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8'),old);
  const html=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8');
  const index=fs.readFileSync(path.join(f.root,'docs/rules/html/index.html'),'utf8');
  assert.doesNotMatch(html,/id="directory-results"/);assert.match(html,/href="index\.html#directory"/);
  assert.match(index,/id="catalog-engineering"/);assert.match(index,/data-category-ids="engineering data migrations"/);
  assert.match(index,/data-category="migrations"/);
});
test('category outlines reject duplicate IDs and orphaned documents',t=>{
  const f=fixture(t);
  f.catalog.categories=[{id:'engineering',title:'Engineering',children:[{id:'engineering',title:'Duplicate'}]}];
  assert.throws(()=>classify(f.catalog),/duplicate rule category/);
  f.catalog.categories=[{id:'engineering',title:'Engineering'}];f.catalog.documents[0].categoryId='missing';
  f.write('docs/rules/catalog.json',f.catalog);
  assert.throws(()=>sync(f.root),/no known rule category/);
  assert.equal(fs.existsSync(path.join(f.root,'docs/rules/state.json')),false);
});
function explorationFixture(){return {schemaVersion:1,groups:[{id:'collaboration',title:'Collaboration',description:'Choose how to work together.'}],topics:[{id:'conversation',group:'collaboration',title:'Conversation style',intro:'Make the answer useful for the reader.',angles:['Detail','Vocabulary'],questions:['Which decisions need explanation?'],research:'Compare concrete writing examples before proposing tools.',references:['fixture'],suggestedSource:'docs/preferences/conversation.md'}]};}
test('exploration prompts preserve context, existing rules and research boundaries',()=>{
  const guide=explorationFixture(),topic=guide.topics[0];
  validateExploration(guide,new Set(['fixture']));
  const prompt=buildPrompt(topic,guide.groups[0],[{source:'docs/rule.md',version:'1.2',status:'启用'}],'docs/guide.md');
  for(const text of [topic.title,topic.intro,...topic.angles,...topic.questions,topic.research,'docs/rule.md','v1.2','docs/guide.md',topic.suggestedSource,'本轮不修改规则','实际调研日期','无法联网','选定方案'])assert.ok(prompt.includes(text),text);
});
test('exploration outlines reject broken relations, collisions and escaped destinations',()=>{
  const original=explorationFixture();
  for(const change of [g=>g.topics.push(structuredClone(g.topics[0])),g=>g.topics[0].references.push('missing'),g=>g.topics[0].group='missing',g=>g.topics[0].id='custom',g=>g.topics[0].suggestedSource='docs/../../outside.md']){
    const guide=structuredClone(original);change(guide);assert.throws(()=>validateExploration(guide,new Set(['fixture'])),/Invalid exploration topic/);
  }
});
test('exploration entry and prompt content are versioned with their complete document',t=>{
  const f=fixture(t);f.catalog.explorationDocument='fixture';f.visuals.fixture.kind='exploration';f.visuals.fixture.exploration=explorationFixture();
  f.write('docs/rules/catalog.json',f.catalog);f.review();sync(f.root);check(f.root);
  const before=fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8');
  const latest=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8');
  assert.match(latest,/href="fixture.html#explore"/);assert.match(latest,/data-copy-prompt="prompt-conversation"/);assert.match(latest,/prompt-custom/);
  assert.match(before,/href="\.\.\/\.\.\/html\/fixture.html#explore"/);
  f.visuals.fixture.exploration.topics[0].research='A more specific research question.';f.review();sync(f.root);check(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.1');
  assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8'),before);
  assert.match(fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8'),/A more specific research question/);
});
test('a missing exploration entry cannot produce broken navigation',t=>{
  const f=fixture(t);f.catalog.explorationDocument='unknown';f.write('docs/rules/catalog.json',f.catalog);
  assert.throws(()=>sync(f.root),/Exploration entry/);assert.equal(fs.existsSync(path.join(f.root,'docs/rules/state.json')),false);
});
function strictFixture(t){
  const f=fixture(t);f.catalog.associationPolicy=1;f.catalog.explorationDocument='fixture';
  f.visuals.fixture.kind='exploration';f.visuals.fixture.exploration=explorationFixture();delete f.visuals.fixture.exploration.topics[0].references;
  f.catalog.documents[0].associations={topics:[],reviewedSourceHash:hash(f.source),notApplicableReason:'This document describes exploration itself.'};
  f.write('docs/rules/catalog.json',f.catalog);f.review();return f;
}
test('new documents require an association decision and automatically appear in both directions',t=>{
  const f=strictFixture(t);sync(f.root);const old=fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8');
  const text='# New rule\n\nA complete related rule.\n';f.write('docs/new.md',text);
  const doc={id:'new-rule',source:'docs/new.md',title:'New rule',category:'Tests',purpose:'A related context',enabled:true,status:'启用'};
  f.catalog.documents.push(doc);f.visuals['new-rule']={kind:'rule',intro:'Related rule',reviewedSourceHash:hash(text),sections:structuredClone(f.visuals.fixture.sections)};
  f.write('docs/rules/catalog.json',f.catalog);f.write('docs/rules/visuals.json',f.visuals);
  assert.throws(()=>sync(f.root),/association review missing/);
  doc.associations={topics:['conversation'],reviewedSourceHash:hash(text)};f.write('docs/rules/catalog.json',f.catalog);sync(f.root);check(f.root);
  const guide=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8'),rule=fs.readFileSync(path.join(f.root,'docs/rules/html/new-rule.html'),'utf8');
  assert.match(guide,/href="new-rule.html"/);assert.match(guide,/docs\/new.md（v1.0/);
  assert.match(rule,/id="related-topics"/);assert.match(rule,/href="fixture.html#explore-conversation"/);
  assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8'),old);
});
test('reviewing the visual alone cannot conceal stale document associations',t=>{
  const f=strictFixture(t);sync(f.root);f.write('docs/rule.md',f.source+'\nA new scope.\n');f.review();
  assert.throws(()=>sync(f.root),/associations need review/);
  f.catalog.documents[0].associations.reviewedSourceHash=f.visuals.fixture.reviewedSourceHash;f.write('docs/rules/catalog.json',f.catalog);sync(f.root);check(f.root);
  assert.equal(f.state().documents.fixture.currentVersion,'1.1');
});
test('an established association policy cannot disappear during a catalog edit',t=>{
  const f=strictFixture(t);sync(f.root);delete f.catalog.associationPolicy;f.write('docs/rules/catalog.json',f.catalog);
  assert.throws(()=>sync(f.root),/Cannot silently disable/);assert.throws(()=>check(f.root),/Cannot silently disable/);
});
test('association exclusions need reasons and unknown or duplicated relations fail before writing',t=>{
  for(const [change,error] of [
    [f=>delete f.catalog.documents[0].associations.notApplicableReason,/explicit reason/],
    [f=>f.catalog.documents[0].associations.topics.push('missing'),/Unknown\/duplicate/],
    [f=>{f.catalog.documents[0].associations.topics=['conversation','conversation'];},/Unknown\/duplicate/],
    [f=>f.catalog.documents[0].associations.topics.push('conversation'),/cannot also claim/],
    [f=>f.visuals.fixture.exploration.topics[0].references=['fixture'],/second list/]
  ]){
    const f=strictFixture(t);change(f);f.write('docs/rules/catalog.json',f.catalog);f.write('docs/rules/visuals.json',f.visuals);
    assert.throws(()=>sync(f.root),error);assert.equal(fs.existsSync(path.join(f.root,'docs/rules/state.json')),false);
  }
});
test('orphan latest output is reported instead of silently left out of the directory',t=>{
  const f=fixture(t);sync(f.root);f.write('docs/rules/html/unregistered.html','<h1>Orphan</h1>');assert.throws(()=>check(f.root),/Orphan latest HTML/);
});
test('cross-page navigation rejects missing outputs, missing anchors and directory omissions',()=>{
  const file='docs/rules/html/one.html',index='docs/rules/html/index.html';
  const page=(extra,directory=false)=>'<article'+(directory?' data-document="one"':'')+'></article><h1 id="valid">One</h1>'+extra;
  const config={documentIds:['one']};
  const verify=pages=>validateNavigation(pages,config,()=>{throw new Error('Unexpected read');});
  assert.equal(verify(new Map([[index,page('<a href="one.html#valid">One</a>',true)],[file,page('<a href="index.html">Index</a>')]])),2);
  assert.throws(()=>verify(new Map([[index,page('<a href="missing.html">Missing</a>',true)],[file,page('')]])),/no registered output/);
  assert.throws(()=>verify(new Map([[index,page('<a href="one.html#missing">Missing</a>',true)],[file,page('')]])),/cross-page HTML anchor/);
  assert.throws(()=>verify(new Map([[index,'<h1>Missing directory card</h1>'],[file,page('')]])),/omits or duplicates/);
  assert.throws(()=>verify(new Map([[index,page('',true)],[file,page('<h2 id="valid">Duplicate</h2>')]])),/Duplicate HTML anchor/);
});
function gitFixture(t){
  const f=fixture(t);const git=args=>execFileSync('git',args,{cwd:f.root,encoding:'utf8',stdio:['ignore','pipe','pipe']});git(['init','-q']);
  for(const file of [
    'workbench/web/src/views/RuleLibraryView.vue',
    'workbench/web/src/components/rules/RuleDocumentView.vue',
    'workbench/web/src/components/rules/RuleSection.vue',
    'workbench/web/src/components/rules/RuleDesign.vue',
    'workbench/web/src/components/rules/RuleExploration.vue',
  ]){
    fs.mkdirSync(path.dirname(path.join(f.root,file)),{recursive:true});
    f.write(file,'<template />');
  }
  return {...f,git};
}
test('the staged snapshot catches partial staging even when the working tree passes',{timeout:120000},t=>{
  const f=gitFixture(t),scripts=path.resolve(__dirname,'..');
  f.write('.gitattributes','* -text\n');f.write('AGENTS.md',f.source);fs.unlinkSync(path.join(f.root,'docs/rule.md'));f.catalog.documents[0].source='AGENTS.md';f.write('docs/rules/catalog.json',f.catalog);
  for(const file of ['check-ai-rules.js','check-staged-ai-rules.js','rule-docs.js',...fs.readdirSync(path.join(scripts,'rule-docs')).map(name=>'rule-docs/'+name)]){
    const target=path.join(f.root,'scripts',file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(scripts,file),target);
  }
  fs.mkdirSync(path.join(f.root,'workbench/shared'),{recursive:true});
  for(const name of ['ports.ts','desktop-entry-ports.ts'])fs.copyFileSync(path.resolve(scripts,'../workbench/shared',name),path.join(f.root,'workbench/shared',name));
  const commit=message=>f.git(['-c','user.name=Rule checker test','-c','user.email=rules-test@example.invalid','-c','commit.gpgsign=false','commit','-m',message]);
  syncVue(f.root);f.git(['add','--all']);installHook(f.root);commit('Valid baseline');
  f.write('AGENTS.md',f.source+'\nNew content.\n');f.visuals.fixture.reviewedSourceHash=hash(fs.readFileSync(path.join(f.root,'AGENTS.md')));f.write('docs/rules/visuals.json',f.visuals);syncVue(f.root);checkVue(f.root);
  f.git(['add','--','AGENTS.md']);assert.throws(()=>checkStaged(f.root),/Staged rule snapshot failed:[\s\S]*stale/);
  assert.throws(()=>commit('Must be blocked'),/Staged rule snapshot failed/);assert.equal(f.git(['rev-list','--count','HEAD']).trim(),'1');
  f.git(['add','--all']);commit('Complete source and view');assert.equal(f.git(['rev-list','--count','HEAD']).trim(),'2');
  f.write('docs/not-in-index.md','# An uncommitted draft\n');
  const previous=process.env.GIT_DIR;process.env.GIT_DIR=path.join(f.root,'.git');
  try{checkStaged(f.root,{force:true});}finally{if(previous===undefined)delete process.env.GIT_DIR;else process.env.GIT_DIR=previous;}
});
test('hook installation is repeatable and preserves custom hooks and hook managers',{timeout:30000},t=>{
  const f=gitFixture(t);installHook(f.root);installHook(f.root);
  const hook=path.join(f.root,'.git/hooks/pre-commit');assert.match(fs.readFileSync(hook,'utf8'),/exec bun scripts\/check-staged-ai-rules.js/);
  const customized=fs.readFileSync(hook,'utf8')+'echo custom-step\n';fs.writeFileSync(hook,customized);assert.throws(()=>installHook(f.root),/existing pre-commit/);assert.equal(fs.readFileSync(hook,'utf8'),customized);
  fs.writeFileSync(hook,'#!/bin/sh\nexit 0\n');assert.throws(()=>installHook(f.root),/existing pre-commit/);assert.equal(fs.readFileSync(hook,'utf8'),'#!/bin/sh\nexit 0\n');
  f.git(['config','core.hooksPath','.custom-hooks']);assert.throws(()=>installHook(f.root),/core.hooksPath is preserved/);assert.equal(fs.existsSync(path.join(f.root,'.custom-hooks')),false);
});
test('existing old/current sources become 1.0 and 2.0 of one document family',t=>{
  const f=fixture(t),old='# Earlier rule\n\nHistorical context.\n';
  f.write('docs/old.md',old);f.visuals.legacy={...structuredClone(f.visuals.fixture),reviewedSourceHash:hash(old)};
  f.catalog.documents[0].initialVersion='2.0';f.catalog.documents[0].imports=[{source:'docs/old.md',visual:'legacy',version:'1.0'}];
  f.write('docs/rules/catalog.json',f.catalog);f.write('docs/rules/visuals.json',f.visuals);sync(f.root);
  assert.deepEqual(f.state().documents.fixture.history.map(r=>r.version),['1.0','2.0']);check(f.root);
  f.write('docs/old.md',old+'\nChanged old source');f.visuals.legacy.reviewedSourceHash=hash(fs.readFileSync(path.join(f.root,'docs/old.md')));f.write('docs/rules/visuals.json',f.visuals);
  assert.throws(()=>sync(f.root),/Historical source changed/);
});
test('paths and concurrent writes have explicit boundaries',t=>{
  const f=fixture(t);assert.throws(()=>safePath(f.root,'../outside.md'),/leaves project/);
  f.write('docs/rules/.sync.lock','another render');assert.throws(()=>sync(f.root),/Another rule render/);
  fs.unlinkSync(path.join(f.root,'docs/rules/.sync.lock'));sync(f.root);check(f.root);
});
test('invalid design specifications cannot masquerade as a rendered design',t=>{
  const f=fixture(t);f.visuals.fixture.kind='design';f.review();
  assert.throws(()=>sync(f.root),/design needs palette/);
});
test('workbench samples use their own visual language and keep linked previews portable',t=>{
  const f=fixture(t);
  f.visuals.fixture.kind='design';
  f.visuals.fixture.design={layout:'workbench',title:'See relationships',subtitle:'Follow the structure',caption:'Example only',
    palette:[{label:'Background',value:'#F7F8FA'},{label:'Surface',value:'#FFFFFF'},{label:'Accent',value:'#225D74'}],
    typography:[{role:'sans',label:'Body',sample:'Readable text',reason:'System font'}],
    workflow:[{title:'Read',body:'See the context'},{title:'Decide',body:'Choose explicitly'}],
    views:[{label:'Navigation',title:'Directory',body:'Find rules',detail:'Show versions',href:'docs/rules/html/index.html#directory',action:'Open'},
      {label:'Visual form',title:'Element A',body:'Parallel alignment',detail:'A neutral sample with no required action'}]};
  f.review();sync(f.root);check(f.root);
  const latest=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8');
  assert.match(latest,/class="workbench-sample"/);
  assert.match(latest,/class="workbench-path"/);
  assert.match(latest,/<details><summary>查看呈现方式/);
  assert.match(latest,/href="index.html#directory"/);
  assert.match(latest,/A neutral sample with no required action<\/p><\/details><\/article>/);
  assert.doesNotMatch(latest,/href="(?:undefined|null)"/);
  assert.doesNotMatch(latest,/<div class="design-hero">/);
  const archived=fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8');
  assert.match(archived,/href="\.\.\/\.\.\/html\/index.html#directory"/);
  assert.doesNotMatch(fs.readFileSync(path.join(f.root,'docs/rules/html/index.html'),'utf8'),/Included only in workbench|\.workbench-sample\{/);
  delete f.visuals.fixture.design.layout;f.visuals.fixture.design.title='Narrative sample';f.review();sync(f.root);check(f.root);
  const narrative=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8');
  assert.match(narrative,/<div class="design-hero">/);
  assert.doesNotMatch(narrative,/class="workbench-sample"/);
  assert.doesNotMatch(narrative,/\.workbench-sample\{/);
});
function galleryFixture(t,layout){
  const f=fixture(t);f.catalog.designPresentationPolicy=1;f.visuals.fixture.kind='design';
  const kinds=layout==='workbench'?['overview','relations','comparison','reading','states']:['opening','dialogue','collection','reading','states'];
  f.visuals.fixture.design={title:'Design sample',usage:{mode:'reference',summary:'Choose relevant forms for the actual task.'},dialogue:'A readable complete sentence.',palette:[{label:'Background',value:'#1A1A2E'},{label:'Foreground',value:'#E8E6F0'},{label:'Accent',value:'#FFB7C5'}],typography:[{role:'sans',label:'Body',sample:'Readable',reason:'System font'}],gallery:{schemaVersion:1,samples:kinds.map(kind=>({id:kind,kind,title:kind,description:'A distinct '+kind+' sample',basis:'Section 1'})),motion:layout==='workbench'?{description:'Short transitions',transitionMs:180}:{description:'Narrative motion',fadeMs:400,breatheMs:4000,textMs:40}}};
  if(layout)f.visuals.fixture.design.layout=layout;
  f.source+='\n[Latest design samples](http://127.0.0.1:23600/rules/fixture#design-preview)\n';f.write('docs/rule.md',f.source);
  f.write('docs/rules/catalog.json',f.catalog);f.review();return f;
}
test('current design galleries render five linked scenes with motion controls and isolated assets',t=>{
  for(const layout of [undefined,'workbench']){
    const f=galleryFixture(t,layout);sync(f.root);check(f.root);
    const html=fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8');
    assert.equal([...html.matchAll(/data-design-sample="/g)].length,5);
    assert.match(html,/data-demo-pause/);assert.match(html,/id="design-motion"/);assert.match(html,/data-demo-replay/);
    assert.match(html,/id="design-reference"/);assert.match(html,/Choose relevant forms for the actual task/);
    if(layout)assert.match(html,/data-demo-theme="dark"/);else assert.match(html,/data-demo-typewriter/);
    assert.doesNotMatch(fs.readFileSync(path.join(f.root,'docs/rules/html/index.html'),'utf8'),/gal-demo-breathe|\.minimal-window\{/);
    const before=fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8');
    f.visuals.fixture.design.gallery.samples[0].description+=' More context.';f.review();sync(f.root);check(f.root);
    assert.equal(f.state().documents.fixture.currentVersion,'1.1');assert.equal(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8'),before);
  }
});
test('design coverage rejects missing, repeated or motionless samples and cannot silently downgrade',t=>{
  for(const change of [d=>delete d.gallery,d=>d.gallery.samples.pop(),d=>d.gallery.samples[1].kind='opening',d=>d.gallery.motion.textMs=0,d=>delete d.gallery.motion.description]){
    const f=galleryFixture(t);change(f.visuals.fixture.design);f.review();assert.throws(()=>sync(f.root),/design needs|Design gallery needs|Invalid\/duplicate design sample|Invalid design motion/);assert.equal(fs.existsSync(path.join(f.root,'docs/rules/state.json')),false);
  }
  const f=galleryFixture(t);sync(f.root);delete f.catalog.designPresentationPolicy;f.write('docs/rules/catalog.json',f.catalog);assert.throws(()=>sync(f.root),/design presentation checks/);
});
test('historical design imports stay intact when current designs require five scenes',t=>{
  const f=galleryFixture(t),old='# Earlier design\n';f.write('docs/old.md',old);f.visuals.legacy=structuredClone(f.visuals.fixture);delete f.visuals.legacy.design.gallery;f.visuals.legacy.flavor='legacy';f.visuals.legacy.reviewedSourceHash=hash(old);
  f.catalog.documents[0].initialVersion='2.0';f.catalog.documents[0].imports=[{source:'docs/old.md',visual:'legacy',version:'1.0'}];f.write('docs/rules/catalog.json',f.catalog);f.write('docs/rules/visuals.json',f.visuals);sync(f.root);check(f.root);
  assert.match(fs.readFileSync(path.join(f.root,'docs/rules/history/fixture/1.0.html'),'utf8'),/class="design-hero"/);
  assert.equal([...fs.readFileSync(path.join(f.root,'docs/rules/html/fixture.html'),'utf8').matchAll(/data-design-sample="/g)].length,5);
});
test('design Markdown must expose its own Vue samples and valid specific anchors',t=>{
  const entry='[Samples](http://127.0.0.1:23600/rules/fixture#design-preview)';
  for(const text of ['[Retired preview](http://127.0.0.1:4311/rules/fixture#design-preview)\n','# No reference entry\n','# Old entry\n[Samples](http://127.0.0.1:23600/rules/fixture?version=1.0#design-preview)\n','# Another design\n[Samples](http://127.0.0.1:23600/rules/another#design-preview)\n','# Inline example\n\x60'+entry+'\x60\n','# Code example\n\x60\x60\x60md\n'+entry+'\n\x60\x60\x60\n',entry+'\n[Missing sample](http://127.0.0.1:23600/rules/fixture#design-sample-unknown)\n']){
    const f=galleryFixture(t);f.write('docs/rule.md',text);f.review();assert.throws(()=>sync(f.root),/Design Markdown must link|Invalid design Markdown preview link/);assert.equal(fs.existsSync(path.join(f.root,'docs/rules/state.json')),false);
  }
});
test('current design usage is explicitly a reference rather than mandatory feature adoption',t=>{
  for(const change of [d=>delete d.usage,d=>d.usage.mode='mandatory-features']){
    const f=galleryFixture(t);change(f.visuals.fixture.design);f.review();assert.throws(()=>sync(f.root),/explicit reference usage|Invalid design reference usage/);
  }
});
test('preview is loopback-only, read-only and refuses unrelated files',async t=>{
  const f=fixture(t);sync(f.root);const server=serve(f.root,0);
  await new Promise(resolve=>server.listening?resolve():server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  assert.equal(server.address().address,'127.0.0.1');
  const base='http://127.0.0.1:'+server.address().port;
  const page=await fetch(base+'/html/fixture.html');assert.equal(page.status,200);assert.equal(page.headers.get('cache-control'),'no-store');
  assert.equal((await fetch(base+'/html/fixture.html',{method:'POST'})).status,405);
  assert.equal((await fetch(base+'/catalog.json')).status,404);
  assert.equal((await fetch(base+'/html/missing.html')).status,404);
});

test('cyberpunk gallery validates its own scenes and motion, and renders without another design language',()=>{
  const design=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/rules/visuals.json'),'utf8'))['cyberpunk-design'].design;
  const anchors=validateGallery(design,true);
  assert.ok(anchors.has('design-sample-hud'));
  const html=designGallery.render(design,s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'));
  assert.equal((html.match(/data-design-sample=/g)||[]).length,5);
  assert.match(html,/data-gallery-style="cyberpunk"/);
  assert.match(html,/data-demo-pause/);
  assert.match(html,/data-demo-replay/);
  assert.match(html,/data-cyber-toggle aria-pressed="false"/);
  assert.match(html,/虚构示意/);
  assert.doesNotMatch(html,/gal-stage|minimal-stage|data-demo-theme="dark"/);
  const css=designGallery.style(design);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css,/data-motion=paused/);
  assert.match(css,/@keyframes cy-glitch/);
  assert.doesNotMatch(css,/\.gal-stage|\.minimal-stage/);
  const invalid=structuredClone(design);invalid.gallery.samples[1].kind='dialogue';
  assert.throws(()=>validateGallery(invalid,true),/Invalid\/duplicate design sample/);
  const noPulse=structuredClone(design);delete noPulse.gallery.motion.pulseMs;
  assert.throws(()=>validateGallery(noPulse,true),/Invalid design motion duration: pulseMs/);
});


test('actual interface reading path is derived from Markdown rather than maintenance or synthetic nodes',()=>{
  const repo=path.resolve(__dirname,'../..');
  const catalog=JSON.parse(fs.readFileSync(path.join(repo,'docs/rules/catalog.json'),'utf8'));
  const {ruleReadGraph}=require('../../workbench/server/src/modules/rules/readGraph.ts');
  const edges=ruleReadGraph(catalog.documents,source=>fs.readFileSync(path.join(repo,source),'utf8'));
  const has=(from,to,kind)=>edges.some(e=>e.from===from&&e.to===to&&(!kind||e.kind===kind));
  assert.ok(has('root-agents','interface-development','conditional'));
  assert.ok(has('frontend-preferences','interface-development','conditional'));
  assert.ok(has('interface-development','frontend-styles','conditional'));
  assert.ok(has('interface-development','workbench-development','conditional'));
  const designIds=new Set(catalog.documents.filter(d=>d.categoryId==='visual-design'&&d.enabled).map(d=>d.id));
  const candidates=edges.filter(e=>e.from==='interface-development'&&designIds.has(e.to));
  assert.deepEqual(new Set(candidates.map(e=>e.to)),designIds);
  assert.ok(candidates.every(e=>e.kind==='reference'&&e.excerpt.includes(e.label)));
  assert.equal(edges.some(e=>e.from==='rule-visualization'&&designIds.has(e.to)),false);
  const grid=catalog.documents.find(d=>d.id==='elastic-grid-design');
  assert.ok(grid&&grid.enabled&&!grid.selectionGroup);
  assert.ok(has('interface-development','elastic-grid-design','reference'));
  assert.equal(edges.some(e=>e.from==='visual-workbench'&&e.to==='elastic-grid-design'),false);
  assert.ok(has('elastic-grid-design','frontend-styles'));
  const visuals=JSON.parse(fs.readFileSync(path.join(repo,'docs/rules/visuals.json'),'utf8'));
  assert.equal(visuals['elastic-grid-design'].design.gallery.samples.length,5);
  assert.equal(visuals['visual-workbench'].design.gallery.samples.length,5);
  assert.ok(!visuals['visual-workbench'].design.gallery.samples.some(s=>s.id==='elastic-dashboard'));
  assert.ok(has('root-agents','workbench-project-rules'));
  assert.ok(has('workbench-local','workbench-project-rules'));
  assert.ok(has('workbench-local','workbench-ai-management'));
  assert.ok(has('workbench-local','workbench-development'));
  assert.ok(has('workflows','secrets','conditional'));
  assert.ok(has('v4-checklist','root-agents','reference'));
});
