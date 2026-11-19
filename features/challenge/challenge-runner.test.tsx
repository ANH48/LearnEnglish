// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gradeExercise, scoreFor } from "@/lib/grading/grade-exercise";
import { submitChallengeAction } from "./challenge-actions";
import { ChallengeRunner } from "./challenge-runner";

vi.mock("./challenge-actions", () => ({ submitChallengeAction: vi.fn() }));
vi.mock("@/features/exercise-player/writing-answer-input", () => ({ WritingAnswerInput: () => null }));

const sessionId = "test-session";
const draftKey = `learnenglish:challenge-draft:${sessionId}`;
const items = Array.from({ length: 5 }, (_, index) => ({
  lessonTitle: "Bài ôn",
  exercise: {
    id: `exercise-${index}`,
    type: "fill_blank",
    prompt: `Mục ${index + 1}`,
    text: "I ___ a ___.",
    autoGraded: true,
    points: 2,
  },
}));

describe("Challenge runner", () => {
  let container: HTMLDivElement;
  let root: Root;

  async function mount() {
    root = createRoot(container);
    await act(async () => {
      root.render(<ChallengeRunner sessionId={sessionId} items={items} restoring={0} onRestart={vi.fn()} />);
    });
  }

  async function click(label: string) {
    const button = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === label);
    if (!button) throw new Error(`Missing button: ${label}`);
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
  }

  async function fill(index: number, value: string) {
    const input = container.querySelectorAll("input")[index];
    if (!input) throw new Error(`Missing input at index ${index}`);
    await act(async () => {
      // Use the native setter so React detects the change on the input event.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.mocked(submitChallengeAction).mockReset();
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("preserves partial answers when switching sections and reopening the same session", async () => {
    await mount();
    expect(container.textContent).toContain("Phần 1/2");
    expect(container.querySelectorAll("input")).toHaveLength(8);
    await fill(0, "am");
    await click("Phần tiếp theo");
    expect(container.textContent).toContain("Phần 2/2");
    expect(container.querySelectorAll("input")).toHaveLength(2);
    await fill(1, "student");
    await click("Phần trước");
    expect(container.querySelector("input")?.value).toBe("am");

    await act(async () => root.unmount());
    await mount();
    expect(container.querySelector("input")?.value).toBe("am");
    await click("Phần tiếp theo");
    expect([...container.querySelectorAll("input")].map((input) => input.value)).toEqual(["", "student"]);
  });

  it("submits all sections with blanks, shows partial credit and clears the saved draft", async () => {
    vi.mocked(submitChallengeAction).mockImplementation(async (_, responses) => {
      if (!Array.isArray(responses)) throw new Error("Expected one response per item");
      const results = responses.map((response) => {
        const graded = gradeExercise("fill_blank", { answers: [["am"], ["student"]] }, response);
        return { score: scoreFor(graded?.ratio ?? 0, 2), points: 2, parts: graded?.parts ?? [], solution: "am; student" };
      });
      return {
        ok: true,
        score: results.reduce((sum, result) => sum + result.score, 0),
        maxPoints: 10,
        items: results,
        change: "counted",
        streak: { current: 1, best: 1, toRestore: 0, lastDay: "2026-11-19" },
      };
    });

    await mount();
    await fill(0, "am");
    await click("Phần tiếp theo");
    await click("Nộp bài");

    expect(submitChallengeAction).toHaveBeenCalledExactlyOnceWith(sessionId, [
      { answers: ["am", ""] },
      ...Array.from({ length: 4 }, () => ({ answers: ["", ""] })),
    ]);
    expect(container.textContent).toContain("1/10 điểm");
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  it("keeps the saved draft when submission fails", async () => {
    vi.mocked(submitChallengeAction).mockResolvedValue({ ok: false, error: "Thử nộp lại." });
    await mount();
    await fill(0, "am");
    await click("Nộp bài");

    expect(container.textContent).toContain("Thử nộp lại.");
    expect(localStorage.getItem(draftKey)).toContain("am");
    expect(container.querySelector("input")?.value).toBe("am");
  });
});
