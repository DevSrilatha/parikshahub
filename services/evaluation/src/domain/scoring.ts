export type Answer = "A" | "B" | "C" | "D" | null;

export interface KeyQuestion {
  questionNumber: number;
  acceptedAnswers: string[];
  dropped: boolean;
}

export function calculateScore(answers: readonly Answer[], key: readonly KeyQuestion[]) {
  if (answers.length !== 150 || key.length !== 150) {
    throw new Error("Expected exactly 150 questions");
  }

  const questions = new Map(key.map((q) => [q.questionNumber, q]));

  if (questions.size !== 150) {
    throw new Error("Duplicate key questions");
  }

  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let droppedCount = 0;
  let quarterMarks = 0;

  const breakdown = answers.map((answer, i) => {
    const questionNumber = i + 1;
    const question = questions.get(questionNumber);

    if (!question) {
      throw new Error("Incomplete answer key");
    }

    let outcome: string;
    let marks: number;

    if (question.dropped) {
      droppedCount++;
      outcome = "DROPPED";
      marks = 4;
    } else if (answer === null) {
      blankCount++;
      outcome = "BLANK";
      marks = 0;
    } else if (question.acceptedAnswers.includes(answer)) {
      correctCount++;
      outcome = "CORRECT";
      marks = 4;
    } else {
      wrongCount++;
      outcome = "WRONG";
      marks = -1;
    }

    quarterMarks += marks;

    return {
      questionNumber,
      answer,
      acceptedAnswers: question.acceptedAnswers,
      outcome,
      marks: marks / 4,
    };
  });

  return {
    correctCount,
    wrongCount,
    blankCount,
    droppedCount,
    rawMarks: quarterMarks / 4,
    breakdown,
  };
}

export function statistics(values: readonly number[]) {
  if (!values.length) {
    throw new Error("Empty scoring population");
  }

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;

  return {
    count: values.length,
    mean,
    standardDeviation: Math.sqrt(variance),
  };
}

export function normaliseScores(
  scores: readonly {
    id: string;
    shiftId: string;
    rawMarks: number;
  }[],
) {
  const overall = statistics(scores.map((score) => score.rawMarks));

  const groups = new Map<string, number[]>();

  for (const score of scores) {
    const values = groups.get(score.shiftId) ?? [];

    values.push(score.rawMarks);
    groups.set(score.shiftId, values);
  }

  const shifts = Object.fromEntries(
    [...groups.entries()].map(([id, values]) => [id, statistics(values)]),
  );

  const results = scores.map((score) => {
    const shift = shifts[score.shiftId];

    if (!shift) {
      throw new Error("Missing shift statistics");
    }

    const marks =
      shift.standardDeviation === 0
        ? overall.mean
        : ((score.rawMarks - shift.mean) / shift.standardDeviation) * overall.standardDeviation +
          overall.mean;

    return {
      ...score,
      normalisedMarks: Number(marks.toFixed(2)),
    };
  });

  return {
    statistics: { overall, shifts },
    results,
  };
}
