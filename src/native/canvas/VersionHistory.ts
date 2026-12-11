import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type FileVersion, isShown, versionItems, versionName, versionTime } from "../../canvas/VersionHistory.core.ts"
import { formatNumber } from "../../domain/Format.ts"
import { labels } from "../../locale/labels.ts"
import { versionHistoryLabels } from "../../locale/en/versionHistory.ts"
import { a11yState } from "../AccessibilityState.ts"
import { Button } from "../Button.ts"
import { pressFeedback, themed, themeOf } from "../Theme.ts"
import { EmptyState } from "../EmptyState.ts"

const { t } = labels(versionHistoryLabels)

// A file's saved versions on a phone, with the browser's list (../../canvas/VersionHistory.core.ts):
// newest first on a rail, named versions in bold, autosaves between them folded until opened. A tap
// shows a version; Restore, under the one shown, brings it back.

const styles = themed((t) => ({
	root: { gap: t.space.xxs },
	row: { flexDirection: "row", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	rowOn: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	rail: { width: 12, alignItems: "center", paddingTop: t.space.sm },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.lineStrong },
	dotNamed: { backgroundColor: t.color.fg },
	body: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	auto: { fontWeight: t.weight.regular, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	note: { ...t.type.meta, color: t.color.muted },
	actions: { flexDirection: "row", gap: t.space.sm, paddingStart: 36, paddingBottom: t.space.sm },
	fold: { minHeight: t.density.control, justifyContent: "center", paddingStart: 36, borderRadius: t.corner.tag },
	foldText: { ...t.type.meta, color: t.color.faint },
} as const))

export const VersionHistory = <M>(h: Native.H<M>, options: {
	readonly versions: ReadonlyArray<FileVersion>
	/** the version shown now; the newest is the live file */
	readonly current: string | null
	/** runs of autosaves opened, by the id of the first */
	readonly open: ReadonlyArray<string>
	readonly now: string
	readonly locale?: string | undefined
	readonly timeZone?: string | undefined
	readonly onCurrentChange: (id: string) => M
	readonly onToggleRun: (first: string) => M
	readonly onRestore?: ((id: string) => M) | undefined
}) => {
	const s = styles(themeOf(h))
	if (options.versions.length === 0) return EmptyState(h, { title: t(h, "versionHistory.noVersionsYet"), hint: t(h, "versionHistory.editsSaveAsYouGo"), density: "compact" })
	const when = (v: FileVersion) => versionTime(v.at, options.now, { locale: options.locale, timeZone: options.timeZone, from: h })
	const row = (v: FileVersion, latest: boolean) => {
		const on = isShown(options.versions, options.current, v)
		const name = versionName(h, v, latest)
		return h.view.key(v.id).children(
			Pressable(h, { onPress: options.onCurrentChange(v.id), props: pressFeedback(s.pressed) })
				.style({ ...s.row, ...(on ? s.rowOn : {}) })
				.prop("role", "button")
				.prop("accessibilityState", a11yState({ selected: on }))
				.prop("accessibilityLabel", [name, v.author, when(v), v.note].filter((x) => x !== undefined).join(", "))
				.prop("testID", `version-${v.id}`)
				.children(
					h.view.style(s.rail).children(h.view.style({ ...s.dot, ...(v.name !== null ? s.dotNamed : {}) })),
					h.view.style(s.body).children(
						h.text.style({ ...s.name, ...(v.name === null && !latest ? s.auto : {}) }).prop("numberOfLines", 1).children(name),
						h.text.style(s.meta).children(`${v.author} · ${when(v)}`),
						v.note !== undefined && h.text.style(s.note).children(v.note),
					),
				),
			on && !latest && options.onRestore !== undefined && h.view.style(s.actions).children(
				Button(h, { label: t(h, "versionHistory.restore"), size: "sm", emphasis: "outline", onPress: options.onRestore(v.id) }),
			),
		)
	}
	return h.view.style(s.root).prop("accessibilityLabel", t(h, "versionHistory.versionHistory")).children(
		...versionItems(options.versions).map((item) => item._tag === "version"
			? row(item.v, item.latest)
			: options.open.includes(item.first)
				? h.view.key(`run-${item.first}`).children(...item.items.map((v) => row(v, false)))
				: Pressable(h, { onPress: options.onToggleRun(item.first), props: pressFeedback(s.pressed) })
					.key(`run-${item.first}`)
					.style(s.fold)
					.prop("role", "button")
					.prop("accessibilityState", a11yState({ expanded: false }))
					.children(h.text.style(s.foldText).children(t(h, "versionHistory.formatAutosaves", { format: formatNumber(item.items.length, options.locale) })))),
	)
}
