/-!
# The simplest mechanical watch, proved part by part

A time-only, hand-wound movement with a lever escapement:

  mainspring → barrel → centre wheel → third wheel → fourth wheel
             → escape wheel → pallet fork → balance + hairspring,
  and on the dial side  cannon pinion → minute wheel → hour wheel → hands.

Everything here is checked by Lean 4 core alone: no Mathlib, no `sorry`, and
no axioms beyond Lean's three standard ones (see `#print axioms` at the end).

## Units

* Position of every arbor is an integer number of **u**, where
  `216000 u = one revolution`  (1 u = 6 arc-seconds).
  1 u is exactly how far the hour hand moves in one beat.
* Sign is direction seen from the dial: positive = clockwise.
* Time is counted in **beats** (one swing of the balance).  The balance
  makes 5 beats per second, i.e. 18 000 beats per hour.
-/

namespace Watch

/-- One full revolution, in u. -/
abbrev rev : Int := 216000

/-- Apply `f` to `a`, `n` times. -/
def iter (f : α → α) : Nat → α → α
  | 0,     a => a
  | n + 1, a => iter f n (f a)

/-! ## 0. The law every pair of meshing gears obeys -/

/-- Two gears in mesh.  `a`, `b` are the tooth counts, `x`, `y` how far each
has turned.  The same number of teeth pass the contact point on both gears,
in opposite directions:  `a·x + b·y = 0`. -/
def Meshed (a b x y : Int) : Prop := a * x + b * y = 0

/-- Meshing is mutual. -/
theorem Meshed.symm {a b x y : Int} (h : Meshed a b x y) : Meshed b a y x := by
  unfold Meshed at *; omega

/-- Motions add: if the pair stays in mesh over two moves, it is in mesh
over their sum. -/
theorem Meshed.add {a b x y x' y' : Int}
    (h : Meshed a b x y) (h' : Meshed a b x' y') :
    Meshed a b (x + x') (y + y') := by
  unfold Meshed at *
  rw [Int.mul_add, Int.mul_add]; omega

/-- A mesh reverses the direction of rotation. -/
theorem Meshed.reverses {a b x y : Int} (ha : 0 < a) (hb : 0 < b)
    (h : Meshed a b x y) (hx : 0 < x) : y < 0 := by
  unfold Meshed at h
  have h1 : 0 < a * x := Int.mul_pos ha hx
  apply Int.lt_of_not_ge
  intro hy
  have h2 : 0 ≤ b * y := Int.mul_nonneg (Int.le_of_lt hb) hy
  omega

/-- A mesh is a rigid constraint: the driver's position fixes the driven
gear's position completely (no slip, no play). -/
theorem Meshed.unique {a b x y y' : Int} (hb : b ≠ 0)
    (h : Meshed a b x y) (h' : Meshed a b x y') : y = y' := by
  unfold Meshed at *
  have : b * y = b * y' := by omega
  exact Int.eq_of_mul_eq_mul_left hb this

/-! ## The design: tooth counts -/

abbrev barrelTeeth      : Int := 72
abbrev centrePinion     : Int := 12
abbrev centreWheelTeeth : Int := 64
abbrev thirdPinion      : Int := 8
abbrev thirdWheelTeeth  : Int := 60
abbrev fourthPinion     : Int := 8
abbrev fourthWheelTeeth : Int := 70
abbrev escapePinion     : Int := 7
abbrev escapeTeeth      : Int := 15
abbrev cannonPinion     : Int := 12
abbrev minuteWheelTeeth : Int := 36
abbrev minutePinion     : Int := 10
abbrev hourWheelTeeth   : Int := 40
abbrev ratchetTeeth     : Int := 60
/-- Turns of mainspring between fully wound and run down. -/
abbrev springTurns      : Int := 7
abbrev beatsPerSecond   : Int := 5

/-- Proves linear facts about gear trains: unfold the mesh law, then
integer linear arithmetic. -/
macro "gears" : tactic =>
  `(tactic| (simp only [Meshed, barrelTeeth,
      centrePinion,
      centreWheelTeeth,
      thirdPinion,
      thirdWheelTeeth,
      fourthPinion,
      fourthWheelTeeth,
      escapePinion,
      escapeTeeth,
      cannonPinion,
      minuteWheelTeeth,
      minutePinion,
      hourWheelTeeth,
      ratchetTeeth,
      springTurns,
      beatsPerSecond,
      rev] at *; omega))

/-! ## 1. Mainspring and barrel -/

/-- **Barrel.** Its 72 teeth drive the 12-leaf centre pinion: the centre
wheel turns 6 times for each turn of the barrel, the other way. -/
theorem barrel_drives_centre {b c : Int}
    (h : Meshed barrelTeeth centrePinion b c) : c = -6 * b := by gears

/-- **Mainspring.** What is stored is what was wound in minus what the
barrel has paid out.  `arbor` and `barrel` are positions of the two ends of
the spring. -/
def stored (arbor barrel : Int) : Int := barrel - arbor

/-- Winding (arbor turns by `w` in the tightening direction, negative here)
adds exactly `w`; running (barrel turns by `d`) removes exactly `d`. -/
theorem stored_bookkeeping (arbor barrel w d : Int) :
    stored (arbor - w) (barrel - d) = stored arbor barrel + w - d := by
  unfold stored; omega

/-- **Power reserve.** Seven turns of mainspring let the centre wheel (the
minute hand) make exactly 42 turns: 42 hours. -/
theorem power_reserve {b c : Int}
    (h : Meshed barrelTeeth centrePinion b c) (hb : b = -(springTurns * rev)) :
    c = 42 * rev := by gears

/-! ## 2. Ratchet wheel and click -/

/-- A twist applied to the ratchet wheel: in the winding direction, or
backwards (which is what the wound mainspring is always trying to do). -/
inductive Twist | wind | back
  deriving DecidableEq, Repr

/-- The click lets the ratchet advance one tooth when wound and blocks it
when twisted back.  The state is the number of teeth wound. -/
def click (teeth : Int) : Twist → Int
  | .wind => teeth + 1
  | .back => teeth

/-- **Click.** Whatever sequence of twists is applied, the ratchet never
goes backwards: the mainspring cannot unwind through the winding side. -/
theorem click_never_unwinds (ts : List Twist) (teeth : Int) :
    teeth ≤ ts.foldl click teeth := by
  induction ts generalizing teeth with
  | nil => simp
  | cons t ts ih =>
    simp only [List.foldl_cons]
    have h := ih (click teeth t)
    cases t <;> simp only [click] at * <;> omega

/-- **Ratchet wheel.** 60 teeth: one click winds the arbor 1/60 turn. -/
theorem ratchet_step : ratchetTeeth * 3600 = rev := by decide

/-! ## 3. The going train: centre, third, fourth, escape -/

/-- **Centre, third and fourth wheels, escape pinion.**  Any positions that
respect the three meshes satisfy: third = −8 × centre, fourth = 60 × centre,
escape = −600 × centre. -/
theorem going_train {c t f e : Int}
    (h1 : Meshed centreWheelTeeth thirdPinion c t)
    (h2 : Meshed thirdWheelTeeth fourthPinion t f)
    (h3 : Meshed fourthWheelTeeth escapePinion f e) :
    t = -8 * c ∧ f = 60 * c ∧ e = -600 * c := by gears

/-- The fourth wheel turns 60 times per turn of the centre wheel, in the
same direction: a seconds hand on it is correct if the centre wheel carries
the minute hand. -/
theorem fourth_is_seconds {c t f : Int}
    (h1 : Meshed centreWheelTeeth thirdPinion c t)
    (h2 : Meshed thirdWheelTeeth fourthPinion t f) : f = 60 * c := by gears

/-! ## 4. Escape wheel and pallet fork -/

/-- Escape wheel position counted in half-teeth (15 teeth = 30 steps per
turn).  A tooth stands at the entry pallet on even steps. -/
def toothAtEntry (s : Int) : Prop := s % 2 = 0

/-- The two pallets embrace 2½ teeth = 5 half-teeth, so a tooth stands at
the exit pallet when `s + 5` is even. -/
def toothAtExit (s : Int) : Prop := (s + 5) % 2 = 0

/-- **Pallet geometry.** Because the pallets span 2½ teeth, at every step
exactly one pallet has a tooth in front of it. -/
theorem exactly_one_pallet (s : Int) :
    (toothAtEntry s ∧ ¬ toothAtExit s) ∨ (¬ toothAtEntry s ∧ toothAtExit s) := by
  unfold toothAtEntry toothAtExit; omega

/-- State of the escapement: steps released, and which banking pin the fork
rests on (`false` = entry stone is in the wheel, `true` = exit stone is). -/
structure Esc where
  steps : Int
  fork  : Bool
  deriving DecidableEq, Repr

/-- The wheel is held: the stone that is in the wheel has a tooth on it. -/
def Esc.Locked (s : Esc) : Prop :=
  if s.fork then toothAtExit s.steps else toothAtEntry s.steps

/-- One beat: the balance throws the fork across, one tooth escapes and the
wheel advances half a tooth onto the other stone. -/
def Esc.beat (s : Esc) : Esc := ⟨s.steps + 1, !s.fork⟩

/-- **Pallet fork.** After a beat the wheel is locked again, on the other
stone.  So the train can never run free. -/
theorem Esc.beat_locked (s : Esc) (h : s.Locked) : s.beat.Locked := by
  cases s with
  | mk steps fork =>
    cases fork <;> simp [Esc.Locked, Esc.beat, toothAtEntry, toothAtExit] at * <;> omega

/-- **Escape wheel.** `n` beats release exactly `n` half-teeth: the wheel
counts the swings of the balance. -/
theorem Esc.beats_count (n : Nat) (s : Esc) :
    (iter Esc.beat n s).steps = s.steps + n := by
  induction n generalizing s with
  | zero => simp [iter]
  | succ n ih => simp only [iter, ih, Esc.beat]; omega

/-- The fork is back on the same banking pin after every two beats. -/
theorem Esc.fork_period (s : Esc) : s.beat.beat.fork = s.fork := by
  simp [Esc.beat]

/-- Half a tooth of a 15-tooth wheel is 12° = 7200 u; 30 beats = one turn. -/
theorem escape_step : 2 * escapeTeeth * 7200 = rev := by decide

/-- Fork position as a function of the impulse-pin position `θ`, both in
the same unit, with banking pins at `±L`: the fork follows the pin inside
the window and rests on a banking pin outside it. -/
def forkPos (L θ : Int) : Int := max (-L) (min L θ)

/-- Inside the lift window the fork follows the impulse pin. -/
theorem fork_follows_pin {L θ : Int} (h1 : -L ≤ θ) (h2 : θ ≤ L) :
    forkPos L θ = θ := by unfold forkPos; omega

/-- **Detached escapement.** Outside the window the fork sits still on a
banking pin, whatever the balance does: the balance swings free. -/
theorem fork_rests_on_banking {L θ θ' : Int} (hL : 0 ≤ L)
    (h : L ≤ θ) (h' : L ≤ θ') : forkPos L θ = L ∧ forkPos L θ' = forkPos L θ := by
  unfold forkPos; omega

/-- The banking pins bound the fork. -/
theorem fork_bounded {L : Int} (θ : Int) (hL : 0 ≤ L) :
    -L ≤ forkPos L θ ∧ forkPos L θ ≤ L := by unfold forkPos; omega

/-! ## 5. Balance wheel and hairspring

Stated over any commutative ring `R` (so in particular over ℝ):
`I` = moment of inertia of the balance, `k` = stiffness of the hairspring,
`θ` = angle, `ω` = angular velocity, `α` = angular acceleration. -/

/-- **Hairspring law** (Hooke) driving the **balance** (Newton):
`I·α = −k·θ`. -/
def Oscillates {R : Type} [Lean.Grind.CommRing R] (I k θ α : R) : Prop :=
  I * α = -(k * θ)

/-- **Isochronism.** The law is linear: scale the whole swing by any factor
`c` and it is still a valid motion, with the same timing.  Big swings and
small swings take the same time, so the rate does not depend on how hard the
mainspring pushes. -/
theorem isochronous {R : Type} [Lean.Grind.CommRing R] {I k θ α : R}
    (h : Oscillates I k θ α) (c : R) : Oscillates I k (c * θ) (c * α) := by
  unfold Oscillates at *; grind

/-- **Energy.** The rate of change of `½·I·ω² + ½·k·θ²`, which is
`I·ω·α + k·θ·ω`, is zero: the balance and hairspring trade kinetic and
elastic energy back and forth without loss. -/
theorem energy_conserved {R : Type} [Lean.Grind.CommRing R] {I k θ α : R}
    (h : Oscillates I k θ α) (ω : R) : I * ω * α + k * θ * ω = 0 := by
  unfold Oscillates at *; grind

/-- Each full oscillation passes the centre twice: two beats.  At
5 beats per second the balance gives 18 000 beats per hour. -/
theorem beats_per_hour : beatsPerSecond * 3600 = 18000 := by decide

/-! ## 6. Motion works: cannon pinion, minute wheel, hour wheel -/

/-- **Cannon pinion, minute wheel, hour wheel.**  Two meshes, 12→36 and
10→40, make the hour wheel turn once for 12 turns of the cannon pinion, in
the same direction. -/
theorem motion_works {c m h : Int}
    (h1 : Meshed cannonPinion minuteWheelTeeth c m)
    (h2 : Meshed minutePinion hourWheelTeeth m h) :
    c = -3 * m ∧ m = -4 * h ∧ c = 12 * h := by gears

/-! ## 7. Mainplate: centre distances -/

/-- **Mainplate.** Two gears of module `m` mesh when their centres are
`m·(a+b)/2` apart.  The hour wheel must sit on the same centre as the cannon
pinion, so both motion-work meshes need the same centre distance.  That holds
exactly when the modules are in the ratio 25 : 24. -/
theorem coaxial_hour_wheel (m₁ m₂ : Int) :
    m₁ * (cannonPinion + minuteWheelTeeth) = m₂ * (minutePinion + hourWheelTeeth)
      ↔ 24 * m₁ = 25 * m₂ := by
  simp only [cannonPinion, minuteWheelTeeth, minutePinion, hourWheelTeeth]
  constructor <;> intro h <;> omega

/-! ## 8. The whole watch -/

/-- Position of each arbor after `n` beats. -/
def escapeWheel (n : Int) : Int := -7200 * n
def fourthWheel (n : Int) : Int := 720 * n     -- carries the seconds hand
def thirdWheel  (n : Int) : Int := -96 * n
def centreWheel (n : Int) : Int := 12 * n      -- carries the minute hand
def barrel      (n : Int) : Int := -2 * n
def minuteWheel (n : Int) : Int := -4 * n
def hourWheel   (n : Int) : Int := n           -- carries the hour hand

/-- These positions respect every mesh in the watch. -/
theorem positions_mesh (n : Int) :
    Meshed barrelTeeth centrePinion (barrel n) (centreWheel n) ∧
    Meshed centreWheelTeeth thirdPinion (centreWheel n) (thirdWheel n) ∧
    Meshed thirdWheelTeeth fourthPinion (thirdWheel n) (fourthWheel n) ∧
    Meshed fourthWheelTeeth escapePinion (fourthWheel n) (escapeWheel n) ∧
    Meshed cannonPinion minuteWheelTeeth (centreWheel n) (minuteWheel n) ∧
    Meshed minutePinion hourWheelTeeth (minuteWheel n) (hourWheel n) := by
  simp only [barrel, centreWheel, thirdWheel, fourthWheel, escapeWheel,
    minuteWheel, hourWheel]
  gears

/-- **They are the only positions that do.**  If the escape wheel has been
let through `n` half-teeth, every other arbor in the watch is forced. -/
theorem positions_forced {n b c t f e m h : Int}
    (he : e = escapeWheel n)
    (h0 : Meshed barrelTeeth centrePinion b c)
    (h1 : Meshed centreWheelTeeth thirdPinion c t)
    (h2 : Meshed thirdWheelTeeth fourthPinion t f)
    (h3 : Meshed fourthWheelTeeth escapePinion f e)
    (h4 : Meshed cannonPinion minuteWheelTeeth c m)
    (h5 : Meshed minutePinion hourWheelTeeth m h) :
    b = barrel n ∧ c = centreWheel n ∧ t = thirdWheel n ∧ f = fourthWheel n ∧
    m = minuteWheel n ∧ h = hourWheel n := by
  simp only [barrel, centreWheel, thirdWheel, fourthWheel, escapeWheel,
    minuteWheel, hourWheel] at *
  gears

/-- **Seconds hand:** one turn every 300 beats = 60 s. -/
theorem seconds_hand (n : Int) :
    fourthWheel (n + 60 * beatsPerSecond) = fourthWheel n + rev := by
  simp only [fourthWheel, beatsPerSecond, rev]; omega

/-- **Minute hand:** one turn every 18 000 beats = 1 h. -/
theorem minute_hand (n : Int) :
    centreWheel (n + 3600 * beatsPerSecond) = centreWheel n + rev := by
  simp only [centreWheel, beatsPerSecond, rev]; omega

/-- **Hour hand:** one turn every 216 000 beats = 12 h. -/
theorem hour_hand (n : Int) :
    hourWheel (n + 12 * 3600 * beatsPerSecond) = hourWheel n + rev := by
  simp only [hourWheel, beatsPerSecond, rev]; omega

/-- Running state of the watch: beats counted, and mainspring left (in u of
barrel rotation). -/
structure State where
  beats  : Int
  spring : Int
  deriving DecidableEq, Repr

/-- One beat costs 2 u of barrel rotation.  With no spring left, nothing
moves. -/
def tick (s : State) : State :=
  if 2 ≤ s.spring then ⟨s.beats + 1, s.spring - 2⟩ else s

/-- While there is spring left, `k` ticks are `k` beats and use `2k` u. -/
theorem runs_while_wound (k : Nat) (s : State) (h : 2 * (k : Int) ≤ s.spring) :
    iter tick k s = ⟨s.beats + k, s.spring - 2 * k⟩ := by
  induction k generalizing s with
  | zero => simp [iter]
  | succ k ih =>
    have h2 : (2 : Int) ≤ s.spring := by omega
    simp only [iter, tick, h2, ite_true]
    rw [ih]
    · simp only [State.mk.injEq]; omega
    · simp only; omega

/-- A run-down watch stays stopped. -/
theorem stops_when_run_down (k : Nat) (s : State) (h : s.spring < 2) :
    iter tick k s = s := by
  induction k with
  | zero => rfl
  | succ k ih =>
    have : tick s = s := by
      unfold tick
      have : ¬ (2 ≤ s.spring) := by omega
      simp [this]
    simp only [iter, this, ih]

/-- **A full wind runs for exactly 42 hours** (756 000 beats) and then the
watch stops. -/
theorem full_wind_runs_42_hours :
    iter tick (42 * 18000) ⟨0, springTurns * rev⟩ = ⟨42 * 18000, 0⟩ := by
  have h := runs_while_wound (42 * 18000) ⟨0, springTurns * rev⟩ (by decide)
  rw [h]; decide

/-! ## 9. Setting the hands

The cannon pinion is only a friction fit on the centre arbor.  Push the
minute hand round and the cannon pinion slips on the arbor, taking the minute
wheel, the hour wheel and both hands with it, while the train stays where it
is.  `s` is how far it has been slipped, in u of hour-hand travel. -/

/-- Dial-side positions after `n` beats with the hands slipped by `s`. -/
def cannonSet     (n s : Int) : Int := 12 * n + 12 * s   -- carries the minute hand
def minuteWheelSet (n s : Int) : Int := -4 * n - 4 * s
def hourWheelSet  (n s : Int) : Int := n + s             -- carries the hour hand

/-- With no slip these are the positions of section 8. -/
theorem unset_is_original (n : Int) :
    cannonSet n 0 = centreWheel n ∧ minuteWheelSet n 0 = minuteWheel n ∧
    hourWheelSet n 0 = hourWheel n := by
  simp only [cannonSet, minuteWheelSet, hourWheelSet, centreWheel, minuteWheel, hourWheel]
  omega

/-- **Setting keeps the motion works in mesh**, whatever the slip. -/
theorem set_keeps_mesh (n s : Int) :
    Meshed cannonPinion minuteWheelTeeth (cannonSet n s) (minuteWheelSet n s) ∧
    Meshed minutePinion hourWheelTeeth (minuteWheelSet n s) (hourWheelSet n s) := by
  simp only [cannonSet, minuteWheelSet, hourWheelSet]
  gears

/-- **Setting only slips the clutch.**  The cannon pinion ends up exactly
`12·s` ahead of the centre arbor; the train positions do not mention `s`. -/
theorem set_slips_clutch (n s : Int) : cannonSet n s - centreWheel n = 12 * s := by
  simp only [cannonSet, centreWheel]; omega

/-- **Any time can be set:** for every hour-hand position `h` there is a
slip that puts the hour hand there. -/
theorem set_reaches_any_time (n h : Int) : ∃ s, hourWheelSet n s = h :=
  ⟨h - n, by simp only [hourWheelSet]; omega⟩

/-- **The hands cannot be set out of step:** the minute hand is always at
12 × the hour hand. -/
theorem hands_stay_in_step (n s : Int) : cannonSet n s = 12 * hourWheelSet n s := by
  simp only [cannonSet, hourWheelSet]; omega

/-- **A set watch keeps running from where it was set:** `k` more beats move
the hour hand `k` u and the minute hand `12·k` u. -/
theorem running_keeps_setting (n k s : Int) :
    hourWheelSet (n + k) s = hourWheelSet n s + k ∧
    cannonSet (n + k) s = cannonSet n s + 12 * k := by
  simp only [cannonSet, hourWheelSet]; omega

/-- **The seconds hand cannot be set**, because it is fixed to the fourth
wheel.  It can only be brought round by letting the watch run: any reading
`720·j` is reached within 300 beats (one minute). -/
theorem seconds_by_running (n j : Int) :
    ∃ k, 0 ≤ k ∧ k < 300 ∧ (fourthWheel (n + k) - 720 * j) % rev = 0 := by
  refine ⟨(j - n) % 300, by omega, by omega, ?_⟩
  simp only [fourthWheel, rev]; omega

end Watch

/-! ## Constants handed to the animation -/

open Watch in
#eval IO.println <| "{" ++ ", ".intercalate [
  s!"\"rev\": {rev}",
  s!"\"barrelTeeth\": {barrelTeeth}", s!"\"centrePinion\": {centrePinion}",
  s!"\"centreWheelTeeth\": {centreWheelTeeth}", s!"\"thirdPinion\": {thirdPinion}",
  s!"\"thirdWheelTeeth\": {thirdWheelTeeth}", s!"\"fourthPinion\": {fourthPinion}",
  s!"\"fourthWheelTeeth\": {fourthWheelTeeth}", s!"\"escapePinion\": {escapePinion}",
  s!"\"escapeTeeth\": {escapeTeeth}", s!"\"cannonPinion\": {cannonPinion}",
  s!"\"minuteWheelTeeth\": {minuteWheelTeeth}", s!"\"minutePinion\": {minutePinion}",
  s!"\"hourWheelTeeth\": {hourWheelTeeth}", s!"\"ratchetTeeth\": {ratchetTeeth}",
  s!"\"springTurns\": {springTurns}", s!"\"beatsPerSecond\": {beatsPerSecond}",
  s!"\"perBeat\": \{\"escape\": {escapeWheel 1}, \"fourth\": {fourthWheel 1}, \"third\": {thirdWheel 1}, \"centre\": {centreWheel 1}, \"barrel\": {barrel 1}, \"minuteWheel\": {minuteWheel 1}, \"hour\": {hourWheel 1}}"
  ] ++ "}"

#print axioms Watch.positions_forced
#print axioms Watch.full_wind_runs_42_hours
#print axioms Watch.energy_conserved
#print axioms Watch.isochronous
#print axioms Watch.click_never_unwinds
#print axioms Watch.Esc.beat_locked
#print axioms Watch.seconds_by_running
#print axioms Watch.set_reaches_any_time
