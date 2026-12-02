import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { type AuditEntry, type AuditFilter, AuditLog, filterAudit } from "../../../src/kit/Audit.ts"
import { Section } from "../Section.ts"

// An activity log: agents named as agents and the person they acted for, admins' changes,
// a refused network call with its reason, filters, and a session that can be ended from its row.

const all: ReadonlyArray<AuditEntry> = [
	{
		id: "e1",
		at: "2026-11-29T16:02:00Z",
		actor: { id: "scout", name: "Scout", kind: "agent" },
		onBehalfOf: { id: "ana", name: "Ana Lopez", kind: "person" },
		action: "Is working on",
		target: { label: "Summarize the launch thread", href: "#session-1" },
		place: "#design",
		kind: "session",
		result: { status: "running" },
		detail: "12 credits so far",
		rowAction: "End session",
	},
	{
		id: "e2",
		at: "2026-11-29T15:47:00Z",
		actor: { id: "scout", name: "Scout", kind: "agent" },
		onBehalfOf: { id: "ben", name: "Ben Okafor", kind: "person" },
		via: "MCP",
		action: "Posted a reply to",
		target: { label: "Customer question", href: "#thread-9" },
		place: "#support",
		kind: "session",
		result: { status: "succeeded", label: "Approved by Ben" },
	},
	{
		id: "e3",
		at: "2026-11-29T15:40:00Z",
		actor: { id: "scout", name: "Scout", kind: "agent" },
		action: "Called api.payments.example.com",
		place: "#incidents",
		kind: "network",
		result: { status: "refused", label: "Blocked", reason: "Not on the allowed hosts" },
	},
	{
		id: "e4",
		at: "2026-11-29T11:05:00Z",
		actor: { id: "digest", name: "Monday digest", kind: "routine" },
		action: "Sent the weekly summary",
		place: "#leads",
		kind: "session",
		result: { status: "failed", reason: "The chat connection expired" },
	},
	{
		id: "e5",
		at: "2026-11-28T09:15:00Z",
		actor: { id: "ben", name: "Ben Okafor", kind: "person" },
		action: "Raised the monthly spend limit to $500",
		kind: "settings",
		result: { status: "succeeded" },
		detail: "was $300",
	},
	{
		id: "e6",
		at: "2026-11-27T18:30:00Z",
		actor: { id: "ana", name: "Ana Lopez", kind: "person" },
		action: "Added an Ask first rule:",
		target: { label: "“Anything that spends money”" },
		kind: "settings",
		result: { status: "info", label: "Recorded" },
	},
]

const filters: ReadonlyArray<AuditFilter> = [
	{
		id: "who",
		label: "Who",
		field: "actor",
		options: [
			{ value: "scout", label: "Scout" },
			{ value: "digest", label: "Monday digest" },
			{ value: "ben", label: "Ben Okafor" },
			{ value: "ana", label: "Ana Lopez" },
		],
	},
	{
		id: "kind",
		label: "Kind",
		field: "kind",
		options: [
			{ value: "session", label: "Sessions" },
			{ value: "network", label: "Network" },
			{ value: "settings", label: "Settings" },
		],
	},
	{
		id: "outcome",
		label: "Outcome",
		field: "status",
		options: [
			{ value: "succeeded", label: "Done" },
			{ value: "failed", label: "Failed" },
			{ value: "refused", label: "Refused" },
			{ value: "running", label: "Running" },
		],
	},
]

const Message = UiSchema.TaggedEnum({
	Filtered: { selected: Schema.Record(Schema.String, Schema.String) },
	Ended: { id: Schema.String },
	More: {},
})

export const AuditSection = Html.component({
	name: "AuditSection",
	model: Schema.Struct({
		selected: Schema.Record(Schema.String, Schema.String),
		ended: Schema.Array(Schema.String),
		shown: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ selected: {}, ended: [], shown: 4 }),
	update: {
		Filtered: ($, { selected }) => $.evolve({ selected }),
		Ended: ($, { id }) => $.evolve({ ended: [...$.model.ended, id] }),
		More: ($) => $.evolve({ shown: $.model.shown + 4 }),
	},
	view: (h, model) => {
		const matching = filterAudit(all, filters, model.selected)
		const entries = matching.slice(0, model.shown).map((e): AuditEntry => {
			if (!model.ended.includes(e.id)) {
				return e
			}
			const { rowAction: _, ...rest } = e
			return { ...rest, result: { status: "info", label: "Ended by you" } }
		})
		return Section(h, {
			title: "Audit log",
			children: [
				AuditLog(h, {
					key: "log",
					props: {
						agentId: "gallery-audit",
						label: "Activity",
						entries,
						filters,
						selected: model.selected,
						hasMore: matching.length > model.shown,
						timeZone: "UTC",
					},
					onEmit: {
						RequestedFilters: ({ selected }) => Message.Filtered({ selected }),
						RequestedMore: () => Message.More(),
						RequestedRowAction: ({ id }) => Message.Ended({ id }),
						RequestedQuery: () => undefined,
						RequestedExport: () => undefined,
					},
				}),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
