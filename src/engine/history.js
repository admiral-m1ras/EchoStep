/**
 * Step history with undo and redo. Entry 0 is the starting equation; every
 * later entry stores the operation that produced it, so any step can be
 * re-narrated from structured data.
 */
export class StepHistory {
  constructor(start) {
    this.entries = [{ equation: start, op: null }];
    this.cursor = 0;
  }

  get current() {
    return this.entries[this.cursor];
  }

  get equation() {
    return this.current.equation;
  }

  /** Steps taken so far (excluding the start). */
  get length() {
    return this.cursor;
  }

  get visible() {
    return this.entries.slice(0, this.cursor + 1);
  }

  push(equation, op) {
    this.entries = this.entries.slice(0, this.cursor + 1);
    this.entries.push({ equation, op });
    this.cursor++;
  }

  canUndo() {
    return this.cursor > 0;
  }

  canRedo() {
    return this.cursor < this.entries.length - 1;
  }

  undo() {
    if (!this.canUndo()) return null;
    const undone = this.entries[this.cursor];
    this.cursor--;
    return undone;
  }

  redo() {
    if (!this.canRedo()) return null;
    this.cursor++;
    return this.entries[this.cursor];
  }

  reset() {
    this.entries = [this.entries[0]];
    this.cursor = 0;
  }
}
