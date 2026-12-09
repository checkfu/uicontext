import type * as Native from "@effect/ui-native/Native"
import { type AuditEntry, auditClock, auditDay, auditStatusWords, auditTime } from "../domain/Audit.ts"
import { isAgentLike } from "../domain/Actor.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels } from "../locale/labels.ts"
import { auditLabels } from "../locale/en/audit.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { RowSeparator } from "./Separator.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { themed, themeOf } from "./Theme.ts"

// Audit Log on a phone: the browser's log as a list, newest first, under a heading for each day.
// A row says who (and for whom, and through what), what they did to which target, when and where,
// and how it ended when it didn't simply finish: failed, refused or held, with the reason. A row
// with an action (End session) offers it; older entries load at the end.
//
//   AuditLog(h, { label: "Audit log", entries, hasMore, onMore: Msg.PressedMore() })

const { t } = labels(auditLabels)

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	day: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.md, paddingBottom: t.space.xs },
	group: { backgroundColor: t.color.panel },
	row: { flexDirection: "row", gap: t.space.lg, paddingHorizontal: t.space.xl, paddingVertical: t.space.md },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	what: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	reason: { ...t.type.meta, color: t.color.fg },
	end: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.md, marginTop: t.space.xs },
	foot: { alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl },
} as const))

export interface AuditLogOptions<M> {
	/** "Audit log", "Activity": names the list for screen readers */
	readonly label: string
	/** what happened, newest first */
	readonly entries: ReadonlyArray<AuditEntry>
	/** how many entries match in all, when the app knows: "Showing 50 of 1,284" */
	readonly total?: number | undefined
	/** more entries exist past these: shows Load older entries */
	readonly hasMore?: boolean | undefined
	/** the older entries are loading */
	readonly loadingMore?: boolean | undefined
	/** what a press on Load older entries sends */
	readonly onMore?: M | undefined
	/** what a press on a row's action (its `rowAction`, such as End session) sends */
	readonly onRowAction?: ((id: string) => M) | undefined
	/** what an empty log says; `Nothing recorded yet` by default */
	readonly emptyTitle?: string | undefined
	/** a hint under the empty title */
	readonly emptyHint?: string | undefined
	/** the time zone (IANA) times are shown in; the device's by default */
	readonly timeZone?: string | undefined
	/** the locale times are formatted in; the device's by default */
	readonly locale?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** Entries in a row per day, in the order given. */
const byDay = (entries: ReadonlyArray<AuditEntry>, dayOf: (iso: string) => string) => {
	const days: Array<{ readonly day: string; readonly entries: Array<AuditEntry> }> = []
	for (const entry of entries) {
		const day = dayOf(entry.at)
		const last = days.at(-1)
		if (last?.day === day) last.entries.push(entry)
		else days.push({ day, entries: [entry] })
	}
	return days
}

export const AuditLog = <M>(h: Native.H<M>, options: AuditLogOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { timeZone, locale } = options
	if (options.entries.length === 0) {
		return EmptyState(h, { title: options.emptyTitle ?? t(h, "audit.nothingRecordedYet"), ...(options.emptyHint === undefined ? {} : { hint: options.emptyHint }), ...(options.testID === undefined ? {} : { testID: options.testID }) })
	}
	const row = (e: AuditEntry, last: boolean) => {
		const words = auditStatusWords[e.result.status]
		// a finished action or a recorded fact needs no word; anything else says how it ended
		const settled = e.result.label === undefined && (e.result.status === "succeeded" || e.result.status === "info")
		const who = [e.actor.name, e.onBehalfOf === undefined ? undefined : `for ${e.onBehalfOf.name}`, e.via === undefined ? undefined : `via ${e.via}`].filter((x) => x !== undefined).join(" · ")
		const what = [e.action, e.target?.label].filter((x) => x !== undefined).join(" ")
		const when = [auditClock(e.at, timeZone, locale), e.place].filter((x) => x !== undefined).join(" · ")
		const outcome = settled ? undefined : (e.result.label ?? t(h, words.label))
		return h.view.key(e.id).children(
			h.view.style(s.row).children(
				Avatar(h, { id: e.actor.id, name: e.actor.name, agent: isAgentLike(e.actor), size: "sm" }),
				h.view
					.style(s.text)
					.prop("accessible", e.rowAction === undefined || options.onRowAction === undefined)
					.prop("accessibilityLabel", [who, what, auditTime(e.at, timeZone, locale), e.place, outcome, e.result.reason, e.detail].filter((x) => x !== undefined).join(", "))
					.children(
						h.text.style(s.meta).prop("numberOfLines", 1).children(who),
						h.text.style(s.what).children(what),
						e.detail !== undefined && h.text.style(s.meta).prop("numberOfLines", 2).children(e.detail),
						h.text.style(s.meta).children(when),
						(outcome !== undefined || (e.rowAction !== undefined && options.onRowAction !== undefined)) &&
							h.view.style(s.end).children(
								outcome !== undefined && StatusBadge(h, { tone: words.tone, label: outcome }),
								e.result.reason !== undefined && h.text.style(s.reason).children(e.result.reason),
								e.rowAction !== undefined && options.onRowAction !== undefined &&
									Button(h, { label: e.rowAction, size: "sm", emphasis: "outline", onPress: options.onRowAction(e.id) })
										.prop("accessibilityLabel", `${e.rowAction}: ${e.actor.name}, ${auditTime(e.at, timeZone, locale)}`),
							),
					),
			),
			!last && RowSeparator(h, { inset: theme.space.xl * 2 + 24 }),
		)
	}
	const shown = options.total !== undefined && options.total > options.entries.length
	return h.view.style(s.root).prop("accessibilityLabel", options.label).prop("testID", options.testID).children(
		...byDay(options.entries, (iso) => auditDay(iso, timeZone, locale)).map(({ day, entries }) =>
			h.view.key(day).children(
				h.text.style(s.day).prop("role", "heading").children(day),
				h.view.style(s.group).children(...entries.map((e, i) => row(e, i === entries.length - 1))),
			)),
		(shown || (options.hasMore === true && options.onMore !== undefined)) &&
			h.view.style(s.foot).children(
				shown && h.text.style(s.meta).children(`Showing ${formatNumber(options.entries.length, locale)} of ${formatNumber(options.total!, locale)}`),
				options.hasMore === true && options.onMore !== undefined &&
					Button(h, { label: t(h, "audit.loadOlderEntries"), emphasis: "outline", onPress: options.onMore, busy: options.loadingMore === true }),
			),
	)
}
