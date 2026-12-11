import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { daysLeft, KEEP_DAYS, restorable, type TrashEntry } from "./domain/Trash.ts"
import { GlyphView } from "./Glyph.ts"
import { iconPaths } from "./icons/paths.ts"
import { countLabel, labels } from "./locale/labels.ts"
import { trashListLabels } from "./locale/en/trashList.ts"
import { sx } from "./Sx.ts"
import { color, density, font, space, stroke, weight } from "./tokens.stylex.ts"

export { daysLeft, KEEP_DAYS, restorable, type TrashEntry } from "./domain/Trash.ts"

const { t } = labels(trashListLabels)

// Trash List: records someone deleted, the most recent first, each with Restore and how many days
// it has left. Past `keepDays` a record drops off. With `keepDays` null it lists archived records,
// which stay until someone brings them back, and Restore can say "Unarchive". The rules are in
// src/domain/Trash.ts; the app keeps the records.
//
//   TrashList(h, { label: "Deleted issues", entries, now, onRestore: (id) => Msg.Restored({ id }) })

export interface TrashListOptions<M> {
	/** names the list for screen readers: "Deleted issues" */
	readonly label: string
	readonly entries: ReadonlyArray<TrashEntry>
	/** the time now, ISO, to count the days left */
	readonly now: string
	/** how long a record can be restored; null keeps it until restored. 30 by default */
	readonly keepDays?: number | null | undefined
	readonly onRestore: (id: string) => M
	/** what Restore says: "Unarchive" for an archive. "Restore" by default */
	readonly restoreLabel?: string | undefined
	/** opens the record, from its heading */
	readonly onOpen?: ((id: string) => M) | undefined
	/** deletes it now, for good */
	readonly onDelete?: ((id: string) => M) | undefined
	/** shown in the list's place when there are none */
	readonly empty?: View.Input<M> | undefined
}

const styles = stylex.create({
	list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" },
	row: {
		display: "flex", alignItems: "center", gap: space.sm, minBlockSize: density.listRow, boxSizing: "border-box", paddingBlock: space.sm, paddingInline: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	glyph: { display: "flex", flexShrink: 0 },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	heading: {
		minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, fontWeight: weight.medium, color: color.fg,
		textAlign: "start", padding: 0, margin: 0, fontFamily: "inherit", backgroundColor: "transparent", borderWidth: 0,
	},
	open: {
		cursor: "pointer", fontWeight: weight.medium,
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: "0.2em",
	},
	untitled: { color: color.muted },
	meta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// the last day reads as a warning
	soon: { color: color.danger },
	icon: { display: "block", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 1.65, strokeLinecap: "round", strokeLinejoin: "round" },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
})

export const TrashList = <M>(h: Html.H<M>, options: TrashListOptions<M>) => {
	const keep = options.keepDays === undefined ? KEEP_DAYS : options.keepDays
	const entries = restorable(options.entries, options.now, keep)
	if (entries.length === 0) return options.empty ?? null
	return h.ul.attrs({ "aria-label": options.label, ...sx(styles.list) }).children(...entries.map((entry) => {
		const name = entry.heading ?? t(h, "trashList.untitled")
		const left = keep === null ? null : daysLeft(entry.at, options.now, keep)
		const meta = [entry.meta, left === null ? undefined : t(h, "trashList.left", { days: countLabel(h, left, "day") })].filter((m) => m !== undefined && m !== "")
		return h.li.key(entry.id).attrs(sx(styles.row)).children(
			entry.glyph !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph) }).children(GlyphView(h, entry.glyph, 14)),
			h.span.attrs(sx(styles.text)).children(
				options.onOpen === undefined
					? h.span.attrs(sx(styles.heading, entry.heading === null && styles.untitled)).children(name)
					: h.button.attrs({ type: "button", ...sx(styles.heading, styles.open, entry.heading === null && styles.untitled) }).on("click", options.onOpen(entry.id)).children(name),
				meta.length > 0 && h.span.attrs(sx(styles.meta, left === 1 && styles.soon)).children(meta.join(" · ")),
			),
			h.span.attrs(sx(styles.actions)).children(
				Button(h, { size: "sm", emphasis: "outline" })
					.attrs({ type: "button", "aria-label": options.restoreLabel === undefined ? t(h, "trashList.restoreNamed", { name }) : `${options.restoreLabel} ${name}` })
					.on("click", options.onRestore(entry.id))
					.children(options.restoreLabel ?? t(h, "trashList.restore")),
				options.onDelete !== undefined && Button(h, { size: "sm", emphasis: "ghost", iconOnly: true })
					.attrs({ type: "button", "aria-label": t(h, "trashList.deleteNamed", { name }), title: t(h, "trashList.deleteForever") })
					.on("click", options.onDelete(entry.id))
					.children(h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attr("d", iconPaths.trash))),
			),
		)
	}))
}
