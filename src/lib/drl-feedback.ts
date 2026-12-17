import { DRL_ITEMS_BY_ID, getDrlTotalScore } from "./drl-criteria";

export type Notes = Record<string, string>;
export type Feedback = {
  version: number;
  notes: Notes;
  overrides: Record<string, number>;
  rejected: string[];
  faculty_total: number | null;
};

export function cleanNotes(input: Notes, allowGeneral = false): Notes | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const notes: Notes = {};
  for (const [id, value] of Object.entries(input)) {
    if ((!DRL_ITEMS_BY_ID.has(id) && !(allowGeneral && id === "general")) || typeof value !== "string" || value.length > 500) return null;
    if (value.trim()) notes[id] = value.trim();
  }
  return notes;
}

export function facultyTotal(branch: Record<string, number>, total: number, overrides: Record<string, number>) {
  return Object.keys(overrides).length ? getDrlTotalScore({ ...branch, ...overrides }) : total;
}
