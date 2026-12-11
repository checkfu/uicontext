import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatAge } from "../domain/Time.ts"
import { labels } from "../locale/labels.ts"
import { reviewQueueLabels } from "../locale/en/reviewQueue.ts"
import { CHECK_MARKS, PULL_MARK, type QueueItem, type QueueStage, type QueueView, queueCounts, queueGroups, stageOf } from "../ReviewQueue.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { EmptyState } from "./EmptyState.ts"
import { PathIcon } from "./Icon.ts"
import { TabRow } from "./Tabs.ts"
import { type Theme, pressFeedback, themed, themeOf } from "./Theme.ts"

export {
	awaitsReview, CHECK_MARKS, PULL_MARK, type QueueGroup, type QueueItem, type QueueStage, type QueueView, QUEUE_STAGES, queueCounts, queueGroups, queueOf, queueRows, stageOf, stepRow,
} from "../ReviewQueue.core.ts"

const { t } = labels(reviewQueueLabels)

// Review Queue on a phone: the pull requests that concern one person, as in the browser's
// ReviewQueue.ts. Two views as pills (asked of you, opened by you), groups by where each pull
// request stands under headers that fold, and rows with the repository and number, the checks and
// the age. A tap opens one. The view, the folds and the open one are the caller's.
//
//   ReviewQueue(h, { items, me: "Rosa", view: model.view, now, onView: (view) => Msg.PickedView({ view }),
//     onOpen: (id) => Msg.Opened({ id }), folded: model.folded, onFold: (stage) => Msg.Folded({ stage }) })

export interface ReviewQueueOptions<M> {
	readonly key?: string | undefined
	readonly items: ReadonlyArray<QueueItem>
	readonly me: string
	readonly view: QueueView
	readonly onView: (view: QueueView) => M
	readonly selected?: string | null | undefined
	readonly onOpen: (id: string) => M
	readonly folded?: ReadonlyArray<QueueStage> | undefined
	readonly onFold?: ((stage: QueueStage) => M) | undefined
	readonly now: string
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.md },
	views: { paddingHorizontal: t.space.lg },
	groups: { gap: t.space.lg, paddingHorizontal: t.space.md },
	header: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.md },
	heading: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.muted },
	headingCount: { ...t.type.meta, color: t.color.faint },
	chevron: { ...t.type.meta, color: t.color.faint, marginStart: "auto" },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	rule: { height: t.stroke.hairline, marginStart: t.space.lg + t.icon.size + t.space.md, backgroundColor: t.color.separator },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	current: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.pressed },
	words: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.regular, color: t.color.fg },
	unread: { fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.faint },
	end: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	age: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	dot: { width: 6, height: 6, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
} as const))

const stageColor = (theme: Theme, stage: QueueStage): string =>
	stage === "changes" ? theme.color.warning
	: stage === "approved" ? theme.color.success
	: stage === "draft" ? theme.color.faint
	: stage === "merged" ? theme.color.accent
	: stage === "closed" ? theme.color.danger
	: theme.color.muted

export const ReviewQueue = <M>(h: Native.H<M>, o: ReviewQueueOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const counts = queueCounts(o.items, o.me)
	const groups = queueGroups(o.items, o.me, o.view)
	const folded = o.folded ?? []
	const row = (item: QueueItem, i: number) => {
		const stage = stageOf(item)
		const checks = item.checks === undefined || item.checks === "none" ? null : item.checks
		const number = t(h, "reviewQueue.number", { repository: item.repository, number: String(item.number) })
		const meta = o.view === "review" ? `${number} · ${item.author}` : number
		const age = formatAge(item.updated, o.now)
		const current = item.id === o.selected
		return h.view.key(item.id).children(
			i > 0 && h.view.style(s.rule),
			Pressable(h, { onPress: o.onOpen(item.id), props: { ...pressFeedback(s.pressed) } })
				.style(current ? { ...s.row, ...s.current } : s.row)
				.prop("role", "button")
				.prop("accessibilityState", a11yState({ selected: current }))
				// the words the row shows, in its order, then what its marks and its group say
				.prop("accessibilityLabel", [
					item.title, meta, age, t(h, `reviewQueue.${stage}`),
					checks === null ? null : t(h, `reviewQueue.${checks}`), item.unread === true ? t(h, "reviewQueue.unread") : null,
				].filter((x) => x !== null).join(", "))
				.prop("testID", `queue-${item.id}`)
				.children(
					PathIcon(h, PULL_MARK, { viewBox: 16, size: theme.icon.size, color: stageColor(theme, stage) }),
					h.view.style(s.words).children(
						h.text.style(item.unread === true ? { ...s.title, ...s.unread } : s.title).prop("numberOfLines", 1).children(item.title),
						h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
					),
					h.view.style(s.end).prop("importantForAccessibility", "no-hide-descendants").children(
						item.unread === true && h.view.style(s.dot),
						checks !== null && PathIcon(h, CHECK_MARKS[checks], { viewBox: 16, size: theme.icon.size, color: checks === "passed" ? theme.color.success : checks === "failed" ? theme.color.danger : theme.color.warning }),
						h.text.style(s.age).children(age),
					),
				),
		)
	}
	const root = h.view.style(s.root).prop("testID", o.testID).children(
		h.view.style(s.views).children(TabRow(h, {
			label: t(h, "reviewQueue.label"),
			variant: "pills",
			value: o.view,
			items: (["review", "created"] as const).map((view) => ({ value: view, label: t(h, `reviewQueue.${view}`), count: counts[view] })),
			onChange: (view) => o.onView(view),
		})),
		groups.length === 0
			? EmptyState(h, o.view === "review"
				? { density: "compact", title: t(h, "reviewQueue.reviewEmpty"), hint: t(h, "reviewQueue.reviewEmptyHint") }
				: { density: "compact", title: t(h, "reviewQueue.createdEmpty"), hint: t(h, "reviewQueue.createdEmptyHint") })
			: h.view.style(s.groups).children(...groups.map((group) => {
				const open = !folded.includes(group.stage)
				const title = t(h, `reviewQueue.${group.stage}`)
				const header = h.view.style(s.header).children(
					h.text.style(s.heading).children(title),
					h.text.style(s.headingCount).children(String(group.items.length)),
					o.onFold !== undefined && h.text.style(s.chevron).prop("importantForAccessibility", "no").children(open ? "⌄" : "›"),
				)
				return h.view.key(group.stage).children(
					o.onFold === undefined
						? header.prop("role", "heading")
						: Pressable(h, { onPress: o.onFold(group.stage) })
							.prop("role", "button")
							.prop("accessibilityState", a11yState({ expanded: open }))
							.prop("accessibilityLabel", `${title}, ${group.items.length}`)
							.children(header),
					open && h.view.style(s.list).children(...group.items.map(row)),
				)
			})),
	)
	return o.key === undefined ? root : root.key(o.key)
}
