// Shared client-side domain types.
//
// Ids are plain strings so guest mode (localStorage) and Convex records share
// the same view components; the data layer casts to Convex Id types at the
// mutation boundary only.

export type Category = "project" | "lecture_catchup" | "other";

export type SubTask = { id: string; title: string; done: boolean };

export type Todo = {
  _id: string;
  title: string;
  description?: string;
  dueDate?: string;
  highPriority: boolean;
  completed: boolean;
  completedAt?: number;
  createdAt: number;
  sourceOccurrenceId?: string;
  sourceOccurrenceDate?: string;
  category?: Category;
  subTasks?: SubTask[];
  manualProgress?: number;
  estimateMinutes?: number;
  linkedEventId?: string;
  linkedEventTitle?: string;
  manualOrder?: number;
  moduleId?: string;
  moduleName?: string;
  focusDate?: string;
  focusOrder?: number;
  snoozedUntil?: string;
};

export type Module = {
  _id: string;
  name: string;
  patterns: string[];
  color?: string;
};

export type OccurrenceStatus = "pending" | "done" | "todo" | "skipped";

export type LinkedTodo = {
  _id: string;
  title: string;
  description?: string;
  dueDate?: string;
  highPriority: boolean;
  completed: boolean;
  category?: Category;
  subTasks?: SubTask[];
  manualProgress?: number;
  estimateMinutes?: number;
  linkedEventId?: string;
  moduleId?: string;
  focusDate?: string;
  snoozedUntil?: string;
};

export type EventOccurrence = {
  _id: string;
  status: OccurrenceStatus;
  todoId?: string;
  completedAt?: number;
  linkedTodo?: LinkedTodo;
} | null;

export type TimetableEvent = {
  _id: string;
  title: string;
  description?: string;
  location?: string;
  startTime: string;
  endTime?: string;
  moduleName?: string;
  moduleColor?: string;
  occurrence: EventOccurrence;
};

export type Feed = {
  _id: string;
  url: string;
  name: string;
  lastSynced?: number;
};

export type TodoInput = {
  title: string;
  description?: string;
  dueDate?: string;
  highPriority?: boolean;
  category?: Category;
  subTasks?: SubTask[];
  manualProgress?: number;
  estimateMinutes?: number;
  linkedEventId?: string;
  moduleId?: string;
  focusDate?: string;
  snoozedUntil?: string;
};

/** `null` clears an optional field; `undefined` leaves it untouched. */
export type TodoPatch = {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  highPriority?: boolean;
  category?: Category | null;
  subTasks?: SubTask[];
  manualProgress?: number;
  estimateMinutes?: number | null;
  linkedEventId?: string | null;
  moduleId?: string | null;
  focusDate?: string | null;
  snoozedUntil?: string | null;
};

export type BulkTodoEdit = {
  id: string;
  dueDate?: string | null;
  highPriority?: boolean;
  category?: Category | null;
  snoozedUntil?: string | null;
  focusDate?: string | null;
};
