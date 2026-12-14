export type DrlDraftSnapshot = {
  extraPoints: Record<string, number>;
  itemProofs: Record<string, string>;
  evidence: Record<string, number>;
  scores?: Record<string, number>;
  total?: number;
};

export type DrlDraftEdit = {
  id: string;
  itemId: string;
  score: number;
  at: string;
  base: DrlDraftSnapshot;
};

export type DrlDraftVersion = {
  version: number;
  item_id: string | null;
  changed_at: string;
  submitted_at: string | null;
  is_final: boolean;
};

export type DrlDraftJournal = {
  topic: string;
  submittedAt: string | null;
  latest: (DrlDraftVersion & { snapshot: DrlDraftSnapshot }) | null;
  history: DrlDraftVersion[];
};

export function sameDrlSubmission(left: string | null, right: string | null) {
  return left === right || (left !== null && right !== null && Date.parse(left) === Date.parse(right));
}
