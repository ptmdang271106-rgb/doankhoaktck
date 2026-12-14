"use client";

import { useEffect, useRef, useState } from "react";
import { sameDrlSubmission, type DrlDraftEdit, type DrlDraftJournal, type DrlDraftSnapshot } from "@/lib/drl-draft";
import { supabase } from "@/lib/supabase";
import { syncDrlDraft } from "./draft-actions";

type Queue = { submittedAt: string | null; edits: DrlDraftEdit[] };
type SyncState = { pending: number; error?: string; conflict?: boolean; localError?: boolean; sessionRequired?: boolean };
type FlushResult =
  | { status: "synced"; journal: DrlDraftJournal }
  | { status: "local"; journal?: DrlDraftJournal; snapshot?: DrlDraftSnapshot }
  | { status: "blocked"; message: string; sessionRequired?: boolean };

export function useDrlDraftSync({ mssv, semester, enabled, submittedAt, onSnapshot }: {
  mssv?: string;
  semester: string;
  enabled: boolean;
  submittedAt: string | null;
  onSnapshot: (snapshot: DrlDraftSnapshot, submitted?: DrlDraftJournal["latest"]) => void;
}) {
  const [journal, setJournal] = useState<DrlDraftJournal>();
  const [state, setState] = useState<SyncState>({ pending: 0 });
  const snapshotHandler = useRef(onSnapshot);
  const engine = useRef<{
    record: (edit: DrlDraftEdit) => void;
    flush: () => Promise<FlushResult | undefined>;
    replaceBase: () => void;
    clear: () => void;
  } | null>(null);

  useEffect(() => { snapshotHandler.current = onSnapshot; }, [onSnapshot]);

  useEffect(() => {
    if (!mssv || !semester || !enabled) return;
    const key = `drl-draft-queue:${mssv}:${semester}`;
    let queue: Queue = { submittedAt, edits: [] };
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (Array.isArray(saved?.edits) && saved.edits.length) queue = saved;
    } catch {
      // The journal can still sync if this browser blocks localStorage.
    }

    let active = true;
    let conflict = false;
    let localError = false;
    let received: DrlDraftJournal | undefined;
    let running: Promise<FlushResult | undefined> | undefined;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let timer: number | undefined;
    let appliedVersion = -1;

    function persist() {
      try {
        if (queue.edits.length) localStorage.setItem(key, JSON.stringify(queue));
        else localStorage.removeItem(key);
        localError = false;
      } catch {
        localError = true;
      }
    }

    function publishState(error?: string, sessionRequired = false) {
      if (active) setState({ pending: queue.edits.length, conflict, localError, error, sessionRequired });
    }

    function pendingSnapshot(latest?: DrlDraftSnapshot) {
      if (!queue.edits.length) return latest;
      const base = queue.edits[queue.edits.length - 1].base;
      return {
        ...base,
        itemProofs: { ...latest?.itemProofs, ...base.itemProofs },
        extraPoints: {
          ...(latest?.extraPoints ?? base.extraPoints),
          ...Object.fromEntries(queue.edits.map((edit) => [edit.itemId, edit.score])),
        },
      };
    }

    function applyPending() {
      if (!queue.edits.length) return;
      const snapshot = pendingSnapshot(conflict ? undefined : received?.latest?.snapshot);
      if (snapshot) snapshotHandler.current(snapshot);
    }

    function block(message: string, sessionRequired = false): FlushResult {
      publishState(message, sessionRequired);
      return { status: "blocked", message, sessionRequired };
    }

    async function synchronize(): Promise<FlushResult | undefined> {
      if (!navigator.onLine) {
        return block("Đang ngoại tuyến. Điểm đã nhập sẽ được giữ để nộp khi có mạng.");
      }
      try {
        do {
          const edits = conflict ? [] : queue.edits.slice(0, 30);
          const result = await syncDrlDraft({ mssv: mssv!, semester, submittedAt: queue.submittedAt, edits });
          if (!active) return;
          if (result.reason === "unavailable" || (result.reason === "write_unavailable" && result.data)) {
            const base = result.data ? result.data.submittedAt : submittedAt;
            if (queue.edits.length && !sameDrlSubmission(queue.submittedAt, base)) {
              conflict = true;
              if (result.data) {
                received = result.data;
                setJournal(received);
              }
            }
            const snapshot = pendingSnapshot(result.data?.latest?.snapshot);
            publishState(result.error);
            if (conflict) return block("Phiếu đã được nộp trên thiết bị khác. Hãy kiểm tra bản nháp trước khi nộp lại.");
            return { status: "local", journal: result.data, snapshot };
          }
          if (result.error || !result.data) {
            return block(result.error || "Chưa đồng bộ được bản nháp.", result.reason === "session");
          }
          received = result.data;
          setJournal(received);
          if (!channel) {
            channel = supabase.channel(received.topic).on("broadcast", { event: "changed" }, schedule)
              .subscribe((status) => { if (status === "SUBSCRIBED") schedule(); });
          }
          if (result.conflict) conflict = true;
          if (!conflict && edits.length) {
            const savedIds = new Set(edits.map((edit) => edit.id));
            queue.edits = queue.edits.filter((edit) => !savedIds.has(edit.id));
            persist();
          }
          if (!queue.edits.length) queue.submittedAt = received.submittedAt;
          if (queue.edits.length) applyPending();
          else if (received.latest && received.latest.version !== appliedVersion) {
            appliedVersion = received.latest.version;
            snapshotHandler.current(received.latest.snapshot, received.latest.is_final ? received.latest : null);
          }
          publishState();
        } while (active && !conflict && queue.edits.length);
        if (conflict) return block("Phiếu đã được nộp trên thiết bị khác. Hãy kiểm tra bản nháp trước khi nộp lại.");
        return received ? { status: "synced", journal: received } : undefined;
      } catch {
        return block("Không kết nối được máy chủ đồng bộ. Bản nháp vẫn được giữ, hãy thử lại.");
      }
    }

    function run() {
      if (!running && active) running = synchronize().finally(() => { running = undefined; });
      return running;
    }

    function schedule() {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => { void run(); }, 250);
    }

    engine.current = {
      record(edit) {
        queue.edits.push(edit);
        persist();
        publishState();
        schedule();
      },
      async flush() {
        await running;
        return run();
      },
      replaceBase() {
        queue.submittedAt = received ? received.submittedAt : submittedAt;
        conflict = false;
        persist();
        publishState();
        schedule();
      },
      clear() {
        queue.edits = [];
        conflict = false;
        persist();
        publishState();
      },
    };
    queueMicrotask(() => {
      if (!active) return;
      setJournal(undefined);
      publishState();
      applyPending();
      void run();
    });
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") schedule(); }, 10000);
    window.addEventListener("online", schedule);
    window.addEventListener("offline", schedule);
    window.addEventListener("focus", schedule);
    return () => {
      active = false;
      engine.current = null;
      if (timer !== undefined) window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener("online", schedule);
      window.removeEventListener("offline", schedule);
      window.removeEventListener("focus", schedule);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [mssv, semester, enabled, submittedAt]);

  return {
    journal, state,
    record: (edit: DrlDraftEdit) => engine.current?.record(edit),
    flush: () => engine.current?.flush(),
    replaceBase: () => engine.current?.replaceBase(),
    clear: () => engine.current?.clear(),
  };
}
