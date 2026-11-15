import {
  createContext,
  useContext,
} from "react";
import type { LinkedTodo, Todo } from "../../lib/types";

export interface TaskModalsApi {
  openCreateTask: () => void;
  openEditTask: (todo: LinkedTodo) => void;
  openTaskFocus: (todo: Todo) => void;
}

export const TaskModalsContext = createContext<TaskModalsApi>({
  openCreateTask: () => {},
  openEditTask: () => {},
  openTaskFocus: () => {},
});

export function useTaskEditor(): TaskModalsApi {
  return useContext(TaskModalsContext);
}
