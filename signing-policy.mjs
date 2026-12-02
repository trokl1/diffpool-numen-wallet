import {t} from './i18n.mjs';
import { blake2AsHex, decodeAddress } from '@polkadot/util-crypto';
import { compactToU8a, u8aConcat, u8aToHex } from '@polkadot/util';
import { validateRecipient } from './core.mjs';

// Release-time trust anchor, NOT learned from the user's selected RPC.
// NUMEN runtime-v10300; see the release's RUNTIME-10300.md for review/provenance.
// Both additions encode no extra or implicit bytes for native signed v4 calls.
// EthSetOrigin's internal bool is #[codec(skip)], default=false for native calls.
const emptyExtension = Object.freeze({extrinsic:Object.freeze({}),payload:Object.freeze({})});
export const REVIEWED_EXTENSIONS = Object.freeze({AuthorizeCall:emptyExtension,EthSetOrigin:emptyExtension});
export const SIGNING_POLICY = Object.freeze({
  specName:'numen-runtime', specVersion:10300, transactionVersion:1,
  metadataVersion:16,
  metadataHash:'0x321552f25f593083fd6057fd2278c00766ab985690631041613db5fc40e5de7c',
  extensions:Object.freeze(['AuthorizeCall','CheckNonZeroSender','CheckSpecVersion','CheckTxVersion','CheckGenesis','CheckMortality','CheckNonce','CheckWeight','ChargeTransactionPayment','CheckMetadataHash','EthSetOrigin','WeightReclaim']),
});
export function assertSigningPolicy(api,operation='signing') {
  const p=SIGNING_POLICY,r=api.runtimeVersion;
  if(r.specName.toString()!==p.specName||r.specVersion.toNumber()!==p.specVersion||r.transactionVersion.toNumber()!==p.transactionVersion||
    api.extrinsicVersion!==4||api.runtimeMetadata.version!==p.metadataVersion||blake2AsHex(api.runtimeMetadata.toU8a())!==p.metadataHash||
    JSON.stringify(api.registry.signedExtensions)!==JSON.stringify(p.extensions))
    throw Error(operation==='identity'
      ? t('Профиль Identity недоступен: версия сети ещё не проверена этим кошельком. Требуется обновление приложения.')
      : t('Непроверенный runtime или metadata RPC. Отправка заблокирована: требуется проверенное обновление кошелька.'));
}
export function expectedTransferCall(recipient,amount) {
  validateRecipient(recipient);
  if(!/^[1-9][0-9]*$/.test(String(amount))||BigInt(amount)>=(1n<<128n))throw Error(t('Некорректная сумма перевода.'));
  // Runtime pallet Balances=3, transfer_keep_alive=3, MultiAddress::Id=0.
  // Encoding is deliberately independent of RPC-provided call names/types.
  return u8aToHex(u8aConcat(new Uint8Array([3,3,0]),decodeAddress(recipient),compactToU8a(BigInt(amount))));
}
export function assertTransferCall(tx,recipient,amount) {
  if(tx.method.toHex()!==expectedTransferCall(recipient,amount))throw Error(t('RPC изменил код, получателя или сумму перевода. Подпись запрещена.'));
}
