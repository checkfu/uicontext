import { Component } from "effect/ui"

// A database view's grids, boards, calendars, timelines, forms and charts load with the first
// database a person opens, so a page without one doesn't wait for them. Place it as `Database`.
export const Database = Component.lazy("Database", () => import("./Database.ts").then((module) => module.Database))
