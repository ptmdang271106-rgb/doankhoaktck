"use client";

import { useEffect, useRef, useState } from "react";
import type { DrlDraftEdit, DrlDraftJournal, DrlDraftSnapshot } from "@/lib/drl-draft";
import { supabase } from "@/lib/supabase";
import { syncDrlDraft } from "./draft-actions";

type Queue = { submittedAt: string | null; edits: DrlDraftEdit[] };
type SyncState = { pending: number; error?: string; conflict?: boolean; localError?: boolean };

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
    flush: () => Promise<DrlDraftJournal | undefined>;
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
    let running: Promise<DrlDraftJournal | undefined> | undefined;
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

    function publishState(error?: string) {
      if (active) setState({ pending: queue.edits.length, conflict, localError, error });
    }

    function applyPending() {
      if (!queue.edits.length) return;
      const base = queue.edits[queue.edits.length - 1].base;
      const latest = conflict ? undefined : received?.latest?.snapshot;
      snapshotHandler.current({
        ...base,
        itemProofs: { ...latest?.itemProofs, ...base.itemProofs },
        extraPoints: {
          ...(latest?.extraPoints ?? base.extraPoints),
          ...Object.fromEntries(queue.edits.map((edit) => [edit.itemId, edit.score])),
        },
      });
    }

    async function synchronize() {
      if (!navigator.onLine) {
        publishState("Đang ngoại tuyến. Thay đổi sẽ được đồng bộ khi có mạng.");
        return;
      }
      try {
        do {
          const edits = conflict ? [] : queue.edits.slice(0, 30);
          const result = await syncDrlDraft({ mssv: mssv!, semester, submittedAt: queue.submittedAt, edits });
          if (!active) return;
          if (result.error || !result.data) {
            publishState(result.error || "Chưa đồng bộ được bản nháp.");
            return;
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
        return conflict ? undefined : received;
      } catch {
        publishState("Không kết nối được máy chủ đồng bộ. Hệ thống sẽ thử lại.");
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
        if (!received) return;
        queue.submittedAt = received.submittedAt;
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
