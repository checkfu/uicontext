import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { PlainRules, RuleList, ToolRule, ToolRules } from "../../../src/kit/Rules.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Permission rules: per-tool modes for one server, with an inherited, an overriding and a locked
// row; and plain-language rules in two lists, with a held action to write a rule from.

const ana = { id: "ana", name: "Ana", kind: "person" } as const

const tools: ReadonlyArray<ToolRule> = [
	{ id: "read", name: "Read repositories", description: "Files, history and issues", mode: "allow" },
	{ id: "pr", name: "Open pull requests", inherited: { mode: "ask", from: "Organization" } },
	{ id: "comment", name: "Comment on issues", mode: "allow", inherited: { mode: "ask", from: "Organization" } },
	{ id: "merge", name: "Merge pull requests", mode: "block", lockedReason: "Blocked by your organization" },
	{ id: "deps", name: "Install dependencies", mode: "ask", unavailable: { block: "Sessions need it to set up" } },
]

const lists: ReadonlyArray<RuleList> = [
	{
		id: "allow",
		label: "Allow",
		description: "It does these without asking.",
		limit: 20,
		placeholder: "Reply to customers in existing threads",
		rules: [
			{ id: "a1", text: "Reply in threads it was mentioned in", actor: ana, at: "2026-11-03T12:00:00Z" },
			{ id: "a2", text: "Add labels to new issues", actor: { id: "scout", name: "Scout", kind: "agent" }, at: "2026-11-20T12:00:00Z" },
		],
	},
	{
		id: "ask",
		label: "Ask first",
		description: "It stops and asks before these.",
		limit: 20,
		placeholder: "Email anyone outside Acme",
		rules: [{ id: "k1", text: "Anything that spends money", actor: { id: "ben", name: "Ben", kind: "person" }, at: "2026-10-12T12:00:00Z" }],
	},
]

const Message = UiSchema.TaggedEnum({
	Mode: { id: Schema.String, mode: Schema.String },
	Reset: { id: Schema.String },
	Added: { list: Schema.String, text: Schema.String },
	Removed: { list: Schema.String, id: Schema.String },
})

export const RulesSection = Html.component({
	name: "RulesSection",
	model: Schema.Struct({ tools: Schema.Array(ToolRule), lists: Schema.Array(RuleList), next: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ tools, lists, next: 1 }),
	update: {
		Mode: ($, { id, mode }) => $.evolve({ tools: $.model.tools.map((t) => (t.id === id ? { ...t, mode } : t)) }),
		Reset: ($, { id }) =>
			$.evolve({
				tools: $.model.tools.map((t) => {
					if (t.id !== id) return t
					const { mode: _, ...rest } = t
					return rest
				}),
			}),
		Added: ($, { list, text }) =>
			$.evolve({
				next: $.model.next + 1,
				lists: $.model.lists.map((l) =>
					l.id === list
						? { ...l, rules: [...l.rules, { id: `n${$.model.next}`, text, actor: { id: "me", name: "you", kind: "person" }, at: "2026-11-29T12:00:00Z" }] }
						: l,
				),
			}),
		Removed: ($, { list, id }) =>
			$.evolve({
				lists: $.model.lists.map((l) => (l.id === list ? { ...l, rules: l.rules.filter((r) => r.id !== id) } : l)),
			}),
	},
	view: (h, model) =>
		Section(h, {
			title: "Permission rule editor",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					ToolRules(h, {
						key: "tools",
						props: {
							agentId: "gallery-tool-rules",
							label: "Code host tools",
							description: "What the agent may do with the code host connection.",
							rules: model.tools,
							can: ["edit"],
						},
						onEmit: {
							RequestedMode: ({ id, mode }) => Message.Mode({ id, mode }),
							RequestedReset: ({ id }) => Message.Reset({ id }),
						},
					}),
				),
				PlainRules(h, {
					key: "plain",
					props: {
						agentId: "gallery-plain-rules",
						label: "Rules in your words",
						precedence: "When a rule in Ask first and one in Allow both match, it asks.",
						lists: model.lists,
						recent: [
							{
								id: "c1",
								text: "Post a summary to #general",
								result: "Held for approval, 2 hours ago",
								list: "allow",
								suggestion: "Post summaries to #general",
							},
							{ id: "c2", text: "Send an invoice to a customer", result: "Stopped by Ben", list: "ask" },
						],
						can: ["edit"],
					},
					onEmit: {
						RequestedAdd: ({ list, text }) => Message.Added({ list, text }),
						RequestedRemove: ({ list, id }) => Message.Removed({ list, id }),
					},
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
