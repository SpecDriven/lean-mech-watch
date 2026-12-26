import { Schema } from "effect"

/** The constants printed by Lean did not decode, or do not obey the laws Lean proved about them. */
export class InvalidConstants extends Schema.TaggedError<InvalidConstants>()("InvalidConstants", {
  message: Schema.String
}) {}

/**
 * The lever escapement could not be laid out.
 *
 * - `WheelFree`: no pallet stone is in the path of any tooth, so the escape wheel would spin freely.
 * - `CannotCalibrate`: no position of the exit stone makes both half-steps equal to half a tooth.
 */
export class EscapementGeometryError extends Schema.TaggedError<EscapementGeometryError>()(
  "EscapementGeometryError",
  {
    reason: Schema.Literals(["WheelFree", "CannotCalibrate"]),
    message: Schema.String
  }
) {}

/**
 * The wheels cannot be laid out on the plate with these tooth counts: the
 * third wheel cannot mesh with the centre wheel and the fourth pinion at once,
 * or the minute wheel cannot mesh with the cannon pinion and the hour wheel,
 * which share an axis.
 */
export class TrainLayoutError extends Schema.TaggedError<TrainLayoutError>()("TrainLayoutError", {
  message: Schema.String
}) {}

/** The page is missing an element the app needs. */
export class MissingElement extends Schema.TaggedError<MissingElement>()("MissingElement", {
  id: Schema.String
}) {}
