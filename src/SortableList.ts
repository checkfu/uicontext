import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { SortableList as KitSortableList } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { sortableListLabels } from "./locale/en/sortableList.ts"

const { t } = labels(sortableListLabels)

// SortableList: rows you put in order by dragging them or with the keyboard: a roadmap's priorities,
// an onboarding checklist's steps, a playlist, the order of a dashboard's widgets. The caller owns the
// order and stores what `onReorder` asks for.
//
//   SortableList(h, { label: "Priorities", items: model.goals.map((g) => ({ id: g.id, label: g.title })),
//     onReorder: (from, to) => Msg.Reordered({ from, to }) })
//
// It's the kit's SortableList. Each row has a grip button: drag it, or press it (Enter or Space) to
// pick the row up, move it with the arrow keys or Home and End, and press it again to drop or Escape
// to put it back. A live region says each step, by name and position.

export interface SortableItem<M> {
	readonly id: string
	readonly label: string
	/** a quieter line under the label */
	readonly description?: string
	/** at the end of the row: a count, a badge, an owner */
	readonly meta?: string | View.Content<M>
}

/** `items` with the one at `from` moved to `to`. */
export const moveItem = <A>(items: ReadonlyArray<A>, from: number, to: number): ReadonlyArray<A> => {
	if (from === to || from < 0 || from >= items.length) return items
	const next = [...items]
	next.splice(Math.max(0, Math.min(next.length - 1, to)), 0, ...next.splice(from, 1))
	return next
}

const styles = stylex.create({
	list: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none", counterReset: "sortable" },
	item: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "auto auto minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.sm,
		minBlockSize: { default: density.row, "@media (pointer: coarse)": 52 },
		paddingInlineEnd: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([data-moving])": color.focusRing },
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":is([data-moving])": `0 0 0 3px ${tint.focusRingStrong}` },
		transitionProperty: "border-color, box-shadow, opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		counterIncrement: "sortable",
		// where the moved row would land: a line on that side of this one
		"::before": {
			content: "''",
			position: "absolute",
			insetInline: 0,
			blockSize: 2,
			borderRadius: corner.pill,
			backgroundColor: color.focusRing,
			opacity: "var(--drop-shown)",
			insetBlockStart: "var(--drop-start)",
			insetBlockEnd: "var(--drop-end)",
		},
		// the drop line's place, set on the row: a pseudo-element's style can't hold conditions
		"--drop-shown": { default: "0", ":is([data-drop-position])": "1" },
		"--drop-start": { default: "auto", ":is([data-drop-position=before])": "-5px" },
		"--drop-end": { default: "auto", ":is([data-drop-position=after])": "-5px" },
	},
	plain: { gridTemplateColumns: "auto minmax(0, 1fr) auto" },
	handle: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		inlineSize: 28,
		blockSize: 32,
		marginInlineStart: space.xs,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([data-moving])": color.selected,
		},
		color: { default: color.faint, ":is([data-moving])": color.fg },
		cursor: { default: "grab", ":is([data-moving])": "grabbing", ":disabled": "not-allowed" },
		touchAction: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", inset: touchArea.reach },
	},
	number: {
		minInlineSize: "2ch",
		fontSize: font.sm,
		color: color.muted,
		textAlign: "end",
		fontVariantNumeric: "tabular-nums",
		"::before": { content: "counter(sortable)" },
	},
	text: { display: "grid", gap: space.xxs, minInlineSize: 0, paddingBlock: space.sm },
	label: { fontSize: font.base, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	description: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

const Grip = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", fill: "currentColor", "aria-hidden": "true" }).children(
		[3, 7, 11].flatMap((y) => [h.circle.key(`a${y}`).attrs({ cx: "5", cy: String(y), r: "1.1" }), h.circle.key(`b${y}`).attrs({ cx: "9", cy: String(y), r: "1.1" })]),
	)

export interface SortableListOptions<M> {
	/** Names the list among others in the same view; needed for more than one. */
	readonly key?: string
	/** What the list holds: "Priorities". */
	readonly label: string
	readonly items: ReadonlyArray<SortableItem<M>>
	readonly onReorder: (from: number, to: number) => M
	/** Numbers the rows 1, 2, 3, for a ranking. */
	readonly numbered?: boolean
	readonly disabled?: boolean
	readonly style?: Style
}

/** Rows to put in order by dragging or with the keyboard. */
export const SortableList = <M>(h: Html.H<M>, options: SortableListOptions<M>) =>
	KitSortableList(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { items: options.items.map((item) => item.id), disabled: options.disabled === true },
		onEmit: ({ from, to }) => options.onReorder(from, to),
		view: (sortable) => {
			const { announcement } = sortable
			const name = (id: string) => options.items.find((item) => item.id === id)?.label ?? ""
			const said =
				announcement === undefined
					? ""
					: announcement._tag === "PickedUp"
						? `Picked up ${name(announcement.id)}, ${announcement.position} of ${announcement.count}. Use the arrow keys to move it, Enter to drop it, Escape to put it back.`
						: announcement._tag === "Moved"
							? `${name(announcement.id)}, ${announcement.position} of ${announcement.count}.`
							: announcement._tag === "Dropped"
								? `Dropped ${name(announcement.id)} at ${announcement.position} of ${announcement.count}.`
								: `Put ${name(announcement.id)} back at ${announcement.position} of ${announcement.count}.`
			return h.div.attrs(sx(options.style)).children(
				sortable.list(h.ol.attrs({ "aria-label": options.label, ...sx(styles.list) })).children(
					options.items.map((item) =>
						sortable.item({ element: h.li.attrs(sx(styles.item, options.numbered !== true && styles.plain)), id: item.id }).children(
							sortable.handle({ element: h.button.attrs({ type: "button", "aria-label": t(h, "sortableList.moveLabel", { label: item.label }), ...sx(styles.handle) }), id: item.id }).children(Grip(h)),
							options.numbered === true ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.number) }) : null,
							h.span.attrs(sx(styles.text)).children(
								h.span.attrs({ dir: "auto", ...sx(styles.label) }).children(item.label),
								item.description === undefined ? null : h.span.attrs(sx(styles.description)).children(item.description),
							),
							item.meta === undefined ? h.span : h.span.attrs({ dir: "auto", ...sx(styles.meta) }).children(item.meta),
						)),
				),
				sortable.status(h.div.attrs(sx(visuallyHidden))).children(said),
			)
		},
	})
