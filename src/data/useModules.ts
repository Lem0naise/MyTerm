import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useGuest } from "../hooks/useGuestMode";
import { useLocalCache } from "../hooks/useLocalCache";
import type { Module } from "../lib/types";

export function useModules(): Module[] {
  const { isGuest } = useGuest();
  const live = useQuery(api.modules.list, isGuest ? "skip" : {});
  const cached = useLocalCache<Module[]>("modules", live as Module[] | null | undefined);
  if (isGuest) return [];
  return (cached ?? []) as Module[];
}
