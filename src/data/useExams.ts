import { useCallback, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import type { Exam, ExamInput, ExamPatch } from "../lib/types";
import { getLocalStorage, PersistentStore, useStoreValue } from "./guestStore";
import { newGuestId } from "./guestTodos";
import { errorMessage, useToast } from "./toastContext";

const GUEST_EXAMS_KEY = "unitrack:guest:exams";

function normalizeGuestExams(value: unknown): Exam[] {
  if (!Array.isArray(value)) return [];
  const exams: Exam[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (
      typeof raw._id !== "string" ||
      typeof raw.title !== "string" ||
      typeof raw.date !== "string"
    ) {
      continue;
    }
    exams.push({
      _id: raw._id,
      title: raw.title,
      date: raw.date,
      time: typeof raw.time === "string" ? raw.time : undefined,
      endTime: typeof raw.endTime === "string" ? raw.endTime : undefined,
      location: typeof raw.location === "string" ? raw.location : undefined,
      notes: typeof raw.notes === "string" ? raw.notes : undefined,
      moduleId: typeof raw.moduleId === "string" ? raw.moduleId : undefined,
      moduleName: typeof raw.moduleName === "string" ? raw.moduleName : undefined,
      moduleColor: typeof raw.moduleColor === "string" ? raw.moduleColor : undefined,
      createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
    });
  }
  return exams.sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
  );
}

export const guestExamStore = new PersistentStore<Exam[]>(
  GUEST_EXAMS_KEY,
  getLocalStorage(),
  [],
  normalizeGuestExams,
);

function applyExamPatch(exam: Exam, patch: ExamPatch): Exam {
  const next: Exam = { ...exam };
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (trimmed) next.title = trimmed;
  }
  if (patch.date !== undefined) next.date = patch.date.trim();
  if (patch.time !== undefined) {
    next.time = patch.time === null ? undefined : (patch.time.trim() || undefined);
  }
  if (patch.endTime !== undefined) {
    next.endTime =
      patch.endTime === null ? undefined : (patch.endTime.trim() || undefined);
  }
  if (patch.location !== undefined) {
    next.location =
      patch.location === null ? undefined : (patch.location.trim() || undefined);
  }
  if (patch.notes !== undefined) {
    next.notes = patch.notes === null ? undefined : (patch.notes.trim() || undefined);
  }
  if (patch.moduleId !== undefined) {
    if (patch.moduleId === null) {
      next.moduleId = undefined;
      next.moduleName = undefined;
      next.moduleColor = undefined;
    } else {
      next.moduleId = patch.moduleId;
    }
  }
  return next;
}

export function examInputToPatch(
  input: ExamInput,
  includeModule = true,
): ExamPatch {
  const patch: ExamPatch = {
    title: input.title.trim(),
    date: input.date.trim(),
    time: input.time?.trim() ? input.time.trim() : null,
    endTime: input.endTime?.trim() ? input.endTime.trim() : null,
    location: input.location?.trim() ? input.location.trim() : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };
  if (includeModule) {
    patch.moduleId = input.moduleId ? input.moduleId : null;
  }
  return patch;
}

export function clearGuestExams(): void {
  guestExamStore.set([]);
}

export interface ExamActions {
  create: (input: ExamInput) => Promise<string | undefined>;
  update: (id: string, patch: ExamPatch) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
}

/** Unified guest/Convex exam store with offline caching and optimistic updates. */
export function useExams() {
  const { isGuest } = useGuest();
  const guestExams = useStoreValue(guestExamStore);
  const live = useQuery(api.exams.list, isGuest ? "skip" : {});
  const cached = useLocalCache<Exam[]>("exams", live as Exam[] | null | undefined);
  const { push } = useToast();

  const createMutation = useMutation(api.exams.create);
  const updateMutation = useMutation(api.exams.update).withOptimisticUpdate(
    (localStore, args) => {
      const current = localStore.getQuery(api.exams.list, {});
      if (!current) return;
      localStore.setQuery(
        api.exams.list,
        {},
        current
          .map((exam) =>
            exam._id === args.id
              ? {
                  ...exam,
                  ...(applyExamPatch(exam as unknown as Exam, args) as Partial<typeof exam>),
                }
              : exam,
          )
          .sort(
            (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
          ),
      );
    },
  );
  const removeMutation = useMutation(api.exams.remove).withOptimisticUpdate(
    (localStore, args) => {
      const current = localStore.getQuery(api.exams.list, {});
      if (!current) return;
      localStore.setQuery(
        api.exams.list,
        {},
        current.filter((exam) => exam._id !== args.id),
      );
    },
  );

  const create = useCallback(
    async (input: ExamInput): Promise<string | undefined> => {
      const title = input.title.trim();
      if (!title) {
        push("Exam title is required", "error");
        return undefined;
      }
      if (isGuest) {
        const id = newGuestId();
        const exam: Exam = {
          _id: id,
          title,
          date: input.date.trim(),
          time: input.time?.trim() || undefined,
          endTime: input.endTime?.trim() || undefined,
          location: input.location?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          moduleId: input.moduleId,
          createdAt: Date.now(),
        };
        guestExamStore.set((prev) =>
          [...prev, exam].sort(
            (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
          ),
        );
        return id;
      }
      try {
        const id = await createMutation({
          title,
          date: input.date.trim(),
          time: input.time?.trim() || undefined,
          endTime: input.endTime?.trim() || undefined,
          location: input.location?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          moduleId: input.moduleId as Id<"modules"> | undefined,
        });
        return id as string;
      } catch (error) {
        push(errorMessage(error, "Couldn't create the exam"), "error");
        return undefined;
      }
    },
    [isGuest, createMutation, push],
  );

  const update = useCallback(
    async (id: string, patch: ExamPatch): Promise<boolean> => {
      if (isGuest) {
        guestExamStore.set((prev) =>
          prev
            .map((exam) => (exam._id === id ? applyExamPatch(exam, patch) : exam))
            .sort(
              (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
            ),
        );
        return true;
      }
      try {
        await updateMutation({
          id: id as Id<"exams">,
          title: patch.title,
          date: patch.date,
          time: patch.time,
          endTime: patch.endTime,
          location: patch.location,
          notes: patch.notes,
          moduleId:
            patch.moduleId === null
              ? null
              : (patch.moduleId as Id<"modules"> | undefined),
        });
        return true;
      } catch (error) {
        push(errorMessage(error, "Couldn't update the exam"), "error");
        return false;
      }
    },
    [isGuest, updateMutation, push],
  );

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (isGuest) {
        guestExamStore.set((prev) => prev.filter((exam) => exam._id !== id));
        return true;
      }
      try {
        await removeMutation({ id: id as Id<"exams"> });
        return true;
      } catch (error) {
        push(errorMessage(error, "Couldn't delete the exam"), "error");
        return false;
      }
    },
    [isGuest, removeMutation, push],
  );

  const exams = useMemo<Exam[]>(
    () => (isGuest ? guestExams : ((cached ?? []) as Exam[])),
    [isGuest, guestExams, cached],
  );

  const actions = useMemo<ExamActions>(
    () => ({ create, update, remove }),
    [create, update, remove],
  );

  return {
    exams,
    loading: !isGuest && cached === undefined,
    actions,
  };
}
