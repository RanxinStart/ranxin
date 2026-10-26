const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {sync,check,nextVersion,safePath,serve}=require('../rule-docs');
const {classify}=require('../rule-docs/catalog');
const {validateExploration,buildPrompt}=require('../rule-docs/exploration');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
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
  assert.throws(()=>sync(f.root),/no registered visual/);assert.equal(f.state().documents.fixture.history.length,1);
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
  assert.match(html,/id="catalog-engineering"/);assert.match(html,/data-category-ids="engineering data migrations"/);
  assert.match(html,/data-category="migrations"/);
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
