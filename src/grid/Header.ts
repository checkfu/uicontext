import { Effect, Schema, Stream } from "effect"
import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { color, density, font, stroke } from "../tokens.stylex.ts"
import { collectionTouch } from "../collection.stylex.ts"
import { sx } from "../Sx.ts"
import { labels } from "../Locale.ts"
import { tableLabels } from "../locale/en/table.ts"
import { styles } from "./Styles.ts"
import { DataGridMessage } from "./Message.ts"

const { t } = labels(tableLabels)

// The Data Grid's header cells that stand apart from its header row: the first one, with the checkbox
// that selects every row; the edge of a column, dragged to resize it; and the "+" header after the
// last column. DataGrid.ts's view composes them, each a plain view function of what it needs. The
// styles only they use are here; those they share with the grid's cells are in Styles.ts.

const part = stylex.create({
	resizer: {
		position: "absolute",
		top: 0,
		bottom: 0,
		insetInlineEnd: -3,
		width: 6,
		zIndex: 1,
		cursor: "col-resize",
		touchAction: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
	},
	resizerActive: { backgroundColor: color.focusRing },
	addColumnButton: {
		width: "100%",
		height: "100%",
		padding: 0,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.lg,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	// the header's checkbox: a fingertip reaches it like a row's
	headHit: {
		display: "inline-flex",
		verticalAlign: { default: null, "@media (pointer: coarse)": "middle" },
		position: "relative",
		// on a touch screen it fills the lead's first 44px column, as a row's checkbox does
		alignItems: "center",
		justifyContent: "center",
		width: { default: null, "@media (pointer: coarse)": density.control },
		height: { default: null, "@media (pointer: coarse)": density.control },
		"::after": { content: '""', position: "absolute", inset: collectionTouch.slotInset },
	},
})

/** Scrolls the "+" header into view when the columns change while its button has focus. */
const RevealAddColumn = /* @__PURE__ */ Mount.make(
	"DataGrid.RevealAddColumn",
	{ args: { columns: Schema.Number } },
	(button: HTMLElement, _args, changes) => {
		const view = button.ownerDocument.defaultView
		const viewport = button.closest("table")?.parentElement ?? null
		if (view === null || viewport === null) return Effect.succeed(Component.noop)
		// The dialog can restore focus in a different commit from the column update.
		return Stream.merge(changes, Stream.fromEventListener(button, "focus")).pipe(
			Stream.runForEach(() =>
				Effect.callback<void>((resume) => {
					const frame = view.requestAnimationFrame(() => {
						if (button.ownerDocument.activeElement === button) {
							const left = viewport.getBoundingClientRect().left + viewport.clientLeft
							const bounds = button.getBoundingClientRect()
							const right = left + viewport.clientWidth
							const offset = bounds.right > right ? bounds.right - right : Math.min(0, bounds.left - left)
							if (offset !== 0) viewport.scrollBy({ left: offset, behavior: "instant" })
						}
						resume(Effect.void)
					})
					return Effect.sync(() => view.cancelAnimationFrame(frame))
				}),
			),
			Effect.as(Component.noop),
		)
	},
)

/** The header's first cell, the lead column's: a checkbox that selects every row, when rows can be selected. */
export const LeadHeader = (h: Html.H<DataGridMessage>, options: {
	/** rows can be selected, so the checkbox shows */
	readonly selectable: boolean
	/** every row is selected, so the checkbox is checked */
	readonly allSelected: boolean
	/** the lead column is wider, for a row's open button */
	readonly openable: boolean | undefined
}) => {
	const { selectable, allSelected, openable } = options
	return h.th
		.key(":lead")
		.attrs({
			role: "columnheader",
			"aria-label": t(h, "table.row"),
			...sx(styles.th, styles.lead, openable && styles.leadOpenable, styles.frozenLead, styles.thFrozen),
		})
		.children(
			selectable &&
				h.label.attrs(sx(part.headHit)).children(
					h.input
						.attrs({
							type: "checkbox",
							tabindex: "-1",
							"aria-label": t(h, "table.selectAllRows"),
							...sx(styles.check),
						})
						.checked(allSelected)
						.on("click", DataGridMessage.ClickedSelectAll()),
				),
		)
}

/** A column's edge, which is dragged to resize it, or moved with the pointer once a drag began. */
export const Resizer = (h: Html.H<DataGridMessage>, options: {
	/** the column whose edge this is */
	readonly key: string
	/** the column being resized, when one is; its own edge is marked, and the pointer moves it */
	readonly resizing: string | undefined
}) => {
	const { key, resizing } = options
	return h.span
		.attrs({
			"aria-hidden": "true",
			...sx(part.resizer, resizing === key && part.resizerActive),
		})
		.on("pointerdown", ({ x }) => DataGridMessage.PressedResize({ key, x }), {
			capturePointer: true,
			preventDefault: true,
		})
		.on("pointermove", ({ x }) => (resizing === undefined ? undefined : DataGridMessage.MovedResize({ x })))
		.on("pointerup", DataGridMessage.ReleasedResize())
		.on("pointercancel", DataGridMessage.ReleasedResize())
		.on("click", () => undefined)
}

/** The "+" header after the last column, which asks for a new field when the grid can be edited. */
export const AddColumnHeader = (h: Html.H<DataGridMessage>, options: {
	/** what the header is named by: "Add a field" */
	readonly label: string
	/** the grid can be edited, so the header's button shows */
	readonly editable: boolean
	/** how many columns there are before it */
	readonly columns: number
}) => {
	const { label, editable, columns } = options
	return h.th
		.key(":add")
		.attrs({ role: "columnheader", "aria-label": label, ...sx(styles.th, styles.addColumn) })
		.children(
			editable &&
				h.button
					.attrs({
						type: "button",
						title: label,
						"aria-label": label,
						...sx(part.addColumnButton),
					})
					.on("click", DataGridMessage.ClickedAddColumn())
					// Keep native button activation out of the grid's cell shortcuts.
					.on("keydown", () => undefined)
					.onMount(RevealAddColumn({ columns }))
					.children("+"),
		)
}
