#!/usr/bin/env bun
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

function checkStaged(root,{force=false}={}) {
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const changed=git(['diff','--cached','--name-only','-z']).split('\0').filter(Boolean);
  const relevant=file=>/^AGENTS(?:\.override)?\.md$/.test(path.posix.basename(file))||/^docs\/.*\.md$/.test(file)||file.startsWith('docs/rules/')||file.startsWith('workbench/server/src/modules/rules/')||/^workbench\/web\/src\/(?:components\/rules\/|views\/RuleLibraryView\.vue$|types\/rules\.ts$)/.test(file)||/^scripts\/(?:rule-docs(?:\/|\.js)|check-ai-rules|check-staged-ai-rules|install-ai-rules-hook)/.test(file)||['package.json','.gitattributes'].includes(file);
  if(!force&&!changed.some(relevant)){console.log('No rule-related staged changes.');return;}
  const base=fs.realpathSync(os.tmpdir());
  const snapshot=fs.mkdtempSync(path.join(base,'ranxin-rules-staged-'));
  try{
    // Checkout the index, not HEAD or the working tree. The staged rules sync and
    // checks run together with the exact documents being committed.
    git(['checkout-index','--all','--prefix='+snapshot.replace(/\\/g,'/')+'/']);
    const checker=path.join(snapshot,'scripts/check-ai-rules.js');
    if(!fs.existsSync(checker))throw new Error('Staged AI rules checker is missing; stage the tool with its documents.');
    const env={...process.env};
    for(const name of git(['rev-parse','--local-env-vars']).trim().split(/\r?\n/))delete env[name];
    try{
      const output=execFileSync(process.execPath,[checker],{cwd:snapshot,env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
      if(output.trim())console.log(output.trim());
    }catch(error){throw new Error('Staged rule snapshot failed:\n'+[error.stdout,error.stderr].filter(Boolean).join('').trim());}
    console.log('Staged AI rules snapshot verified.');
  }finally{
    const resolved=path.resolve(snapshot);
    if(path.dirname(resolved)!==base||!path.basename(resolved).startsWith('ranxin-rules-staged-'))throw new Error('Refusing cleanup outside the owned temporary snapshot');
    fs.rmSync(resolved,{recursive:true,force:true});
  }
}
if(require.main===module){
  try{checkStaged(path.resolve(__dirname,'..'));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={checkStaged};
