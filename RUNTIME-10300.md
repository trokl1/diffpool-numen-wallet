# NUMEN runtime 10300 compatibility review — wallet 0.5.4

Reviewed on 2026-12-03. Wallet 0.5.3 deliberately blocked signing after the
network upgraded beyond its reviewed runtime 10000. Version 0.5.4 updates the
release-time trust anchor; it does not learn or accept a new anchor from an RPC.

## Reviewed chain data

- Mainnet genesis: `0x7b7c7b93a0454cf907b400703e67691394db8558bb07d470af3d0ac510d91904`
- Runtime: `numen-runtime`, spec 10300, transaction version 1.
- Metadata v16 BLAKE2b-256:
  `0x321552f25f593083fd6057fd2278c00766ab985690631041613db5fc40e5de7c`.
- The official HTTPS RPC and an independently operated node returned the same
  runtime and metadata fingerprint. This is corroboration, not a light-client proof.
- Native signed extrinsics remain version 4. The runtime also supports version 5;
  this wallet does not switch its transaction format to version 5 or to Ethereum.

## Extension review

The exact order in [NUMEN runtime-v10300](https://github.com/numen-network/numen/blob/runtime-v10300/runtime/src/lib.rs) is:

```
AuthorizeCall, CheckNonZeroSender, CheckSpecVersion, CheckTxVersion,
CheckGenesis, CheckMortality, CheckNonce, CheckWeight,
ChargeTransactionPayment, CheckMetadataHash, EthSetOrigin, WeightReclaim
```

`AuthorizeCall` is a phantom-data extension with unit implicit data.
`EthSetOrigin` has a `#[codec(skip)]` internal boolean, false when decoded from
a native signed transaction, and unit implicit data. The bool may be set only
by runtime code when constructing an Ethereum transaction. Both additions
therefore contribute zero bytes to native v4 extra/implicit data. They are
explicitly registered in the wallet, rather than silently treated as unknown.
Sources: [AuthorizeCall](https://github.com/paritytech/polkadot-sdk/blob/stable2611/substrate/frame/system/src/extensions/authorize_call.rs),
[NUMEN vendored SetOrigin](https://github.com/numen-network/numen/blob/runtime-v10300/vendor/pallet-revive/src/evm/tx_extension.rs),
[extrinsic wrapper](https://github.com/numen-network/numen/blob/runtime-v10300/vendor/pallet-revive/src/evm/runtime.rs).

The native payload remains call, mortal era, compact nonce, compact tip,
metadata-check mode 0, spec version, transaction version, genesis hash,
era block hash, and `None` metadata hash. The existing protocol metadata-hash
extension remains disabled; the wallet's separate metadata pin remains required.

Balances `transfer_keep_alive` remains pallet/call 3/3 with `MultiAddress::Id`
and compact u128 value. Identity `set_identity` remains 8/1 with the same ten
bounded UTF-8 byte fields in [IdentityInfo](https://github.com/numen-network/numen/blob/runtime-v10300/runtime/src/identity_info.rs).
Both calls are checked against independent SCALE encoders before signing.

## Verification

- 42 unit tests, including key/vault protection, journal ordering, network and
  RPC restrictions, exact money arithmetic, UTF-8 Identity and RU/EN coverage.
- Independent v4 payload construction and sr25519 verification at compact
  integer boundaries, including altered-payload rejection.
- Hostile metadata, changed extension order, old/future runtimes, fee increases,
  cancellation and failed durable storage still block signing or broadcasting.
- Transfer and Identity signatures checked through the node's read-only
  `TaggedTransactionQueue_validate_transaction` runtime API: valid signatures
  reach `Invalid::Payment` for the unfunded public fixture; invalid signatures
  return `Invalid::BadProof`. No transactions were submitted or funds moved.
- Live balance, Identity/deposit/fee and paginated transfer/reward history reads.
- Browser UI tests cover transfers, Identity, multiple wallets, encrypted
  imports, donations, QR, languages, large balances, lifecycle and secret egress.
- Unknown runtime on refresh now reports an Identity compatibility problem
  separately; a successfully refreshed balance is retained. Signing remains blocked.
- Android 15 emulator: upgrade from 0.5.3/versionCode10 to 0.5.4/versionCode11
  preserved encrypted vault, two accounts, contacts and settings byte-for-byte.
  Balance/Identity/history, password rejection and a verified mock transfer were
  checked through the Android WebView/native Keystore bridge. The production
  APK installs with the existing certificate and disables debugging. Physical
  phones and biometric prompts were not retested for this release; native code
  is unchanged from 0.5.3.
- The transitive `ws` dependency was updated to 8.23.1; the production dependency
  audit reported zero known vulnerabilities at verification time. The Android
  wallet uses its existing HTTPS transport, not a Node.js WebSocket server.

Reproduce the portable checks with `npm ci`, `npm test`, `npm run bundle`,
`node scripts/check-runtime-upgrade.mjs`, `node scripts/check-security-chain.mjs`,
`node scripts/check-identity-chain.mjs`, `node scripts/check-runtime-ui.mjs`
and the other published UI scripts. Network fixtures require the reviewed
runtime fingerprint and refuse to silently update when the chain changes.

This is an internal compatibility/security regression review, not an independent
security audit. It does not guarantee safety against a compromised phone or RPC.
No real funds, user seed phrases or wallet files were used in these tests.
