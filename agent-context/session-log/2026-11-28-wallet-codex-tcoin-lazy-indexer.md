# TCOIN lazy indexer session log

## 2026-11-28T21:11:31.000Z - Implement issue #102 user-triggered Sepolia indexing

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `d17ac4982024` (pre-commit base)
- summary: Removed passive mount/interval/focus/visibility/auth indexing across shared consumers; added deliberate Open wallet, Refresh wallet data and History triggers with client coalescing and truthful state. Added the authenticated fixed-target dispatcher, external receiver, strict Celo Sepolia `11142220` execution profile, RPC-before-claim verification, service-only atomic chain-and-scope claim, bounded explicit pool discovery, and a real child-process deadline. Updated specs, env guidance and the release runbook. Added focused UI, route, dispatcher/receiver, strict-profile, queue, discovery and supervisor tests plus a transaction-rollback local SQL fixture.
- validation: Node `v22.23.3`; `pnpm install --offline --frozen-lockfile`; `pnpm exec tsc --noEmit --pretty false` passed; 14 focused Vitest files / 59 tests passed; focused ESLint passed; `git diff --check` passed. No Supabase runtime, browser, hosted worker, scheduler, RPC, chain or value-moving operation was run.
- follow-ups: Parent/validators must run the final focused checks and the SQL fixture under the parent's admitted isolated local Supabase lease. Full test/build belongs to Ender. Actual authenticated browser smoke, external receiver reachability, deployed Sepolia contracts/profile, hosted mixed-queue proof and funded Preview acceptance remain unverified. D70 Q2 was not invoked: at base `d17ac498`, Preview exposed mainnet Forno and effective hosted worker/recurrence state was unproven. Noak removed the per-item provenance gate, but no hosted configuration/run, recurrence, Production, mint, transfer or payment is authorized.

## 2026-11-28T21:27:20.000Z - Repair independent #102 findings

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `c38fe853daad` (pre-repair commit)
- summary: Bound enqueue RPCs to the verified bearer rather than the cookie client; added UUID ownership fencing for strict run start/completion/stale reclaim/post-exit recovery; rejected invalid/overlong deadlines and unknown environments before claim/spawn; contained malformed JSON, verifier, claim and worker failures at the Node ingress; propagated normal worker error results; and added a real React Home/Dashboard-to-hook/helper/POST/dispatcher/receiver integration with only auth, database, fetch and worker I/O injected. Extended the rollback fixture with actual service/anon/authenticated role calls, mixed/stale exclusion, ownership no-stomp, exact timeout recovery and immediate retry assertions.
- validation: Node 22 focused TypeScript passed; 17 focused Vitest files / 76 tests passed after final ownership tightening; focused ESLint and `git diff --check` passed. No local or hosted database command, browser, RPC, chain, worker deployment, scheduler or value-moving operation was run by this writer.
- follow-ups: Parent should apply the replacement commit to its independent local stack and run `scripts/indexer-strict-chain-claim.fixture.sql`; cross-connection `SKIP LOCKED` concurrency remains parent validation. Independent source risk/acceptance must revalidate all seven findings. Full suite/build remains Ender-owned. Hosted worker/profile/recurrence, authenticated browser acceptance, Q2 and funded Celo Sepolia behaviour remain unverified and gated.

## 2026-11-28T21:49:00.000Z - Repair strict attempt ownership and exact status observation

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `a259ac43fd95` (pre-repair commit)
- summary: Serialized every strict claim/start/terminal/recovery transition with the same normalized-scope advisory transaction lock and added atomic request-and-attempt-bound terminal completion, preventing a late attempt from terminating a reclaimed owner. Changed the receiver to return a validated fast `202` receipt while retaining contained bounded worker work. Added authenticated exact-request status readback, finite action-owned observation and successful-completion wallet data revisions. Bound non-Production token reads to an explicit Celo Sepolia profile and fail closed when it is absent. Extended focused UI, status, reader, receiver and SQL ownership/projection regressions.
- validation: Confirmed the clean command resolves Node `v22.23.3`; the validator's exact six-file command passed 30 tests, the expanded focused set passed 67 tests before the final receipt-event and AccountCard propagation additions, and targeted final regressions passed. TypeScript, focused ESLint and `git diff --check` passed. No local/hosted database, browser, worker deployment, scheduler, RPC, chain or value-moving operation was run by this writer.
- follow-ups: Parent must run the updated rollback SQL fixture and cross-connection start/reclaim proof under a fresh admitted isolated local Supabase lease. Full suite/build and real authenticated browser acceptance remain separate. Hosted Sepolia profile/contracts, receiver reachability, recurrence state and Q2 remain unconfigured or unproven; no hosted invocation or configuration change is authorized.

## 2026-11-28T22:02:00.000Z - Repair pre-start terminals, shared status and read-chain proof

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `21f95510642d` (pre-repair commit)
- summary: Allowed failed and skipped strict requests to close their exact current queue attempt before run-control ownership exists, while preserving active-owner proof for success and leaving another active run untouched. Made the minimal authenticated status projection visible to participants sharing the fixed TCOIN Sepolia job without adding table privileges. Added an RPC-reported `11142220` check before non-Production balance contract reads. Repaired the idle-hook test with a partial module mock and expanded queue, shared-observation, route, chain-mismatch and rollback SQL regressions.
- validation: Verified Node `v22.23.3`; 7 focused files / 42 tests passed. TypeScript, focused ESLint and `git diff --check` passed. Ender's frozen-`21f9551` diagnostic separately reported 120 files / 538 tests passing except the now-repaired hook mock, with lint and CI typecheck passing. No local/hosted database, browser, worker deployment, scheduler, RPC, chain or value-moving operation was run by this writer.
- follow-ups: Parent must exercise the replacement migration and updated rollback fixture, including pre-start failure/skip, other-run no-stomp, participant status and next-click retry, under a fresh admitted local Supabase lease. Ender owns replacement full-suite/build validation. Hosted and Production gates remain unchanged.

## 2026-11-28T22:18:00.000Z - Freeze validated issue #102 candidate metadata

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `8216f5cf9d56` (validated source candidate before metadata commit)
- summary: Ran the repository PR version helper against unchanged `origin/dev` `d17ac498202435073499341dea601db8267744bc`, advancing project metadata from `0.1.2` to `0.1.3`. No source behaviour changed.
- validation: Independent risk validation passed 65 focused tests and acceptance validation passed 78 focused tests on actual Node 22. Ender passed the full 121-file / 544-test unit suite, lint and CI TypeScript checks. The parent applied all 39 migrations to a fresh isolated local database; the latest rollback fixture passed, as did multi-connection duplicate-claim serialization, start/reclaim serialization, stale attempt-A start returning `ownership_lost`, stale attempt-A finish/recovery returning false, attempt-B start/finish returning true, and final queue-empty verification. The parent's project stack was stopped and its lease released. Ender's final build was still pending at this metadata checkpoint.
- follow-ups: Record Ender's final build separately when available. Hosted receiver/profile, authenticated browser acceptance, Q2 invocation, scheduler state and Production activation remain outside this source-validation checkpoint and unchanged.

## 2026-11-28T22:31:00.000Z - Repair secret-scan fixture URIs

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `cd76e5b` (rewritten validated candidate before this log commit)
- summary: Replaced two credential-bearing example URI literals in rejection tests with URLs whose dummy username and password are assigned through `URL` properties. This preserves credential rejection coverage without leaving a credential-shaped URI for TruffleHog's unknown-result detector. Because the PR secret scan examines the full base-to-head history, amended the original fixture-adding feature commit and replayed the four later commits without squashing. Preserved the former published candidate at `refs/recovery/issue-102-pre-secret-rewrite-20261128` before rewriting.
- validation: Actual Node `v22.23.3`; focused `services/indexer/src/config.strict.test.ts` and `shared/lib/indexer/dispatch.test.ts` passed 7 tests; `git diff --check` passed. Base-to-head search found no remaining `https://user:pass@` literal or commit adding it. Ender's validated source candidate completed the full 121-file / 544-test unit suite, lint, CI TypeScript and final build successfully; the build generated all 67 pages and exited 0 on actual Node 22. No scan exclusion, scanner configuration, product source, hosted system or runtime was changed.
- follow-ups: The parent should validate the rewritten candidate and update the exact feature branch with force-with-lease. All deployment, hosted Preview, Q2, scheduler and Production gates remain unchanged.

## 2026-11-28T22:33:51.000Z - Repair reviewed retry, observation and chain-scope edges

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `b3b5edf` (pre-repair commit)
- summary: Made explicit clicks wake an already-running queue row so the strict receiver can atomically reject an active owner or reclaim a stale attempt without recurrence. Reworked exact-job observation so each subscriber owns its cancellation while the shared read remains available to other subscribers, and a stopped final subscriber aborts the GET without an old completion deleting its replacement. Bound voucher reads through the hook, Next route and Edge request to the configured city and Celo Sepolia `11142220` outside Production. Audited completion-driven readers: AccountCard already uses the RPC-verified Sepolia balance reader; the legacy transaction-history ledger has no chain column, so non-Production history now fails closed in both the wallet UI and shared Edge boundary while the explicit Production `42220` path remains unchanged. Added `wallet-operations` to the Preview/Dev Edge deployment list only; the Production target list is unchanged.
- validation: Actual Node `v22.23.3`; 10 focused Vitest files / 59 tests passed, including actual dashboard cleanup/restart, multi-subscriber cancellation, already-running dispatch, active-run no-duplication, voucher chain mismatch, and chain-unscoped history refusal. CI TypeScript, focused ESLint, `deno check supabase/functions/wallet-operations/index.ts`, and `git diff --check` passed. No local or hosted database, browser, worker deployment, scheduler, RPC, chain, Production or value-moving operation was run by this writer.
- follow-ups: Parent owns final revalidation, review replies and branch delivery. Preview must deploy the modified `wallet-operations` function before non-Production acceptance; Production delivery remains a separate follow-up and was not changed or activated. Celo Sepolia transaction history remains intentionally unavailable until its underlying ledger is chain-scoped. Hosted receiver/profile, authenticated browser acceptance, Q2 invocation and scheduler state remain separately gated.

## 2026-11-28T22:35:00.000Z - Align durable wallet-refresh specifications

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `812402e` (review-repair source commit)
- summary: Updated the technical and functional specifications to state the observable reviewed contract: deliberate retries may reach strict stale recovery without duplicating an active attempt; observation cancellation is subscriber-isolated; Dev/Preview voucher refreshes require end-to-end Celo Sepolia `11142220` scope; and legacy transaction history is explicitly unavailable outside Production rather than appearing empty or refreshed.
- validation: Documentation-only follow-up; `git diff --check` passed. The preceding source commit passed the Node 22 focused 10-file / 59-test matrix, CI TypeScript, focused ESLint and the wallet-operations Deno check.
- follow-ups: No source behaviour, deployment target, hosted state or Production gate changed in this follow-up. Parent owns final revalidation and delivery.

## 2026-11-28T22:37:30.000Z - Bind legacy history to resolved Production context

- agent: Wriley #102 (Codex specialist for `codex:01a1ce37-91b5-7bc1-b93f-1d28c5195166`)
- branch: `codex/tcoin-lazy-indexer`
- head: `fd2ee9e` (pre-repair commit)
- summary: Closed the remaining history-scope boundary by requiring both the independently resolved app context environment to be `production` and the requested chain to be `42220` before any legacy identity or transaction-ledger read. A caller-controlled `42220` query now fails closed with zero database reads in staging or unknown context, while explicit Production compatibility remains unchanged.
- validation: Actual Node `v22.23.3`; focused wallet-operations and TransactionHistoryTab suites passed 10 tests; CI TypeScript passed; `deno check supabase/functions/wallet-operations/index.ts` passed; `git diff --check` passed.
- follow-ups: Parent owns final risk revalidation and delivery. No hosted function, database, browser, chain, scheduler or Production action was run.
