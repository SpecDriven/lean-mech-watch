/-!
# A Rolex movement, calibre 3230, proved part by part

The self-winding, time-only movement of the Oyster Perpetual 36:

  rotor → reversing wheels → intermediate wheel → driving wheel ─┐
  crown → stem → winding pinion → crown wheels ──────────────────┴→ ratchet wheel → mainspring
  mainspring → barrel → great wheel → third wheel → second wheel
             → escape wheel → pallet fork → balance + hairspring,
  barrel → minute pinion → cannon pinion → minute wheel → hour wheel → hands,
  crown pulled out:  sliding pinion → setting wheels → minute wheel.

Everything here is checked by Lean 4 core alone: no Mathlib, no `sorry`, and
no axioms beyond Lean's three standard ones (see `#print axioms` at the end).

## What is Rolex's and what is reconstructed

Published by Rolex and used as given: 8 beats per second (28 800 per hour),
about 70 hours of power reserve, a rotor that winds in both directions through
reversing wheels, the three crown positions (screwed down, winding clockwise
only, setting with the seconds hand stopped), centre seconds, a lever
escapement with two pallets, a free-sprung balance regulated by its inertia,
and a rate within 2 seconds a day.  The 20 escape-wheel teeth are from
Rolex's patent EP 2 336 832.

The layout (which wheel drives which) follows Rolex's technical information
for the preceding calibre 3135, whose part numbering the 32xx family keeps:
the second wheel is at the centre and carries the seconds hand directly, the
great wheel is off-centre, and the minute hand rides on a separate minute
pinion at the centre.  That the barrel drives that minute pinion is an
inference; the document does not say.

Rolex does not publish its tooth counts.  The barrel ratio 98 : 16 is an
outside estimate; every other count below is a reconstruction, chosen so that
each published behaviour comes out exactly.  They are not a parts
specification.

## Units

* Position of every arbor is an integer number of **u**, where
  `16 934 400 u = one revolution`.  It is the coarsest unit in which every
  arbor of this movement moves a whole number of units per beat: the barrel
  96 u, the hour hand 49 u.
* Sign is direction seen from the dial: positive = clockwise.
* Time is counted in **beats** (one swing of the balance).  The balance
  makes 8 beats per second.
-/

namespace Rolex

/-- One full revolution, in u. -/
abbrev rev : Int := 16934400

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

abbrev barrelTeeth           : Int := 98
abbrev greatPinion           : Int := 16
abbrev minutePinion          : Int := 16
abbrev greatWheelTeeth       : Int := 80
abbrev thirdPinion           : Int := 10
abbrev thirdWheelTeeth       : Int := 75
abbrev secondPinion          : Int := 10
abbrev secondWheelTeeth      : Int := 84
abbrev escapePinion          : Int := 7
abbrev escapeTeeth           : Int := 20
abbrev cannonPinion          : Int := 12
abbrev minuteWheelTeeth      : Int := 36
abbrev minuteWheelPinion     : Int := 10
abbrev hourWheelTeeth        : Int := 40
abbrev ratchetTeeth          : Int := 98
abbrev windingPinion         : Int := 28
abbrev crownWheelTeeth       : Int := 36
abbrev intermediateCrownTeeth : Int := 30
abbrev slidingPinion         : Int := 12
abbrev settingWheelTeeth     : Int := 16
abbrev rotorPinion           : Int := 20
abbrev reverserTeeth         : Int := 60
abbrev reverserPinion        : Int := 12
abbrev intermediateTeeth     : Int := 36
abbrev intermediatePinion    : Int := 12
abbrev drivingTeeth          : Int := 36
abbrev drivingPinion         : Int := 16
/-- Power reserve the mainspring is made for, in hours. -/
abbrev reserveHours          : Int := 70
abbrev beatsPerSecond        : Int := 8
/-- Barrel rotation that one beat costs, in u. -/
abbrev drain                 : Int := 96
/-- What a full mainspring holds, in u of barrel rotation: 70 hours of beats. -/
abbrev springCap             : Int := reserveHours * 3600 * beatsPerSecond * drain

/-- Proves linear facts about gear trains: unfold the mesh law, then
integer linear arithmetic. -/
macro "gears" : tactic =>
  `(tactic| (simp only [Meshed, barrelTeeth,
      greatPinion,
      minutePinion,
      greatWheelTeeth,
      thirdPinion,
      thirdWheelTeeth,
      secondPinion,
      secondWheelTeeth,
      escapePinion,
      escapeTeeth,
      cannonPinion,
      minuteWheelTeeth,
      minuteWheelPinion,
      hourWheelTeeth,
      ratchetTeeth,
      windingPinion,
      crownWheelTeeth,
      intermediateCrownTeeth,
      slidingPinion,
      settingWheelTeeth,
      rotorPinion,
      reverserTeeth,
      reverserPinion,
      intermediateTeeth,
      intermediatePinion,
      drivingTeeth,
      drivingPinion,
      reserveHours,
      beatsPerSecond,
      drain,
      springCap,
      rev] at *; omega))

/-! ## 1. Mainspring, slipping bridle and barrel -/

/-- **Mainspring.** What is stored is what was wound in minus what the
barrel has paid out.  `arbor` and `barrel` are positions of the two ends of
the spring. -/
def stored (arbor barrel : Int) : Int := barrel - arbor

/-- Winding (arbor turns by `w` in the tightening direction, negative here)
adds exactly `w`; running (barrel turns by `d`) removes exactly `d`. -/
theorem stored_bookkeeping (arbor barrel w d : Int) :
    stored (arbor - w) (barrel - d) = stored arbor barrel + w - d := by
  unfold stored; omega

/-- **Slipping bridle.** The outer end of the mainspring is not hooked to
the barrel.  A sprung bridle presses it against the barrel wall and holds by
friction, so a full spring slips instead of tightening further.  Winding `w`
into a spring holding `s` leaves `min cap (s + w)`. -/
def bridle (s w : Int) : Int := min springCap (s + w)

/-- **The watch cannot be overwound**, by the rotor or by the crown. -/
theorem bridle_never_overwinds (s w : Int) : bridle s w ≤ springCap := by
  unfold bridle; omega

/-- Below full, every turn wound in is kept. -/
theorem bridle_keeps_what_fits {s w : Int} (h : s + w ≤ springCap) :
    bridle s w = s + w := by
  unfold bridle; omega

/-- At full, the rest slips away along the barrel wall. -/
theorem bridle_slips_when_full {s w : Int} (h : springCap ≤ s + w) :
    bridle s w = springCap := by
  unfold bridle; omega

/-- Winding never costs energy: the spring holds at least what it held. -/
theorem bridle_never_loses {s w : Int} (hs : s ≤ springCap) (hw : 0 ≤ w) :
    s ≤ bridle s w := by
  unfold bridle; omega

/-- **Barrel.** Its 98 teeth drive the 16-leaf minute pinion at the
centre: 6⅛ turns of the pinion for each turn of the barrel, the other way.
One barrel turn lasts 6 h 7½ min. -/
theorem barrel_drives_centre {b c : Int}
    (h : Meshed barrelTeeth minutePinion b c) : 8 * c = -49 * b := by gears

/-- The spring is as long as 70 hours need: 11 3/7 turns of the barrel. -/
theorem spring_turns : 7 * springCap = 80 * rev := by decide

/-- **Power reserve.** Paying out a full mainspring turns the minute pinion
(the minute hand) exactly 70 times: 70 hours. -/
theorem power_reserve {b c : Int}
    (h : Meshed barrelTeeth minutePinion b c) (hb : b = -springCap) :
    c = 70 * rev := by gears

/-! ## 2. Winding by hand: crown, stem, winding pinion, crown wheels, ratchet

The stem lies in the plane of the movement, so "clockwise" for it means as
you face the crown.  On the barrel arbor the tightening direction is
negative, the way the barrel itself turns when the watch runs. -/

/-- The three positions of the screw-down crown. -/
inductive Crown | screwed | winding | setting
  deriving DecidableEq, Repr

/-- **Sliding pinion** (clutch).  It turns with the stem.  In the winding
position its saw-shaped end teeth face the winding pinion: they carry a
clockwise turn of the crown and ride over each other the other way. -/
def breguet (c : Int) : Int := max 0 c

/-- Clockwise, the clutch carries the whole turn. -/
theorem breguet_carries {c : Int} (h : 0 ≤ c) : breguet c = c := by
  unfold breguet; omega

/-- Anticlockwise, it slips: nothing reaches the winding pinion. -/
theorem breguet_slips {c : Int} (h : c ≤ 0) : breguet c = 0 := by
  unfold breguet; omega

/-- **Winding stem and winding pinion.**  How far the winding pinion turns
when the crown is turned by `c`.  Only the winding position couples them. -/
def windingPinionTurn : Crown → Int → Int
  | .winding, c => breguet c
  | _,        _ => 0

/-- Screwed down or pulled out, the crown does not wind. -/
theorem winds_only_in_winding_position (c : Int) :
    windingPinionTurn .screwed c = 0 ∧ windingPinionTurn .setting c = 0 := by
  simp [windingPinionTurn]

/-- **Crown wheel and intermediate crown wheel.**  They carry the winding
pinion's motion to the ratchet wheel on the barrel arbor.  Both are idlers,
so only the two outer tooth counts matter: 98 / 28, seven turns of the crown
for two turns of the arbor, in the tightening direction. -/
theorem winding_works {p k j a : Int}
    (h1 : Meshed windingPinion crownWheelTeeth p k)
    (h2 : Meshed crownWheelTeeth intermediateCrownTeeth k j)
    (h3 : Meshed intermediateCrownTeeth ratchetTeeth j a) : 2 * p = -7 * a := by gears

/-- **Forty clockwise turns of the crown wind a run-down watch fully.** -/
theorem forty_turns_fill_the_spring {c p k j a : Int} (hc : c = 40 * rev)
    (hp : p = windingPinionTurn .winding c)
    (h1 : Meshed windingPinion crownWheelTeeth p k)
    (h2 : Meshed crownWheelTeeth intermediateCrownTeeth k j)
    (h3 : Meshed intermediateCrownTeeth ratchetTeeth j a) : a = -springCap := by
  have hp' : p = c := by simp only [windingPinionTurn, breguet, rev] at *; omega
  subst hp'; gears

/-- Turning the crown anticlockwise does nothing at all. -/
theorem backwards_winds_nothing {c p k j a : Int} (hc : c ≤ 0)
    (hp : p = windingPinionTurn .winding c)
    (h1 : Meshed windingPinion crownWheelTeeth p k)
    (h2 : Meshed crownWheelTeeth intermediateCrownTeeth k j)
    (h3 : Meshed intermediateCrownTeeth ratchetTeeth j a) : a = 0 := by
  have hp' : p = 0 := by simp only [windingPinionTurn, breguet] at hp; omega
  subst hp'; gears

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

/-- **Ratchet wheel.** 98 teeth: one click winds the arbor 1/98 turn. -/
theorem ratchet_step : ratchetTeeth * 172800 = rev := by decide

/-! ## 3. Self-winding: rotor, reversing wheels, reduction wheels -/

/-- The clutch inside a reversing wheel: its wheel carries its pinion along
in one direction and runs free in the other. -/
def oneWay (u : Int) : Int := max 0 u

/-- **Reversing wheels.**  Two of them, in mesh with each other, so they
always turn opposite ways.  Each has a one-way clutch down to its pinion, and
both pinions drive the same wheel.  What that wheel receives is the sum. -/
def reverserOut (u₁ u₂ : Int) : Int := oneWay u₁ + oneWay u₂

/-- Exactly one of the two clutches carries the load; the other runs free. -/
theorem one_reverser_drives {u₁ u₂ : Int}
    (h : Meshed reverserTeeth reverserTeeth u₁ u₂) :
    oneWay u₁ = 0 ∨ oneWay u₂ = 0 := by
  simp only [oneWay] at *; gears

/-- **The rotor winds whichever way it swings.**  The first reversing wheel
is turned by the rotor's pinion (20 into 60), the second by the first.
Their output is one third of the size of the swing, never negative. -/
theorem reversers_rectify {r u₁ u₂ : Int}
    (h1 : Meshed rotorPinion reverserTeeth r u₁)
    (h2 : Meshed reverserTeeth reverserTeeth u₁ u₂) :
    3 * reverserOut u₁ u₂ = max r (-r) := by
  simp only [reverserOut, oneWay] at *; gears

/-- **Intermediate wheel and driving wheel for the ratchet wheel.**  Three
more meshes, 12 → 36, 12 → 36 and 16 → 98, slow the motion another 55⅛
times and deliver it to the ratchet wheel in the tightening direction. -/
theorem reduction_train {o i d a : Int}
    (h1 : Meshed reverserPinion intermediateTeeth o i)
    (h2 : Meshed intermediatePinion drivingTeeth i d)
    (h3 : Meshed drivingPinion ratchetTeeth d a) : 8 * o = -441 * a := by gears

/-- **Rotor.**  From the rotor to the barrel arbor: 1323 turns of the rotor,
in either direction or any mixture, wind the arbor 8 turns. -/
theorem rotor_winds_both_ways {r u₁ u₂ i d a : Int}
    (h1 : Meshed rotorPinion reverserTeeth r u₁)
    (h2 : Meshed reverserTeeth reverserTeeth u₁ u₂)
    (h3 : Meshed reverserPinion intermediateTeeth (reverserOut u₁ u₂) i)
    (h4 : Meshed intermediatePinion drivingTeeth i d)
    (h5 : Meshed drivingPinion ratchetTeeth d a) :
    1323 * a = -(8 * max r (-r)) := by
  have hr := reversers_rectify h1 h2
  have hd := reduction_train h3 h4 h5
  omega

/-- Rotor travel counted so far, after one more swing `r` either way. -/
def swing (total r : Int) : Int := total + max r (-r)

/-- **No movement of the wrist can unwind the watch.**  Whatever swings the
rotor makes, the travel that reaches the ratchet wheel only grows. -/
theorem rotor_never_unwinds (rs : List Int) (total : Int) :
    total ≤ rs.foldl swing total := by
  induction rs generalizing total with
  | nil => simp
  | cons r rs ih =>
    simp only [List.foldl_cons]
    have h := ih (swing total r)
    simp only [swing] at *; omega

/-- **27 turns of the rotor pay for one hour**, 648 for a day.  An hour of
running costs 28 800 beats × 96 u of barrel rotation, and the rotor winds
8 u of arbor for every 1323 u it travels. -/
theorem rotor_turns_per_hour :
    1323 * (3600 * beatsPerSecond * drain) = 8 * (27 * rev) := by decide

/-! ## 4. The going train: great, third, second, escape

Rolex's names: the *great wheel* is what older watches call the centre wheel,
here moved off-centre; the *second wheel* is the seconds (fourth) wheel. -/

/-- **Great, third and second wheels, escape pinion.**  Any positions that
respect the three meshes satisfy: third = −8 × great, second = 60 × great,
escape = −720 × great. -/
theorem going_train {g t f e : Int}
    (h1 : Meshed greatWheelTeeth thirdPinion g t)
    (h2 : Meshed thirdWheelTeeth secondPinion t f)
    (h3 : Meshed secondWheelTeeth escapePinion f e) :
    t = -8 * g ∧ f = 60 * g ∧ e = -720 * g := by gears

/-- **Great wheel and minute pinion.**  The barrel drives two 16-leaf
pinions at different places on its rim: the great wheel's, which feeds the
train, and the minute pinion at the centre, which carries the minute hand.
They never touch, yet they turn exactly together. -/
theorem great_wheel_keeps_pace {b g c : Int}
    (h1 : Meshed barrelTeeth greatPinion b g)
    (h2 : Meshed barrelTeeth minutePinion b c) : g = c := by gears

/-- **Centre seconds.**  The second wheel sits at the centre of the
movement, its arbor running up through the hollow minute pinion.  The two
are on different branches from the barrel, and still the second wheel turns
exactly 60 times per turn of the minute pinion, in the same direction. -/
theorem second_wheel_is_seconds {b g c t f : Int}
    (h0 : Meshed barrelTeeth greatPinion b g)
    (hc : Meshed barrelTeeth minutePinion b c)
    (h1 : Meshed greatWheelTeeth thirdPinion g t)
    (h2 : Meshed thirdWheelTeeth secondPinion t f) : f = 60 * c := by gears

/-! ## 5. Chronergy escapement: escape wheel and pallet fork -/

/-- Escape wheel position counted in half-teeth (20 teeth = 40 steps per
turn).  A tooth stands at the entry pallet on even steps. -/
def toothAtEntry (s : Int) : Prop := s % 2 = 0

/-- The two pallets embrace 3½ teeth = 7 half-teeth, so a tooth stands at
the exit pallet when `s + 7` is even. -/
def toothAtExit (s : Int) : Prop := (s + 7) % 2 = 0

/-- **Pallet geometry.** Because the pallets span 3½ teeth, at every step
exactly one pallet has a tooth in front of it. -/
theorem exactly_one_pallet (s : Int) :
    (toothAtEntry s ∧ ¬ toothAtExit s) ∨ (¬ toothAtEntry s ∧ toothAtExit s) := by
  unfold toothAtEntry toothAtExit; omega

/-- State of the escapement: steps released, and which side the fork rests
on (`false` = entry stone is in the wheel, `true` = exit stone is). -/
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

/-- The fork is back on the same side after every two beats. -/
theorem Esc.fork_period (s : Esc) : s.beat.beat.fork = s.fork := by
  simp [Esc.beat]

/-- Half a tooth of a 20-tooth wheel is 9° = 423 360 u; 40 beats = one turn. -/
theorem escape_step : 2 * escapeTeeth * 423360 = rev := by decide

/-- Fork position as a function of the impulse-pin position `θ`, both in
the same unit, with bankings at `±L`: the fork follows the pin inside the
window and rests on a banking outside it. -/
def forkPos (L θ : Int) : Int := max (-L) (min L θ)

/-- Inside the lift window the fork follows the impulse pin. -/
theorem fork_follows_pin {L θ : Int} (h1 : -L ≤ θ) (h2 : θ ≤ L) :
    forkPos L θ = θ := by unfold forkPos; omega

/-- **Detached escapement.** Outside the window the fork sits still on a
banking, whatever the balance does: the balance swings free. -/
theorem fork_rests_on_banking {L θ θ' : Int} (hL : 0 ≤ L)
    (h : L ≤ θ) (h' : L ≤ θ') : forkPos L θ = L ∧ forkPos L θ' = forkPos L θ := by
  unfold forkPos; omega

/-- The bankings bound the fork. -/
theorem fork_bounded {L : Int} (θ : Int) (hL : 0 ≤ L) :
    -L ≤ forkPos L θ ∧ forkPos L θ ≤ L := by unfold forkPos; omega

/-! ## 6. Balance wheel, Parachrom hairspring, Microstella nuts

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

/-- **The rate is set by inertia and stiffness alone.**  A swing at rate `w`
(the square of its angular frequency) has `α = −w·θ`.  If it obeys the
hairspring law then `I·w = k` wherever the balance is off centre. -/
theorem rate_set_by_inertia {R : Type} [Lean.Grind.CommRing R] {I k θ w : R}
    (h : Oscillates I k θ (-(w * θ))) : (I * w - k) * θ = 0 := by
  unfold Oscillates at *; grind

/-- **Microstella nuts.**  There is no regulator on the hairspring.  The
watchmaker turns gold nuts on the rim inward, which lowers the inertia from
`I` to `I'`.  With the same hairspring the rate must rise: the watch gains. -/
theorem microstella_inward_gains {I I' w w' k : Int}
    (hI' : 0 < I') (hI : I' < I) (hw : 0 < w)
    (h : I * w = k) (h' : I' * w' = k) : w < w' := by
  apply Int.lt_of_not_ge
  intro hle
  have h1 : I' * w' ≤ I' * w := Int.mul_le_mul_of_nonneg_left hle (Int.le_of_lt hI')
  have h2 : I' * w < I * w := Int.mul_lt_mul_of_pos_right hI hw
  omega

/-- Each full oscillation passes the centre twice: two beats.  At
8 beats per second the balance gives 28 800 beats per hour. -/
theorem beats_per_hour : beatsPerSecond * 3600 = 28800 := by decide

/-! ## 7. Motion works: cannon pinion, minute wheel, hour wheel -/

/-- **Cannon pinion, minute wheel, hour wheel.**  Two meshes, 12→36 and
10→40, make the hour wheel turn once for 12 turns of the cannon pinion, in
the same direction. -/
theorem motion_works {c m h : Int}
    (h1 : Meshed cannonPinion minuteWheelTeeth c m)
    (h2 : Meshed minuteWheelPinion hourWheelTeeth m h) :
    c = -3 * m ∧ m = -4 * h ∧ c = 12 * h := by gears

/-! ## 8. Setting works: sliding pinion, setting wheels -/

/-- How far the sliding pinion turns the setting wheels when the crown is
turned by `c`.  Only the pulled-out position puts them in mesh, and there
both directions are carried. -/
def settingPinionTurn : Crown → Int → Int
  | .setting, c => c
  | _,        _ => 0

/-- Screwed down or in the winding position, the crown cannot move the hands. -/
theorem sets_only_when_pulled (c : Int) :
    settingPinionTurn .screwed c = 0 ∧ settingPinionTurn .winding c = 0 := by
  simp [settingPinionTurn]

/-- **Setting wheels.**  With the crown pulled out the sliding pinion meshes
with the first setting wheel, that with the second, that with the minute
wheel, and the minute wheel with the cannon pinion.  12 teeth at each end:
one turn of the crown is one turn of the minute hand, the same way. -/
theorem setting_train {p w₁ w₂ m c : Int}
    (h1 : Meshed slidingPinion settingWheelTeeth p w₁)
    (h2 : Meshed settingWheelTeeth settingWheelTeeth w₁ w₂)
    (h3 : Meshed settingWheelTeeth minuteWheelTeeth w₂ m)
    (h4 : Meshed cannonPinion minuteWheelTeeth c m) : c = p := by gears

/-! ## 9. Mainplate: centre distances -/

/-- **Mainplate.** Two gears of module `m` mesh when their centres are
`m·(a+b)/2` apart.  The hour wheel must sit on the same centre as the cannon
pinion, so both motion-work meshes need the same centre distance.  That holds
exactly when the modules are in the ratio 25 : 24. -/
theorem coaxial_hour_wheel (m₁ m₂ : Int) :
    m₁ * (cannonPinion + minuteWheelTeeth) = m₂ * (minuteWheelPinion + hourWheelTeeth)
      ↔ 24 * m₁ = 25 * m₂ := by
  simp only [cannonPinion, minuteWheelTeeth, minuteWheelPinion, hourWheelTeeth]
  constructor <;> intro h <;> omega

/-- The great wheel's pivot and the centre of the movement are the same
distance from the barrel, whatever the module: the plate puts both on one
circle around the barrel arbor. -/
theorem barrel_reaches_both (m : Int) :
    m * (barrelTeeth + greatPinion) = m * (barrelTeeth + minutePinion) := by rfl

/-! ## 10. The whole watch -/

/-- Position of each arbor after `n` beats. -/
def escapeWheel (n : Int) : Int := -423360 * n
def secondWheel (n : Int) : Int := 35280 * n   -- carries the seconds hand
def thirdWheel  (n : Int) : Int := -4704 * n
def greatWheel  (n : Int) : Int := 588 * n
def barrel      (n : Int) : Int := -96 * n
def centre      (n : Int) : Int := 588 * n     -- the minute pinion: carries the minute hand
def minuteWheel (n : Int) : Int := -196 * n
def hourWheel   (n : Int) : Int := 49 * n      -- carries the hour hand

/-- These positions respect every mesh of the going train and motion works. -/
theorem positions_mesh (n : Int) :
    Meshed barrelTeeth greatPinion (barrel n) (greatWheel n) ∧
    Meshed barrelTeeth minutePinion (barrel n) (centre n) ∧
    Meshed greatWheelTeeth thirdPinion (greatWheel n) (thirdWheel n) ∧
    Meshed thirdWheelTeeth secondPinion (thirdWheel n) (secondWheel n) ∧
    Meshed secondWheelTeeth escapePinion (secondWheel n) (escapeWheel n) ∧
    Meshed cannonPinion minuteWheelTeeth (centre n) (minuteWheel n) ∧
    Meshed minuteWheelPinion hourWheelTeeth (minuteWheel n) (hourWheel n) := by
  simp only [barrel, greatWheel, centre, thirdWheel, secondWheel, escapeWheel,
    minuteWheel, hourWheel]
  gears

/-- **They are the only positions that do.**  If the escape wheel has been
let through `n` half-teeth, every other arbor in the watch is forced. -/
theorem positions_forced {n b g c t f e m h : Int}
    (he : e = escapeWheel n)
    (h0 : Meshed barrelTeeth greatPinion b g)
    (hc : Meshed barrelTeeth minutePinion b c)
    (h1 : Meshed greatWheelTeeth thirdPinion g t)
    (h2 : Meshed thirdWheelTeeth secondPinion t f)
    (h3 : Meshed secondWheelTeeth escapePinion f e)
    (h4 : Meshed cannonPinion minuteWheelTeeth c m)
    (h5 : Meshed minuteWheelPinion hourWheelTeeth m h) :
    b = barrel n ∧ g = greatWheel n ∧ c = centre n ∧ t = thirdWheel n ∧
    f = secondWheel n ∧ m = minuteWheel n ∧ h = hourWheel n := by
  simp only [barrel, greatWheel, centre, thirdWheel, secondWheel, escapeWheel,
    minuteWheel, hourWheel] at *
  gears

/-- **Seconds hand:** one turn every 480 beats = 60 s. -/
theorem seconds_hand (n : Int) :
    secondWheel (n + 60 * beatsPerSecond) = secondWheel n + rev := by
  simp only [secondWheel, beatsPerSecond, rev]; omega

/-- **Minute hand:** one turn every 28 800 beats = 1 h. -/
theorem minute_hand (n : Int) :
    centre (n + 3600 * beatsPerSecond) = centre n + rev := by
  simp only [centre, beatsPerSecond, rev]; omega

/-- **Hour hand:** one turn every 345 600 beats = 12 h. -/
theorem hour_hand (n : Int) :
    hourWheel (n + 12 * 3600 * beatsPerSecond) = hourWheel n + rev := by
  simp only [hourWheel, beatsPerSecond, rev]; omega

/-- **Two seconds a day.**  A day is 691 200 beats.  A watch whose balance
makes within 16 beats of that shows the time within 2 seconds, which is
1/30 turn of the seconds hand. -/
theorem two_seconds_a_day {n : Int} (h1 : 691200 - 16 ≤ n) (h2 : n ≤ 691200 + 16) :
    -(rev / 30) ≤ secondWheel n - secondWheel 691200 ∧
    secondWheel n - secondWheel 691200 ≤ rev / 30 := by
  simp only [secondWheel, rev]; omega

/-- Running state of the watch: beats counted, mainspring left (in u of
barrel rotation) and where the crown is. -/
structure State where
  beats  : Int
  spring : Int
  crown  : Crown
  deriving DecidableEq, Repr

/-- One beat costs 96 u of barrel rotation.  With the crown pulled out the
stop lever holds the balance, and with no spring left there is no impulse:
either way nothing moves. -/
def tick (s : State) : State :=
  if s.crown = .setting then s
  else if drain ≤ s.spring then ⟨s.beats + 1, s.spring - drain, s.crown⟩
  else s

/-- **Stop-seconds.**  With the crown pulled out the watch does not advance
and spends no mainspring, however long it is left. -/
theorem stop_seconds (k : Nat) (s : State) (h : s.crown = .setting) :
    iter tick k s = s := by
  induction k with
  | zero => rfl
  | succ k ih =>
    have : tick s = s := by simp [tick, h]
    simp only [iter, this, ih]

/-- While there is spring left and the crown is in, `k` ticks are `k` beats
and use `96·k` u. -/
theorem runs_while_wound (k : Nat) (s : State) (hc : s.crown ≠ .setting)
    (h : 96 * (k : Int) ≤ s.spring) :
    iter tick k s = ⟨s.beats + k, s.spring - 96 * k, s.crown⟩ := by
  induction k generalizing s with
  | zero => simp [iter]
  | succ k ih =>
    have h2 : (96 : Int) ≤ s.spring := by omega
    simp only [iter, tick, drain, hc, h2, ite_true, ite_false]
    rw [ih]
    · simp only [State.mk.injEq]; exact ⟨by omega, by omega, by trivial⟩
    · exact hc
    · simp only; omega

/-- A run-down watch stays stopped. -/
theorem stops_when_run_down (k : Nat) (s : State) (h : s.spring < 96) :
    iter tick k s = s := by
  induction k with
  | zero => rfl
  | succ k ih =>
    have : tick s = s := by
      unfold tick
      have : ¬ ((96 : Int) ≤ s.spring) := by omega
      simp [drain, this]
    simp only [iter, this, ih]

/-- **A full wind runs for exactly 70 hours** (2 016 000 beats) and then the
watch stops. -/
theorem full_wind_runs_70_hours :
    iter tick (70 * 28800) ⟨0, springCap, .screwed⟩ = ⟨70 * 28800, 0, .screwed⟩ := by
  have h := runs_while_wound (70 * 28800) ⟨0, springCap, .screwed⟩ (by decide) (by decide)
  rw [h]; decide

/-- Winding the running watch, by rotor or crown, through the bridle. -/
def wind (s : State) (w : Int) : State := ⟨s.beats, bridle s.spring w, s.crown⟩

/-- **Winding does not disturb the time.**  It changes the spring and
nothing else, and never past full. -/
theorem wind_keeps_time (s : State) (w : Int) :
    (wind s w).beats = s.beats ∧ (wind s w).crown = s.crown ∧
    (wind s w).spring ≤ springCap := by
  refine ⟨rfl, rfl, ?_⟩
  simp only [wind, bridle]; omega

/-! ## 11. Setting the hands

The cannon pinion is only a friction fit on the minute pinion.  Pull the
crown out and turn it: the setting wheels drive the minute wheel, the cannon
pinion slips on the minute pinion and takes the hour wheel and both hands with
it, while the train stays where it is.  `s` is how far it has been slipped, in u of
hour-hand travel. -/

/-- Dial-side positions after `n` beats with the hands slipped by `s`. -/
def cannonSet      (n s : Int) : Int := 588 * n + 12 * s   -- carries the minute hand
def minuteWheelSet (n s : Int) : Int := -196 * n - 4 * s
def hourWheelSet   (n s : Int) : Int := 49 * n + s         -- carries the hour hand

/-- With no slip these are the positions of section 10. -/
theorem unset_is_original (n : Int) :
    cannonSet n 0 = centre n ∧ minuteWheelSet n 0 = minuteWheel n ∧
    hourWheelSet n 0 = hourWheel n := by
  simp only [cannonSet, minuteWheelSet, hourWheelSet, centre, minuteWheel, hourWheel]
  omega

/-- **Setting keeps the motion works in mesh**, whatever the slip. -/
theorem set_keeps_mesh (n s : Int) :
    Meshed cannonPinion minuteWheelTeeth (cannonSet n s) (minuteWheelSet n s) ∧
    Meshed minuteWheelPinion hourWheelTeeth (minuteWheelSet n s) (hourWheelSet n s) := by
  simp only [cannonSet, minuteWheelSet, hourWheelSet]
  gears

/-- **Setting only slips the clutch.**  The cannon pinion ends up exactly
`12·s` ahead of the minute pinion; the train positions do not mention `s`. -/
theorem set_slips_clutch (n s : Int) : cannonSet n s - centre n = 12 * s := by
  simp only [cannonSet, centre]; omega

/-- **The crown sets the hands.**  Turning the pulled-out crown by `c` moves
the minute wheel by what the setting wheels dictate, and that is the same as
slipping the hands by `s` with `12·s = c`. -/
theorem crown_sets_hands {n s c p w₁ w₂ m : Int}
    (hp : p = settingPinionTurn .setting c)
    (h1 : Meshed slidingPinion settingWheelTeeth p w₁)
    (h2 : Meshed settingWheelTeeth settingWheelTeeth w₁ w₂)
    (h3 : Meshed settingWheelTeeth minuteWheelTeeth w₂ m)
    (h4 : m = minuteWheelSet n s - minuteWheelSet n 0) : 12 * s = c := by
  simp only [settingPinionTurn, minuteWheelSet] at *; gears

/-- **Any time can be set:** for every hour-hand position `h` there is a
slip that puts the hour hand there. -/
theorem set_reaches_any_time (n h : Int) : ∃ s, hourWheelSet n s = h :=
  ⟨h - 49 * n, by simp only [hourWheelSet]; omega⟩

/-- **The hands cannot be set out of step:** the minute hand is always at
12 × the hour hand. -/
theorem hands_stay_in_step (n s : Int) : cannonSet n s = 12 * hourWheelSet n s := by
  simp only [cannonSet, hourWheelSet]; omega

/-- **A set watch keeps running from where it was set:** `k` more beats move
the hour hand `49·k` u and the minute hand `588·k` u. -/
theorem running_keeps_setting (n k s : Int) :
    hourWheelSet (n + k) s = hourWheelSet n s + 49 * k ∧
    cannonSet (n + k) s = cannonSet n s + 588 * k := by
  simp only [cannonSet, hourWheelSet]; omega

/-- **The seconds hand cannot be turned, only stopped**, because it is fixed
to the second wheel.  Any reading `35280·j` comes round within 480 beats (one
minute) of running; pulling the crown at that beat holds it there. -/
theorem seconds_by_running (n j : Int) :
    ∃ k, 0 ≤ k ∧ k < 480 ∧ (secondWheel (n + k) - 35280 * j) % rev = 0 := by
  refine ⟨(j - n) % 480, by omega, by omega, ?_⟩
  simp only [secondWheel, rev]; omega

/-- While the crown is out the seconds hand stays exactly where it stopped. -/
theorem seconds_hand_held (k : Nat) (s : State) (h : s.crown = .setting) :
    secondWheel (iter tick k s).beats = secondWheel s.beats := by
  rw [stop_seconds k s h]

end Rolex

/-! ## Constants handed to the animation -/

open Rolex in
#eval IO.println <| "{" ++ ", ".intercalate [
  s!"\"rev\": {rev}",
  s!"\"barrelTeeth\": {barrelTeeth}", s!"\"greatPinion\": {greatPinion}",
  s!"\"minutePinion\": {minutePinion}", s!"\"greatWheelTeeth\": {greatWheelTeeth}",
  s!"\"thirdPinion\": {thirdPinion}", s!"\"thirdWheelTeeth\": {thirdWheelTeeth}",
  s!"\"secondPinion\": {secondPinion}", s!"\"secondWheelTeeth\": {secondWheelTeeth}",
  s!"\"escapePinion\": {escapePinion}", s!"\"escapeTeeth\": {escapeTeeth}",
  s!"\"cannonPinion\": {cannonPinion}", s!"\"minuteWheelTeeth\": {minuteWheelTeeth}",
  s!"\"minuteWheelPinion\": {minuteWheelPinion}", s!"\"hourWheelTeeth\": {hourWheelTeeth}",
  s!"\"ratchetTeeth\": {ratchetTeeth}", s!"\"windingPinion\": {windingPinion}",
  s!"\"crownWheelTeeth\": {crownWheelTeeth}", s!"\"intermediateCrownTeeth\": {intermediateCrownTeeth}",
  s!"\"slidingPinion\": {slidingPinion}", s!"\"settingWheelTeeth\": {settingWheelTeeth}",
  s!"\"rotorPinion\": {rotorPinion}", s!"\"reverserTeeth\": {reverserTeeth}",
  s!"\"reverserPinion\": {reverserPinion}", s!"\"intermediateTeeth\": {intermediateTeeth}",
  s!"\"intermediatePinion\": {intermediatePinion}", s!"\"drivingTeeth\": {drivingTeeth}",
  s!"\"drivingPinion\": {drivingPinion}", s!"\"reserveHours\": {reserveHours}",
  s!"\"beatsPerSecond\": {beatsPerSecond}", s!"\"drain\": {drain}",
  s!"\"springCap\": {springCap}",
  s!"\"palletSpanHalfTeeth\": 7",
  s!"\"perBeat\": \{\"escape\": {escapeWheel 1}, \"second\": {secondWheel 1}, \"third\": {thirdWheel 1}, \"great\": {greatWheel 1}, \"barrel\": {barrel 1}, \"centre\": {centre 1}, \"minuteWheel\": {minuteWheel 1}, \"hour\": {hourWheel 1}}",
  s!"\"perSlip\": \{\"cannon\": {cannonSet 0 1}, \"minuteWheel\": {minuteWheelSet 0 1}, \"hour\": {hourWheelSet 0 1}}"
  ] ++ "}"

#print axioms Rolex.positions_forced
#print axioms Rolex.full_wind_runs_70_hours
#print axioms Rolex.energy_conserved
#print axioms Rolex.isochronous
#print axioms Rolex.rate_set_by_inertia
#print axioms Rolex.microstella_inward_gains
#print axioms Rolex.click_never_unwinds
#print axioms Rolex.rotor_winds_both_ways
#print axioms Rolex.rotor_never_unwinds
#print axioms Rolex.bridle_never_overwinds
#print axioms Rolex.Esc.beat_locked
#print axioms Rolex.stop_seconds
#print axioms Rolex.seconds_by_running
#print axioms Rolex.set_reaches_any_time
