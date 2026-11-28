# AgentPay — invoices an AI agent can pay, inside rails you set

**Aevum Builder Challenge #1** · tUSD8 payments on **Aevum Testnet (chain 44005)**

AgentPay is an invoice payment flow that runs end-to-end — *"I want to pay" → "Paid,
verified, and recorded"* — for two kinds of payers:

1. **A human**, who opens a payment link, sees the payee's **registered name** (not just a
   raw address), and pays an amount that is **locked into the merchant's own signature** —
   it cannot be altered, discounted, or redirected.
2. **An AI agent**, which pays invoices autonomously from a vault whose limits are enforced
   **on-chain**: allowlisted merchants only, a cap per invoice, a cap per day, and an owner
   pause/revoke switch. The agent's key can do nothing else with the money.

## The problem this fixes

The official starter kit's `Checkout` is deliberately minimal — and its own documentation
warns about the consequence: *anyone can pay any order with any amount*, so
`pay(orderId, 1)` marks an invoice "paid" for 0.000001 tUSD8 and can front-run the real
buyer. An app built on `isPaid` alone can be cheated.

AgentPay removes the flaw at the root: **there is no caller-supplied amount or payee.**
Every invoice is a `Quote` — `(orderId, payee, amount, expiry, salt)` — signed by the payee
with EIP-712. The checkout contract recovers the signer and only settles if the signer *is*
the payee. A payment that doesn't match the merchant's quote cannot exist.

## How it works

```
Merchant                          Payer (human)                Agent (autonomous)
   │  register name ─────────────► PayeeRegistry                    │
   │  sign Quote (EIP-712) ──────► payment link / QR                │
   │                               check name, pay ──► InvoiceCheckout ──► merchant paid
   │                                                            ▲
   └─ quote file ─► agent inbox ─► agent verifies signature, ───┘
                                   checks vault guards, calls
                                   AgentVault.agentPay (caps enforced on-chain)
```

- **`PayeeRegistry`** — confirmation of payee. A name (`sari-roti`) maps to exactly one
  address; payers see *who* they are paying before signing. (Per the starter kit's own
  guidance, QDay's ERC-8004 registry is still in internal testing and not open for this
  challenge, so the name→address mapping lives in this contract, as the kit instructs.)
- **`InvoiceCheckout`** — settles signed quotes in tUSD8, exactly once per order id.
  Two rails: `pay` (approve + pay) and `payWithAuthorization` (EIP-3009 gasless — the payer
  signs off-chain, a relayer submits; the authorization nonce is bound to the order id so it
  can only ever settle that invoice). `paymentOf(orderId)` is the verifiable receipt; the
  `Paid` event is the audit trail.
- **`AgentVault`** — the owner funds it and sets the rules (`setAgent`, per-invoice cap,
  daily cap, merchant allowlist, `setPaused`, `revokeAgent`, `withdraw`). `agentPay`
  re-checks every guard on-chain before settling through the checkout.
- **`agent/`** — a TypeScript agent (viem). It watches an inbox of quote files, verifies
  each signature off-chain, re-reads the vault guards, pays, and archives the quote with
  its transaction hash. Retries are bounded; a paid invoice can never be paid twice.
- **`web/`** — a no-build static UI (vanilla JS + viem): merchant signs invoices and
  watches them flip to PAID; payers resolve the payee name and pay; anyone can inspect the
  vault's limits and recent agent payments. Event reads are chunked at 900 blocks because
  Aevum caps `eth_getLogs` at 1,000 blocks per call.

## Quickstart — full local rehearsal (no testnet needed)

Needs Foundry and Node 22+ / pnpm. Dependencies are not committed (`lib/` is
gitignored) — install them first:

```bash
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std@v1.9.6
```

```bash
# 1. Contracts: build + 20 unit tests
forge build && forge test

# 2. Local chain with Aevum's EVM rules (Shanghai — never Cancun)
anvil --hardfork shanghai --port 8545

# 3. Deploy the stack (deploys a MockUSD8 locally; on Aevum set TOKEN_ADDRESS to tUSD8)
forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast \
  --private-key <anvil account 0 key>

# 4. Arm the vault with cast: fund it, setAgent(agent, perInvoiceCap, dailyCap),
#    setMerchantAllowed(merchant, true); merchant registers a name in PayeeRegistry.

# 5. Merchant creates a signed invoice into the agent's inbox
cd agent && pnpm install
MERCHANT_PRIVATE_KEY=… CHECKOUT_ADDRESS=… CHAIN_ID=31337 AMOUNT=250000 \
  ORDER_LABEL="invoice-001" OUT=inbox/invoice-1.json npx tsx make-quote.ts

# 6. Run the agent — it pays the invoice through the vault
RPC_URL=http://127.0.0.1:8545 CHAIN_ID=31337 AGENT_PRIVATE_KEY=… \
  CHECKOUT_ADDRESS=… VAULT_ADDRESS=… npx tsx agent.ts
```

This exact rehearsal was run during development: the merchant's balance increased by
exactly the quoted amount, `isPaid` flipped to true, the vault's daily spend counter
matched — and a run with the *wrong* agent key was rejected by the vault (`NotAgent`).

## Deploy to Aevum Testnet

```bash
cast wallet import aevum-deployer --interactive   # a TEST-ONLY wallet key
# fund it: Discord faucet (1 tQDAY + 5 tUSD8) or https://faucet.qday.info
TOKEN_ADDRESS=0x456569838f1d43009A91ebA4263147Afd7233483 \
  forge script script/Deploy.s.sol --rpc-url aevum --broadcast --legacy \
  --account aevum-deployer
```

Then put the three contract addresses + deploy block into `web/config.js` and serve
`web/` statically. Aevum notes that matter (from the starter kit): Shanghai EVM only
(`evm_version = "shanghai"` is pinned in `foundry.toml` and the bytecode is checked with
the kit's `check-shanghai.mjs`), legacy transactions, HTTPS polling (no WebSocket RPC),
1,000-block log limit, and explorer contract verification is not available yet — so
addresses + the exact commit are published here instead.

**Deployment (Aevum Testnet, chain 44005):** _to be filled at deploy time — addresses,
explorer links, and 2–3 transaction hashes showing a human payment and an agent payment._

## Safety & controls checklist (what the contracts enforce)

- Amount + payee come only from the payee's EIP-712 signature — no front-running a
  "paid" flag with dust, no redirecting a payment.
- Quotes expire; an expired quote reverts (`QuoteExpired`).
- One payment per order id, ever (`AlreadyPaid`); the agent additionally archives paid
  quotes and re-checks `isPaid` before every attempt (idempotent retries).
- Gasless authorizations are bound to one order id and to this contract as the only
  possible puller (`receiveWithAuthorization`).
- The agent can only settle allowlisted merchants' invoices, under per-invoice and daily
  caps that accumulate on-chain; the owner can pause or revoke instantly and withdraw.
- No private keys in this repo; deployer/relayer/agent keys are test-only wallets held in
  local keystores / env, never committed.

## Stack & credits

Solidity 0.8.24 (Shanghai) · Foundry · OpenZeppelin Contracts · TypeScript + viem ·
MockUSD8 and the checkout pattern are adapted from the MIT-licensed
[Aevum starter kit](https://github.com/qday-io/aevum-starter-kit) by QDay (see NOTICE);
all other code was written for this challenge during the build window (Nov 16 – Dec 11,
2026) and is MIT-licensed (see LICENSE).
