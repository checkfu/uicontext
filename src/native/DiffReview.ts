import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { DiffReviewLogic, DiffReviewMessage, drafts, lineKey, refusalOf, type ReviewVerdict, sending, threadAt, verdictProblem } from "../DiffReview.core.ts"
import { type DiffLine, diffLines, firstChangedLine, hunks, type ReviewCommentState } from "../domain/Diff.ts"
import { type CodeToken, type CodeTokenKind, languageOfPath, paintLine, tokenLines } from "../domain/Syntax.ts"
import { splitPath } from "../ChangeSummary.core.ts"
import { CopyButton } from "./CopyButton.ts"
import { DiffStat, diffStatText } from "./DiffStat.ts"
import type { Theme } from "./Theme.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { diffReviewLabels } from "../locale/en/diffReview.ts"
import { diffLabels } from "../locale/en/diff.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Icon } from "./Icon.ts"
import { Button } from "./Button.ts"
import { TextField } from "./TextField.ts"
import { alpha, themed, themeOf, pressFeedback } from "./Theme.ts"

export { DiffReviewEvents, DiffReviewProps } from "../DiffReview.core.ts"

const { t } = labels({ ...diffReviewLabels, ...diffLabels })

// Code review on a phone: the same comments, drafts and Send as the browser's (../DiffReview.core.ts).
// Each changed file shows its changes with a few lines around them, wrapped to the screen. Tap a line
// to write on it; a line with comments shows how many, and tapping it opens the thread. Drafts gather
// in the bar at the top until Send to agent sends them as one review.

/** Lines a file shows before the rest folds into a note, so a huge file can't stall the screen. */
export const PHONE_LINES = 400

const stateWords: Record<ReviewCommentState, string> = { draft: "Draft", sent: "Sent", addressed: "Addressed", resolved: "Resolved" }

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	bar: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: alpha(t.color.info, 0.4), backgroundColor: alpha(t.color.info, 0.06) },
	barText: { ...t.type.body, color: t.color.fg },
	verdict: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	barHint: { color: t.color.muted },
	refusal: { ...t.type.meta, color: t.color.danger },
	file: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	fileHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	path: { ...t.type.code, color: t.color.fg },
	dir: { ...t.type.meta, color: t.color.faint },
	pathOpen: { color: t.color.accent },
	added_: { backgroundColor: alpha(t.color.success, 0.22) },
	removed_: { backgroundColor: alpha(t.color.danger, 0.22) },
	fileName: { flex: 1, minWidth: 0, gap: t.space.xxs },
	fileHeadFolded: { borderBottomWidth: 0 },
	changedSince: { ...t.type.meta, color: t.color.warning },
	viewed: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: 32, paddingHorizontal: t.space.sm, borderRadius: t.corner.tag, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	viewedOn: { backgroundColor: t.color.selected, borderColor: t.color.selected },
	viewedBox: { width: 16, height: 16, borderRadius: t.corner.tag - 1, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	viewedBoxOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	viewedText: { ...t.type.meta, color: t.color.fg },
	status: { ...t.type.meta, color: t.color.muted },
	gap: { ...t.type.meta, paddingHorizontal: t.space.lg, paddingVertical: t.space.xs, color: t.color.faint, backgroundColor: t.color.raised },
	line: { flexDirection: "row", minHeight: 24 },
	lineInsert: { backgroundColor: alpha(t.color.success, 0.1) },
	lineDelete: { backgroundColor: alpha(t.color.danger, 0.1) },
	lineOpen: { backgroundColor: alpha(t.color.info, 0.14) },
	pressed: { backgroundColor: t.color.hover },
	number: { ...t.type.code, fontSize: t.font.xs, width: 40, paddingEnd: t.space.sm, textAlign: "right", color: t.color.faint, fontVariant: ["tabular-nums"] },
	sign: { ...t.type.code, width: 14, color: t.color.faint },
	signInsert: { color: t.color.success },
	signDelete: { color: t.color.danger },
	text: { ...t.type.code, flex: 1, minWidth: 0, paddingEnd: t.space.md, color: t.color.fg },
	count: { ...t.type.meta, alignSelf: "center", marginEnd: t.space.sm, minWidth: 20, paddingHorizontal: t.space.xs, borderRadius: t.corner.pill, textAlign: "center", color: t.color.accentFg, backgroundColor: t.color.accent, overflow: "hidden" },
	countDone: { color: t.color.muted, backgroundColor: t.color.selected },
	thread: { gap: t.space.md, padding: t.space.lg, borderTopWidth: t.stroke.hairline, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	comment: { gap: t.space.xs },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	author: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.fg },
	state: { ...t.type.meta, color: t.color.muted },
	stateDraft: { color: t.color.warning },
	stateSent: { color: t.color.info },
	stateDone: { color: t.color.success },
	body: { ...t.type.body, color: t.color.fg },
	reply: { ...t.type.body, marginStart: t.space.md, paddingStart: t.space.md, borderStartWidth: 2, borderColor: t.color.agent, color: t.color.fg },
	replyWho: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.agent },
	grow: { flex: 1 },
	buttons: { flexDirection: "row", gap: t.space.sm },
	more: { ...t.type.meta, padding: t.space.lg, color: t.color.faint },
	scroll: { flex: 1 },
	scrollContent: { gap: t.space.lg },
} as const))

/** A file's height before it's measured: its head and the lines it shows. */
const estimateOf = (file: { readonly before: string; readonly after: string }) =>
	44 + 24 * Math.min(PHONE_LINES, Math.max(file.before.split("\n").length, file.after.split("\n").length))

/** A token's color, the same as the browser's code. */
const tokenColor = (theme: Theme, kind: Exclude<CodeTokenKind, "plain">) =>
	kind === "comment" ? theme.color.faint : kind === "string" ? theme.choice.green : kind === "number" ? theme.choice.orange
		: kind === "keyword" ? theme.choice.purple : kind === "function" ? theme.choice.indigo : theme.choice.blue

/** The line's number and side a comment on it names: the after side, unless the line was removed. */
const refOf = (line: DiffLine) => (line.after !== undefined ? { side: "after" as const, line: line.after } : { side: "before" as const, line: line.before ?? 0 })

export const DiffReview = Native.component(DiffReviewLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const pending = drafts(props)
		const busy = sending(props)
		const refusal = refusalOf(props)
		const commenting = props.can.includes("comment")
		const viewing = props.can.includes("view")
		const open = model.open
		const here = threadAt(props, open)

		const thread = h.view.key("thread").style(s.thread).children(
			...here.map((c) => {
				const tone = c.state === "draft" ? s.stateDraft : c.state === "sent" ? s.stateSent : s.stateDone
				return h.view.key(c.id).style(s.comment).children(
					h.view.style(s.head).children(
						h.text.style(s.author).children(c.author),
						h.text.style({ ...s.state, ...tone }).children(stateWords[c.state]),
						h.view.style(s.grow),
						c.state === "draft" && Button(h, { label: t(h, "diffReview.delete"), size: "sm", emphasis: "ghost", onPress: DiffReviewMessage.ClickedDelete({ comment: c.id }) })
							.prop("accessibilityLabel", t(h, "diffReview.deleteThisDraftComment")),
					),
					h.text.style(s.body).prop("selectable", true).children(c.body),
					c.reply !== undefined && h.view.style(s.reply).children(
						h.text.style(s.replyWho).children(t(h, "diffReview.agent")),
						h.text.style(s.body).prop("selectable", true).children(c.reply),
					),
				)
			}),
			commenting && TextField(h, {
				key: "draft",
				label: here.length === 0 ? t(h, "diffReview.comment") : t(h, "diffReview.addAComment"),
				value: model.draft,
				multiline: true,
				placeholder: here.length === 0 ? t(h, "diffReview.tellTheAgentWhat") : t(h, "diffReview.addAnotherComment"),
				onChange: (text) => DiffReviewMessage.UpdatedDraft({ text }),
				testID: "review-draft",
			}),
			h.view.style(s.buttons).children(
				h.view.style(s.grow).children(Button(h, { label: t(h, "diffReview.close"), emphasis: "outline", onPress: DiffReviewMessage.ClickedClose() })),
				commenting && h.view.style(s.grow).children(Button(h, { label: t(h, "diffReview.addComment"), tone: "primary", disabled: model.draft.trim() === "", onPress: DiffReviewMessage.ClickedAdd() })),
			),
		)

		const run = (r: { readonly kind: CodeTokenKind; readonly text: string }) =>
			r.kind === "plain" ? r.text : h.text.style({ color: tokenColor(theme, r.kind), ...(r.kind === "comment" ? { fontStyle: "italic" as const } : {}) }).children(r.text)
		/** A line's text, colored when its file has a grammar; changed words keep their wash. */
		const lineRuns = (line: DiffLine, tokens: ReadonlyArray<CodeToken> | null) => {
			if (tokens === null || tokens.length === 0) return [line.text === "" ? " " : line.text]
			if (line.words === undefined) return tokens.map((t) => t.text).join("") === line.text ? tokens.map(run) : [line.text]
			return paintLine(tokens, line.words.map((c) => ({ text: c.value, mark: c.op }))).map((runs, i) => {
				const op = line.words![i]!.op
				return op === "equal" ? h.text.children(...runs.map(run)) : h.text.style(op === "insert" ? s.added_ : s.removed_).children(...runs.map(run))
			})
		}

		const fileView = (file: typeof props.files[number]) => {
			const all = diffLines(file.before, file.after)
			const language = languageOfPath(file.path)
			const beforeTokens = language === null ? null : tokenLines(file.before, language)
			const afterTokens = language === null ? null : tokenLines(file.after, language)
			const tokensOf = (line: DiffLine) =>
				line.op === "delete" ? (line.before === undefined ? null : beforeTokens?.[line.before - 1] ?? null) : (line.after === undefined ? null : afterTokens?.[line.after - 1] ?? null)
			const firstLine = firstChangedLine(all)
			const parts = hunks(all)
			const added = all.filter((l) => l.op === "insert").length
			const removed = all.filter((l) => l.op === "delete").length
			const threads = new Map<string, { count: number; open: boolean }>()
			for (const c of props.comments.filter((c) => c.path === file.path)) {
				const key = lineKey(c)
				const known = threads.get(key)
				threads.set(key, { count: (known?.count ?? 0) + 1, open: (known?.open ?? false) || c.state === "draft" || c.state === "sent" })
			}
			let shown = 0
			const rows: Array<unknown> = []
			for (const hunk of parts) {
				if (shown >= PHONE_LINES) break
				// where a change starts, in words; a file changed from its top needs no marker
				if (parts.length > 1 || hunk.afterStart > 1) rows.push(h.text.key(`gap-${hunk.key}`).style(s.gap).children(t(h, "diffReview.fromLine", { line: hunk.afterStart })))
				for (const line of hunk.lines) {
					if (shown >= PHONE_LINES) break
					shown += 1
					const ref = refOf(line)
					const key = lineKey(ref)
					const marks = threads.get(key)
					const isOpen = open !== null && open.path === file.path && lineKey(open) === key
					const sign = line.op === "insert" ? "+" : line.op === "delete" ? "−" : " "
					const words = `${line.op === "insert" ? "Added" : line.op === "delete" ? "Removed" : "Line"} ${ref.line}: ${line.text}${marks === undefined ? "" : `, ${countLabel(h, marks.count, "comment")}`}`
					const body = [
						h.text.style(s.number).children(String(ref.line)),
						h.text.style({ ...s.sign, ...(line.op === "insert" ? s.signInsert : line.op === "delete" ? s.signDelete : {}) }).children(sign),
						h.text.style(s.text).children(...lineRuns(line, tokensOf(line))),
						marks !== undefined && h.text.style({ ...s.count, ...(marks.open ? {} : s.countDone) }).children(String(marks.count)),
					]
					const tint = isOpen ? s.lineOpen : line.op === "insert" ? s.lineInsert : line.op === "delete" ? s.lineDelete : {}
					const press = marks !== undefined
						? DiffReviewMessage.OpenedCommentFiles({ path: file.path, comment: key })
						: commenting ? DiffReviewMessage.RequestedCommentFiles({ path: file.path, ...ref }) : undefined
					rows.push(press === undefined
						? h.view.key(`${hunk.key}-${key}-${line.op}`).style({ ...s.line, ...tint }).prop("accessible", true).prop("accessibilityLabel", words).children(...body)
						: Pressable(h, { onPress: press, props: { ...pressFeedback(s.pressed) } }).key(`${hunk.key}-${key}-${line.op}`).style({ ...s.line, ...tint })
							.prop("role", "button").prop("accessibilityLabel", words).prop("accessibilityHint", marks !== undefined ? "Opens the comments" : "Comments on this line").children(...body))
					if (isOpen) rows.push(thread)
				}
			}
			const total = parts.reduce((n, p) => n + p.lines.length, 0)
			const mark = props.viewed?.[file.path]
			// a file marked viewed folds to its head; one that changed since shows again, and says so
			const folded = mark === "viewed"
			const nameLabel = `${file.path}, ${diffStatText(added, removed, undefined, h)}${mark === "changed" ? `, ${t(h, "diff.changedSinceViewed")}` : ""}`
			// the name on its own line and the folder under it, so a long path never breaks mid-word
			const { dir, name } = splitPath(file.path)
			const nameBody = [
				h.text.style({ ...s.path, ...(props.can.includes("open") ? s.pathOpen : {}) }).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(name),
				dir !== "" && h.text.style(s.dir).prop("numberOfLines", 1).prop("ellipsizeMode", "head").children(dir),
				mark === "changed" && h.text.style(s.changedSince).children(t(h, "diff.changedSinceViewed")),
			]
			return h.view.key(file.path).style(s.file).children(
				h.view.style({ ...s.fileHead, ...(folded ? s.fileHeadFolded : {}) }).children(
					props.can.includes("open")
						? Pressable(h, { onPress: DiffReviewMessage.PressedOpenFile({ path: file.path, line: firstLine }), props: { ...pressFeedback(s.pressed) } })
							.style(s.fileName).prop("role", "button").prop("accessibilityLabel", nameLabel)
							.prop("accessibilityHint", t(h, "diff.openAtLine", { path: file.path, line: firstLine })).prop("testID", `open-${file.path}`)
							.children(...nameBody)
						: h.view.style(s.fileName).prop("accessible", true).prop("accessibilityLabel", nameLabel).children(...nameBody),
					props.can.includes("copy") && CopyButton(h, { key: `copy-${file.path}`, props: { value: file.path, label: t(h, "diff.copyPath"), accessibleName: t(h, "diff.copyPathOf", { path: file.path }), emphasis: "ghost", iconOnly: true } }),
					file.status === "added" && h.text.style(s.status).children("New"),
					DiffStat(h, { additions: added, deletions: removed, size: "sm" }),
					viewing && Pressable(h, { onPress: DiffReviewMessage.ToggledViewed({ path: file.path, viewed: !folded }), props: { ...pressFeedback(s.pressed), hitSlop: 8 } })
						.style({ ...s.viewed, ...(folded ? s.viewedOn : {}) })
						.prop("role", "checkbox").prop("accessibilityLabel", `${t(h, "diff.viewed")}, ${file.path}`).prop("accessibilityState", a11yState({ checked: folded }))
						.prop("testID", `viewed-${file.path}`)
						.children(
							h.view.style({ ...s.viewedBox, ...(folded ? s.viewedBoxOn : {}) }).children(folded && Icon(h, "check", { size: 11, color: theme.color.accentFg })),
							h.text.style(s.viewedText).children(t(h, "diff.viewed")),
						),
				),
				...(folded ? [] : rows as Array<Native.ViewElement<never, never, Native.ViewEvents, string>>),
				!folded && total > shown && h.text.style(s.more).children(`${countLabel(h, total - shown, "line")} more`),
			)
		}

		const lastKey = { approve: "diffReview.youApproved", changes: "diffReview.youAskedForChanges", comment: "diffReview.youCommented" } as const
		const verdictButton = (v: ReviewVerdict, label: string, look: { readonly tone?: "primary"; readonly emphasis?: "outline" | "ghost" }) =>
			h.view.style(s.grow).children(Button(h, { label, ...look, disabled: verdictProblem(props, v, model.summary) !== null, ...(v === "approve" ? { busy, busyLabel: t(h, "diffReview.sending") } : {}), onPress: DiffReviewMessage.ClickedVerdict({ verdict: v }), testID: `verdict-${v}` }))
		const verdict = props.can.includes("verdict")
		const head = [
			verdict && h.view.style(s.verdict).prop("accessibilityLabel", t(h, "diffReview.yourReview")).children(
				h.text.style(s.barText).prop("accessibilityLiveRegion", "polite").children(
					pending.length === 0 ? t(h, "diffReview.noCommentsYet") : t(h, "diffReview.formatcountOnFormatcount", { formatCount: countLabel(h, pending.length, "comment"), formatCount2: countLabel(h, new Set(pending.map((c) => c.path)).size, "file") }),
					props.verdict !== undefined && h.text.style(s.barHint).children(` · ${t(h, lastKey[props.verdict])}`),
				),
				TextField(h, { key: "summary", label: t(h, "diffReview.summary"), hideLabel: true, value: model.summary, multiline: true, placeholder: t(h, "diffReview.summaryHint"), onChange: (text) => DiffReviewMessage.UpdatedSummary({ text }), testID: "review-summary" }),
				props.own === true && h.text.style(s.barHint).children(t(h, "diffReview.ownChange")),
				h.view.style(s.buttons).children(
					verdictButton("comment", t(h, "diffReview.comment"), { emphasis: "ghost" }),
					verdictButton("changes", t(h, "diffReview.requestChanges"), { emphasis: "outline" }),
				),
				verdictButton("approve", t(h, "diffReview.approve"), { tone: "primary" }),
			),
			!verdict && pending.length > 0 && h.view.style(s.bar).prop("accessibilityLabel", t(h, "diffReview.yourReview")).children(
				h.text.style(s.barText).prop("accessibilityLiveRegion", "polite").children(
					t(h, "diffReview.formatcountOnFormatcount", { formatCount: countLabel(h, pending.length, "comment"), formatCount2: countLabel(h, new Set(pending.map((c) => c.path)).size, "file") }),
					h.text.style(s.barHint).children(t(h, "diffReview.notSentYet")),
				),
				props.can.includes("send") && Button(h, {
					label: props.sendLabel ?? t(h, "diffReview.sendToAgent"),
					tone: "primary",
					busy,
					busyLabel: t(h, "diffReview.sending"),
					onPress: DiffReviewMessage.ClickedSend(),
				}),
			),
			refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
		]
		const label = props.label ?? t(h, "diffReview.changes")
		if (props.scroll !== true) return h.view.style(s.root).prop("accessibilityLabel", label).children(...head, ...props.files.map(fileView))
		// its own scroll: the files near the view are drawn, so three hundred files open at once
		return h.view.style({ ...s.root, ...s.scroll }).prop("accessibilityLabel", label).children(
			...head,
			VirtualList(h, {
				props: { keys: props.files.map((f) => f.path), itemSize: 600, sizes: props.files.map(estimateOf), initialCount: 3, overscan: 2 },
				view: (v) => v.list(h.scroll.style(s.scroll).contentContainerStyle(s.scrollContent).keyboardShouldPersistTaps("handled")).children(
					v.items.map((index) => v.item({ element: fileView(props.files[index]!), index })),
				),
			}),
		)
	},
})
