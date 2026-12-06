import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { gridVars } from "../../../../src/grid.stylex.ts"
import { EmptyState } from "../../../../src/States.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, space } from "../../../../src/tokens.stylex.ts"
import { issueFields, issues } from "../_shared/issues.ts"

// The three ways into a piece, on one grid: a variant (taller rows), a token group (the header's
// colors and the lines, themed on the element around it) and a slot (an empty state of its own).

const quiet = stylex.createTheme(gridVars, {
	headerBackground: `color-mix(in srgb, ${color.accent} 8%, ${color.panel})`,
	headerText: color.fg,
	line: `color-mix(in srgb, ${color.line} 50%, transparent)`,
})

const styles = stylex.create({
	stack: { display: "grid", gap: space.md, inlineSize: "min(100%, 560px)", marginInline: "auto" },
	frame: { blockSize: 300 },
})

const Message = UiSchema.TaggedEnum({ ClickedToggle: {} })

export const RestyledGrid = Html.component({
	name: "RestyledGrid",
	model: Schema.Struct({ hidden: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ hidden: false }),
	update: { ClickedToggle: ($) => $.evolve({ hidden: (hidden) => !hidden }) },
	view: (h, { hidden }) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.children(Button(h, { size: "sm" }).on("click", Message.ClickedToggle()).children(hidden ? "Show the issues" : "Hide the issues")),
			h.div.attrs(sx(styles.frame, quiet)).children(
				DataGrid(h, {
					props: {
						label: "Issues",
						agentId: "table:restyled-example",
						records: hidden ? [] : issues.slice(0, 6),
						fields: issueFields.filter((field) => ["status", "priority", "assignee"].includes(field.key)),
						title: { label: "Issue", width: 240 },
						selectable: false,
						readOnly: "This example only shows its styles.",
						density: "comfortable",
					},
					slots: { empty: EmptyState(h, { title: "Nothing to show", hint: "Show the issues again to see the rows.", actions: [Button(h).on("click", Message.ClickedToggle()).children("Show the issues")] }) },
				}),
			),
		),
})

export const example = {
	title: "Restyled",
	description: "A variant, a token group and a slot: taller rows, a tinted header with lighter lines, and an empty state of its own.",
	order: 6,
	stage: "fill",
	uses: "button empty-state",
}
