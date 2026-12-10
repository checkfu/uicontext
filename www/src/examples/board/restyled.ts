import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Board } from "../../../../src/Board.ts"
import { boardVars } from "../../../../src/board.stylex.ts"
import { Button } from "../../../../src/Button.ts"
import { EmptyState } from "../../../../src/States.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, space } from "../../../../src/tokens.stylex.ts"
import { issueFields, issues } from "../_shared/issues.ts"

// The three ways into a piece, on one board: a variant (compact cards), a token group (narrower,
// tinted columns, themed on the element around it) and a slot (an empty state of its own).

const tinted = stylex.createTheme(boardVars, {
	columnWidth: "260px",
	columnBackground: `color-mix(in srgb, ${color.accent} 6%, ${color.raised})`,
})

const styles = stylex.create({
	stack: { display: "grid", gap: space.md, inlineSize: "100%" },
	frame: { blockSize: 420 },
})

const Message = UiSchema.TaggedEnum({ ClickedToggle: {} })

export const RestyledBoard = Html.component({
	name: "RestyledBoard",
	model: Schema.Struct({ hidden: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ hidden: false }),
	update: { ClickedToggle: ($) => $.evolve({ hidden: (hidden) => !hidden }) },
	view: (h, { hidden }) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.children(Button(h, { size: "sm" }).on("click", Message.ClickedToggle()).children(hidden ? "Show the issues" : "Hide the issues")),
			h.div.attrs(sx(styles.frame, tinted)).children(
				Board(h, {
					props: {
						label: "Issues",
						agentId: "board:restyled-example",
						records: hidden ? [] : issues.slice(0, 8),
						fields: issueFields,
						card: [{ key: "priority", iconOnly: true }, { key: "assignee", at: "corner" }],
						selectable: false,
						readOnly: "This example only shows its styles.",
						density: "compact",
					},
					slots: { empty: EmptyState(h, { title: "Nothing to show", hint: "Show the issues again to see the cards.", actions: [Button(h).on("click", Message.ClickedToggle()).children("Show the issues")] }) },
				}),
			),
		),
})

export const example = {
	title: "Restyled",
	description: "A variant, a token group and a slot: compact cards, narrower tinted columns, and an empty state of its own.",
	order: 4,
	stage: "fill",
	uses: "button empty-state",
}
