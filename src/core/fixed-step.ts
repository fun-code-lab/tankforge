export const STEPS_PER_SECOND = 60;
const MAX_STEPS_PER_FRAME = 5;
const UNITS_PER_STEP = 1000;
const ROUNDING_TOLERANCE = 1e-9;

export class FixedStepLoop {
  private pendingUnits = 0;

  advance(elapsedMs: number): { steps: number; alpha: number } {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
      throw new RangeError('Elapsed time must be finite and nonnegative');
    }

    // Scale milliseconds so one step is exactly 1000 units.
    const pending = Math.min(
      this.pendingUnits + elapsedMs * STEPS_PER_SECOND,
      MAX_STEPS_PER_FRAME * UNITS_PER_STEP,
    );
    // Frame deltas can have roundoff even when they add up to a whole step.
    const steps = Math.floor((pending + ROUNDING_TOLERANCE) / UNITS_PER_STEP);
    this.pendingUnits = Math.max(0, pending - steps * UNITS_PER_STEP);
    return { steps, alpha: this.pendingUnits / UNITS_PER_STEP };
  }
}
