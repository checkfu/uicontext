import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { RoutineCard, RoutineList, RoutineState, type SchedulePreview } from "../../../src/kit/Routine.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// K-ROUTINE: three routines in different states. The "app" here parses schedules with a toy rule
// so the editor's preview has something to show: "every N hours" and "every day at H".

const Message = UiSchema.TaggedEnum({
	Paused: { id: Schema.String },
	Resumed: { id: Schema.String },
	Tested: { id: Schema.String },
	Approved: { id: Schema.String },
	Declined: { id: Schema.String },
	Previewed: { id: Schema.String, text: Schema.String, timeZone: Schema.String, request: Schema.String },
	Rescheduled: { id: Schema.String, text: Schema.String, timeZone: Schema.String },
	Deleted: { id: Schema.String },
})

const Routine = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	state: RoutineState,
	text: Schema.String,
	timeZone: Schema.String,
})
const defaultZone = "Europe/London"

const hourly = /every (\d+) hours?/iu
const daily = /every day at (\d{1,2})/iu

const previewOf = (text: string, timeZone: string): SchedulePreview => {
	const start = Date.parse("2026-12-01T00:00:00Z")
	const h = hourly.exec(text)
	if (h !== null) {
		const n = Number(h[1])
		if (n < 1) return { text, nextRuns: [], error: "Routines can run at most every hour." }
		return {
			text,
			parsed: `every ${n} h`,
			nextRuns: [1, 2, 3].map((i) => new Date(start + i * n * 3_600_000).toISOString()),
		}
	}
	const d = daily.exec(text)
	if (d !== null) {
		return {
			text,
			parsed: `daily ${d[1]!.padStart(2, "0")}:00 (${timeZone})`,
			nextRuns: [0, 1, 2].map((i) => new Date(start + (i * 24 + Number(d[1])) * 3_600_000).toISOString()),
		}
	}
	if (/minute/iu.test(text)) return { text, nextRuns: [], error: "Routines can run at most every hour." }
	return { text, nextRuns: [], error: "Try “every 2 hours” or “every day at 9”." }
}

export const RoutineSection = Html.component({
	name: "RoutineSection",
	model: Schema.Struct({
		routines: Schema.Array(Routine),
		preview: Schema.NullOr(Schema.Struct({
			id: Schema.String, text: Schema.String, timeZone: Schema.String, request: Schema.String,
		})),
		tested: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({
		routines: [
			{ id: "digest", title: "Morning digest", state: "active" as const, text: "every day at 9", timeZone: defaultZone },
			{ id: "sync", title: "Sync the sales sheet", state: "paused" as const, text: "every 2 hours", timeZone: defaultZone },
			{ id: "triage", title: "Triage new issues", state: "proposed" as const, text: "every 4 hours", timeZone: defaultZone },
		],
		preview: null,
		tested: null,
	}),
	update: {
		Paused: ($, { id }) =>
			$.evolve({ routines: (rs) => rs.map((r) => (r.id === id ? { ...r, state: "paused" as const } : r)) }),
		Resumed: ($, { id }) =>
			$.evolve({ routines: (rs) => rs.map((r) => (r.id === id ? { ...r, state: "active" as const } : r)) }),
		Approved: ($, { id }) =>
			$.evolve({ routines: (rs) => rs.map((r) => (r.id === id ? { ...r, state: "active" as const } : r)) }),
		Declined: ($, { id }) => $.evolve({ routines: (rs) => rs.filter((r) => r.id !== id) }),
		Tested: ($, { id }) => $.evolve({ tested: id }),
		Previewed: ($, preview) => $.evolve({ preview }),
		Rescheduled: ($, { id, text, timeZone }) =>
			$.evolve({ routines: (rs) => rs.map((r) => (r.id === id ? { ...r, text, timeZone } : r)) }),
		Deleted: ($, { id }) => $.evolve({ routines: (rs) => rs.filter((r) => r.id !== id) }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Routine card and schedule editor",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					RoutineList(h, {
						status: "ready",
						empty: { title: "No routines", hint: "Ask the agent to do something on a schedule." },
						children: model.routines.map((r) => {
							const pending = model.preview
							const preview = pending?.id === r.id
								? { ...previewOf(pending.text, pending.timeZone), request: pending.request }
								: undefined
							const parsed = previewOf(r.text, r.timeZone)
							return RoutineCard(h, {
								key: r.id,
								props: {
									id: r.id,
									agentId: `gallery-routine-${r.id}`,
									title: r.title,
									trigger: {
										kind: "schedule",
										text: r.text,
										parsed: parsed.parsed,
									},
									state: r.state,
									pausedReason: r.state === "paused" ? "Paused after 3 failures in a row." : undefined,
									nextRun: r.state === "active" ? (parsed.nextRuns[0] ?? null) : null,
									timeZone: r.timeZone,
									timeZones: ["Europe/London", "America/New_York", "Asia/Tokyo"],
									lastResults:
										r.id === "digest"
											? [
													{ id: "d3", at: "2026-11-29T09:00:00Z", status: "succeeded", href: "#run-d3" },
													{ id: "d2", at: "2026-11-28T09:00:00Z", status: "failed", reason: "Timed out" },
													{ id: "d1", at: "2026-11-27T09:00:00Z", status: "skipped", reason: "Paused" },
												]
											: [],
									can:
										r.state === "proposed"
											? ["approve", "decline"]
											: ["pause", "resume", "test", "reschedule", "delete"],
									requirePreview: true,
									preview,
								},
								onEmit: {
									RequestedPause: ({ id }) => Message.Paused({ id }),
									RequestedResume: ({ id }) => Message.Resumed({ id }),
									RequestedTest: ({ id }) => Message.Tested({ id }),
									RequestedApprove: ({ id }) => Message.Approved({ id }),
									RequestedDecline: ({ id }) => Message.Declined({ id }),
									RequestedPreview: ({ id, text, timeZone, request }) =>
										request === undefined ? undefined : Message.Previewed({ id, text, timeZone, request }),
									RequestedReschedule: ({ id, text, timeZone }) => Message.Rescheduled({ id, text, timeZone }),
									RequestedDelete: ({ id }) => Message.Deleted({ id }),
								},
							})
						}),
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
