"use client";

import { useState } from "react";
import { readDrlCriterionInput, type DRLCriterionItem } from "@/lib/drl-criteria";

export default function CriterionScoreInput({ item, value, onScore, label, disabled, placeholder, className }: {
  item: DRLCriterionItem;
  value: number | "";
  onScore: (score: number) => void;
  label: string;
  disabled: boolean;
  placeholder?: string;
  className: string;
}) {
  const [input, setInput] = useState<string>();
  const signed = item.allowDeduction;

  return (
    <input
      type={signed ? "text" : "number"}
      min={signed ? undefined : 0}
      step="any"
      inputMode={signed ? "text" : "decimal"}
      aria-label={label}
      aria-invalid={input !== undefined && readDrlCriterionInput(item, input) === null}
      disabled={disabled}
      placeholder={placeholder}
      value={input ?? value}
      onFocus={(event) => {
        if (signed) event.currentTarget.select();
      }}
      onChange={(event) => {
        const text = event.currentTarget.value;
        if (signed) setInput(text);
        const score = readDrlCriterionInput(item, text);
        if (!event.currentTarget.validity.badInput && score !== null) onScore(score);
      }}
      onBlur={() => setInput(undefined)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className={className}
    />
  );
}
