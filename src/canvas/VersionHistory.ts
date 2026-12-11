import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { EmptyState } from "../EmptyState.ts"
import { color, corner, density, font, space, weight, stroke } from "../tokens.stylex.ts"
import { touchArea } from "../touch.stylex.ts"
import { FileVersion, isShown, versionItems, versionName, versionTime } from "./VersionHistory.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels, localeOf, localeSource, timeZoneOf } from "../Locale.ts"
import { versionHistoryLabels } from "../locale/en/versionHistory.ts"

const { t } = labels(versionHistoryLabels)

// VersionHistory: a file's saved versions, newest first. Named versions ("Handoff — sprint 14")
// stand out; autosaves between them fold into one line until opened. Each row shows who and when;
// picking one previews it, and Restore brings it back as a new version, so nothing is lost.

export { FileVersion, versionTime }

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
		backgroundColor: { default: "transparent", ":active": color.hover, "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	rowOn: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	rail: { position: "relative", display: "grid", justifyItems: "center", paddingTop: 4 },
	dot: { width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.lineStrong },
	dotNamed: { backgroundColor: color.fg },
	dotCurrent: { boxShadow: `0 0 0 3px ${color.selected}` },
	name: { fontWeight: weight.semibold, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	actions: { display: "flex", gap: space.sm, paddingInlineStart: 28, paddingBlock: space.xs },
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
	readonly onRestore?: ((id: string) => M) | undefined
	readonly onName?: ((id: string) => M) | undefined
}) => {
	if (options.versions.length === 0) return EmptyState(h, { title: t(h, "versionHistory.noVersionsYet"), hint: t(h, "versionHistory.editsSaveAsYouGo"), density: "compact" })
	const items = versionItems(options.versions)
	const row = (v: FileVersion, latest: boolean) => {
		const on = isShown(options.versions, options.current, v)
		return h.div.key(v.id).children(
			h.button.attrs({ type: "button", "aria-pressed": on ? "true" : "false", ...sx(styles.row, on && styles.rowOn) }).on("click", options.onCurrentChange(v.id)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.rail) }).children(h.span.attrs(sx(styles.dot, v.name !== null && styles.dotNamed, on && styles.dotCurrent))),
				h.span.children(
					h.div.attrs(sx(styles.name, v.name === null && styles.auto)).children(versionName(h, v, latest)),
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
		items.map((item) => item._tag === "version"
			? h.div.key(item.v.id).attrs({ role: "listitem" }).children(row(item.v, item.latest))
			: h.div.key(`run-${item.first}`).attrs({ role: "listitem" }).children(
				options.open.includes(item.first)
					? item.items.map((v) => row(v, false))
					: h.button.attrs({ type: "button", "aria-expanded": "false", ...sx(styles.fold) }).on("click", options.onToggleRun(item.first)).children(
						t(h, "versionHistory.formatAutosaves", { format: formatNumber(item.items.length, localeOf(h, undefined)) }),
					),
			)),
	)
}
