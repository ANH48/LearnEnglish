"use client";

import { startTransition, useEffect, useState, useTransition } from "react";
import { SubmitButton } from "@/components/shared/submit-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type Draft, draftFromResponse, toPartialResponse, toResponse } from "@/features/exercise-player/exercise-draft";
import { ExerciseInputs } from "@/features/exercise-player/exercise-inputs";
import type { LearnerExercise } from "@/features/exercise-player/learner-exercise";
import { type ChallengeResult, submitChallengeAction } from "./challenge-actions";
import { RESTORE_RATIO } from "./challenge-streak";

type Item = { exercise: LearnerExercise; lessonTitle: string };
type Props = { sessionId: string; items: Item[]; restoring: number; onRestart: () => Promise<void> };

const CHANGE_TEXT = {
  counted: (streak: number) => `Chuỗi tăng lên ${streak} ngày!`,
  restored: (streak: number) => `Đã khôi phục chuỗi: ${streak} ngày, thú cưng có lại đồ!`,
  already_counted: () => "Hôm nay đã tính chuỗi rồi, lượt này là ôn thêm.",
  restore_failed: () => `Chưa đạt ${RESTORE_RATIO * 100}% nên chuỗi chưa được khôi phục. Làm lượt mới để thử lại nhé.`,
};

const ITEMS_PER_PAGE = 4;

/** Show one section at a time and submit the entire challenge together. */
export function ChallengeRunner({ sessionId, items, restoring, onRestart }: Props) {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<ChallengeResult | null>(null);
  const [pending, startSubmit] = useTransition();
  const storageKey = `learnenglish:challenge-draft:${sessionId}`;
  useEffect(() => {
    let responses: unknown[] = [];
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
      if (Array.isArray(saved)) responses = saved;
    } catch {
      // Continue with an empty draft if browser storage is unavailable.
    }
    startTransition(() => {
      setDrafts((current) => current ?? items.map((item, i) => draftFromResponse(item.exercise, responses[i])));
    });
  }, [items, storageKey]);

  if (!drafts) return <p role="status">Đang mở bài ôn…</p>;

  const done = result?.ok === true;
  const unanswered = items.filter((item, i) => toResponse(item.exercise, drafts[i]) === null).length;
  const pageCount = Math.ceil(items.length / ITEMS_PER_PAGE);
  const firstIndex = page * ITEMS_PER_PAGE;

  function changeDraft(index: number, draft: Draft) {
    if (!drafts) return;
    const next = drafts.map((previous, i) => (i === index ? draft : previous));
    setDrafts(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items.map((item, i) => toPartialResponse(item.exercise, next[i]))));
    } catch {
      // Keep the in-memory draft usable even when browser storage is full.
    }
  }

  function goToPage(next: number) {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const submit = () =>
    startSubmit(async () => {
      const submitted = await submitChallengeAction(sessionId, items.map((item, i) => toPartialResponse(item.exercise, drafts[i])));
      setResult(submitted);
      if (submitted.ok) {
        try {
          window.localStorage.removeItem(storageKey);
        } catch {
          // The submitted result is still available without browser storage.
        }
        goToPage(0);
      } else {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    });

  return (
    <div className="grid gap-4">
      {result?.ok && (
        <Card className="border-primary">
          <CardContent className="grid gap-2 pt-6">
            <p className="text-2xl font-semibold tabular-nums">
              {result.score}/{result.maxPoints} điểm
            </p>
            <p>{CHANGE_TEXT[result.change](result.streak.current)}</p>
            <form action={onRestart}>
              <SubmitButton variant="outline">
                Làm lượt mới
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      )}
      {result && !result.ok && <p className="text-sm text-destructive">{result.error}</p>}
      {restoring > 0 && !done && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Bạn đã lỡ ngày ôn nên chuỗi về 0. Đạt từ {RESTORE_RATIO * 100}% điểm lượt này để khôi phục chuỗi {restoring} ngày.
        </p>
      )}

      <p className="text-sm text-muted-foreground" aria-live="polite">
        Phần {page + 1}/{pageCount}
        {!done && ` · Đã làm đủ ${items.length - unanswered}/${items.length} mục`}
      </p>

      {items.slice(firstIndex, firstIndex + ITEMS_PER_PAGE).map((item, offset) => {
        const i = firstIndex + offset;
        const graded = result?.ok ? result.items[i] : null;
        return (
          <Card key={i}>
            <CardHeader>
              <CardTitle className="text-base font-medium">
                Câu {i + 1}. {item.exercise.prompt}
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                {item.lessonTitle} · {item.exercise.points} điểm
              </p>
            </CardHeader>
            <CardContent className="grid gap-3">
              <ExerciseInputs
                exercise={item.exercise}
                draft={drafts[i]}
                disabled={pending || done}
                onChange={(draft) => changeDraft(i, draft)}
              />
              {graded && (
                <p className="text-sm">
                  <span className={graded.score === graded.points ? "font-medium text-emerald-600 dark:text-emerald-400" : "font-medium"}>
                    {graded.score}/{graded.points} điểm.
                  </span>{" "}
                  {graded.score < graded.points && <span className="text-muted-foreground">Đáp án: {graded.solution}</span>}
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        {page > 0 && (
          <Button variant="outline" disabled={pending} onClick={() => goToPage(page - 1)}>
            Phần trước
          </Button>
        )}
        {page + 1 < pageCount && (
          <Button variant="outline" disabled={pending} onClick={() => goToPage(page + 1)}>
            Phần tiếp theo
          </Button>
        )}
        {!done && (
          <Button onClick={submit} disabled={pending}>
            {pending ? "Đang chấm…" : "Nộp bài"}
          </Button>
        )}
        {!done && unanswered > 0 && <span className="text-sm text-muted-foreground">Có thể nộp khi còn câu bỏ trống.</span>}
      </div>
    </div>
  );
}
