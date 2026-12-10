import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "./Button.ts"
import { type Item, type Property, type Value } from "./domain/Record.ts"
import { Kbd, KeyHint } from "./Kbd.ts"
import { Sheet } from "./Sheet.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, font, space, stroke } from "./tokens.stylex.ts"
import { CellMarks, isEmpty, readValue, ValueView } from "./Property.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { peekLabels } from "./locale/en/peek.ts"

const { t } = labels(peekLabels)

// Peek: a record's preview beside the view it came from, so triage never leaves the list. Space on
// a focused row or card, or a row's hover action, opens it; j and k (or the arrows) move to the
// next and previous record without closing it; Mod+Enter opens the record's page; Escape closes it and
// focus goes back to the row. It's a Sheet on the right (a bottom sheet on a phone is the Sheet's
// own swipe), so it is modal and announced as a dialog named by the record.
//
// List, Board and Data Grid own whether it's open and which record it shows, and on close put focus on
// the row of the record last shown. Used on its own, the app does that in its `onClose`. They draw it with:
//
//   Peek(h, { record, fields, position: { index: 3, count: 40 }, locale,
//     onClose: Msg.ClosedPeek(), onOpen: Msg.OpenedPeekRecord(), onStep: (by) => Msg.SteppedPeek({ by }) })
//
// The sheet answers j, k and the arrows wherever focus is in it, the close button it focuses on open
// included, so the keys work the moment it opens. Mod+Enter opens the record; a plain Enter stays the
// focused button's.

export interface PeekOptions<M> {
	/** the record to show; nothing shows while it's undefined */
	readonly record: Item | undefined
	/** the fields to show, in order, as labels and values */
	readonly fields: ReadonlyArray<Property>
	/** values to show in place of the record's own, such as an edit still waiting on the app */
	readonly shown?: (record: Item, key: string) => Value
	/** "3 of 40", so the person knows where j and k lead */
	readonly position?: { readonly index: number; readonly count: number }
	/** the locale numbers and dates are formatted in; the browser's by default */
	readonly locale?: string | undefined
	/** the message sent when the person closes the preview, with Escape or the close button */
	readonly onClose: M
	/** open the record's page; absent hides the button */
	readonly onOpen?: M
	/** move to the next (1) or previous (-1) record */
	readonly onStep?: (by: 1 | -1) => M
}

const styles = stylex.create({
	note: { margin: 0, marginBottom: space.lg, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	fields: {
		display: "grid",
		gridTemplateColumns: "minmax(96px, 34%) minmax(0, 1fr)",
		alignItems: "center",
		columnGap: space.lg,
		rowGap: space.xs,
		margin: 0,
	},
	label: {
		display: "flex",
		alignItems: "center",
		minHeight: 32,
		margin: 0,
		color: color.muted,
		fontSize: font.sm,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	value: { display: "flex", alignItems: "center", gap: space.xs, minHeight: 32, minWidth: 0, margin: 0, fontSize: font.sm },
	steps: { display: "flex", alignItems: "center", gap: space.xs, marginInlineEnd: "auto" },
	position: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", paddingInline: space.xs },
	body: { outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: corner.control },
})

const STEP_KEYS: Readonly<Record<string, 1 | -1>> = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }

/**
 * What a key does in an open peek: j, k and the arrows step, Mod+Enter opens the record. A plain
 * Enter is left to the focused button, so Enter on the close button still closes.
 */
export const peekKey = <M>(
	key: string,
	shift: boolean,
	modified: boolean,
	options: Pick<PeekOptions<M>, "onOpen" | "onStep">,
): M | undefined => {
	if (key === "Enter") return modified && !shift ? options.onOpen : undefined
	if (modified || shift) return undefined
	const by = STEP_KEYS[key]
	return by === undefined || options.onStep === undefined ? undefined : options.onStep(by)
}

/**
 * A record's note and fields as labels and values: what a peek shows inside its sheet. A view of its
 * own, so a page can draw a peek's contents elsewhere, such as in a picture of it.
 */
export const PeekFields = <M>(
	h: Html.H<M>,
	options: Pick<PeekOptions<M>, "record" | "fields" | "shown" | "locale">,
) => {
	const record = options.record
	const read = (key: string) =>
		record === undefined ? null : options.shown !== undefined ? options.shown(record, key) : readValue(record, key)
	return h.div
		.attrs(sx(styles.body))
		.children(
			record?.note !== undefined && h.p.attrs(sx(styles.note)).children(record.note),
			h.dl.attrs(sx(styles.fields)).children(
				...options.fields.flatMap((field) => {
					const value = read(field.key)
					return [
						h.dt.key(`l:${field.key}`).attrs({ title: field.label, ...sx(styles.label) }).children(field.label),
						h.dd
							.key(`v:${field.key}`)
							.attrs(sx(styles.value))
							.children(
								ValueView(h, {
									property: field,
									value,
									locale: localeOf(h, options.locale),
									labelEmpty: isEmpty(value),
								}),
								CellMarks(h, record?.cells?.[field.key]),
							),
					]
				}),
			),
		)
}

export const Peek = <M>(h: Html.H<M>, options: PeekOptions<M>) => {
	const record = options.record
	const title = record === undefined ? "Preview" : record.title === "" ? "Untitled" : record.title
	return Sheet(h, {
		key: "peek",
		open: record !== undefined,
		side: "end",
		size: "md",
		title,
		...(record?.prefix === undefined ? {} : { description: record.prefix }),
		onOpenChange: () => options.onClose,
		// the sheet hears these wherever focus is in it, its close button (focused on open) included
		onKeyDown: ({ key, shift, modified }) => peekKey(key, shift, modified, options),
		children: [PeekFields(h, options)],
		footer: [
			h.div.key("steps").attrs(sx(styles.steps)).children(
				options.onStep !== undefined &&
					h.button
						.attrs({ type: "button", "aria-label": t(h, "peek.previousRecord"), title: t(h, "peek.previousK"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", options.onStep(-1))
						.children("↑"),
				options.onStep !== undefined &&
					h.button
						.attrs({ type: "button", "aria-label": t(h, "peek.nextRecord"), title: t(h, "peek.nextJ"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", options.onStep(1))
						.children("↓"),
				h.span
						.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.position) })
						.children(options.position !== undefined ? t(h, "peek.nOfCount", { n: options.position.index + 1, count: options.position.count }) : null),
			),
			options.onOpen !== undefined &&
				h.button
					.key("open")
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
					.on("click", options.onOpen)
					.children(t(h, "peek.open"), KeyHint(h).children(Kbd(h, "mod+enter", { size: "sm" }))),
		],
	})
}
