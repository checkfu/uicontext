import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../domain/Outcome.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { TimelineScale } from "../../Timeline.core.ts"
import { emptyWorkspace } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ReloadIssues } from "./queries/ReloadIssues.ts"
import { isGrouping, isGroupRow, noFilters, rescheduled } from "./roadmap.ts"
import { IssueTrackerRoute } from "./routes.ts"
import { ScheduleProject } from "./writes.ts"

// The roadmap's behavior, the same in the browser (pages/roadmap/RoadmapPage.ts) and on a phone
// (native/screens/Roadmap.ts): grouping, filters, the range on screen, and a bar's drag as a request
// answered through `outcomes`. What it shows is ./roadmap.ts.

/** a filter's choice that clears it */
export const ANY = "any"
export const RoadmapFilter = Schema.Literals(["health", "status", "lead"])

export const RoadmapMessage = UiSchema.TaggedEnum({
	PickedGrouping: { grouping: Schema.String },
	PickedFilter: { key: RoadmapFilter, value: Schema.String },
	ToggledHideCompleted: { on: Schema.Boolean },
	RequestedRange: { from: Schema.String, to: Schema.String },
	RequestedScale: { scale: TimelineScale },
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Schema.Unknown },
	Answered: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	RequestedOpen: { item: Schema.String },
	PressedRetry: {},
})

const RoadmapDefinition = Component.define({
	name: "TrackerRoadmap",
	props: Schema.Struct({
		now: Schema.String,
		/** the phone's large title, as native/LargeTitle.ts's PageProp; the browser leaves it out */
		page: Schema.optional(Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })),
	}),
	model: Schema.Struct({
		grouping: Schema.Literals(["initiative", "status", "lead", "none"]),
		filters: Schema.Struct({ health: Schema.String, status: Schema.String, lead: Schema.String, hideCompleted: Schema.Boolean }),
		range: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
		scale: TimelineScale,
		outcomes: Schema.Array(Outcome),
	}),
	message: RoadmapMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
})

export const RoadmapLogic = RoadmapDefinition.logic({
	init: () => ({ grouping: "initiative" as const, filters: noFilters, range: null, scale: "month" as const, outcomes: [] }),
	update: ($, message) => {
		switch (message._tag) {
			case "PickedGrouping": return isGrouping(message.grouping) ? $.evolve({ grouping: message.grouping }) : $.model
			case "PickedFilter": return $.evolve({ filters: (f) => ({ ...f, [message.key]: message.value === ANY ? "" : message.value }) })
			case "ToggledHideCompleted": return $.evolve({ filters: (f) => ({ ...f, hideCompleted: message.on }) })
			case "RequestedRange": return $.evolve({ range: { from: message.from, to: message.to } })
			case "RequestedScale": return $.evolve({ scale: message.scale })
			case "RequestedOpen": return isGroupRow(message.item) ? $.model : $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id: message.item } })).pipe(Command.asNoop))
			case "RequestedEdit": {
				const { request, item, key, value } = message
				const project = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).projects.find((p) => p.id === item)
				const dates = project === undefined || typeof value !== "string" ? null : rescheduled(project, key, value)
				if (dates === null) return $.evolve({ outcomes: (o) => [...o.slice(-40), refused(request, "The target has to come after the start.")] })
				return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(ScheduleProject.make({ request, id: item, ...dates }).pipe(Command.match({
					onSuccess: () => RoadmapMessage.Answered({ request, reason: null }),
					onFailure: ({ reason }) => RoadmapMessage.Answered({ request, reason }),
				})))
			}
			case "Answered": return $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== message.request), message.reason === null ? accepted(message.request) : refused(message.request, message.reason)] })
			case "PressedRetry": return $.run(ReloadIssues.make())
		}
	},
})
