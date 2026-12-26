---
type: spec
task: T5
module: M1
status: draft
researcher: Claude (Researcher role)
depends_on: ["M1-T3", "ADR 0002", "ADR 0003", "ADR 0006", "ADR 0007", "ADR 0010"]
tags: [rwa-vault, m1, t5, spec]
updated: 2026-12-25
---
# 🧭 T5 — Benchmarks: build spec (S5-01 → S5-12)

**For the [[Coder Agent]].** The acceptance criteria are in [[Tasks/T5 - Benchmarks]] and the protocol is ADR 0010.
Neither is repeated here. This note says how to build it. §2 lists points where the plan cannot work as written;
**rulings B1–B5 are needed before the affected subtasks start.**

## 1. Objective

Measure what the six primitives cost, natively and in the browser, on named machines, so that RQ1 has numbers another
person can check. The output is two harnesses, an environment scanner with registration, a report, and threshold
checks. No production API changes.

| Slot | Machine | Run | Purpose |
|---|---|---|---|
| **D1** | GitHub `ubuntu-24.04` runner | CI | Reproducible by anyone; regression check |
| **D2** | One fixed team workstation | By hand, each milestone | A realistic desktop |
| **A1** | One fixed mid-range Android phone | By hand, each milestone | What an investor owns; no emulators |

**Out of scope:** speed optimisation, AVX2 builds (ADR 0003), gas costs (T6), network latency (RQ2).

## 2. Where the plan needs a ruling

| # | Affects | Problem | Recommended ruling |
|---|---|---|---|
| **B1** ([[Questions/Q09 - Do we time native benchmarks with criterion or our own harness\|Q09]]) | S5-01, S5-10 | ADR 0010 fixes warm-up and measured **iteration counts**. Criterion sets warm-up by **time**, and one sample normally averages many iterations. A p95 over those samples is not a p95 over single operations. | Replace criterion with a small harness (`harness = false`) that times each operation once with `Instant`. Keep the `--list` option that AC-S5-01 uses. |
| **B2** ([[Questions/Q10 - How do we get accurate timing in the browser\|Q10]]) | S5-02 | Browsers round `performance.now()`. In Chrome the step is about 100 µs on an ordinary page and about 5 µs on a cross-origin-isolated page. The fastest ML-KEM operations may take a similar time. | Serve the page with COOP and COEP headers and refuse to run if `crossOriginIsolated` is false. Measure the timer step and record it. Mark a result `resolutionLimited` when its median is under 20 steps. |
| **B3** ([[Questions/Q11 - How do we detect a 25 percent slowdown in CI\|Q11]]) | S5-08, S5-12 | GitHub does not guarantee the same CPU for each run. Comparing D1 with a stored earlier run can report a 25% "regression" caused only by a different CPU. | In one CI job, on one machine, build and measure both the base commit and the new commit, alternating them. Compare the medians. |
| **B4** ([[Questions/Q12 - Is T5 done if Falcon signing misses 500 ms on the phone\|Q12]]) | S5-12 | AC-S5-12(a) requires Falcon signing under 500 ms on A1 before T5 is `done`. ADR 0010 says a breach is "a finding to publish", not a failure. | T5 is done when the check runs and labels the result `met` or `breached`. The 2 MB and 25% checks still exit non-zero. |
| **B5** ([[Questions/Q13 - How is a benchmark machine fingerprinted\|Q13]]) | S5-06 | "RAM bucket" is never defined, and a browser cannot see the CPU model. | Bucket = installed RAM rounded to the nearest of 4, 8, 16, 32, 64, 128 GB. A1 uses `deviceMemory`, `model`, core count and Android major version. D2 browser runs use the **native** scan of the same machine. |

B1, B3 and B5 amend or clarify ADR 0010, which is Accepted, so they need a superseding or amending ADR. B4 changes
the wording of AC-S5-12.

**Decisions only Fahad can make:** which workstation is D2 and which handset is A1. Code can be built and tested
with fixtures without them, but the first real D2 and A1 runs cannot happen.

**Also note:** `browser-tests/run.mjs` fails today because it expects the removed `falconSign` export
(see [[Specs/T4 - Conformance Build Spec]] §2). Build the benchmark on the generic `keygen`, `sign` and `verify`.

## 3. File layout

| Path (under `packages/pq-core/`) | Purpose |
|---|---|
| `native/benches/pq_bench.rs` | Native harness, `harness = false` (S5-01) |
| `native/examples/env_scan.rs` | Native spec scanner, prints JSON (S5-03) |
| `browser-tests/bench.html`, `bench.mjs` | Browser harness (S5-02) |
| `browser-tests/env-scan.mjs` | Browser scanner and mobile guard (S5-04, S5-05) |
| `scripts/bench/serve.mjs` | Local server with the isolation headers; receives results |
| `scripts/bench/environment.mjs` | Fingerprint, registration, drift, A1 warning (S5-06 to S5-09) |
| `scripts/bench/report.mjs` | Statistics and Markdown report (S5-10, S5-11) |
| `scripts/bench/check.mjs` | Threshold checks (S5-12) |
| `scripts/bench/__tests__/` | Fixture tests for the four scripts above |
| `reports/benchmarks/environments.json` | Registered slots; starts as `{}` |
| `reports/benchmarks/<slot>/<date>-<commit>.{json,md}` | Reports; D2 and A1 are committed, D1 is a CI artefact |

## 4. Work packages

### 4.1 What is measured
Eighteen operations, the same list natively and in the browser:

| Primitive | Operations | Warm-up / measured |
|---|---|---|
| `falcon-512` | keygen | 5 / 50 |
| `falcon-512` | sign, verify | 100 / 1,000 |
| `ml-dsa-44`, `ml-dsa-65` | keygen, sign, verify | 100 / 1,000 |
| `slh-dsa-sha2-128s` | keygen, sign | 5 / 50 |
| `slh-dsa-sha2-128s` | verify | 100 / 1,000 |
| `ml-kem-768`, `ml-kem-1024` | keygen, encapsulate, decapsulate | 100 / 1,000 |

- Message: one fixed 256-byte payload. Record its length in every report.
- Key and signature sizes come from `metadata()`. They are constants and are not measured.

### 4.2 Native harness (S5-01)
- Call the public Rust API, not `ffi`, so the wrapper cost is included.
- Prepare keys and inputs outside the timed region. Pass inputs and outputs through `std::hint::black_box`.
- Check every result (`verify` is `true`, shared secrets match) **outside** the timed region. A fast wrong answer is not a result.
- Refuse to run in a debug build or with the `kat` feature.
- Write every raw duration in nanoseconds to JSON. The report script does the statistics.

### 4.3 Browser harness (S5-02, S5-11)
- Load the release `pkg/` build, call `init()` once, then run the operations one by one. Yield to the browser between
  operations, never inside a timed one.
- Free WASM key objects after use, or memory figures will only show our own leak.
- Instantiation time: fetch the bytes first, then time `WebAssembly.compile` and `instantiate` without the network. Repeat 50 times.
- Peak JS heap: sample `performance.memory` during a 1,000-iteration Falcon signing loop. It is Chrome-only and
  approximate, and WASM memory is separate, so also record `memory.buffer.byteLength`. Label both.
- Package size: raw and gzip level 9 of the `.wasm` **and** the `.js` glue.
- SLH-DSA is slow in a browser. Use a benchmark timeout well above the 240 seconds in `run.mjs`.

### 4.4 Scanners and mobile guard (S5-03 to S5-05)
- **Linux:** `/proc/cpuinfo`, `/proc/meminfo`, `/etc/os-release`, `uname`. **Windows:** WMI, through
  `Get-CimInstance`, which avoids a new dependency.
- Record the `rustc` version, target triple and features at build time.
- **Browser:** the client-hint and screen fields listed in ADR 0010.
- **Guard:** if the user agent is mobile and `model` is missing or empty, stop before the first measurement with a
  named error. No partial report.
- Never record the hostname, user name, serial number or IP address. These reports are committed.

### 4.5 Fingerprint, registration and drift (S5-06 to S5-09)
- Normalise (trim, collapse spaces, lowercase), sort the keys, then take SHA-256 of the JSON.
- The operator names the slot: `--slot D2`. The script never guesses it.
- **Empty slot:** write the spec, fingerprint, commit and date. **Match:** proceed. **Mismatch:** write
  `"environment": "unregistered"` and `"comparable": false`, print the differences, exit 0, and leave
  `environments.json` byte-for-byte unchanged.
- There is no `--force`. Replacing a machine needs an ADR.
- **A1 warning:** ADR 0010 notes that `deviceMemory` is capped at 8, so the "above 8 GB" warning may never fire on a
  real phone. Core count is weak too, because many mid-range phones have eight cores. The real control is a person
  confirming the model string. Store that confirmation with the registration.

### 4.6 Report (S5-10)
- Statistics: median, p95 (nearest rank), min and max, each printed beside its iteration count.
- Every report states the environment, commit, build profile, payload size, timer step, and this caveat: portable C
  only, so the figures are a **lower bound** on achievable performance.
- A1 reports show three full runs. Report the median run, and state the spread.
- A discarded run stays listed with its reason. Never re-run only to get a better number.

### 4.7 Threshold checks (S5-12)

| Check | Rule | On breach |
|---|---|---|
| Falcon sign on A1 | p95 < 500 ms | Label `breached`, publish as a finding (B4) |
| Gzipped package | < 2 MB | Exit non-zero |
| D1 regression | > 25% slower median, base against new commit (B3) | Exit non-zero |

A check with missing data exits non-zero. It never passes by default.

The local build from 2026-11-28 is about 96 KB gzipped (WASM 92,394 bytes, glue 3,952), far below 2 MB.

### 4.8 CI
Add a benchmark job on `ubuntu-24.04`. Upload reports only. Run the fixture tests on every pull request.

## 5. How to run A1

1. Connect the phone by USB and run `adb reverse tcp:<port> tcp:<port>`. The phone can then open the page at
   `http://localhost:<port>`, which counts as secure, so `model` is available without a certificate.
2. Load the page and wait for "ready". Everything is now in memory.
3. Follow ADR 0010: mains charger, battery above 50%, airplane mode, fixed brightness, screen on, no other apps.
4. Run the suite three times, then reconnect USB and press "send results". The page keeps the results until then.

## 6. Build order

1. S5-06 to S5-09 and S5-10, with fixtures first: no hardware needed
2. S5-03, then S5-01: first native numbers
3. S5-04 and S5-05, then S5-02 and S5-11
4. S5-12 and the CI job
5. Register D2, then A1, and commit the first reports

---

Up: [[M1 Task Board and Todo]] · Task: [[Tasks/T5 - Benchmarks]] · Prev: [[Specs/T4 - Conformance Build Spec]] · Source plan: [[Specs/M1 Task Breakdown]]
