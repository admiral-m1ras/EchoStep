import { Equation } from '../engine/equation.js';
import { op, applyOperation, inverseOperation, REWRITES } from '../engine/transformations.js';
import { areEquivalent } from '../engine/validator.js';

/**
 * Detective cases. Each case is a worked solution with exactly one broken
 * transition. `ops` records the operation each step claims to perform, so
 * the engine can rebuild the correct step and the tests can prove that
 * exactly one transition breaks equivalence.
 */
export const MISTAKE_CATEGORIES = {
  arithmetic: 'Arithmetic slip',
  sign: 'Sign error',
  division: 'Incorrect division',
  'one-side': 'Only one side changed',
  simplification: 'Incorrect simplification',
  distribution: 'Incorrect distribution',
};

const RAW = [
  {
    id: 'D01', level: 1, category: 'division', title: 'The extra two',
    steps: ['3x + 6 = 18', '3x = 12', 'x = 6'],
    ops: [['subtract', 6], ['divide', 3]],
    wrong: 1,
    explanation: 'Twelve divided by three equals four, not six. Subtracting six was correct, but the division introduced the error. The answer is x = 4.',
    hint: 'Check each result by working backwards. Does three times the answer give the previous right side?',
  },
  {
    id: 'D02', level: 1, category: 'arithmetic', title: 'Off by one',
    steps: ['2x + 5 = 17', '2x = 13', 'x = 13/2'],
    ops: [['subtract', 5], ['divide', 2]],
    wrong: 0,
    explanation: 'Seventeen minus five is twelve, not thirteen. The step should give 2x = 12, and then x = 6.',
    hint: 'Recalculate the right side after the subtraction.',
  },
  {
    id: 'D03', level: 1, category: 'one-side', title: 'The forgotten plate',
    steps: ['4x + 8 = 24', '4x = 24', 'x = 6'],
    ops: [['subtract', 8], ['divide', 4]],
    wrong: 0,
    explanation: 'Eight was removed from the left side but not from the right. Subtracting eight from both sides gives 4x = 16, so x = 4.',
    hint: 'When a number leaves one side, it must leave the other side too.',
  },
  {
    id: 'D04', level: 2, category: 'sign', title: 'Backwards move',
    steps: ['5x - 3 = 22', '5x = 19', 'x = 19/5'],
    ops: [['add', 3], ['divide', 5]],
    wrong: 0,
    explanation: 'To remove "minus three" you add three to both sides: 22 + 3 = 25. The step subtracted three from the right side instead, giving 19.',
    hint: 'What is the opposite of subtracting three?',
  },
  {
    id: 'D05', level: 2, category: 'division', title: 'Times table trouble',
    steps: ['6x + 4 = 46', '6x = 42', 'x = 6'],
    ops: [['subtract', 4], ['divide', 6]],
    wrong: 1,
    explanation: 'Forty-two divided by six is seven. The first step was correct; the division was not. The answer is x = 7.',
    hint: 'Multiply your answer by six. Do you get forty-two?',
  },
  {
    id: 'D06', level: 2, category: 'division', title: 'Subtract or divide?',
    steps: ['9x - 3 = 24', '9x = 27', 'x = 18'],
    ops: [['add', 3], ['divide', 9]],
    wrong: 1,
    explanation: 'Dividing by nine means 27 ÷ 9 = 3. The step subtracted nine from twenty-seven instead of dividing.',
    hint: 'The left side was divided by nine. Was the right side treated the same way?',
  },
  {
    id: 'D07', level: 2, category: 'division', title: 'The wrong inverse',
    steps: ['x/2 + 3 = 7', 'x/2 = 4', 'x = 2'],
    ops: [['subtract', 3], ['multiply', 2]],
    wrong: 1,
    explanation: 'To undo "half of x" you multiply both sides by two: 4 × 2 = 8. The step divided four by two instead.',
    hint: 'If half of a number is four, how big is the whole number?',
  },
  {
    id: 'D08', level: 3, category: 'sign', title: 'Added instead of removed',
    steps: ['3x + 4 = x + 12', '4x + 4 = 12', '4x = 8', 'x = 2'],
    ops: [['subtract', 1, 'x'], ['subtract', 4], ['divide', 4]],
    wrong: 0,
    explanation: 'Subtracting x from both sides turns 3x into 2x. The step added x to the left side instead, giving 4x. The correct answer is x = 4.',
    hint: 'Look closely at what happens to 3x when x is subtracted.',
  },
  {
    id: 'D09', level: 3, category: 'sign', title: 'Plus becomes minus',
    steps: ['5x + 2 = 2x + 14', '3x + 2 = 14', '3x = 16', 'x = 16/3'],
    ops: [['subtract', 2, 'x'], ['subtract', 2], ['divide', 3]],
    wrong: 1,
    explanation: 'Removing "plus two" means subtracting two from both sides: 14 − 2 = 12. The step added two to the right side instead.',
    hint: 'Check the step where the constant leaves the left side.',
  },
  {
    id: 'D10', level: 3, category: 'one-side', title: 'Half a move',
    steps: ['7x - 5 = 3x + 11', '4x - 5 = 11', '4x = 11', 'x = 11/4'],
    ops: [['subtract', 3, 'x'], ['add', 5], ['divide', 4]],
    wrong: 1,
    explanation: 'Five was added to the left side but not to the right. Adding five to both sides gives 4x = 16, so x = 4.',
    hint: 'Compare both sides before and after each step.',
  },
  {
    id: 'D11', level: 3, category: 'simplification', title: 'Multiplied, not added',
    steps: ['4x + 2x + 3 = 15', '8x + 3 = 15', '8x = 12', 'x = 3/2'],
    ops: [['combine'], ['subtract', 3], ['divide', 8]],
    wrong: 0,
    distractor: '2x + 3 = 15',
    explanation: 'Like terms are combined by adding their coefficients: 4x + 2x = 6x. The step multiplied 4 and 2 instead. The correct answer is x = 2.',
    hint: 'Four x plus two x: how many x is that altogether?',
  },
  {
    id: 'D12', level: 4, category: 'sign', title: 'The flipped constant',
    steps: ['2x + 15 = 5x + 3', '15 = 3x + 3', '18 = 3x', '6 = x'],
    ops: [['subtract', 2, 'x'], ['subtract', 3], ['divide', 3]],
    wrong: 1,
    explanation: 'Subtracting three from both sides gives 15 − 3 = 12 on the left. The step added three instead, so the result should be 12 = 3x and x = 4.',
    hint: 'The variable ends up on the right this time. Follow the left side carefully.',
  },
  {
    id: 'D13', level: 4, category: 'one-side', title: 'One-sided multiplier',
    steps: ['x/3 + 2 = 6', 'x/3 = 4', 'x = 4'],
    ops: [['subtract', 2], ['multiply', 3]],
    wrong: 1,
    explanation: 'Multiplying by three must happen on both sides. The left side became x, but the right side stayed 4 instead of becoming 12.',
    hint: 'If a third of x is four, can x also be four?',
  },
  {
    id: 'D14', level: 4, category: 'distribution', title: 'Half distributed',
    steps: ['2(x + 3) = 14', '2x + 3 = 14', '2x = 11', 'x = 11/2'],
    ops: [['distribute'], ['subtract', 3], ['divide', 2]],
    wrong: 0,
    distractor: 'x + 6 = 14',
    explanation: 'The factor two multiplies every term inside the parentheses: 2(x + 3) = 2x + 6. The three was never multiplied. The correct answer is x = 4.',
    hint: 'Multiply the two by each term inside the parentheses.',
  },
  {
    id: 'D15', level: 5, category: 'distribution', title: 'Lost negative',
    steps: ['3(x - 2) = 12', '3x + 6 = 12', '3x = 6', 'x = 2'],
    ops: [['distribute'], ['subtract', 6], ['divide', 3]],
    wrong: 0,
    distractor: '3x - 2 = 12',
    explanation: 'Three times negative two is negative six, so distributing gives 3x − 6 = 12. The sign of the second term was lost. The correct answer is x = 6.',
    hint: 'What is three times negative two?',
  },
  {
    id: 'D16', level: 5, category: 'simplification', title: 'The ignored minus',
    steps: ['5x + 7 - 2x = 19', '7x + 7 = 19', '7x = 12', 'x = 12/7'],
    ops: [['combine'], ['subtract', 7], ['divide', 7]],
    wrong: 0,
    distractor: '3x - 7 = 19',
    explanation: 'The minus sign belongs to the 2x term: 5x − 2x = 3x. The step added the coefficients instead. The correct answer is x = 4.',
    hint: 'Look at the sign in front of 2x.',
  },
  {
    id: 'D17', level: 5, category: 'arithmetic', title: 'Close, but not quite',
    steps: ['8x - 6 = 3x + 19', '5x - 6 = 19', '5x = 23', 'x = 23/5'],
    ops: [['subtract', 3, 'x'], ['add', 6], ['divide', 5]],
    wrong: 1,
    explanation: 'Nineteen plus six is twenty-five, not twenty-three. The step should give 5x = 25, so x = 5.',
    hint: 'Redo the addition on the right side.',
  },
];

function toOp([type, value, term]) {
  if (REWRITES.includes(type)) return op(type);
  return op(type, value, { term: term ?? 'const', side: 'both' });
}

function correctionChoices(raw, equations, ops) {
  const before = equations[raw.wrong];
  const intended = ops[raw.wrong];
  const correct = applyOperation(before, intended);
  const shown = equations[raw.wrong + 1];
  let distractor;
  if (raw.distractor) {
    distractor = Equation.parse(raw.distractor);
  } else {
    // Plausible wrong answers: the operation on one side only, or the
    // intended operation on the left with its inverse on the right.
    const candidates = [
      applyOperation(before, { ...intended, side: 'left' }),
      applyOperation(before, { ...intended, side: 'right' }),
      applyOperation(applyOperation(before, { ...intended, side: 'left' }), { ...inverseOperation(intended), side: 'right' }),
    ];
    distractor = candidates.find((c) => !areEquivalent(before, c) && !c.sameCoefficients(shown));
  }
  return { correct, shown, distractor };
}

export const DETECTIVE_CASES = RAW.map((raw, index) => {
  const equations = raw.steps.map((s) => Equation.parse(s));
  const ops = raw.ops.map(toOp);
  return {
    ...raw,
    index,
    equations,
    ops,
    choices: correctionChoices(raw, equations, ops),
  };
});

export function caseById(id) {
  return DETECTIVE_CASES.find((c) => c.id === id) ?? null;
}
