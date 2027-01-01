"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import {
  type InstructorQuizRow,
  InstructorQuizzesTable,
} from "@/components/teach/instructor-quizzes-table";
import { QuizBuilderForm } from "@/components/teach/quiz-builder-form";
import { Button } from "@/components/ui/button";

interface CourseOpt {
  id: string;
  code: string;
  title: string;
  sections: Array<{ id: string; code: string; name: string }>;
  questions: Array<{ id: string; stem: string; type: string; difficulty: string }>;
}

export function ManageQuizWorkspace({
  courses,
  quizzes,
}: {
  courses: CourseOpt[];
  quizzes: InstructorQuizRow[];
}) {
  const [showBuilder, setShowBuilder] = useState(quizzes.length === 0);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Manage Quiz
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Create, edit, organize, review, and manage quizzes for your assigned courses and
              sections.
            </p>
          </div>
          <Button
            type="button"
            variant={showBuilder ? "secondary" : "primary"}
            onClick={() => setShowBuilder((prev) => !prev)}
          >
            {showBuilder ? (
              <>
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Hide builder</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Quiz</span>
              </>
            )}
          </Button>
        </div>

        {/* Quiz Builder Panel */}
        {showBuilder ? (
          <div className="mt-6 border-t border-[var(--border-subtle)] pt-6">
            <h2 className="mb-1 text-base font-semibold text-[var(--text-primary)]">Create Quiz</h2>
            <p className="mb-5 text-xs text-[var(--text-secondary)]">
              Configure settings, assign sections, and choose fixed or random questions.
            </p>
            <QuizBuilderForm courses={courses} />
          </div>
        ) : null}
      </section>

      {/* Quiz List & Management Table */}
      <section className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Your quizzes</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Filter by status or search to open Preview, Edit, Monitor, Grading, or Results.
        </p>
        <InstructorQuizzesTable quizzes={quizzes} />
      </section>
    </div>
  );
}
