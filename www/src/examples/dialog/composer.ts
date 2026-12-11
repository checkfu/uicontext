import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { CreateDialog } from "../../../../src/Dialog.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	stack: { display: "grid", justifyItems: "center", gap: space.lg },
	note: { margin: 0, color: color.muted, fontSize: font.sm },
})

const statuses = { backlog: "Backlog", todo: "Todo", started: "In progress" } as const
const priorities = { none: "Priority", high: "High", medium: "Medium", low: "Low" } as const

const Message = UiSchema.TaggedEnum({
	Toggled: { open: Schema.Boolean },
	TypedTitle: { title: Schema.String },
	TypedDescription: { text: Schema.String },
	Picked: { group: Schema.String, value: Schema.String },
	Submitted: {},
	SubmittedAndStayed: {},
})

export const NewIssue = Html.component({
	name: "NewIssue",
	model: Schema.Struct({ open: Schema.Boolean, title: Schema.String, description: Schema.String, status: Schema.String, priority: Schema.String, made: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: false, title: "", description: "", status: "backlog", priority: "none", made: null }),
	update: {
		Toggled: ($, { open }) => $.evolve({ open }),
		TypedTitle: ($, { title }) => $.evolve({ title }),
		TypedDescription: ($, { text }) => $.evolve({ description: text }),
		Picked: ($, { group, value }) => $.evolve(group === "status" ? { status: value } : { priority: value }),
		Submitted: ($) => $.model.title.trim() === "" ? $.model : $.evolve({ open: false, made: $.model.title.trim(), title: "", description: "" }),
		// Mod+Shift+Enter: file it and clear the draft for the next one
		SubmittedAndStayed: ($) => $.model.title.trim() === "" ? $.model : $.evolve({ made: $.model.title.trim(), title: "", description: "" }),
	},
	view: (h, model) => {
		// each chip steps to the next value; PropertyPickers gives chips their menus
		const chip = (group: "status" | "priority", value: string, words: Readonly<Record<string, string>>) => {
			const keys = Object.keys(words)
			const next = keys[(keys.indexOf(value) + 1) % keys.length]!
			return Button(h, { size: "sm" }).key(group).on("click", Message.Picked({ group, value: next })).children(words[value] ?? value)
		}
		return h.div.attrs(sx(styles.stack)).children(
			Button(h, { tone: "primary" }).on("click", Message.Toggled({ open: true })).children("New issue"),
			h.p.attrs({ role: "status", ...sx(styles.note) }).children(model.made === null ? "Nothing filed yet." : `Filed “${model.made}”.`),
			CreateDialog(h, {
				open: model.open,
				onOpenChange: (open) => Message.Toggled({ open }),
				label: "New issue",
				title: model.title,
				titlePlaceholder: "Issue title",
				onTitle: (title) => Message.TypedTitle({ title }),
				description: model.description,
				onDescription: (text) => Message.TypedDescription({ text }),
				onSubmitAndStay: Message.SubmittedAndStayed(),
				chips: [chip("status", model.status, statuses), chip("priority", model.priority, priorities)],
				submitLabel: "Create issue",
				onSubmit: Message.Submitted(),
			}),
		)
	},
})

export const example = {
	title: "Create, as a composer",
	description: "CreateDialog: no heading or labels, a borderless title and description, a row of chips, and the primary button once there's a title. Mod+Shift+Enter creates and stays open; `editor` takes a mention-aware editor for the description. Escape closes it.",
	order: 4,
}
