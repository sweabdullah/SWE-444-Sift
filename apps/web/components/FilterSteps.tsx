"use client";

import { useState, type ReactNode } from "react";

/**
 * Shows the filter questions one at a time. Every question's fields stay in the form (hidden
 * ones included), so submitting sends all answers and the query string is the same as before.
 * Presentation only: it owns which question is visible and nothing else.
 */
export function FilterSteps({
  steps,
  labels,
}: {
  steps: Array<{ id: string; title: string; answer: string | null; body: ReactNode }>;
  labels: { step: string[]; back: string; next: string; show: string };
}) {
  const [current, setCurrent] = useState(0);
  const last = steps.length - 1;

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-wrap gap-2" aria-label={labels.step[current]}>
        {steps.map((step, i) => (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => setCurrent(i)}
              aria-current={i === current ? "step" : undefined}
              className={`flex min-h-9 items-center gap-2 rounded-full border px-3 text-label transition-colors ${
                i === current
                  ? "border-graphite bg-graphite text-white"
                  : "border-line bg-white text-graphite hover:border-platinum-deep"
              }`}
            >
              <span className="font-semibold">{step.title}</span>
              {step.answer && (
                <span className={i === current ? "text-platinum" : "text-platinum-deep"}>
                  · {step.answer}
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>

      {steps.map((step, i) => (
        <div key={step.id} hidden={i !== current} className="min-h-28">
          {step.body}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        {current > 0 && (
          <button
            type="button"
            onClick={() => setCurrent(current - 1)}
            className="min-h-11 rounded-md border border-line px-5 text-graphite hover:border-platinum-deep"
          >
            {labels.back}
          </button>
        )}
        {current < last ? (
          <button
            type="button"
            onClick={() => setCurrent(current + 1)}
            className="min-h-11 rounded-md border border-graphite px-5 font-semibold text-graphite hover:bg-graphite hover:text-white"
          >
            {labels.next}
          </button>
        ) : null}
        <button
          type="submit"
          className="min-h-11 rounded-md bg-graphite px-5 font-semibold text-white hover:bg-graphite-deep"
        >
          {labels.show}
        </button>
        <span className="ms-auto text-label text-platinum-deep">{labels.step[current]}</span>
      </div>
    </div>
  );
}
