import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { RunStatus, RunSummary } from "../../../domain/Run.ts"
import { formatDuration } from "../../../domain/Time.ts"
import { Icon } from "../../../native/Icon.ts"
import { RowSeparator } from "../../../native/Separator.ts"
import { StatusBadge } from "../../../native/StatusBadge.ts"
import { themed, themeOf, pressFeedback } from "../../../native/Theme.ts"
import type { Tone } from "../../../variants.ts"
import { since } from "../../shared/clock.ts"

// What the phone's screens share: their surfaces, a pressable row, and a run's status in words.

export const runTone: Readonly<Record<RunStatus, Tone>> = {
	queued: "neutral", running: "info", waiting: "warning", succeeded: "success", failed: "danger", stopped: "neutral", skipped: "neutral", refused: "danger",
}
export const runWords: Readonly<Record<RunStatus, string>> = {
	queued: "Queued", running: "Running", waiting: "Waiting", succeeded: "Succeeded", failed: "Failed", stopped: "Stopped", skipped: "Skipped", refused: "Refused",
}

export const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	padded: { padding: t.space.xl, gap: t.space.lg },
	loading: { padding: t.space.xl, gap: t.space.lg },
	section: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.sm },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	// a badge centers on the row with the chevron, whatever the lines beside it
	end: { alignSelf: "center" },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	note: { ...t.type.body, color: t.color.muted },
	danger: { ...t.type.meta, color: t.color.danger },
	heading: { ...t.type.pageTitle, color: t.color.fg },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

export interface RowOptions<M> {
	readonly title: string
	readonly meta?: string | undefined
	/** a problem to call out, in the danger color */
	readonly problem?: string | undefined
	readonly end?: Native.NoTextInput<M> | null
	readonly onPress: M
	/** what a screen reader hears; the title and meta by default */
	readonly label?: string
	readonly testID?: string
}

/** A list row that opens something: title over a line of detail, with a badge or count at the end. */
export const Row = <M>(h: Native.H<M>, o: RowOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return Pressable(h, { onPress: o.onPress, props: { ...pressFeedback(s.rowPressed) } })
		.style(s.row)
		.prop("role", "button")
		.prop("accessibilityLabel", o.label ?? [o.title, o.meta, o.problem].filter((x) => x !== undefined).join(". "))
		.prop("testID", o.testID)
		.children(
			h.view.style(s.text).children(
				h.text.style(s.title).prop("numberOfLines", 2).children(o.title),
				o.meta === undefined ? null : h.text.style(s.meta).prop("numberOfLines", 1).children(o.meta),
				o.problem === undefined ? null : h.text.style(s.danger).prop("numberOfLines", 1).children(o.problem),
			),
			o.end === undefined || o.end === null ? null : h.view.style(s.end).children(o.end),
			Icon(h, "forward", { size: 14, color: theme.color.faint }),
			RowSeparator(h),
		)
}

/** A run as a row: its status, when it started, and how long it took. */
export const runMeta = (run: RunSummary, now: string) =>
	[run.test === true ? "Test" : run.trigger, since(run.startedAt, now), run.durationMs === undefined ? undefined : formatDuration(run.durationMs)].filter((x) => x !== undefined).join(" · ")

export const RunBadge = <M>(h: Native.H<M>, run: RunSummary) => StatusBadge(h, { tone: run.statusTone ?? runTone[run.status], label: run.statusLabel ?? runWords[run.status] })
