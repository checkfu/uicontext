import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Combobox } from "../../../../src/Picker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { people, statuses, unassigned } from "./options.ts"

const styles = stylex.create({
	panel: {
		display: "grid",
		gridTemplateColumns: "6rem minmax(0, 1fr)",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xs,
		inlineSize: "min(100%, 20rem)",
	},
	label: { fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ PickedStatus: { value: Schema.String } })

export const LockedProperties = Html.component({
	name: "LockedProperties",
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { PickedStatus: ($) => $.model },
	view: (h) =>
		h.div.attrs(sx(styles.panel)).children(
			h.span.attrs(sx(styles.label)).children("Status"),
			// a guest can open the list to see the choices, but not pick one
			Combobox(h, {
				key: "status",
				props: { agentId: "locked-status", name: "Status", options: statuses, selected: "review", empty: statuses[0]!, readOnly: true },
				onEmit: { RequestedChange: ({ value }) => Message.PickedStatus({ value }) },
			}),
			h.span.attrs(sx(styles.label)).children("Assignee"),
			// the issue is archived: nothing to open
			Combobox(h, {
				key: "assignee",
				props: { agentId: "locked-assignee", name: "Assignee", options: people, selected: "omar", empty: unassigned, disabled: true },
				onEmit: { RequestedChange: ({ value }) => Message.PickedStatus({ value }) },
			}),
		),
})

export const example = {
	title: "Read-only and disabled",
	description: "`readOnly` opens the list to show the choices without picking; `disabled` doesn't open at all.",
	order: 2,
}
