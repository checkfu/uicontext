import type { Html } from "effect/ui/html"
import { type TimeEntry, TimeTracker, type TrackedProject } from "../../../../src/TimeTracker.ts"

export const Hours = <M>(
	h: Html.H<M>,
	entries: ReadonlyArray<TimeEntry>,
	projects: ReadonlyArray<TrackedProject>,
	start: (entry: { description: string; project: string | null; start: string }) => M,
	stop: (id: string, end: string) => M,
) =>
	TimeTracker(h, {
		props: { entries, projects },
		onEmit: {
			RequestedStart: (e) => start(e),
			RequestedStop: ({ id, end }) => stop(id, end),
			RequestedDiscard: () => undefined,
			RequestedRename: () => undefined,
			RequestedMove: () => undefined,
			RequestedDelete: () => undefined,
		},
	})
