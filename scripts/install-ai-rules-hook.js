#!/usr/bin/env bun
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const marker='# ranxin-ai-rules-check';
function installHook(root) {
  let customPath;
  try{customPath=execFileSync('git',['config','--get','core.hooksPath'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();}catch(error){if(error.status!==1)throw error;}
  if(customPath)throw new Error('Existing core.hooksPath is preserved. Integrate bun run rules:check:staged into that hook manager.');
  const hook=path.resolve(root,execFileSync('git',['rev-parse','--git-path','hooks/pre-commit'],{cwd:root,encoding:'utf8'}).trim());
  const source='#!/bin/sh\n'+marker+'\nset -eu\nexec bun scripts/check-staged-ai-rules.js\n';
  if(fs.existsSync(hook)&&source!==fs.readFileSync(hook,'utf8').replace(/\r\n/g,'\n'))throw new Error('An existing pre-commit hook is present. Preserve it and integrate bun run rules:check:staged before enabling this managed hook.');
  fs.mkdirSync(path.dirname(hook),{recursive:true});
  fs.writeFileSync(hook,source,{mode:0o755});
  fs.chmodSync(hook,0o755);
  console.log('Local pre-commit hook enabled: staged rule documents, visuals and current versions must pass together.');
}
if(require.main===module){
  try{installHook(path.resolve(__dirname,'..'));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={installHook};
