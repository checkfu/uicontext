import * as stylex from "@stylexjs/stylex"
import { Html } from "effect/ui/html"
import type { Property, Value } from "../domain/Record.ts"
import { sx } from "../Sx.ts"
import { color, font, space } from "../tokens.stylex.ts"
import { labels } from "../Locale.ts"
import { tableLabels } from "../locale/en/table.ts"
import { inputText, inputType } from "../Property.ts"
import { DataGridMessage } from "./Message.ts"
import { numeric } from "./Columns.ts"

const { t } = labels(tableLabels)

// The Data Grid's cell editor: the form an open cell shows, where a text-like field is typed. A plain
// view function DataGrid.ts's view calls with what the cell has, beside `Editor`, the ref its update
// focuses. The editor's styles are here too, next to the field they size.

export const Editor = /* @__PURE__ */ Html.ref("DataGrid.editor", "input")

const styles = stylex.create({
	inputNumber: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: "100%",
		margin: 0,
		paddingInline: space.md,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.fg,
		borderRadius: 0,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	form: { display: "contents" },
})

/**
 * A cell's editor. Enter saves here rather than by the form (a browser sends no form from a date
 * field), Tab and Escape are the grid's own messages, and Mod+Z with nothing typed yet undoes the
 * grid's last change rather than the field's text.
 */
export const CellEditor = (h: Html.H<DataGridMessage>, options: {
	/** the field being edited */
	readonly property: Property
	/** the editor's text */
	readonly draft: string
	/** what the cell shows, so an editor that has changed nothing is known */
	readonly shown: Value
	/** the title column, which types its text whatever kind the title is */
	readonly title: boolean
}) => {
	const { property, draft, shown: value, title: isTitle } = options
	return h.form
		.attrs(sx(styles.form))
		.on("submit", DataGridMessage.SubmittedDraft())
		.children(
			h.input
				.ref(Editor)
				.attrs({
					// a number is typed as text, so a first "-" or "." survives and no spinner shows
					type: isTitle ? "text" : inputType(property),
					"aria-label": property.label,
					inputmode: property.kind === "number" ? "decimal" : undefined,
					placeholder: property.kind === "attachment" ? t(h, "table.fileUrlsSeparatedBy") : undefined,
					...sx(styles.input, numeric(property) && styles.inputNumber),
				})
				.value(draft)
				.on("input", ({ value: text }) => DataGridMessage.UpdatedDraft({ text }))
				.on(
					"keydown",
					({ key: pressed, shift, ctrl, meta, composing }) =>
						// Enter saves here, not by the form: a browser sends no form from a date field
						pressed === "Enter" && !composing && !shift && !ctrl && !meta
							? DataGridMessage.SubmittedDraft()
							: pressed === "Escape" || pressed === "Tab"
								? DataGridMessage.PressedEditorKey({ key: pressed, shift })
								: // nothing typed yet: Mod+Z undoes the grid's last change, not the field's text
									(ctrl || meta) &&
									!shift &&
									pressed.toLowerCase() === "z" &&
									draft === inputText(value)
									? DataGridMessage.PressedEditorUndo()
									: undefined,
					{ preventDefault: true },
				)
				.on("blur", DataGridMessage.BlurredEditor()),
		)
}
