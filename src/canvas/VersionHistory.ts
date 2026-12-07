import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, font, space } from "../tokens.stylex.ts"
import { touchArea } from "../touch.stylex.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels, localeOf, localeSource, timeZoneOf } from "../Locale.ts"
import { versionHistoryLabels } from "../locale/en/versionHistory.ts"

const { t } = labels(versionHistoryLabels)

// VersionHistory: a file's saved versions, newest first. Named versions ("Handoff — sprint 14")
// stand out; autosaves between them fold into one line until opened. Each row shows who and when;
// picking one previews it, and Restore brings it back as a new version, so nothing is lost.

export const FileVersion = Schema.Struct({
	id: Schema.String,
	/** null for an autosave */
	name: Schema.NullOr(Schema.String),
	/** a line about what changed */
	note: Schema.optional(Schema.String),
	author: Schema.String,
	/** ISO time */
	at: Schema.String,
})
export type FileVersion = typeof FileVersion.Type

const minute = 60_000
const dayMs = 24 * 60 * minute

/**
 * "Just now", "12 min ago", "Yesterday, 4:10 PM", then a date after a week: in the locale's words
 * and the reader's time zone, or the ones given.
 */
export const versionTime = (
	at: string,
	now: string,
	options: { readonly locale?: string | undefined; readonly timeZone?: string | undefined; readonly from?: object } = {},
) => {
	const { locale, timeZone } = options
	const from = options.from ?? {}
	const diff = Date.parse(now) - Date.parse(at)
	const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(at))
	if (diff < minute) return t(from, "versionHistory.justNow")
	if (diff < 60 * minute) return t(from, "versionHistory.minutesAgo", { count: formatNumber(Math.floor(diff / minute), locale) })
	const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso))
	if (day(at) === day(now)) return t(from, "versionHistory.todayAt", { time })
	if (day(at) === day(new Date(Date.parse(now) - dayMs).toISOString())) return t(from, "versionHistory.yesterdayAt", { time })
	if (diff < 7 * dayMs) return t(from, "versionHistory.weekdayAt", { weekday: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone }).format(new Date(at)), time })
	return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone }).format(new Date(at))
}

const styles = stylex.create({
	root: { display: "grid", gap: space.xxs, padding: space.sm, minWidth: 0 },
	row: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "12px minmax(0, 1fr)",
		columnGap: space.md,
		width: "100%",
		minBlockSize: { default: null, "@media (pointer: coarse)": density.row },
		paddingBlock: space.sm,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	rowOn: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	rail: { position: "relative", display: "grid", justifyItems: "center", paddingTop: 4 },
	dot: { width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.lineStrong },
	dotNamed: { backgroundColor: color.fg },
	dotCurrent: { boxShadow: `0 0 0 3px ${color.selected}` },
	name: { fontWeight: 600, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	auto: { color: color.muted },
	meta: { color: color.faint },
	note: { color: color.muted, overflowWrap: "anywhere" },
	fold: {
		marginInlineStart: 28,
		// a finger gets 44px around it
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: color.faint,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	actions: { display: "flex", gap: space.sm, paddingInlineStart: 28, paddingBlock: space.xs },
	empty: { margin: 0, padding: space.lg, color: color.faint, fontSize: font.xs },
})

export const VersionHistory = <M>(h: Html.H<M>, options: {
	readonly versions: ReadonlyArray<FileVersion>
	/** the version shown now; the newest is the live file */
	readonly current: string | null
	/** runs of autosaves people opened, by the id of the first */
	readonly open: ReadonlyArray<string>
	readonly now: string
	readonly onCurrentChange: (id: string) => M
	readonly onToggleRun: (first: string) => M
	readonly onRestore?: (id: string) => M
	readonly onName?: (id: string) => M
}) => {
	if (options.versions.length === 0) return h.p.attrs(sx(styles.empty)).children(t(h, "versionHistory.noVersionsYetEdits"))
	// runs of consecutive autosaves fold under one line
	type Item = { readonly _tag: "version"; readonly v: FileVersion } | { readonly _tag: "run"; readonly first: string; readonly items: ReadonlyArray<FileVersion> }
	const items: Array<Item> = []
	let run: Array<FileVersion> = []
	const flush = () => {
		if (run.length === 1) items.push({ _tag: "version", v: run[0]! })
		else if (run.length > 1) items.push({ _tag: "run", first: run[0]!.id, items: run })
		run = []
	}
	options.versions.forEach((v, i) => {
		if (v.name === null && i > 0) run.push(v)
		else { flush(); items.push({ _tag: "version", v }) }
	})
	flush()
	const row = (v: FileVersion, latest: boolean) => {
		const on = (options.current ?? options.versions[0]!.id) === v.id
		return h.div.key(v.id).children(
			h.button.attrs({ type: "button", "aria-pressed": on ? "true" : "false", ...sx(styles.row, on && styles.rowOn) }).on("click", options.onCurrentChange(v.id)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.rail) }).children(h.span.attrs(sx(styles.dot, v.name !== null && styles.dotNamed, on && styles.dotCurrent))),
				h.span.children(
					h.div.attrs(sx(styles.name, v.name === null && styles.auto)).children(latest ? t(h, "versionHistory.currentVersion") : (v.name ?? t(h, "versionHistory.autosave"))),
					h.div.attrs(sx(styles.meta)).children(`${v.author} · ${versionTime(v.at, options.now, { locale: localeOf(h, undefined), timeZone: timeZoneOf(h, undefined), from: h })}`),
					v.note !== undefined && h.div.attrs(sx(styles.note)).children(v.note),
				),
			),
			on && !latest && (options.onRestore !== undefined || options.onName !== undefined) && h.div.attrs(sx(styles.actions)).children(
				options.onRestore !== undefined && Button(h, { size: "sm" }).on("click", options.onRestore(v.id)).children(t(h, "versionHistory.restore")),
				options.onName !== undefined && v.name === null && Button(h, { size: "sm", emphasis: "ghost" }).on("click", options.onName(v.id)).children(t(h, "versionHistory.nameThisVersion")),
			),
		)
	}
	return h.div.attrs({ role: "list", "aria-label": t(h, "versionHistory.versionHistory"), ...sx(styles.root) }).children(
		items.map((item, i) => item._tag === "version"
			? h.div.key(item.v.id).attrs({ role: "listitem" }).children(row(item.v, i === 0))
			: h.div.key(`run-${item.first}`).attrs({ role: "listitem" }).children(
				options.open.includes(item.first)
					? item.items.map((v) => row(v, false))
					: h.button.attrs({ type: "button", "aria-expanded": "false", ...sx(styles.fold) }).on("click", options.onToggleRun(item.first)).children(
						t(h, "versionHistory.formatAutosaves", { format: formatNumber(item.items.length, localeOf(h, undefined)) }),
					),
			)),
	)
}
