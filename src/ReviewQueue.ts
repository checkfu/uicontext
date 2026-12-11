import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatAge, formatTime } from "./domain/Time.ts"
import { GroupHeader } from "./GroupHeader.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeOf } from "./Locale.ts"
import { reviewQueueLabels } from "./locale/en/reviewQueue.ts"
import { motionStyles } from "./Motion.ts"
import { CHECK_MARKS, PULL_MARK, type QueueItem, type QueueStage, type QueueView, queueCounts, queueGroups, stageOf } from "./ReviewQueue.core.ts"
import { EmptyState } from "./EmptyState.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "./tokens.stylex.ts"
import { viewPill } from "./ViewPill.ts"

export {
	awaitsReview, CHECK_MARKS, PULL_MARK, type QueueGroup, type QueueItem, type QueueStage, type QueueView, QUEUE_STAGES, queueCounts, queueGroups, queueOf, queueRows, stageOf, stepRow,
} from "./ReviewQueue.core.ts"

const { t } = labels(reviewQueueLabels)

// Review Queue: the pull requests that concern one person, as a sidebar or a page lists them. Two
// views: the ones someone asked them to review, and the ones they (or their agents) opened. Each
// groups by where the pull request stands (waiting for review, changes asked, approved, draft,
// merged, closed), newest change first, and a row says its repository and number, whether its checks
// pass, and how long since it last moved. Groups fold. The view, the folds and the open pull request
// are the caller's.
//
//   ReviewQueue(h, { items, me: "Rosa", view: model.view, now, selected: model.open,
//     onView: (view) => Msg.PickedView({ view }), onOpen: (id) => Msg.Opened({ id }),
//     folded: model.folded, onFold: (stage) => Msg.Folded({ stage }) })

export interface ReviewQueueOptions<M> {
	readonly key?: string | undefined
	readonly items: ReadonlyArray<QueueItem>
	/** the person whose queue this is, as `author` and `requested` name them */
	readonly me: string
	readonly view: QueueView
	readonly onView: (view: QueueView) => M
	/** the pull request shown beside the list */
	readonly selected?: string | null | undefined
	readonly onOpen: (id: string) => M
	/** the stages folded shut; with `onFold`, a group's header folds and opens it */
	readonly folded?: ReadonlyArray<QueueStage> | undefined
	readonly onFold?: ((stage: QueueStage) => M) | undefined
	/** the time the ages count to (ISO), kept by the app so the view never reads the clock */
	readonly now: string
}


const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	views: { display: "flex", gap: space.xxs, paddingInline: space.md },
	count: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	groups: { display: "flex", flexDirection: "column", gap: space.xs, paddingInline: space.md },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.md, inlineSize: "100%", minBlockSize: density.listRow, paddingInline: space.md,
		borderWidth: 0, borderRadius: corner.control, color: color.fg, textAlign: "start", fontFamily: "inherit", cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.pressed },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	rowCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	mark: { flexShrink: 0 },
	waiting: { color: color.muted },
	changes: { color: color.warning },
	approved: { color: color.success },
	draft: { color: color.faint },
	merged: { color: color.accent },
	closed: { color: color.danger },
	words: { display: "grid", flexGrow: 1, minWidth: 0 },
	title: { fontSize: font.base, fontWeight: weight.regular, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	unread: { fontWeight: weight.semibold },
	meta: { fontSize: font.meta, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	end: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0 },
	passed: { color: color.success },
	failed: { color: color.danger },
	pending: { color: color.warning },
	age: { minInlineSize: "2.5em", textAlign: "end", fontSize: font.meta, color: color.faint, fontVariantNumeric: "tabular-nums" },
	dot: { inlineSize: 6, blockSize: 6, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.accent },
})

const stageWord = <M>(h: Html.H<M>, stage: QueueStage) => t(h, `reviewQueue.${stage}`)

const glyph = <M>(h: Html.H<M>, d: string, style: stylex.StyleXStyles, label?: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", ...(label === undefined ? { "aria-hidden": "true" } : { role: "img", "aria-label": label }), ...sx(styles.mark, style) }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

export const ReviewQueue = <M>(h: Html.H<M>, o: ReviewQueueOptions<M>) => {
	const counts = queueCounts(o.items, o.me)
	const groups = queueGroups(o.items, o.me, o.view)
	const folded = o.folded ?? []
	const locale = localeOf(h, undefined)
	const format = locale === undefined ? {} : { locale }
	const tab = (view: QueueView) =>
		h.button
			.key(view)
			.attrs({ type: "button", role: "tab", "aria-selected": view === o.view ? "true" : "false", ...sx(viewPill.pill, view === o.view && viewPill.current) })
			.on("click", (): M | undefined => (view === o.view ? undefined : o.onView(view)))
			.children(t(h, `reviewQueue.${view}`), counts[view] > 0 && h.span.attrs(sx(styles.count)).children(counts[view].toLocaleString(locale)))
	const row = (item: QueueItem) => {
		const stage = stageOf(item)
		const checks = item.checks === undefined || item.checks === "none" ? null : item.checks
		const meta = [t(h, "reviewQueue.number", { repository: item.repository, number: String(item.number) }), o.view === "review" ? item.author : null].filter((x) => x !== null).join(" · ")
		return h.li.key(item.id).children(
			h.button
				.attrs({
					type: "button",
					"aria-current": item.id === o.selected ? "true" : undefined,
					title: item.title,
					...sx(styles.row, motionStyles.hoverFade, item.id === o.selected && styles.rowCurrent),
				})
				.on("click", o.onOpen(item.id))
				.children(
					glyph(h, PULL_MARK, styles[stage], stageWord(h, stage)),
					h.span.attrs(sx(styles.words)).children(
						h.span.attrs(sx(styles.title, item.unread === true && styles.unread)).children(item.title),
						h.span.attrs(sx(styles.meta)).children(meta),
					),
					h.span.attrs(sx(styles.end)).children(
						item.unread === true && h.span.attrs({ role: "img", "aria-label": t(h, "reviewQueue.unread"), ...sx(styles.dot) }),
						checks !== null && glyph(h, CHECK_MARKS[checks], styles[checks], t(h, `reviewQueue.${checks}`)),
						h.time.attrs({ datetime: item.updated, title: formatTime(item.updated, format), ...sx(styles.age) }).children(formatAge(item.updated, o.now, format)),
					),
				),
		)
	}
	const root = h.div.attrs(sx(styles.root)).children(
		h.div.attrs({ role: "tablist", "aria-label": t(h, "reviewQueue.label"), ...sx(styles.views) }).children(tab("review"), tab("created")),
		groups.length === 0
			? EmptyState(h, o.view === "review"
				? { density: "compact", title: t(h, "reviewQueue.reviewEmpty"), hint: t(h, "reviewQueue.reviewEmptyHint") }
				: { density: "compact", title: t(h, "reviewQueue.createdEmpty"), hint: t(h, "reviewQueue.createdEmptyHint") })
			: h.div.attrs({ role: "tabpanel", "aria-label": t(h, `reviewQueue.${o.view}`), ...sx(styles.groups) }).children(groups.map((group) => {
				const open = !folded.includes(group.stage)
				const id = `review-queue-${o.key ?? "list"}-${group.stage}`
				return h.section.key(group.stage).children(
					GroupHeader(h, {
						title: stageWord(h, group.stage), count: group.items.length, ...format,
						...(o.onFold === undefined ? {} : { open, onToggle: o.onFold(group.stage), controls: id }),
					}),
					open && h.ul.attrs({ id, ...sx(styles.list) }).children(group.items.map(row)),
				)
			})),
	)
	return o.key === undefined ? root : root.key(o.key)
}
