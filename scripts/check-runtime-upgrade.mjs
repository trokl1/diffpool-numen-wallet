// Runtime-10300 regression: only disposable public fixture keys, no real broadcasts.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {compactToU8a,hexToU8a,u8aConcat,u8aToHex,bnToU8a} from '@polkadot/util';
import {signatureVerify} from '@polkadot/util-crypto';
import {fixture,PUBLIC_SEED} from './qa-fixture.mjs';
import {SIGNING_POLICY,assertSigningPolicy,expectedTransferCall} from '../signing-policy.mjs';
import {Chain} from '../chain.mjs';
import {deriveAccount} from '../core.mjs';
import {NETWORK,VERSION} from '../config.mjs';
const f=await fixture(),pair=deriveAccount(PUBLIC_SEED),checks=[];
const c=new Chain(NETWORK.rpc,f.request);
try{
 const api=await c.connect(),snapshot=await c.snapshot(f.alice);
 assertSigningPolicy(api);
 assert.equal(api.runtimeVersion.specVersion.toNumber(),10300);
 const extensions=api.runtimeMetadata.asLatest.extrinsic.transactionExtensions;
 for(const name of ['AuthorizeCall','EthSetOrigin']){
  const ext=extensions.find(e=>e.identifier.toString()===name);assert.ok(ext);
  for(const type of [ext.type,ext.implicit]){
   const value=api.createType(api.registry.createLookupType(type));
   assert.equal(value.toU8a().length,0,name+' must encode no bytes');
  }
 }
 assert.deepEqual(api.registry.getSignedExtensionTypes(),{era:'ExtrinsicEra',nonce:'Compact<Index>',tip:'Compact<Balance>',mode:'u8'});
 assert.deepEqual(api.registry.getSignedExtensionExtra(),{specVersion:'u32',transactionVersion:'u32',genesisHash:'Hash',blockHash:'Hash',metadataHash:'Option<[u8;32]>'});
 checks.push('reviewed extension order and SCALE extra/implicit schema; both additions have zero bytes');
 // Assemble the signed payload independently of ExtrinsicPayload and its extension mapping.
 for(const [nonce,tip,amount] of [['0','0','1'],['64','123','1000000000000000001'],['16384','16384',(2n**128n-1n).toString()]]){
  const options={...c.options(snapshot),nonce,tip};
  const tx=api.tx.balances.transferKeepAlive(f.bob,amount).sign(pair,options);
  const u32=n=>bnToU8a(n,{bitLength:32,isLe:true});
  const bytes=u8aConcat(hexToU8a(expectedTransferCall(f.bob,amount)),options.era.toU8a(),compactToU8a(nonce),compactToU8a(tip),new Uint8Array([0]),u32(10300),u32(1),hexToU8a(NETWORK.genesis),hexToU8a(snapshot.hash),new Uint8Array([0]));
  assert.equal(signatureVerify(bytes,tx.signature.toU8a(),pair.address).isValid,true,'independent native-v4 signature');
  const codec=api.registry.createType('ExtrinsicPayload',{method:tx.method.toHex(),era:tx.era,nonce:tx.nonce,tip:tx.tip,blockHash:snapshot.hash,genesisHash:NETWORK.genesis,specVersion:10300,transactionVersion:1,mode:0,metadataHash:null},{version:4});
  assert.equal(u8aToHex(bytes),u8aToHex(codec.toU8a({method:true})));
  const damaged=bytes.slice();damaged[damaged.length-2]^=1;
  assert.equal(signatureVerify(damaged,tx.signature.toU8a(),pair.address).isValid,false);
 }
 checks.push('independent v4 payload and sr25519 signatures at compact-encoding boundaries; altered payload rejected');
 const actual=api.runtimeVersion;
 for(const version of [10000,10200,10301]){
  const changed={...actual.toJSON(),specVersion:version};
  const input={runtimeVersion:api.createType('RuntimeVersion',changed),runtimeMetadata:api.runtimeMetadata,extrinsicVersion:4,registry:api.registry};
  assert.throws(()=>assertSigningPolicy(input),/Отправка заблокирована/);
  assert.throws(()=>assertSigningPolicy(input,'identity'),/Профиль Identity недоступен/);
 }
 checks.push('old and future runtimes remain blocked; Identity read error is separate from transaction signing');
 assert.equal(f.state.submits.length,0);
 const report={version:VERSION,checkedAt:new Date().toISOString(),passed:true,policy:SIGNING_POLICY,checks,realBroadcasts:0};
 await mkdir('evidence',{recursive:true});await writeFile('evidence/runtime-upgrade.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{pair.lock();await c.close();await f.close();}
