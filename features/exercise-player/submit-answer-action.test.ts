import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { saveLatestPracticeAnswer } from "./practice-answer";
import { submitExerciseAnswerAction } from "./submit-answer-action";

vi.mock("@/lib/auth/current-customer", () => ({
  requireCustomer: async () => ({ id: "test-learner" }),
}));
vi.mock("@/lib/db", () => ({ db: { exercise: { findFirst: vi.fn() } } }));
vi.mock("./practice-answer", () => ({ saveLatestPracticeAnswer: vi.fn() }));

const exerciseId = "872cf74e-cc71-4abd-9cdc-ef66891fd838";

function useFillBlank(teacherGraded = false) {
  vi.mocked(db.exercise.findFirst).mockResolvedValue({
    id: exerciseId,
    type: "fill_blank" as const,
    prompt: "Điền từ",
    data: { text: "I ___ a ___.", teacherGraded },
    answerKey: { answers: [["am"], ["student"]] },
    points: 2,
    position: 0,
    status: "published" as const,
    courseId: "test-course",
    lessonId: "test-lesson",
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });
}

describe("practice submissions with blanks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { answers: ["am", ""], score: 1, parts: [true, false] },
    { answers: ["", ""], score: 0, parts: [false, false] },
  ])("grades and stores $answers", async ({ answers, score, parts }) => {
    useFillBlank();
    const response = { answers };
    expect(await submitExerciseAnswerAction(exerciseId, response)).toMatchObject({
      ok: true, waiting: false, score, points: 2, parts,
    });
    expect(saveLatestPracticeAnswer).toHaveBeenCalledExactlyOnceWith("test-learner", exerciseId, {
      response, autoScore: score, parts,
    });
  });

  it("queues a partially answered exercise marked for teacher grading", async () => {
    useFillBlank(true);
    const response = { answers: ["am", ""] };
    expect(await submitExerciseAnswerAction(exerciseId, response)).toEqual({ ok: true, waiting: true });
    expect(saveLatestPracticeAnswer).toHaveBeenCalledExactlyOnceWith("test-learner", exerciseId, {
      response, autoScore: null,
    });
  });
});
