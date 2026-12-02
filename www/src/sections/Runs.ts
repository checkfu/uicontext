import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { RunDetail, RunHistory, type RunSummary } from "../../../src/kit/Runs.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// K-RUNS: a run history grouped by version, with bulk actions, and the open run's detail.

const Message = UiSchema.TaggedEnum({
	Opened: { id: Schema.String },
	Replayed: { ids: Schema.Array(Schema.String) },
	Stopped: { id: Schema.String },
	Deleted: { ids: Schema.Array(Schema.String) },
})

const seed: ReadonlyArray<RunSummary> = [
	{
		id: "run-41",
		title: "New lead to CRM",
		status: "failed",
		reason: "The CRM refused the request: rate limit exceeded.",
		trigger: "Webhook",
		startedAt: "2026-11-29T15:02:00Z",
		durationMs: 4200,
		cost: { value: 2, unit: "tasks" },
		group: "Version 12",
		sideEffects: true,
		can: ["replay", "replayFromStart", "delete"],
	},
	{
		id: "run-40",
		title: "New lead to CRM",
		status: "running",
		trigger: "Webhook",
		onBehalfOf: { id: "ada", name: "Ada Lovelace", kind: "person" },
		startedAt: "2026-11-29T15:10:00Z",
		group: "Version 12",
		can: ["stop"],
	},
	{
		id: "run-39",
		title: "New lead to CRM",
		status: "succeeded",
		trigger: "Webhook",
		startedAt: "2026-11-28T11:45:00Z",
		durationMs: 2100,
		cost: { value: 3, unit: "tasks" },
		group: "Version 11",
		test: true,
		replayCount: 1,
		can: ["replay", "delete"],
	},
	{
		id: "run-38",
		title: "New lead to CRM",
		status: "skipped",
		reason: "Filtered: the lead has no email",
		trigger: "Webhook",
		startedAt: "2026-11-28T09:12:00Z",
		cost: { value: 0, unit: "tasks" },
		group: "Version 11",
		can: ["delete"],
	},
]

export const RunsSection = Html.component({
	name: "RunsSection",
	model: Schema.Struct({
		selected: Schema.String,
		deleted: Schema.Array(Schema.String),
		stopped: Schema.Array(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ selected: "run-41", deleted: [], stopped: [] }),
	update: {
		Opened: ($, { id }) => $.evolve({ selected: id }),
		Replayed: ($) => $.model,
		Stopped: ($, { id }) => $.evolve({ stopped: (s) => [...s, id] }),
		Deleted: ($, { ids }) => $.evolve({ deleted: (d) => [...d, ...ids] }),
	},
	view: (h, model) => {
		const runs = seed.flatMap((r) =>
			model.deleted.includes(r.id)
				? []
				: model.stopped.includes(r.id)
					? [
							{
								...r,
								status: "stopped" as const,
								reason: "Stopped by Ada",
								can: ["replay" as const, "delete" as const],
							},
						]
					: [r],
		)
		const open = runs.find((r) => r.id === model.selected)
		return Section(h, {
			title: "Run history and run detail",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					RunHistory(h, {
						props: {
							runs,
							status: "ready",
							label: "Run history",
							timeZone: "Europe/London",
							selected: model.selected,
							selectable: true,
							agentId: "gallery-runs",
						},
						onEmit: {
							RequestedOpen: ({ id }) => Message.Opened({ id }),
							RequestedReplay: ({ ids }) => Message.Replayed({ ids }),
							RequestedStop: ({ id }) => Message.Stopped({ id }),
							RequestedDelete: ({ ids }) => Message.Deleted({ ids }),
							RequestedMore: () => undefined,
						},
					}),
					open !== undefined &&
						RunDetail(h, {
							key: open.id,
							props: {
								run: open,
								timeZone: "Europe/London",
								agentId: "gallery-run-detail",
								streaming: open.status === "running",
								steps:
									open.status === "running"
										? [{ id: "s1", title: "Read the lead", status: "succeeded", durationMs: 300 }]
										: [
												{
													id: "s1",
													title: "Read the lead",
													status: "succeeded",
													durationMs: 300,
													cost: { value: 1, unit: "task" },
													output: '{ "name": "Grace Hopper", "email": "grace@example.com" }',
												},
												{
													id: "s2",
													title: "Look the company up on the web",
													status: "refused",
													reason: "web access is off for this agent",
													reasonHref: "#settings-web",
												},
												{
													id: "s3",
													title: "Create the contact",
													status: open.status === "failed" ? "failed" : "succeeded",
													reason: open.status === "failed" ? "Rate limit exceeded" : undefined,
													durationMs: 3900,
													cost: { value: 1, unit: "task" },
												},
											],
							},
							onEmit: {
								RequestedReplay: ({ ids }) => Message.Replayed({ ids }),
								RequestedStop: ({ id }) => Message.Stopped({ id }),
								RequestedReplayFromStep: () => undefined,
								RequestedFix: () => undefined,
							},
						}),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
