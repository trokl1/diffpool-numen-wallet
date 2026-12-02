// Unknown runtime refresh must not masquerade as a failed balance or attempted send.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {fixture,PUBLIC_SEED,PASSWORD} from './qa-fixture.mjs';
import {historyFixture} from './history-fixture.mjs';
import {addWallet,encryptVault} from '../core.mjs';
import {VERSION} from '../config.mjs';
const f=await fixture(),history=historyFixture(),store=new Map([['save',await encryptVault(addWallet(null,PUBLIC_SEED,''),PASSWORD)]]);
let future=true;const errors=[];
const server=createServer(async(req,res)=>{const file=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','app.js','style.css'].includes(file)){res.writeHead(404).end();return;}res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile('web/'+file));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.QA_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const page=await browser.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.exposeFunction('nativeQA',async(action,data)=>{
  if(action==='request'){
   const value=await f.request(data.endpoint,data.method,data.params);
   return JSON.stringify({jsonrpc:'2.0',id:1,result:future&&data.method==='state_getRuntimeVersion'?{...value,specVersion:10301}:value});
  }
  if(action==='historyRequest')return history.request(data);
  if(action==='biometricStatus')return JSON.stringify({available:false,enabled:false});
  if(action==='importFileStatus')return 'none';
  if(['invalidate','cancelImportFile','cancelBiometric'].includes(action))return 'ok';
  if(action.startsWith('load'))return store.get(action.replace('load','save'))||'';
  if(action.startsWith('save')){store.set(action,data);return 'ok';}
  throw Error('Unexpected native action '+action);
 });
 await page.addInitScript(()=>{window.Android={call:(id,action,json)=>window.nativeQA(action,JSON.parse(json)).then(value=>window.nativeResult(id,true,value),error=>window.nativeResult(id,false,error.message))};});
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 const unlock=async()=>{await page.locator('#unlockPassword').fill(PASSWORD);await page.locator('#unlock').click();await page.locator('#walletSelect').waitFor();};
 await unlock();
 await page.waitForFunction(()=>document.querySelector('#message')?.textContent.includes('Профиль Identity недоступен'));
 assert.match(await page.locator('#balance').textContent(),/100/);
 assert.doesNotMatch(await page.locator('#message').textContent(),/Отправка заблокирована|Баланс:/);
 assert.equal(JSON.parse(store.get('saveCache')).free,'100000000000000000000');
 await page.locator('#send').click();await page.locator('#recipient').fill(f.bob);await page.locator('#amount').fill('1');await page.locator('#prepare').click();
 await page.waitForFunction(()=>document.querySelector('#message')?.textContent.includes('Отправка заблокирована'));
 assert.equal(await page.locator('#confirmPassword').count(),0);assert.equal(f.state.submits.length,0);
 future=false;await page.reload();await unlock();
 await page.waitForFunction(()=>document.querySelector('#message')?.textContent.startsWith('Баланс проверен.'));
 assert.equal(f.state.submits.length,0);assert.deepEqual(errors,[]);
 const report={version:VERSION,checkedAt:new Date().toISOString(),passed:true,unknownRuntimePreservesUpdatedBalance:true,identityErrorDoesNotClaimSendAttempt:true,unknownRuntimeCannotSend:true,reviewedRuntimeRefreshesNormally:true,realBroadcasts:0};
 await writeFile('evidence/runtime-ui.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();server.close();await f.close();}
