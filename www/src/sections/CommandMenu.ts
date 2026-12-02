import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { type CommandItem, CommandMenu } from "../../../src/kit/CommandMenu.ts"
import { sx } from "../../../src/Sx.ts"
import { color } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// K-CMD: Mod+K anywhere on this page, or the button. Commands act on the issue in `context`; status
// and assignee open their own pages; a search from the top reaches into them ("done", "ana").

const Message = UiSchema.TaggedEnum({ RanCommand: { id: Schema.String }, Searched: { query: Schema.String } })

const statuses = [
	{ id: "todo", label: "Todo", glyph: { _tag: "Ring" as const, color: color.muted, progress: 0, label: "Todo" } },
	{
		id: "doing",
		label: "In Progress",
		glyph: { _tag: "Ring" as const, color: color.caution, progress: 0.5, label: "In Progress" },
	},
	{
		id: "done",
		label: "Done",
		glyph: { _tag: "Ring" as const, color: color.done, progress: 1, mark: "check" as const, label: "Done" },
	},
]

const commands = (status: string): ReadonlyArray<CommandItem> => [
	{
		id: "status",
		label: "Change status…",
		group: "Issue",
		shortcut: ["S"],
		hint: statuses.find((s) => s.id === status)?.label ?? "",
	},
	...statuses.map((s) => ({
		id: `status:${s.id}`,
		label: s.label,
		parent: "status",
		glyph: s.glyph,
		keywords: ["status"],
	})),
	{ id: "assign", label: "Assign to…", group: "Issue", shortcut: ["A"], keywords: ["owner"] },
	{ id: "assign:ana", label: "Ana Lima", parent: "assign" },
	{ id: "assign:ben", label: "Ben Okafor", parent: "assign" },
	{ id: "assign:me", label: "Assign to me", parent: "assign", shortcut: ["I"] },
	{ id: "copy-link", label: "Copy issue link", group: "Issue", shortcut: ["⌘", "⇧", "C"] },
	{ id: "archive", label: "Archive issue", group: "Issue", disabled: "Only admins can archive" },
	{ id: "delete", label: "Delete issue", group: "Issue", consequential: true, keywords: ["remove", "trash"] },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation", shortcut: ["G", "I"] },
	{ id: "go-mine", label: "Go to my issues", group: "Navigation", shortcut: ["G", "M"] },
	{ id: "ask", label: "Ask the agent about this issue", group: "Agent" },
]

export const CommandMenuSection = Html.component({
	name: "CommandMenuSection",
	model: Schema.Struct({ status: Schema.String, ran: Schema.NullOr(Schema.String), query: Schema.String }),
	message: Message,
}).make({
	init: () => ({ status: "doing", ran: null, query: "" }),
	update: {
		RanCommand: ($, { id }) =>
			id.startsWith("status:") ? $.evolve({ status: id.slice(7), ran: id }) : $.evolve({ ran: id }),
		Searched: ($, { query }) => $.evolve({ query }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Command menu",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.div.children(
						CommandMenu(h, {
							props: {
								commands: commands(model.status),
								context: "ENG-12 Fix the sign-in redirect",
								trigger: "Search or run a command",
								agentId: "gallery-command-menu",
							},
							onEmit: {
								RequestedCommand: ({ id }) => Message.RanCommand({ id }),
								Searched: ({ query }) => Message.Searched({ query }),
								Opened: () => undefined,
								Closed: () => undefined,
							},
						}),
					),
					h.span
						.attrs({ role: "status", ...sx(gallery.note) })
						.children(model.ran === null ? "Nothing run yet." : `Ran ${model.ran}.`),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
