import { Command, Component } from "effect/ui"
import { Effect } from "effect"
import { ListMemory } from "./ListMemory.ts"
import { ListSkills } from "./ListSkills.ts"
import { WatchBots, WatchGroups, WatchReports, WatchRoutines, WatchWaiting } from "./WatchBots.ts"
import { WatchGroupSession, WatchSession } from "./WatchSession.ts"

/** Asks for every read again: Try again after a failed load. */
export const ReloadBots = Command.make("bot-console/ReloadBots", {}, () =>
	Effect.as(
		Effect.all([
			WatchBots.invalidate(), WatchGroups.invalidate(), WatchRoutines.invalidate(), WatchWaiting.invalidate(), WatchReports.invalidate(),
			WatchSession.invalidate(), WatchGroupSession.invalidate(), ListMemory.invalidate(), ListSkills.invalidate(),
		]),
		Component.noop,
	))
