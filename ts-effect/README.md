# The watch, in TypeScript with Effect

A port of [`../js`](../js) to TypeScript on [Effect](https://effect.website) 4. Same page, same drawing, same
numbers: the kinematic model is checked to be bit-for-bit the model in `../js/model.js`, and every theorem of
[`../watch.lean`](../watch.lean) is restated as a property test.

```bash
npm install
```

```bash
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Serve the page with Vite |
| `npm run build` | Type-check and build to `dist/` |
| `npm run typecheck` | `tsc --noEmit` over sources, tests and configs |
| `npm test` | All tests: unit and property |
| `npm run test:unit` | Example-based tests only (`test/unit`) |
| `npm run test:property` | Property tests only (`test/property`) |
| `npm run test:mutation` | Mutation testing with Stryker; report in `reports/mutation/index.html` |

## How it is put together

The core is pure and exact; Effect sits at the edges, where things can fail or need the outside world.

| File | What is in it |
| --- | --- |
| `src/lean.ts` | `watch.lean` transcribed to `bigint`: the definitions the theorems are about |
| `src/constants.ts` | The constants Lean printed, decoded with `Schema` and checked against the Lean laws that tie them together; fails with `InvalidConstants` |
| `src/geometry.ts` | Vectors, rotation, modulo, point-in-convex-polygon |
| `src/escapement.ts` | Contact geometry of the lever escapement, solved numerically; a layout that cannot work is an `EscapementGeometryError` value (`Result`) |
| `src/model.ts` | Layout, gears and `poseOf(state)`: where every part is. `WatchModel` service |
| `src/simulation.ts` | The transitions `step`, `wind`, `setHands`, `settleSlip` as pure functions on an immutable state, and the `Simulation` service that holds the state in a `Ref` |
| `src/time.ts` | Time of day on a 12-hour dial, from Effect's `Clock` and `DateTime.CurrentTimeZone` |
| `src/format.ts`, `src/shapes.ts`, `src/parts.ts` | Text, SVG path data, and the table of parts shown in the inspector |
| `src/app/` | The page: SVG drawing, controls and the frame loop, as one scoped Effect program. `AnimationFrame` is a service, so tests drive the loop frame by frame |
| `src/generated/lean.ts` | Lean's output (constants, proofs, source), generated from `../js/proofs.js` |

After changing `watch.lean` and regenerating `../js/proofs.js`:

```bash
node scripts/gen-lean-data.mjs
```

## Tests

**Unit tests** (`test/unit`, Vitest with `@effect/vitest`) pin concrete behaviour of every module, including the
page itself in jsdom with a fake frame source and Effect's `TestClock`.

`test/unit/app.reference.test.ts` runs the original page (`../js`, as shipped) in a second jsdom window next to
the port, feeds both the same clock, frames and clicks, and requires the two documents to be the same markup,
character for character, after every step: loading, running at every speed, pinning and pointing at parts,
winding, setting the hands, easing the view, running down and restarting.

**Property tests** (`test/property`, [Hegel](https://github.com/hegeldev/hegel)) generate inputs and shrink
failures:

- `lean.property.test.ts`: every theorem of `watch.lean`, on the `bigint` transcription.
- `reference.property.test.ts`: differential tests. The original `../js/model.js` is loaded unmodified and must
  agree exactly, to the last bit, with the port: on the model, on poses of arbitrary states, and on generated
  sequences of step / wind / set-hands / pause.
- `simulation.property.test.ts`: the invariants of the running watch (the spring pays for every beat, the train
  only runs forward, setting reaches any time, the hands stay in step, meshing gears turn tooth for tooth …) on
  generated histories.
- `service.property.test.ts`: the `Simulation` service against the pure transitions, as a model.
- `variants.property.test.ts`: other watches the Lean laws accept (meshes cut finer) either build a consistent
  model or are refused with a typed error.
- one file each for geometry, escapement, constants, format, time, shapes, parts and the per-frame arithmetic.

**Mutation testing** (Stryker with the Vitest runner) changes the source one small piece at a time and checks
that some test notices. Under Stryker the property tests draw a small, fixed set of cases
(`WATCH_PBT=mutation`, see `test/support/property.ts`), so every mutant is judged quickly and by the same inputs.
Code that runs only while a module loads (constants, schema and class definitions) belongs to no test; Stryker
calls those mutants static, and they are left out (`ignoreStatic`) and reported as ignored.

The last run scored **96.3 %**: of 2,884 mutants judged, 2,758 were killed by a failing test, 20 by a
timeout, 103 survived and 3 were reached by no test; 98 static mutants were left out. A run fails below 90 %
(`thresholds.break` in `stryker.config.json`). A first run takes about half an hour; later runs reuse
`reports/stryker-incremental.json` and only judge what a change touches. The survivors that were looked at are
changes no test can tell apart on this watch: a tolerance compared with `>` or `>=`, a guard that only saves
redundant work (writing a value that is already there), a loop that runs one harmless step longer,
`cos(x + π)` for `cos(x − π)`, or a ratio that is 1 here (the hour wheel moves 1 u per beat, so dividing and
multiplying by it agree).

## Where the port differs from the JavaScript original

Deliberately, and each is covered by tests. Only the first changes what the page does with this watch's
constants, and only in the case it describes; everywhere else the side-by-side test above is the evidence that
nothing changed.

- **Setting the hands never runs the train a whole minute.** Lean's `seconds_by_running` brings the seconds hand
  round in `k < 300` beats. Asked for a beat the seconds hand already showed, in the 3% of a beat between the
  balance crossing its centre and the tooth dropping, the original ran 300 beats, spent 600 u of spring and
  slipped the other hands back a minute. The port sees that the run would only bring the hand back to where it
  is, and runs nothing; the hands end up the same. The differential tests allow exactly this case and no other.

- Inputs that are not finite numbers (`dt`, winding amount, target time) change nothing instead of poisoning the
  state with `NaN`.
- `initialState` clamps the wound turns to what the spring holds, and a watch started with an empty spring starts
  stopped (Lean: `stops_when_run_down`) instead of running part-way into a beat nothing paid for.
- `makeModel` refuses tooth counts whose wheels cannot be laid out (`TrainLayoutError`); the original went on
  with positions that were not numbers.
- `arcOf` also finds an arc that straddles the seam of its angle wrap. The watch never asks for one, so its
  numbers are unchanged.
- The time field is parsed strictly (`h:mm` or `h:mm:ss`, in range).
- After a change of view the SVG `viewBox` lands exactly on its target; the original could stop up to 0.05 units
  short.

## Inherited from the original, and left as it is

The tests found these in the model both versions share. They are visible on the page, so the port keeps them
rather than quietly behaving differently from `../js`:

- **A stopped watch that is wound restarts only if a frame lands on the right part of a swing.** With frames of
  up to half a beat (0.1 s of watch time) that takes under two seconds, which is tested. At 60× and 3600× a frame
  is many beats; a run of frames that are each a whole number of beats would keep missing.
- Small things in the inspector: an arbor angle can read `360.00°`, an angle `−0.00°`, and "wound since page
  opened" counts the five turns the watch starts with.
