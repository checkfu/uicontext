import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { CommentsLogic, CommentsMessage, isFolded, may, NEW, participants } from "../Comments.core.ts"
import { Icon } from "./Icon.ts"
import type { Comment, CommentThread } from "../domain/Comment.ts"
import { isSettledOutcome, outcomeFor, refusalOf } from "../domain/Outcome.ts"
import { relativeTime } from "../domain/Time.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { commentsLabels } from "../locale/en/comments.ts"
import { countLabels } from "../locale/en/count.ts"
import { mentionMatches, mentionQuery, mentionsIn } from "../Mention.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Prose } from "./Prose.ts"
import { Reactions } from "./Reactions.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Menu } from "./Menu.ts"
import { only } from "../Emit.ts"

export { CommentsEvents, CommentsProps } from "../Comments.core.ts"

const { t } = labels(commentsLabels)
const counts = labels(countLabels).t

// Comments on a phone: the same threads, drafts, mentions and requests as the browser's
// (../Comments.core.ts). Each thread is a card of comments with a reply field under it; "@" lists
// people and agents above the field to tap. Posts, edits and deletes show at once and come back with
// the reason if the app refuses. Your own comments have Edit and Delete; a delete asks first.
//
//   Comments(h, { props: { label: "Comments on ENG-12", threads, me, mentionables }, onEmit: { RequestedPost: (post) => ... } })

/** The rich field, loaded with the first box shown, so a screen with comments doesn't wait for the editor. */
const CommentEditor = Component.lazy("CommentEditor", () => import("./CommentEditor.ts").then((module) => module.CommentEditor))

const MARKS = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" } as const

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	thread: {
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		padding: t.space.lg,
		gap: t.space.lg,
	},
	resolvedThread: { backgroundColor: t.color.raised },
	threadHead: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	quote: { ...t.type.body, color: t.color.muted, flex: 1, borderStartWidth: 2, borderColor: t.color.lineStrong, paddingStart: t.space.md },
	spacer: { flex: 1 },
	resolvedBar: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	resolvedText: { ...t.type.meta, color: t.color.muted, flex: 1 },
	// a folded resolved thread: one line to tap open
	foldRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, flex: 1 },
	foldCount: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.muted },
	foldWho: { ...t.type.meta, color: t.color.faint, flexShrink: 1 },
	foldChevron: { marginStart: "auto" },
	summary: { ...t.type.meta, color: t.color.muted, paddingBottom: t.space.sm },
	foldedThread: { paddingVertical: t.space.xs, gap: t.space.xs },
	comment: { flexDirection: "row", gap: t.space.md },
	commentPending: { opacity: 0.6 },
	mark: { width: 24, alignItems: "center" },
	markText: { ...t.type.control, color: t.color.agent },
	main: { flex: 1, minWidth: 0, gap: t.space.xs },
	head: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	agentName: { color: t.color.agent },
	meta: { ...t.type.meta, color: t.color.faint },
	tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	confirm: { gap: t.space.sm, paddingVertical: t.space.sm },
	confirmText: { ...t.type.body, color: t.color.fg },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	refusal: { gap: t.space.xs, padding: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.danger },
	refusalText: { ...t.type.body, color: t.color.danger },
	refusalBody: { ...t.type.meta, color: t.color.muted },
	field: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		maxHeight: 160,
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.sm,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		textAlignVertical: "top",
	},
	box: { gap: t.space.sm },
	boxRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	hint: { ...t.type.meta, color: t.color.faint, flex: 1 },
	agentHint: { color: t.color.agent },
	mentions: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, overflow: "hidden" },
	mentionOption: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md },
	mentionOn: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	mentionText: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	empty: { alignItems: "center", gap: t.space.xs, paddingVertical: t.space.xl },
	emptyTitle: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	note: { ...t.type.body, color: t.color.muted, textAlign: "center" },
} as const))

export const Comments = Native.component(CommentsLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const actors = props.mentionables ?? []
		const locale = props.locale ?? localeRead(h)?.locale
		const timeZone = props.timeZone ?? localeRead(h)?.timeZone
		const outcomeOf = (request: string) => outcomeFor(props.outcomes, request)
		const shownPending = model.pending.filter((p) => !model.dismissed.includes(p.request) && outcomeOf(p.request)?._tag !== "Accepted")
		const count = (n: number, noun: "comment" | "moreReply") => {
			const values = { n: formatNumber(n, locale) }
			return noun === "comment"
				? counts(h, n === 1 ? "count.comment.one" : "count.comment.other", values)
				: counts(h, n === 1 ? "count.moreReply.one" : "count.moreReply.other", values)
		}

		/** a body as Markdown, with its "@Name" mentions picked out */
		const bodyView = (text: string, key = "body") => Prose(h, { key, props: { text, size: "reading", mentions: actors } })

		const mark = (actor: Comment["actor"]) =>
			h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").children(
				actor.kind === "person" ? Avatar(h, { id: actor.id, name: actor.name, size: "xs", decorative: true }) : h.text.style(s.markText).children(MARKS[actor.kind]),
			)

		const commentView = (comment: Comment) => {
			const editing = model.editing?.comment === comment.id
			const agentLike = comment.actor.kind !== "person"
			const changed = model.changes.findLast((c) => c.comment === comment.id && outcomeOf(c.request)?._tag !== "Accepted" && (c.body === null || c.body !== comment.body))
			const refused = changed === undefined ? null : refusalOf(outcomeOf(changed.request))
			const saving = changed !== undefined && refused === null
			const body = saving && changed.body !== null ? changed.body : comment.body
			const deleting = model.deleting === comment.id
			const ownTools = comment.mine === true && !editing && !deleting && !saving
			const when = relativeTime(comment.at, props.now, { locale, timeZone })
			return h.view
				.key(comment.id)
				.style({ ...s.comment, ...(saving && changed.body === null ? s.commentPending : {}) })
				.prop("accessibilityLabel", t(h, "comments.nameSComment", { name: comment.actor.name }))
				.prop("accessibilityState", a11yState({ busy: saving }))
				.prop("testID", `comment-${comment.id}`)
				.children(
					mark(comment.actor),
					h.view.style(s.main).children(
						h.view.style(s.head).children(
							h.text.style({ ...s.name, ...(agentLike ? s.agentName : {}) }).children(comment.actor.name),
							comment.onBehalfOf !== undefined && h.text.style(s.meta).children(t(h, "comments.forName", { name: comment.onBehalfOf.name })),
							h.text.style(s.meta).children(when),
							saving
								? h.text.style(s.meta).children(changed.body === null ? t(h, "comments.deleting") : t(h, "comments.saving"))
								: comment.edited === true && h.text.style(s.meta).children(t(h, "comments.edited")),
						),
						editing
							? h.view.style(s.box).children(
									h.input
										.style(s.field)
										.value(model.editing!.draft)
										.prop("multiline", true)
										.prop("autoFocus", true)
										.prop("accessibilityLabel", t(h, "comments.editComment"))
										.prop("testID", "comment-edit")
										.on("input", ({ value }) => CommentsMessage.UpdatedEditDraft({ text: value })),
									h.view.style(s.row).children(
										Button(h, { label: t(h, "comments.cancel"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.CanceledEdit() }),
										Button(h, { label: t(h, "comments.save"), size: "sm", tone: "primary", disabled: model.editing!.draft.trim() === "", onPress: CommentsMessage.SavedEdit() }),
									),
								)
							: bodyView(body, `body:${comment.id}`),
						comment.streaming === true && h.text.style(s.meta).children(t(h, "comments.stillWriting")),
						deleting &&
							h.view.style(s.confirm).prop("accessibilityLabel", t(h, "comments.deleteThisComment")).children(
								h.text.style(s.confirmText).children(t(h, "comments.deleteThisCommentThis")),
								h.view.style(s.row).children(
									Button(h, { label: t(h, "comments.keep"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.CanceledDelete() }),
									Button(h, { label: t(h, "comments.delete"), size: "sm", tone: "danger", emphasis: "solid", onPress: CommentsMessage.ConfirmedDelete({ comment: comment.id }) }),
								),
							),
						changed !== undefined &&
							refused !== null &&
							h.view.style(s.refusal).prop("accessibilityLiveRegion", "polite").children(
								h.text.style(s.refusalText).children(`${changed.body === null ? t(h, "comments.notDeleted") : t(h, "comments.notSaved")}: ${refused}`),
								h.view.style(s.row).children(
									changed.body !== null && Button(h, { label: t(h, "comments.editAgain"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedEditAgain({ request: changed.request }) }),
									Button(h, { label: t(h, "comments.dismiss"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedDismissChange({ request: changed.request }) }),
								),
							),
						!editing &&
							h.view.style(s.tools).children(
								Reactions(h, {
									reactions: comment.reactions ?? [],
									can: may(props, "react") ? ["react"] : [],
									onToggle: (emoji, on) => CommentsMessage.PickedReaction({ comment: comment.id, emoji, on }),
									picker: { id: `react-${comment.id}`, open: model.picker === comment.id, onOpenChange: (open) => CommentsMessage.ToggledPicker({ comment: comment.id, open }) },
								}),
								ownTools && Button(h, { label: t(h, "comments.edit"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedEdit({ comment: comment.id }), testID: `edit-${comment.id}` }),
								ownTools && Button(h, { label: t(h, "comments.delete"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedDelete({ comment: comment.id }), testID: `delete-${comment.id}` }),
								// the app's actions on any comment, behind "…"
								(props.more ?? []).length > 0 && !saving &&
									Menu(h, {
										key: `more:${comment.id}`,
										props: { label: t(h, "comments.actionsFor", { name: comment.actor.name }), iconOnly: true, emphasis: "ghost", size: "sm", entries: props.more ?? [] },
										onEmit: only({ RequestedPick: ({ value }) => CommentsMessage.PickedMore({ comment: comment.id, action: value }) }),
									}),
								comment.streaming === true && Button(h, { label: t(h, "comments.stop"), size: "sm", onPress: CommentsMessage.ClickedStop({ comment: comment.id }) }),
							),
					),
				)
		}

		/** the plain field: Markdown as typed, with "@" matched against the mentionables */
		const plainBox = (box: string, placeholder: string, draft: string) =>
			h.input
				.style(s.field)
				.value(draft)
				.placeholder(placeholder)
				.prop("multiline", true)
				.prop("placeholderTextColor", theme.color.faint)
				.prop("accessibilityLabel", placeholder)
				.prop("testID", `comment-box-${box}`)
				.on("input", ({ value }) => {
					// the text after the caret stays put as someone types
					const tail = Math.max(0, draft.length - (model.carets[box] ?? draft.length))
					return CommentsMessage.UpdatedDraft({ box, text: value, caret: Math.max(0, value.length - tail) })
				})
				.on("selectionChange", ({ selection }) => CommentsMessage.MovedCaret({ box, caret: selection.end }))

		const boxView = (box: string, placeholder: string) => {
			if (!may(props, "comment")) return null
			const draft = model.drafts[box] ?? ""
			const query = mentionQuery(draft, model.carets[box])
			const matches = query === null || model.mention?.box !== box ? [] : mentionMatches(actors, query)
			const agents = mentionsIn(draft, actors).filter((a) => a.kind !== "person")
			const refused = model.pending
				.filter((p) => p.thread === box && !model.dismissed.includes(p.request))
				.flatMap((p) => {
					const sentence = refusalOf(outcomeOf(p.request))
					return sentence === null ? [] : [{ request: p.request, sentence, body: p.body }]
				})
			return h.view.key(`box:${box}`).style(s.box).children(
				box === NEW && props.quote !== undefined && h.text.style(s.quote).children(props.quote),
				...refused.map((r) =>
					h.view.key(r.request).style(s.refusal).prop("accessibilityLiveRegion", "polite").children(
						h.text.style(s.refusalText).children(t(h, "comments.notPostedSentence", { sentence: r.sentence })),
						h.text.style(s.refusalBody).prop("numberOfLines", 2).children(r.body),
						h.view.style(s.row).children(
							Button(h, { label: t(h, "comments.edit"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedDismiss({ request: r.request }) }),
							Button(h, { label: t(h, "comments.retry"), size: "sm", onPress: CommentsMessage.ClickedRetry({ request: r.request }) }),
						),
					),
				),
				matches.length > 0 &&
					h.view.style(s.mentions).prop("accessibilityLabel", t(h, "comments.mention")).children(
						...matches.map((a, i) =>
							Pressable(h, { onPress: CommentsMessage.PickedMention({ box, actor: a.id }), props: { ...pressFeedback(s.pressed) } })
								.key(a.id)
								.style({ ...s.mentionOption, ...(i === model.mention?.index ? s.mentionOn : {}) })
								.prop("role", "button")
								.prop("accessibilityLabel", a.name)
								.children(mark(a), h.text.style(s.mentionText).children(a.name)),
						),
					),
				props.rich === false
					? plainBox(box, placeholder, draft)
					: CommentEditor(h, {
							key: `editor:${box}`,
							props: { id: `comment-box-${box}`, label: placeholder, text: draft, placeholder, mentionables: actors },
							onEmit: {
								ChangedText: ({ text }) => CommentsMessage.WroteDraft({ box, text }),
								RequestedPost: () => CommentsMessage.PostedComment({ thread: box === NEW ? null : box }),
							},
							// the plain field, while the editor loads (or if it can't)
							fallback: () => plainBox(box, placeholder, draft),
						}),
				h.view.style(s.boxRow).children(
					h.text.style({ ...s.hint, ...(agents.length > 0 ? s.agentHint : {}) }).children(
						agents.length > 0 ? t(h, "comments.joinWillStartWork", { join: agents.map((a) => a.name).join(" and ") }) : "",
					),
					Button(h, {
						label: box === NEW ? t(h, "comments.comment") : t(h, "comments.reply"),
						size: "sm",
						tone: "primary",
						disabled: draft.trim() === "",
						onPress: CommentsMessage.PostedComment({ thread: box === NEW ? null : box }),
						testID: `post-${box}`,
					}),
				),
			)
		}

		const pendingView = (p: { readonly request: string; readonly body: string }) =>
			h.view.key(p.request).style({ ...s.comment, ...s.commentPending }).prop("accessibilityLabel", t(h, "comments.posting")).prop("accessibilityState", a11yState({ busy: true })).children(
				mark(props.me),
				h.view.style(s.main).children(
					h.view.style(s.head).children(h.text.style(s.name).children(props.me.name), h.text.style(s.meta).children(t(h, "comments.posting2"))),
					bodyView(p.body, `body:${p.request}`),
				),
			)

		/** "fold" keeps resolved threads in their places; "hide" moves them behind a toggle at the end */
		const hide = props.resolved === "hide"
		const fold = Math.max(4, props.fold ?? 6)

		const commentsView = (thread: CommentThread) => {
			const all = thread.comments
			if (all.length <= fold || model.unfolded.includes(thread.id)) return all.map(commentView)
			return [
				commentView(all[0]!),
				Button(h, { label: t(h, "comments.showFormatcount", { formatCount: count(all.length - 4, "moreReply") }), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedShowReplies({ thread: thread.id }) }).key(`fold:${thread.id}`),
				...all.slice(-3).map(commentView),
			]
		}

		const threadView = (thread: CommentThread) => {
			if (thread.resolved === true) {
				const resolvedLine = t(h, "comments.resolvedCount", { count: count(thread.comments.length, "comment") })
				const reopen = may(props, "resolve") && Button(h, { label: t(h, "comments.reopen"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedResolve({ thread: thread.id, resolved: false }) })
				const quote = thread.quote !== undefined && h.text.style(s.quote).children(thread.quote)
				if (hide) {
					return h.view.key(thread.id).style({ ...s.thread, ...s.resolvedThread }).prop("accessibilityLabel", t(h, "comments.resolvedDiscussion")).children(
						h.view.style(s.resolvedBar).children(h.text.style(s.resolvedText).children(resolvedLine), reopen),
						quote,
						...commentsView(thread),
					)
				}
				// folded to one line: who took part, and the summary; a tap opens it to read or reopen
				const folded = isFolded(props, model, thread)
				const names = participants(thread)
				const who = new Intl.ListFormat(locale ?? "en", { type: "conjunction" }).format(
					names.length > 3 ? [...names.slice(0, 2), t(h, "comments.moreNames", { count: names.length - 2 })] : names,
				)
				return h.view.key(thread.id).style({ ...s.thread, ...s.resolvedThread, ...(folded ? s.foldedThread : {}) }).prop("accessibilityLabel", t(h, "comments.resolvedDiscussion")).children(
					h.view.style(s.resolvedBar).children(
						Pressable(h, { onPress: CommentsMessage.ToggledThread({ thread: thread.id }), props: { ...pressFeedback(s.pressed), hitSlop: 8 } })
							.style(s.foldRow)
							.prop("role", "button")
							.prop("accessibilityLabel", `${resolvedLine}, ${who}`)
							.prop("accessibilityState", a11yState({ expanded: !folded }))
							.prop("testID", `fold-${thread.id}`)
							.children(
								Icon(h, "check", { size: 14, color: theme.color.success }),
								h.text.style(s.foldCount).children(resolvedLine),
								h.text.style(s.foldWho).prop("numberOfLines", 1).children(who),
								h.view.style({ ...s.foldChevron, transform: [{ rotate: folded ? "0deg" : "180deg" }] }).children(Icon(h, "chevronDown", { size: 14, color: theme.color.faint })),
							),
						!folded && reopen,
					),
					thread.summary !== undefined && thread.summary.trim() !== "" && h.text.style(s.summary).children(thread.summary),
					...(folded ? [] : [quote, ...commentsView(thread)]),
				)
			}
			const posting = shownPending.filter((p) => p.thread === thread.id && !isSettledOutcome(outcomeOf(p.request)))
			return h.view
				.key(thread.id)
				.style(s.thread)
				.prop("accessibilityLabel", thread.quote === undefined ? t(h, "comments.discussion") : t(h, "comments.discussionAboutQuote", { quote: thread.quote }))
				.children(
					(thread.quote !== undefined || may(props, "resolve")) &&
						h.view.style(s.threadHead).children(
							thread.quote !== undefined ? h.text.style(s.quote).children(thread.quote) : h.view.style(s.spacer),
							may(props, "resolve") &&
								Button(h, { label: t(h, "comments.resolve"), size: "sm", emphasis: "ghost", onPress: CommentsMessage.ClickedResolve({ thread: thread.id, resolved: true }), testID: `resolve-${thread.id}` }),
						),
					...commentsView(thread),
					...posting.map(pendingView),
					boxView(thread.id, "Reply…"),
				)
		}

		const open = props.threads.filter((th) => th.resolved !== true && th.comments.length > 0)
		const resolved = props.threads.filter((th) => th.resolved === true && th.comments.length > 0)
		const newPosting = shownPending.filter((p) => p.thread === NEW && !isSettledOutcome(outcomeOf(p.request)))
		const canPost = may(props, "comment")
		return h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			open.length === 0 &&
				newPosting.length === 0 &&
				props.empty !== "" &&
				h.view.style(s.empty).children(
					h.text.style(s.emptyTitle).children(resolved.length > 0 ? t(h, "comments.everyDiscussionIsResolved") : t(h, "comments.noCommentsYet")),
					h.text.style(s.note).children(
						props.empty !== undefined
							? props.empty
							: canPost && props.newThread !== false
								? resolved.length > 0
									? t(h, "comments.reopenOneBelowOr")
									: t(h, "comments.askAQuestionOr")
								: resolved.length > 0
									? hide ? t(h, "comments.showThemBelowTo") : t(h, "comments.openOneBelow")
									: t(h, "comments.discussionsOnThisWill"),
					),
				),
			...(hide ? open : props.threads.filter((th) => th.comments.length > 0)).map(threadView),
			hide &&
				resolved.length > 0 &&
				Button(h, {
					label: model.showResolved ? t(h, "comments.hideResolved") : t(h, "comments.showLengthResolved", { length: resolved.length }),
					size: "sm",
					emphasis: "ghost",
					onPress: CommentsMessage.ToggledResolved(),
				}),
			...(hide && model.showResolved ? resolved.map(threadView) : []),
			newPosting.length > 0 && h.view.style(s.thread).children(...newPosting.map(pendingView)),
			props.newThread !== false && boxView(NEW, open.length === 0 ? "Leave a comment…" : "Start a new discussion…"),
			!canPost && h.text.style(s.note).children(props.cannotComment ?? t(h, "comments.youCanReadComments")),
		)
	},
})
