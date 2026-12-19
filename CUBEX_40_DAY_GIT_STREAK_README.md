# Cubex — 40-day development roadmap

**Status:** Approved plan; implementation in progress.
**Repository:** https://github.com/Yashzz26/Cubex
**Cadence:** 2 meaningful tasks and commits per day, approximately 2 hours daily (80 hours total). Do not manufacture commits or mark incomplete work done.

## Scope and design
White and multicolor default inspired by white, yellow, red, orange, blue and green cube stickers. Use generous spacing, accessible contrast, responsive layouts, premium interactive 3D hero and scroll animations, dark/system/custom themes, reduced motion, cube and timer sounds with volume/mute. Preserve existing working frontend.

Stack: HTML/CSS/JavaScript, Vite, Three.js, cubejs for 3×3, Canvas/MediaDevices, GSAP/ScrollTrigger, Node.js/Express, MongoDB (Atlas or local), Mongoose, JWT, bcrypt, IndexedDB, Workbox, Vitest. No Firebase, OAuth or OTP. Signup: full name, mobile number, Gmail, password. Signin: Gmail and password. Guest mode remains available. Never store plaintext passwords or commit secrets. Use secure cookies in production, CSRF protections for cookie-authenticated writes, input validation, rate limiting and owner-scoped queries.

## Capability and release policy
All four sizes (2×2, 3×3, 4×4, 5×5) target rendering, moves, scrambles, practice, analytics and compatible patterns. Camera scanning targets all sizes; test real hardware and report unsupported cases. Automatic solving targets all sizes, but 4×4/5×5 are research-dependent; cubejs alone cannot solve them. Never fake a solution, diagnosis, test or deployment. Validate returned sequences by applying them to the original state. If a larger solver cannot be integrated, retain it as an explicit backlog item and disable its unsupported UI; extend the schedule with approval. The 80-hour budget is ambitious, not a guarantee.

## Daily execution rules
Inspect repository and git status first; preserve unrelated changes. Read the actual package scripts and run relevant tests, lint and production build where available. Add focused tests for each task; manually verify visual changes. Update task checkbox and progress log only after verification, stage only relevant changes, commit using the specified message (no feat/chore prefixes). Never push, deploy, install untrusted dependencies or expose credentials without appropriate authorization. Do not create empty commits. If blocked, report the blocker and stop rather than skipping dependencies.

## Progress tracker
- Completed tasks: 14 / 80
- Completed days: 7 / 40
- Current day: 8 (verify against Git and checklist)

| Phase | Days | Tasks | Status |
|---|---|---:|---|
| Core engine | 1–5 | 10 | Completed |
| Scanner | 6–13 | 16 | In progress |
| Solver and validation | 14–19 | 12 | Pending |
| Notation and patterns | 20–23 | 8 | Pending |
| Practice and analytics | 24–27 | 8 | Pending |
| Backend and authentication | 28–32 | 10 | Pending |
| PWA and themes | 33–35 | 6 | Pending |
| 3D landing page | 36–38 | 6 | Pending |
| Release | 39–40 | 4 | Pending |

## Daily tasks and acceptance criteria

### Phase: Core engine

#### Day 01

- [x] **01.1 — Audit repository and fix core bugs**
  - Implementation: Inventory routes, dependencies and existing failures; reproduce and fix a prioritized defect.
  - Acceptance: Existing build passes and regression test covers defect.
  - Commit: `Audit repository and fix core bugs`

- [x] **01.2 — Improve project architecture**
  - Implementation: Separate state, rendering and solver interfaces without rewriting working features.
  - Acceptance: Existing routes and 3×3 behavior remain intact.
  - Commit: `Improve project architecture`

Daily log (2026-12-12): Audited all seven routes, the Vite scripts, and the Three.js/cubejs integration. Reproduced and fixed solver playback stalling after a step and the reverse-step index updating before the cube. Verified with `node --test`, `npm run build`, and a headless Chrome route and 3×3 playback check. Separated sticker-color state, rendering completion, and solver conversion. The solver verifies moves against the original state, and older history entries still replay. Four Node tests and the production build passed. Headless Chrome verified all routes, manual-to-solver handoff, 3×3 playback and replay, and sticker colors at phone, tablet, and desktop widths. Next: Day 02.

#### Day 02

- [x] **02.1 — Build dynamic cube engine**
  - Implementation: Represent size, stickers and layer permutations independently of rendering.
  - Acceptance: State round-trips for sizes 2–5.
  - Commit: `Build dynamic cube engine`

- [x] **02.2 — Add cube size selector**
  - Implementation: Switch sizes with confirmation for unsaved state.
  - Acceptance: All four sizes initialize correctly.
  - Commit: `Add cube size selector`

Daily log (2026-12-13): Added size-aware logical state and outer-layer permutations. Round-trip, inverse, and four-turn tests passed for every size from 2×2 to 5×5. The 3×3 move sequence matched cubejs at every step. Verified with `node --test` and `npm run build`. The approved Unslop pass added an accessible size selector, a white cube workspace, visible selection and focus, and larger controls. All sizes initialized and switched back to 3×3 at 390, 768, and 1440 px in headless Chrome. Keyboard selection, cancel and confirm, saved history, 3×3 solving, manual handoff, and reduced-motion controls passed. Sizes 2×2, 4×4, and 5×5 use sticker previews until their scheduled 3D rendering tasks. Ten Node tests and the production build passed. Next: Day 03.

#### Day 03

- [x] **03.1 — Implement 2×2 rendering**
  - Implementation: Generate cubies and stickers from size-aware geometry.
  - Acceptance: Four stickers per face and correct colors.
  - Commit: `Implement 2×2 rendering`

- [x] **03.2 — Add 2×2 movements**
  - Implementation: Implement face turns and inverse moves.
  - Acceptance: Four quarter turns restore state.
  - Commit: `Add 2×2 movements`

Daily log (2026-12-14): Implemented size-aware 3D cubie and sticker generation in CubeModel (commit `12c8a89`) and mounted the live 2×2 3D cube in SolverPage with 8 cubies and 4 stickers per face. Updated RotationEngine and math utilities for size-aware layer selection, grid snapping, reduced-motion handling, face turns, and inverse moves, and added tactile 2×2 face-turn and reset controls in SolverPage following the Unslop pass. Verified all 17 Node tests (including 2×2 rendering, 3D turn alignment, inverse moves, four-quarter-turn restoration, and 3×3 parity), `npm run build`, and headless Chrome at 390, 768, and 1440 px with zero console errors or overflow. Next: Day 04.

#### Day 04

- [x] **04.1 — Implement 4×4 rendering**
  - Implementation: Generate 16 stickers per face with correct spacing.
  - Acceptance: All faces render without overlap.
  - Commit: `Implement 4×4 rendering`

- [x] **04.2 — Add wide and inner-layer moves**
  - Implementation: Parse and execute supported wide and slice turns.
  - Acceptance: Inverse sequences restore state.
  - Commit: `Add wide and inner-layer moves`

Daily log (2026-12-15): Implemented 4×4 3D rendering in CubeModel/CubeScene/CubeController/SolverPage (commit `f556cf9`, 56 shell cubies, 96 outward stickers, size-derived framing and gaps, inline SVG playback icons, WebGL/DOM disposal, 5×5 preview preserved) and added canonical wide, inner-layer, and odd-slice move notation, atomic multi-layer CubeState permutation, RotationEngine multi-layer animation, MoveTranslator updates, and size-aware turn-layer/keyboard controls. Verified 26 Node tests (4×4 geometry/normals, 3D coordinate oracle across sizes 2–5, inverse/4-turn/commutation identities, rapid queueing, 3×3 cubejs parity), `npm run build`, and headless Chrome at 390, 768, and 1440 px (zero overflow, 0 console errors, 21 repeated 2→4→3→5 switches, keyboard/rapid turns). Limitations: real physical touch device not tested (emulated in headless Chrome only); 4×4/5×5 auto-solver remains scheduled for Day 15. Next: Day 05.

#### Day 05

- [x] **05.1 — Implement 5×5 rendering**
  - Implementation: Generate 25 stickers per face and dispose old meshes.
  - Acceptance: Repeated size switching does not leak meshes.
  - Commit: `Implement 5×5 rendering`

- [x] **05.2 — Add size-specific scrambles**
  - Implementation: Generate legal moves for each size and avoid immediate redundant turns.
  - Acceptance: Scrambles parse and execute on matching sizes.
  - Commit: `Add size-specific scrambles`

Daily log (2026-12-16): Implemented live 5×5 3D rendering in CubeModel/CubeScene/CubeController/MoveNotation/SolverPage (commit `073cd02`, 98 shell cubies, 150 outward stickers, fixed/t/x-center roles, 3-inner and 4-wide modes, pixel ratio clamping, touch-action controls, preview branch eliminated, and route-exit cleanup) and added size-specific non-official random-move scrambles in ScrambleGenerator (per-size legal move pools, injectable PRNG, anti-redundancy rules, wide moves on 4×4/5×5, size-mismatch rejection) plus Regenerate/Copy/Apply controls in SolverPage. Verified 33 Node tests (5×5 geometry/turns, 400 seeded scrambles across sizes 2–5 with inverse restoration and mismatch rejection, copy/apply alignment), `npm run build`, and headless Chrome at 390, 768, and 1440 px (21 repeated switches at constant 2 geometries, all 4 sizes' scramble flows, Practice regression, 0 console errors). Limitations: real physical touch device not tested (headless Chrome emulation only); 4×4/5×5 auto-solver scheduled for Day 15. Next: Day 06.

### Phase: Scanner

#### Day 06

- [x] **06.1 — Implement camera access**
  - Implementation: Use getUserMedia on secure contexts and stop tracks on exit.
  - Acceptance: Permission denial and unavailable camera handled.
  - Commit: `Implement camera access`

- [x] **06.2 — Build scanner interface**
  - Implementation: Add preview, size selection and capture controls.
  - Acceptance: Responsive preview and clear camera status.
  - Commit: `Build scanner interface`

Daily log (2026-12-17): Refactored CameraManager into an explicit idle/requesting/ready/error/stopped lifecycle controller (commit `da5d56c`, rear-camera constraint fallbacks, post-permission device enumeration and switchDevice, typed errors for insecure-context/permission-denied/busy/missing/timeout, stopTracks on exit/replacement/stale responses, zero frame uploads/logging) and built ScannerPage + scanner.css Unslop workspace (2×2–5×5 size selector, reserved N×N 75% sampling overlay, status/guidance banner, start/stop/cancel/retry/device/mirror controls, portrait/landscape orientation tracking, capture-before-ready guards, >=44px touch targets, reduced-motion support, and manual entry route). Verified 38 Node tests on exact staged tree (39 on working tree), Vite build, and Chrome localhost (390/768/1440 px, reduced-motion, fake-stream capture/review/stop/denied states, plus local webcam switching between Yash's S23 Ultra Windows Virtual Camera and ACER HD User Facing 0408:403d at 1280×720 with auto-mirroring and 0 console errors). Limitations: physical phone browser camera test unavailable locally; N×N multi-size sampling arrives in Day 07. Next: Day 07.

#### Day 07

- [x] **07.1 — Build dynamic sticker grid**
  - Implementation: Map N×N sample regions to camera preview.
  - Acceptance: Correct number of regions for each size.
  - Commit: `Build dynamic sticker grid`

- [x] **07.2 — Implement color extraction**
  - Implementation: Sample central pixels using robust median and exclude glare.
  - Acceptance: Fixture images yield expected samples.
  - Commit: `Implement color extraction`

Daily log (2026-12-19): Completed Day 07 in two commits — Task 07.1 `9084a87` (`Build dynamic sticker grid`: pure `StickerGridMapper` supporting 2×2–5×5 cells, object-fit cover/contain/fill crops, horizontal mirror transform, bounded adjustable scan region, 18% inset sampling windows, alignment guides, debug overlay toggle, resize/orientation/metadata recomputation, and Unslop fixes) and Task 07.2 (`Implement color extraction`: reusable canvas/`ImageData` buffer + throttling + zero per-frame allocations in `FrameProcessor`, pure `extractRegionSample` and `sampleGridFromFrame` with robust channel-wise median, glare/shadow/insufficient-sample rejection, RGB + quality metadata, synthetic labeled fixtures for 2×2–5×5, and multi-size capture/review UI in `ScannerPage` with rejected-cell confirm guard). Verified `node --test` (48/48 pass on working tree), benchmark `5×5 @ 1280×720` = `0.1152 ms/frame` over 200 frames on 13th Gen Intel Core i7-13620H (Node v22.23.4), `npm run build` pass, and Chrome localhost checks at 390/768/1440 px (0 app console errors/warnings, >=44px targets, no overflow, balanced desktop columns, zero vertical shift on size toggle, scan slider/reset/debug verified). Limitations: physical phone browser camera stream test unavailable locally; perceptual CIELAB color classification and confidence scoring arrive in Day 08; solver handoff remains 3×3-only. Next: Day 08.

#### Day 08

- [ ] **08.1 — Implement color classification**
  - Implementation: Compare samples in perceptual color space against six references.
  - Acceptance: Labeled fixtures classify correctly.
  - Commit: `Implement color classification`

- [ ] **08.2 — Add detection confidence**
  - Implementation: Expose distance and ambiguity indicators.
  - Acceptance: Uncertain samples are flagged rather than silently accepted.
  - Commit: `Add detection confidence`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 09

- [ ] **09.1 — Build color calibration**
  - Implementation: Capture six labeled reference colors and persist local profile.
  - Acceptance: Profile can be saved and reset.
  - Commit: `Build color calibration`

- [ ] **09.2 — Improve lighting tolerance**
  - Implementation: Normalize illumination and test varied lighting fixtures.
  - Acceptance: Report measured accuracy and flag low confidence.
  - Commit: `Improve lighting tolerance`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 10

- [ ] **10.1 — Implement automatic capture**
  - Implementation: Require stable classifications over consecutive frames and debounce.
  - Acceptance: Unstable frames never trigger capture.
  - Commit: `Implement automatic capture`

- [ ] **10.2 — Add manual capture fallback**
  - Implementation: Allow explicit capture and retry with confidence warnings.
  - Acceptance: Manual flow works without auto capture.
  - Commit: `Add manual capture fallback`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 11

- [ ] **11.1 — Implement six-face scanning**
  - Implementation: Track face order and captured sticker arrays.
  - Acceptance: All six faces can be collected and reviewed.
  - Commit: `Implement six-face scanning`

- [ ] **11.2 — Maintain cube orientation**
  - Implementation: Use explicit face coordinate mapping and orientation instructions.
  - Acceptance: Known scrambled fixture maps to correct state.
  - Commit: `Maintain cube orientation`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 12

- [ ] **12.1 — Build animated scanning assistant**
  - Implementation: Render reference cube and animate next required orientation.
  - Acceptance: Every face transition matches scan mapping.
  - Commit: `Build animated scanning assistant`

- [ ] **12.2 — Add rotation direction indicators**
  - Implementation: Show arrows and text with reduced-motion fallback.
  - Acceptance: Instructions remain clear without animation.
  - Commit: `Add rotation direction indicators`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 13

- [ ] **13.1 — Build scan review**
  - Implementation: Display editable face grids and confidence flags.
  - Acceptance: All captured stickers are visible.
  - Commit: `Build scan review`

- [ ] **13.2 — Add correction and rescan controls**
  - Implementation: Edit individual colors or replace one face without losing others.
  - Acceptance: Corrections persist and validation reruns.
  - Commit: `Add correction and rescan controls`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: Solver and validation

#### Day 14

- [ ] **14.1 — Improve 3×3 solver**
  - Implementation: Adapt cubejs to canonical state and run expensive work off UI thread where needed.
  - Acceptance: Known legal scrambles solve and invalid input fails safely.
  - Commit: `Improve 3×3 solver`

- [ ] **14.2 — Integrate 2×2 solver**
  - Implementation: Select compatible licensed engine and verify returned moves.
  - Acceptance: Known 2×2 fixtures solve or capability is explicitly disabled pending fix.
  - Commit: `Integrate 2×2 solver`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 15

- [ ] **15.1 — Prototype 4×4 solver**
  - Implementation: Evaluate licensed engine, reduction and parity support; document limitations.
  - Acceptance: Verified fixtures or explicit unsupported status with evidence.
  - Commit: `Prototype 4×4 solver`

- [ ] **15.2 — Prototype 5×5 solver**
  - Implementation: Evaluate center and edge reduction engine and runtime.
  - Acceptance: Verified fixtures or explicit unsupported status with evidence.
  - Commit: `Prototype 5×5 solver`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 16

- [ ] **16.1 — Implement size-specific validation**
  - Implementation: Check counts, piece identities and supported reachability invariants.
  - Acceptance: Legal fixtures accepted and known invalid fixtures rejected.
  - Commit: `Implement size-specific validation`

- [ ] **16.2 — Add invalid cube diagnosis**
  - Implementation: Return structured error codes and readable explanations.
  - Acceptance: No unsupported validity claim for larger sizes.
  - Commit: `Add invalid cube diagnosis`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 17

- [ ] **17.1 — Highlight identifiable sticker errors**
  - Implementation: Map diagnostic evidence to face coordinates.
  - Acceptance: Only implicated stickers or candidate regions highlighted.
  - Commit: `Highlight identifiable sticker errors`

- [ ] **17.2 — Add correction guidance**
  - Implementation: Explain count, orientation and parity issues and offer rescan.
  - Acceptance: Users can return to affected face; ambiguous errors labeled.
  - Commit: `Add correction guidance`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 18

- [ ] **18.1 — Improve solution playback**
  - Implementation: Implement play pause next previous and keyboard controls.
  - Acceptance: Playback reaches verified solved state and supports reverse stepping.
  - Commit: `Improve solution playback`

- [ ] **18.2 — Add layer highlighting and speed controls**
  - Implementation: Synchronize animation queue, notation and adjustable speed.
  - Acceptance: Rapid input cannot corrupt state.
  - Commit: `Add layer highlighting and speed controls`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 19

- [ ] **19.1 — Implement move counter and history**
  - Implementation: Record committed turns with documented counting convention.
  - Acceptance: Counter matches executed moves.
  - Commit: `Implement move counter and history`

- [ ] **19.2 — Add undo redo and reset**
  - Implementation: Maintain history cursor and clear redo on new move.
  - Acceptance: Undo and redo restore exact states on all sizes.
  - Commit: `Add undo redo and reset`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: Notation and patterns

#### Day 20

- [ ] **20.1 — Build interactive notation guide**
  - Implementation: Explain R L U D F B, primes and double turns.
  - Acceptance: Each basic notation has readable example.
  - Commit: `Build interactive notation guide`

- [ ] **20.2 — Animate basic cube moves**
  - Implementation: Connect guide to isolated preview engine.
  - Acceptance: Animation matches notation without changing active cube.
  - Commit: `Animate basic cube moves`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 21

- [ ] **21.1 — Add advanced notation**
  - Implementation: Explain wide moves, slices and x y z rotations.
  - Acceptance: Notation is size-aware and unsupported moves labeled.
  - Commit: `Add advanced notation`

- [ ] **21.2 — Add size-specific demonstrations**
  - Implementation: Use correct layer widths and examples for each size.
  - Acceptance: All examples execute on intended size.
  - Commit: `Add size-specific demonstrations`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 22

- [ ] **22.1 — Build pattern gallery**
  - Implementation: Create searchable or filterable catalog with size metadata.
  - Acceptance: Users can select compatible patterns.
  - Commit: `Build pattern gallery`

- [ ] **22.2 — Add compatible cube patterns**
  - Implementation: Include checkerboard, six spots, cube in cube and superflip where valid.
  - Acceptance: Each sequence produces verified target or is excluded for that size.
  - Commit: `Add compatible cube patterns`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 23

- [ ] **23.1 — Animate pattern transformations**
  - Implementation: Start from solved state and provide step, reset and replay controls.
  - Acceptance: Replay is deterministic.
  - Commit: `Animate pattern transformations`

- [ ] **23.2 — Implement solution saving and replay**
  - Implementation: Persist initial state, size, moves and timestamps locally.
  - Acceptance: Saved sequence reloads and reproduces solution.
  - Commit: `Implement solution saving and replay`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: Practice and analytics

#### Day 24

- [ ] **24.1 — Build speedcubing timer**
  - Implementation: Use monotonic timing and keyboard/touch controls.
  - Acceptance: Start stop reset and focus behavior tested.
  - Commit: `Build speedcubing timer`

- [ ] **24.2 — Integrate random scrambles**
  - Implementation: Attach immutable scramble and size to each attempt.
  - Acceptance: Recorded solve retains correct scramble.
  - Commit: `Integrate random scrambles`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 25

- [ ] **25.1 — Implement penalties**
  - Implementation: Support normal, +2 seconds and DNF without mutating raw time.
  - Acceptance: Penalty calculations tested.
  - Commit: `Implement penalties`

- [ ] **25.2 — Add practice sessions**
  - Implementation: Group solves by session and size with local persistence.
  - Acceptance: Sessions survive reload and remain isolated.
  - Commit: `Add practice sessions`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 26

- [ ] **26.1 — Build solve history**
  - Implementation: List, edit penalties and delete attempts with confirmation.
  - Acceptance: Changes update history and statistics.
  - Commit: `Build solve history`

- [ ] **26.2 — Calculate personal best Ao5 Ao12**
  - Implementation: Implement documented trimmed averages and DNF rules.
  - Acceptance: Known timing fixtures match expected results.
  - Commit: `Calculate personal best Ao5 Ao12`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 27

- [ ] **27.1 — Implement performance graphs**
  - Implementation: Plot chronological times and handle DNF explicitly.
  - Acceptance: Empty and populated charts render correctly.
  - Commit: `Implement performance graphs`

- [ ] **27.2 — Add filters and CSV export**
  - Implementation: Filter by size/session/date and escape CSV cells.
  - Acceptance: Export matches filtered records and is spreadsheet-safe.
  - Commit: `Add filters and CSV export`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: Backend and authentication

#### Day 28

- [ ] **28.1 — Set up Express backend**
  - Implementation: Create API structure, health endpoint, environment config and error middleware.
  - Acceptance: Health endpoint works and secrets are excluded.
  - Commit: `Set up Express backend`

- [ ] **28.2 — Connect MongoDB with Mongoose**
  - Implementation: Define users, solves, sessions, solutions, preferences and calibrations schemas.
  - Acceptance: Connection and indexes verified using test database.
  - Commit: `Connect MongoDB with Mongoose`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 29

- [ ] **29.1 — Build signup API**
  - Implementation: Validate name, mobile, Gmail and password; normalize email; hash with bcrypt.
  - Acceptance: Duplicate email rejected and plaintext never stored.
  - Commit: `Build signup API`

- [ ] **29.2 — Build signin API**
  - Implementation: Verify credentials, rate limit and issue JWT via secure HttpOnly cookie.
  - Acceptance: Invalid login rejected; session expiry and logout tested.
  - Commit: `Build signin API`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 30

- [ ] **30.1 — Build signup page**
  - Implementation: Create simple four-field form with accessible errors.
  - Acceptance: Valid registration works; no OTP or OAuth.
  - Commit: `Build signup page`

- [ ] **30.2 — Build signin page and protected routes**
  - Implementation: Create email/password form, guest access and logout.
  - Acceptance: Private API rejects unauthenticated and cross-user requests.
  - Commit: `Build signin page and protected routes`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 31

- [ ] **31.1 — Create practice and solution APIs**
  - Implementation: Implement owner-scoped CRUD for solves sessions and replay records.
  - Acceptance: Integration tests prove ownership and validation.
  - Commit: `Create practice and solution APIs`

- [ ] **31.2 — Connect frontend to backend**
  - Implementation: Wire history and replay to authenticated API while preserving guest mode.
  - Acceptance: Records persist after reload and another device login.
  - Commit: `Connect frontend to backend`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 32

- [ ] **32.1 — Implement profile and preferences**
  - Implementation: Expose basic account view and owner-scoped settings/calibration storage.
  - Acceptance: Settings persist without exposing password hash.
  - Commit: `Implement profile and preferences`

- [ ] **32.2 — Add cross-device and guest synchronization**
  - Implementation: Use stable record IDs, idempotent writes and explicit merge rules.
  - Acceptance: Retry does not duplicate records and accounts remain isolated.
  - Commit: `Add cross-device and guest synchronization`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: PWA and themes

#### Day 33

- [ ] **33.1 — Configure PWA installation**
  - Implementation: Add manifest, icons, service worker and install UX.
  - Acceptance: Production app meets install requirements on supported browser.
  - Commit: `Configure PWA installation`

- [ ] **33.2 — Cache essential assets**
  - Implementation: Precache app shell and local solver assets; avoid private API caching.
  - Acceptance: Previously loaded app opens offline.
  - Commit: `Cache essential assets`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 34

- [ ] **34.1 — Implement offline storage**
  - Implementation: Use IndexedDB for practice, replay and pending writes with account separation.
  - Acceptance: Offline records survive reload.
  - Commit: `Implement offline storage`

- [ ] **34.2 — Add reconnect synchronization**
  - Implementation: Retry queued writes with conflict handling and logout safeguards.
  - Acceptance: Offline-to-online test syncs once without leaking account data.
  - Commit: `Add reconnect synchronization`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 35

- [ ] **35.1 — Add cube and timer sounds**
  - Implementation: Use Web Audio or licensed local assets with mute and volume.
  - Acceptance: Audio respects user gesture and settings.
  - Commit: `Add cube and timer sounds`

- [ ] **35.2 — Add light dark and custom themes**
  - Implementation: Use white multicolor default, CSS tokens and accessible contrast.
  - Acceptance: Theme persists and all key pages remain readable.
  - Commit: `Add light dark and custom themes`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: 3D landing page

#### Day 36

- [ ] **36.1 — Design landing page structure**
  - Implementation: Create spacious hero, feature sections, navigation and CTA.
  - Acceptance: Responsive layout and keyboard navigation work.
  - Commit: `Design landing page structure`

- [ ] **36.2 — Build interactive 3D hero cube**
  - Implementation: Reuse isolated renderer and support pointer interaction.
  - Acceptance: Hero does not interfere with application state.
  - Commit: `Build interactive 3D hero cube`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 37

- [ ] **37.1 — Implement scroll-based animations**
  - Implementation: Use GSAP ScrollTrigger with cleanup and reduced-motion fallback.
  - Acceptance: Scroll works on desktop and mobile.
  - Commit: `Implement scroll-based animations`

- [ ] **37.2 — Add assembly and separation effects**
  - Implementation: Animate cubie transforms without changing logical state.
  - Acceptance: Cube returns to correct assembled position.
  - Commit: `Add assembly and separation effects`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 38

- [ ] **38.1 — Add animated feature sections**
  - Implementation: Show scanner, solver, patterns and practice demonstrations.
  - Acceptance: Each CTA reaches working route.
  - Commit: `Add animated feature sections`

- [ ] **38.2 — Optimize responsive animations**
  - Implementation: Lazy-load 3D assets, cap pixel ratio and measure performance.
  - Acceptance: No horizontal overflow and reduced-motion path works.
  - Commit: `Optimize responsive animations`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

### Phase: Release

#### Day 39

- [ ] **39.1 — Test scanner solver and movements**
  - Implementation: Run fixture tests for each size and real camera checks where available.
  - Acceptance: Publish capability matrix and record unresolved defects.
  - Commit: `Test scanner solver and movements`

- [ ] **39.2 — Test authentication database and offline**
  - Implementation: Run API ownership, session, sync and PWA checks.
  - Acceptance: No critical security failures; limitations recorded.
  - Commit: `Test authentication database and offline`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

#### Day 40

- [ ] **40.1 — Optimize and fix remaining bugs**
  - Implementation: Profile rendering and prioritize release-blocking defects.
  - Acceptance: Build and regression suite pass or blockers documented.
  - Commit: `Optimize and fix remaining bugs`

- [ ] **40.2 — Update documentation and deploy Cubex**
  - Implementation: Document setup, environment, features, limitations and deployment; deploy only with authorization.
  - Acceptance: README reproducible and deployment verified or explicitly pending.
  - Commit: `Update documentation and deploy Cubex`

Daily log: Pending — record date, commit hashes, tests, blockers and next step.

## Final release checklist
- [ ] All completed features verified against the task acceptance criteria.
- [ ] Document per-size scanner, solver, pattern and movement support honestly.
- [ ] Verify camera permission handling, offline installation and reconnect sync.
- [ ] Verify signup/signin, logout, password hashing and cross-user isolation.
- [ ] Document environment variables (e.g. MONGODB_URI, JWT_SECRET, PORT, allowed origin) using placeholders in .env.example.
- [ ] Record actual test commands, results, known limitations and deployment URL if deployed.

## Daily Antigravity prompt

```text
Act as my senior full-stack developer and autonomous coding agent for the existing Cubex repository.

1. Read CUBEX_40_DAY_GIT_STREAK_README.md completely, the existing README, package scripts, architecture and git status/log. Identify the earliest incomplete day and its two tasks, exact commit messages and acceptance criteria. If uncertain, ask me. Never repeat completed work.
2. Work only on Task 1. Inspect relevant code, preserve existing features and unrelated changes, implement the requirements and focused tests. Follow the approved stack: existing HTML/CSS/JavaScript, Vite, Three.js, Node.js, Express.js, MongoDB/Mongoose; no Firebase. Use simple signup (name, mobile, Gmail, password) and signin (Gmail, password). Keep secrets out of Git and enforce owner-scoped access. For frontend changes use the installed Unslop skill if available; keep the white and multicolor design, spacious layouts, accessibility and responsive 3D experience.
3. Verify Task 1 using actual project test/lint/build scripts and browser checks where available. Never claim unrun tests passed. Fix failures; if blocked, explain and stop. Update only verified progress in the roadmap, stage relevant files only, and create the exact Task 1 commit. No empty commits, no feat/chore prefixes.
4. Repeat the same inspect, implement, test, progress-update and commit process for Task 2. Do not combine tasks or advance to another day. Never fake larger-cube solving support; validate solutions by applying moves. Record unsupported capabilities and ask before extending scope.
5. Report the day, both tasks, changed files, actual commands/results, commit hashes, manual checks, remaining blockers and next day. Do not push or deploy without authorization. Do not overwrite user changes or expose credentials. Stop after the two tasks; if a task cannot be completed, report partial progress honestly rather than forcing a commit.
```
