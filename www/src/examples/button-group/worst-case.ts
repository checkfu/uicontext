import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { ButtonGroup, SplitButton } from "../../../../src/ButtonGroup.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longFile } from "../_shared/worst-data.ts"

const styles = stylex.create({
	column: { display: "grid", gap: space.md, justifyItems: "start", inlineSize: "min(100%, 240px)" },
	cell: { minInlineSize: 0, maxInlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({ Pressed: {} })

const splits = [
	{ key: "file", dir: "ltr", label: `Download ${longFile}`, menuLabel: "More ways to download" },
	{ key: "rtl", dir: "rtl", label: "نشر", menuLabel: "طرق أخرى للنشر" },
]

// a narrow column: a file name as the main action, Arabic read right to left, a German compound
// beside a short word, and a group of one
export const ButtonGroupWorstCase = Html.component({ name: "ButtonGroupWorstCase", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Pressed: ($) => $.model },
	view: (h) =>
		h.div.attrs(sx(styles.column)).children(
			splits.map(({ key, dir, label, menuLabel }) =>
				h.div.key(key).attrs({ dir, ...sx(styles.cell) }).children(
					SplitButton(h, { key, label, menuLabel, tone: "primary", onPress: Message.Pressed(), entries: [{ _tag: "Item", value: "file", label: longFile }], onSelect: () => Message.Pressed() }),
				)),
			ButtonGroup(h, { label: "Settings", buttons: [germanLabel, "OK"].map((label) => (look) => Button(h, look).children(label)) }),
			ButtonGroup(h, { label: "Alone", size: "sm", buttons: [(look) => Button(h, look).children("X")] }),
		),
})

export const example = { title: "Worst case" }
