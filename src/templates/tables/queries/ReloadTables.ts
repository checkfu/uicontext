import { Command, Component } from "effect/ui"
import { Effect } from "effect"
import { GetRecord } from "./GetRecord.ts"
import { ListFields } from "./ListFields.ts"
import { ListRecords } from "./ListRecords.ts"
import { ListViews } from "./ListViews.ts"

/** Asks for every read again: Try again after a failed load. */
export const ReloadTables = Command.make("tables/ReloadTables", {}, () =>
	Effect.as(Effect.all([ListRecords.invalidate(), ListFields.invalidate(), ListViews.invalidate(), GetRecord.invalidate()]), Component.noop))
