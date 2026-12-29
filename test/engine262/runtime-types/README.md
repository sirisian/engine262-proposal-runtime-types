# Runtime type checking tests

Run focused files with `node node_modules/vitest/vitest.mjs run <paths> --maxWorkers=2`. Build the engine after changing implementation sources. The proposal feature is enabled by default in this directory's shared helpers.

## Compare unchanged legacy source

`observeScript` from `harness.mts` evaluates the original source in a fresh realm:

```ts
const source = 'false();';
const legacy = observeScript(source, 'automatic');
const checked = observeScript(source, 'forced');
const featureOff = observeScript(source, 'disabled');

expect(legacy).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
expect(checked).toMatchObject({
  bodyEntered: false,
  errorClass: 'StaticTypeError',
  diagnostic: { rule: 'rt-not-callable', phase: 'static' },
});
```

| Mode | `runtime-types` feature | Checked-code applicability |
| --- | --- | --- |
| `automatic` (default) | Enabled | The specification's syntax and inheritance rules. |
| `forced` | Enabled | Explicitly mark this Script and its nested units checked. |
| `disabled` | Disabled | Ordinary ECMAScript; proposal syntax is unavailable. |

Typed source and other proposal syntax use `automatic`. Keep its compatibility tests: a successful forced rejection does not prove that ordinary legacy source should be rejected. Forcing applicability does not infer new declarations, change the source's grammar or strictness, or bypass the checker's existing proof requirements. An untyped binding may therefore still produce a runtime error in forced mode.

The host equivalent is `realm.compileScript(source, { forceCheckedCode: true })` or `realm.evaluateScriptSkipDebugger(source, { forceCheckedCode: true })`. The option is read when source is compiled and requires an agent with `runtime-types` enabled; it has no effect with the feature disabled. It is a testing/diagnostic extension, not an ECMAScript directive, CLI flag, realm-wide switch, or conformance requirement. Options supplied when evaluating an already compiled ScriptRecord do not recompile it. A subsequent compilation defaults to automatic classification. Direct eval inherits the checked caller; indirect eval and dynamically constructed functions classify their own source.

## Assert the phase as well as the error

`expectEarlyError(source, kind)` and `expectStaticTypeError(source)` assert both the native error prototype and rejection before ScriptBody entry. To force a legacy fixture, use `expectEarlyError(source, 'StaticTypeError', 'forced')`. These helpers do not prepend statements or wrap the source: directive prologues, hashbangs, scope and source offsets remain intact. The host observer cannot be reset by a source-level sentinel assignment.

`observeScript` reports `completion`, `bodyEntered`, `errorClass`, and the optional structured `diagnostic`. Error classification compares direct native prototypes without running source getters; custom errors and subclasses can have no `errorClass` and should be asserted through the raw completion when relevant. This is Script entry observation: a direct-eval failure after the outer ScriptBody starts has `bodyEntered: true`, even when the eval body never starts. Module dependencies, eval bodies and asynchronous settlement need their own boundary observations. Empty scripts have no ScriptBody to enter.

The shared helper checks synchronous Script outcomes. It does not drain asynchronous jobs or stand in for module/promise phase tests. Negative tests should assert a rule or diagnostic code where a specific rejection is intended; a generic throw alone can accept an unrelated parse or runtime error.

## Source fixtures

`conformance/boolean-flow.json` comes from the independent Boolean model in the specification repository. Its adapter runs the same expected judgments with automatic classification and checks unchecked neighbors with the feature on and off.

`conformance/legacy-script-outcomes.json` records unchanged JavaScript source and expected completion, body entry, error class, optional rule, and optional string result. Its automatic and disabled rows are compatibility evidence. Its forced rows are optional adapter probes and do not enlarge the proposal's mandatory rejection set. This corpus includes branches, loops, explicit constant-test exemptions, runtime exceptions, strict syntax, hashbangs and ordinary effects.

## Reactive bindings, delivery and indexed storage

Run `node node_modules/vitest/vitest.mjs run test/engine262/runtime-types/reactivity --maxWorkers=1` after the ordinary build. This command needs only the engine checkout. The selectors are the fixture ID, checking mode and clause in each test title. For example, add `-t splice-locked` to isolate the late refusal. Each script uses `observeScript` in a fresh realm. Plain inputs run unchanged with checking disabled and automatic. Typed controls use automatic checking. The module observer checks settlement, load order and body entry. The original JSX macro and demo run together with a separate log sink.

`conformance/reactivity.json` is generated by the spec's independent model. Keep the source, checking modes, clause and expected outcome together. Compare both event order and final state. Tag absent properties, own undefined, holes and signed zero explicitly. Wide keys use type and exact decimal digits. Node and placement numbers are local to one trace. Placement labels in the model are explicit test bookkeeping. They do not imply runtime support.

The typed and JSX sources under `reactivity/fixtures` are synchronized as text. Their command descriptions, host actions and drain boundaries belong to the manifest. Never evaluate arbitrary manifest strings or rewrite reads to simulate a consumer. The eighteen executable examples, studio core and sample editor use the pinned `./reactivity.js` re-export of `std:reactivity`. The real module loader is gated by `runtime-types`. The driver steps bootstrap jobs to module settlement and leaves the first delivery queued. The graph suite checks the interpreter’s actual graph implementation against transitive closure independently of the language-level cycle, purity and scope tests. The channel control and the record-based feed both release three handles. Search and the new layout checks load the pinned JSX macro. Future selectors should run the unchanged command body with each consumer separately and together. Compare only shared observation intervals. A stop before the initial drain, reverse disposal and removal of a middle subscriber need distinct assertions.

Under `#sec-reactive-array-publication`, `reactivity/array-reads.test.mts` checks lookup, bounds, short circuits, termination, and the narrowing of successive demands. `reactivity/array-publication.test.mts` checks the ordered prefix, movement, copying, preparation and callback reentry. `reactivity/borrows.test.mts` checks owner offsets, location loss, allocation changes and pins. `reactivity/sampler.test.mts` runs `sampler-core.rt.js.txt` through the nine bank and edit checkpoints from the design manifest. The full JSX source still awaits sequence views.

Under `#sec-reactive-cursors`, `cursor.test.mts` exercises the public view, physical storage and engine-only cursor hooks. `ledger.test.mts` measures bounded extraction on a logical ten-million-row source and compares a seeded edit stream with a full list of placements. The counters report logical payload, runs, issued IDs, reads and active cursor handles. They exclude allocator overhead, object headers, storage movement and production timing. The implementation keeps at most 64 coordinate changes per active epoch. A permutation above 1024 positions drops the suffix. A lagging reader must refresh. Those limits are interpreter choices.

`requests.test.mts` exercises the deterministic embedding in `reactivity/host.mts` under `#sec-reactive-requests`. `typed-ledger.test.mts` repeats the checks against real immutable and mutable row arrays. `prepareDisplay` uses the same reader graph for field receipts. A host supplies permission, selection and lifetime receipts. The host has no public module exports in the interpreted language.

Under `#sec-reactive-records`, run `records`, `receivers`, `classes`, `privacy`, `values` and `studio` together. Compare memo identity, mistaken receiver errors, attempted writes, actual stores and paint counts independently. The nine studio checkpoints use the pinned storage portion of the example. Keep the attach, change and remove trace for journal testing.

Under `#sec-reactive-queries`, `views`, `composition`, `ordering`, `lookup` and `picker` cover typed output, repeated segments, ordered deltas, occurrence provenance and key repair. `openQueryCursor` and `queryStats` are test-only embedding hooks. The seeded model uses independent array operations and checks each accepted state. `indexBy` shares a right table. The implementation caches row calls but can rebuild a full result or index. Query callback signatures are in the synchronized `view-types.rt.js.txt` module. The synthetic module uses ordinary call admission. Neither `std-signatures.mts` (standard intrinsic call identities) nor `library-members.mts` (sealed constructor instances) is a registry for these view plans.

Under `#sec-reactive-captured-views`, `jsx-expansion`, `jsx-owners` and `dispatch` use the real loader, the macro and the independent hand expansion. `panels.mts` provides the embedding. The reference renderer batches one candidate per owner and checks active bindings, command authority, focus, selection and listener release. This deterministic host simulates focus. To test actual widgets with the same trace, run `python3 examples/reactivity/render-check.py` in the design checkout with Node and PyQt5. It consumes the same JavaScript layout and trace with a manual frame driver. No browser, toolkit or recording session is required for the engine tests.

Under `#sec-reactive-history`, run `journal`, `journal-arrays`, `graph-history`, `history-gaps` and `playlist`. The tag editor complements the nine other patterns in `traces` and `jsx-expansion`. The application matrix spans `dispatch`, `graph-history` and `studio`, `sampler`, `playlist`, `ledger` and `typed-ledger`. Compare both recording modes on eligible data. The playlist test uses the pinned application adapter with both tie policies, arrival orders and a separate token-order oracle. A failed second write must leave the first edit visible. Compare `graph-history` with its independent simple-path walk before and after retargeting an edge. Check versions through self edges, reattachment, permutations and mixed copyWithin prefixes. `history-gaps` checks a pending group at the exact byte limit and one byte below it. Also verify failed attachments and the exact byte limit of a descriptor-expanded splice. The generated corpus covers unrelated sharing, real path overflow, version cuts, retirement of a live ref, ascending array discovery, offset window sort, suffix attributes, shared cycles and continuous membership through a new parent. The seeded graph walk checks every reachable owner against an independent traversal after 36 mutations. Compare readers with and without paths. In `journal-arrays`, replay and invert changes across differently flagged slots. A placement in both lists survives at its actual destination. The long-chain case passes a 12,000-edge graph through a normal function parameter. Run `types/value-class-same-value.test.mts`, `memory-layout/value-class-copy.test.mts` and `arrays/types.test.mts` alongside it to distinguish nominal copy and comparison from structural reflection.

Under `#sec-reactive-coverage`, run `provenance`, `coverage`, `agents` and `lifetime`. The host hooks `revokeHistory` and `historyStats` withdraw a specific permission and measure undelivered groups, logical bytes and live memberships. They are unavailable to language code. Cursor counters exclude source rows and returned values. A four-row page reads four rows at each tested scale. `historyStats` counts full graph captures in `scans`, old and new range slots inspected in `rangeSlots`, filled node and inline images in `discovered` and nodes examined during incoming reachability searches in `reachabilityChecks`. Counts are cumulative, including admission. They exclude underlying array operations, optional path enumeration and delivery. At 16, 256 and 1,024 rows, `lifetime` checks a single capture through forty scalar stores and removal, a shared pin, equal-width splices, reorder, cycle retirement and release of inline backings. Check `provenance` for inline movement and stale copies. This interpreter establishes behavior and logical counts. Native timing, physical allocation, optimization transitions and parallel synchronization need independent measurement.

`observeArrayPublications` is an engine-only test probe. It collects ordered metadata on a selected owner until closed. A scope gives normalized coordinates and the completion of its built-in invocation. A position store records a changed value. An equal explicit splice insertion still records a placement. Effective length and relocation are separate entries. A scalar reader allocates no such stream. The public journal is checked separately.

`TestHost` owns a fresh agent and realm. Use `step()` for one interpreter job and `drain()` for a bounded queue drain. Advancing the clock, releasing a reply by stable request ID and sending a feed message are independent actions. A frame ticket retires before a callback can reenter. Revoke permission or retire a ticket when its owner changes. Compare observable events and errors separately from host counters. Reads and rows count host extraction, edges count open feed handles, and retained values count queued callbacks. These counts do not measure interpreter allocations or automatic dependency collection.

For a pinned integration check record the three commit IDs and run the following from the parent of the three checkouts.

```sh
node ecmascript-types/examples/reactivity/check.mjs engine262-proposal-runtime-types
node proposal-runtime-types/scripts/reactive-model.mjs --check engine262-proposal-runtime-types/test/engine262/runtime-types/conformance/reactivity.json
```

Use `--sync` before the engine path in the first command to update the mirror. Omit `--check` from the second command to regenerate the language corpus. Review both diffs. The manual drift workflow takes the design and specification commits and records the selected engine SHA. Proposal branch pushes run the complete extension directory in shards after the focused controls pass.
