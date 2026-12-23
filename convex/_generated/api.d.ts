/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as exams from "../exams.js";
import type * as http from "../http.js";
import type * as icsImport from "../icsImport.js";
import type * as icsImportInternal from "../icsImportInternal.js";
import type * as ignored from "../ignored.js";
import type * as lib_catchup from "../lib/catchup.js";
import type * as lib_cleanup from "../lib/cleanup.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_focusStats from "../lib/focusStats.js";
import type * as lib_ics from "../lib/ics.js";
import type * as lib_patternDeriver from "../lib/patternDeriver.js";
import type * as lib_patterns from "../lib/patterns.js";
import type * as lib_planning from "../lib/planning.js";
import type * as mcpBridge from "../mcpBridge.js";
import type * as moduleMatcher from "../moduleMatcher.js";
import type * as modules from "../modules.js";
import type * as occurrences from "../occurrences.js";
import type * as planning from "../planning.js";
import type * as pomo from "../pomo.js";
import type * as timetable from "../timetable.js";
import type * as todos from "../todos.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  exams: typeof exams;
  http: typeof http;
  icsImport: typeof icsImport;
  icsImportInternal: typeof icsImportInternal;
  ignored: typeof ignored;
  "lib/catchup": typeof lib_catchup;
  "lib/cleanup": typeof lib_cleanup;
  "lib/dates": typeof lib_dates;
  "lib/focusStats": typeof lib_focusStats;
  "lib/ics": typeof lib_ics;
  "lib/patternDeriver": typeof lib_patternDeriver;
  "lib/patterns": typeof lib_patterns;
  "lib/planning": typeof lib_planning;
  mcpBridge: typeof mcpBridge;
  moduleMatcher: typeof moduleMatcher;
  modules: typeof modules;
  occurrences: typeof occurrences;
  planning: typeof planning;
  pomo: typeof pomo;
  timetable: typeof timetable;
  todos: typeof todos;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
