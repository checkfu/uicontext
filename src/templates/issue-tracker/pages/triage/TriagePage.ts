import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../../../../Button.ts"
import { Dialog, DialogBody, DialogHeader } from "../../../../Dialog.ts"
import type { Item } from "../../../../domain/Record.ts"
import { ago } from "../../components/ago.ts"
import { Input } from "../../../../FormControls.ts"
import { GlyphView } from "../../../../Glyph.ts"
import { Kbd } from "../../../../Kbd.ts"
import { BlocksView } from "../../../../kit/EditorBlocks.ts"
import { Empty, Skeleton } from "../../../../kit/States.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../../../Toast.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../shared/Frame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { IssuesTag, statusGlyph, TriageDecision } from "../../domain/Issue.ts"
import { teamOf, type Workspace } from "../../domain/Workspace.ts"
import { GetIssue } from "../../queries/GetIssue.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"
import { pageKeys } from "../../../../kit/PageKeys.ts"

// `/triage`: the queue of incoming issues, from the support inbox, the error tracker and people
// outside the team, oldest at the bottom. Each one gets a decision: accept it into the team's Todo
// (1), close it as a duplicate of another issue (2), or decline it (3). The keys work on the focused
// row (j/k move, Enter opens); the row leaves the queue at once and the next one takes focus, and a
// refusal from the backend puts it back with the reason. The focused issue's description shows
// beside the queue on a wide screen.

export const TriagePageMessage = UiSchema.TaggedEnum({
	ClickedRow: { id: Schema.String },
	PressedMove: { by: Schema.Literals([1, -1]) },
	PressedOpen: {},
	RequestedDecision: { id: Schema.String, decision: TriageDecision },
	/** 2, or Duplicate: pick the issue it duplicates */
	RequestedMerge: { id: Schema.String },
	UpdatedMergeQuery: { query: Schema.String },
	PressedMergeKey: { key: Schema.String },
	HoveredMergeTarget: { index: Schema.Number },
	ClosedMerge: {},
	SucceededTriage: { id: Schema.String, text: Schema.String },
	FailedTriage: { id: Schema.String, reason: Schema.String },
	RequestedCommand: { id: Schema.String },
})
type TriagePageMessage = typeof TriagePageMessage.Type

export class TriageIssue extends Command.Service<TriageIssue>()("issue-tracker/TriageIssue", {
	args: { id: Schema.String, decision: TriageDecision },
	success: TriagePageMessage,
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, decision }) =>
		issues.triage(id, decision).pipe(Effect.match({
			onSuccess: () => TriagePageMessage.SucceededTriage({
				id, text: decision._tag === "Accept" ? `Accepted ${id}` : decision._tag === "Decline" ? `Declined ${id}` : `Merged ${id} into ${decision.into}`,
			}),
			onFailure: (error) => TriagePageMessage.FailedTriage({ id, reason: error._tag === "IssueRefused" ? error.reason : "This issue no longer exists." }),
		}))))
}

const TriagePageModel = Schema.Struct({
	focus: Schema.NullOr(Schema.String),
	/** decided here and waiting on the backend: hidden from the queue */
	handled: Schema.Array(Schema.String),
	/** the duplicate picker: which issue, what's typed, which match is highlighted */
	merge: Schema.NullOr(Schema.Struct({ id: Schema.String, query: Schema.String, active: Schema.Number })),
})
type TriagePageModel = typeof TriagePageModel.Type

const wide = "@container (min-width: 900px)"
const styles = stylex.create({
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(320px, 440px) minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	queue: { margin: 0, padding: 0, listStyle: "none", overflowY: "auto", overscrollBehavior: "contain", minHeight: 0, borderInlineEndWidth: { default: 0, [wide]: 1 }, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", columnGap: space.md, rowGap: space.xxs,
		paddingBlock: space.md, paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	rowOn: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	rowActions: { display: { default: "flex", [wide]: "none" }, flexWrap: "wrap", gap: space.sm, gridColumnStart: "1", gridColumnEnd: "-1", paddingTop: space.sm },
	title: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, fontSize: font.sm, fontWeight: 500 },
	key: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" },
	source: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.xs },
	sourceName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	age: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", textAlign: "end", whiteSpace: "nowrap" },
	dot: { width: 8, height: 8, borderRadius: corner.pill, flexShrink: 0 },
	preview: { display: { default: "none", [wide]: "flex" }, flexDirection: "column", gap: space.lg, minWidth: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.xl },
	previewTitle: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.25 },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, color: color.muted, fontSize: font.sm },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	quiet: { color: color.faint, fontSize: font.sm, margin: 0 },
	bar: { display: { default: "flex", "@container (max-width: 640px)": "none" }, alignItems: "center", flexWrap: "wrap", gap: space.md, paddingInline: space.xl, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, color: color.faint, fontSize: font.xs },
	barKeys: { display: "inline-flex", alignItems: "center", gap: space.xs },
	loading: { padding: space.xl },
	mergeList: { display: "grid", margin: 0, padding: 0, listStyle: "none", maxHeight: 320, overflowY: "auto", overscrollBehavior: "contain" },
	mergeRow: {
		display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: density.row, paddingInline: space.md, borderRadius: corner.control, cursor: "pointer",
		color: color.fg, fontSize: font.sm,
	},
	mergeOn: { backgroundColor: color.selected },
	mergeKey: { color: color.faint, flexShrink: 0, fontVariantNumeric: "tabular-nums" },
	mergeTitle: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mergeBody: { display: "grid", gap: space.md },
})

const emptyWorkspace: Workspace = { cycles: [], projects: [] }

/** The queue: issues waiting in triage that weren't just decided, newest first. */
const queueOf = (issues: ReadonlyArray<Item>, handled: ReadonlyArray<string>) =>
	issues
		.filter((i) => i.values["status"] === "triage" && !handled.includes(i.id))
		.sort((a, b) => String(b.values["created"] ?? "").localeCompare(String(a.values["created"] ?? "")))

/** The issues an incoming one can duplicate, best match first: its own team's first. */
const mergeTargets = (issues: ReadonlyArray<Item>, from: Item | undefined, query: string) => {
	const needle = query.trim().toLowerCase()
	return issues
		.filter((i) => i.id !== from?.id && i.values["status"] !== "triage" && i.values["status"] !== "canceled")
		.filter((i) => needle === "" || `${i.id} ${i.title}`.toLowerCase().includes(needle))
		.sort((a, b) => Number(b.values["team"] === from?.values["team"]) - Number(a.values["team"] === from?.values["team"]))
		.slice(0, 30)
}

const focusOf = (model: TriagePageModel, queue: ReadonlyArray<Item>) =>
	queue.find((i) => i.id === model.focus) ?? queue[0]

export const TriagePageNoDeps = Html.component({
	name: "TriagePage",
	props: Schema.Struct({ now: Schema.String }),
	model: TriagePageModel,
	message: TriagePageMessage,
	events: PageEvents,
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		detail: {
			query: GetIssue,
			args: ({ model, queries }) => {
				const focus = focusOf(model, queueOf(AsyncResult.getOrElse(queries.issues, () => []), model.handled))
				return focus === undefined ? undefined : { id: focus.id }
			},
		},
	},
	reads: { toast: { owner: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, handled: [], merge: null }),
}).make({
	init: () => ({ focus: null, handled: [], merge: null }),
	subscriptions: ($) => [
		$.model.merge === null && pageKeys("Triage", [
			{ key: "j", message: TriagePageMessage.PressedMove({ by: 1 }) },
			{ key: "ArrowDown", message: TriagePageMessage.PressedMove({ by: 1 }) },
			{ key: "k", message: TriagePageMessage.PressedMove({ by: -1 }) },
			{ key: "ArrowUp", message: TriagePageMessage.PressedMove({ by: -1 }) },
			{ key: "Enter", message: TriagePageMessage.PressedOpen() },
			...(() => {
				const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled)
				const focus = focusOf($.model, queue)
				return focus === undefined ? [] : [
					{ key: "1", message: TriagePageMessage.RequestedDecision({ id: focus.id, decision: { _tag: "Accept" } }) },
					{ key: "2", message: TriagePageMessage.RequestedMerge({ id: focus.id }) },
					{ key: "3", message: TriagePageMessage.RequestedDecision({ id: focus.id, decision: { _tag: "Decline" } }) },
				]
			})(),
		]),
	],
	update: {
		ClickedRow: ($, { id }) => $.evolve({ focus: id }),
		PressedMove: ($, { by }) => {
			const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled)
			const at = queue.findIndex((i) => i.id === focusOf($.model, queue)?.id)
			const next = queue[Math.min(queue.length - 1, Math.max(0, at + by))]
			return next === undefined ? $.model : $.evolve({ focus: next.id }).run(FocusRow.make({ id: next.id }))
		},
		PressedOpen: ($) => {
			const focus = focusOf($.model, queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled))
			return focus === undefined ? $.model : $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: focus.id } })).pipe(Command.asNoop))
		},
		RequestedDecision: ($, { id, decision }) => {
			const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled)
			const at = queue.findIndex((i) => i.id === id)
			if (at < 0) return $.model
			// the next issue takes focus, or the one above when this was the last
			const next = queue[at + 1] ?? queue[at - 1]
			return $.evolve({ handled: (h) => [...h, id], focus: next?.id ?? null, merge: null })
				.run(TriageIssue.make({ id, decision }).pipe(Command.afterRefetch("3 seconds")))
		},
		RequestedMerge: ($, { id }) => $.evolve({ merge: { id, query: "", active: 0 } }),
		UpdatedMergeQuery: ($, { query }) => $.evolve({ merge: (m) => (m === null ? m : { ...m, query, active: 0 }) }),
		HoveredMergeTarget: ($, { index }) => $.evolve({ merge: (m) => (m === null ? m : { ...m, active: index }) }),
		PressedMergeKey: ($, { key }) => {
			const merge = $.model.merge
			if (merge === null) return $.model
			const issues = AsyncResult.getOrElse($.queries.issues, () => [])
			const targets = mergeTargets(issues, issues.find((i) => i.id === merge.id), merge.query)
			if (key === "Enter") {
				const into = targets[merge.active]
				if (into === undefined) return $.model
				const queue = queueOf(issues, $.model.handled)
				const at = queue.findIndex((i) => i.id === merge.id)
				const next = queue[at + 1] ?? queue[at - 1]
				return $.evolve({ handled: (h) => [...h, merge.id], focus: next?.id ?? null, merge: null })
					.run(TriageIssue.make({ id: merge.id, decision: { _tag: "Merge", into: into.id } }).pipe(Command.afterRefetch("3 seconds")))
			}
			const by = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0
			return $.evolve({ merge: { ...merge, active: Math.min(Math.max(0, targets.length - 1), Math.max(0, merge.active + by)) } })
		},
		ClosedMerge: ($) => $.evolve({ merge: null }),
		SucceededTriage: ($, { text }) => $.send(ToastProvider, showToast({ id: `triaged:${text}`, title: text, variant: "success", timeout: 2500 })),
		FailedTriage: ($, { id, reason }) =>
			$.evolve({ handled: (h) => h.filter((x) => x !== id), focus: id })
				.send(ToastProvider, showToast({ id: `triage-failed:${id}`, title: `${id} wasn’t triaged`, description: reason, variant: "danger" })),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: {} }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const { now } = h.props
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const queue = queueOf(issues, model.handled)
		const focus = focusOf(model, queue)
		const merging = model.merge === null ? undefined : issues.find((i) => i.id === model.merge?.id)
		const targets = model.merge === null ? [] : mergeTargets(issues, merging, model.merge.query)
		const detail = h.queries.detail
		const decide = (id: string, decision: TriageDecision) => TriagePageMessage.RequestedDecision({ id, decision })
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Triage" }], actions: [h.span.attrs({ role: "status", ...sx(styles.quiet) }).children(
				AsyncResult.isSuccess(h.queries.issues) ? (queue.length === 1 ? "1 issue to triage" : `${queue.length} issues to triage`) : "",
			)] }),
			queue.length > 0 && h.div.attrs({ "aria-hidden": "true", ...sx(styles.bar) }).children(
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "j"), Kbd(h, "k"), "move"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "1"), "accept"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "2"), "duplicate"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "3"), "decline"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "enter"), "open"),
			),
			!AsyncResult.isSuccess(h.queries.issues)
				? h.div.attrs(sx(styles.loading)).children(Skeleton(h, { label: "Loading triage", shape: "rows", count: 6 }))
				: queue.length === 0
					? Empty(h, { heading: "h2", title: "Triage is clear", hint: "New requests from support, the error tracker and other teams land here." })
					: h.div.attrs(sx(styles.split)).children(
						h.ul.attrs({ role: "listbox", "aria-label": "Issues to triage", "aria-activedescendant": focus === undefined ? undefined : `triage-${focus.id}`, ...sx(styles.queue) }).children(
							...queue.map((issue) => {
								const team = teamOf(String(issue.values["team"]))
								const created = String(issue.values["created"] ?? now)
								const on = issue.id === focus?.id
								return h.li.key(issue.id)
									.attrs({ id: `triage-${issue.id}`, role: "option", "aria-selected": `${on}`, tabindex: on ? "0" : "-1", "data-triage-row": issue.id, ...sx(styles.row, on && styles.rowOn) })
									.on("click", TriagePageMessage.ClickedRow({ id: issue.id }))
									.on("dblclick", TriagePageMessage.PressedOpen())
									.children(
										h.span.attrs(sx(styles.title)).children(issue.title),
										h.span.attrs(sx(styles.key)).children(issue.id),
										h.span.attrs(sx(styles.source)).children(
											team !== undefined && h.span.attrs({ "aria-hidden": "true", class: sx(styles.dot).class, style: `background-color:${team.color}` }),
											h.span.attrs(sx(styles.sourceName)).children(`${String(issue.values["source"] ?? "Someone")} · ${team?.name ?? ""}`),
										),
										h.span.attrs({ title: new Date(created).toLocaleString("en-US"), ...sx(styles.age) }).children(ago(created, now)),
										// without the side panel, the focused row carries the decisions, for touch
										on && h.div.attrs({ role: "group", "aria-label": `Triage ${issue.id}`, ...sx(styles.rowActions) }).children(
											h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).on("click", decide(issue.id, { _tag: "Accept" })).children("Accept"),
											h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) }).on("click", TriagePageMessage.RequestedMerge({ id: issue.id })).children("Duplicate…"),
											h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", decide(issue.id, { _tag: "Decline" })).children("Decline"),
											h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue.id } })), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open"),
										),
									)
							}),
						),
						h.section.attrs({ "aria-label": "Selected issue", ...sx(styles.preview) }).children(focus === undefined ? null : [
							h.h2.attrs(sx(styles.previewTitle)).children(focus.title),
							h.div.attrs(sx(styles.meta)).children(
								GlyphView(h, statusGlyph("triage")!),
								h.span.children(focus.id),
								h.span.children(`From ${String(focus.values["source"] ?? "someone")}`),
								h.span.children(teamOf(String(focus.values["team"]))?.name ?? ""),
							),
							h.div.attrs(sx(styles.actions)).children(
								h.button.attrs({ type: "button", "aria-keyshortcuts": "1", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
									.on("click", decide(focus.id, { _tag: "Accept" })).children("Accept", Kbd(h, "1", { size: "sm", tone: "inherit" })),
								h.button.attrs({ type: "button", "aria-keyshortcuts": "2", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
									.on("click", TriagePageMessage.RequestedMerge({ id: focus.id })).children("Duplicate…", Kbd(h, "2", { size: "sm" })),
								h.button.attrs({ type: "button", "aria-keyshortcuts": "3", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
									.on("click", decide(focus.id, { _tag: "Decline" })).children("Decline", Kbd(h, "3", { size: "sm" })),
								h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: focus.id } })), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open"),
							),
							AsyncResult.isSuccess(detail) && detail.value.issue.id === focus.id
								? (detail.value.description.length === 0
									? h.p.attrs(sx(styles.quiet)).children("No description.")
									: BlocksView(h, { blocks: detail.value.description, compact: true, label: "Description" }))
								: h.p.attrs(sx(styles.quiet)).children("Loading…"),
						]),
					),
			Dialog(h, { open: model.merge !== null, label: "Mark as duplicate", size: "md", onClose: TriagePageMessage.ClosedMerge(), children: [
				DialogHeader(h, { title: merging === undefined ? "Mark as duplicate" : `${merging.id} duplicates…` }),
				DialogBody(h, [h.div.attrs(sx(styles.mergeBody)).children(
					Input(h).attrs({
						type: "search", role: "combobox", "aria-expanded": "true", "aria-controls": "merge-targets", autofocus: "", autocomplete: "off",
						"aria-label": "Find the issue it duplicates", placeholder: "Find an issue by title or key…",
						"aria-activedescendant": targets[model.merge?.active ?? 0] === undefined ? undefined : `merge-${targets[model.merge?.active ?? 0]!.id}`,
					})
						.value(model.merge?.query ?? "")
						.on("input", ({ value }) => TriagePageMessage.UpdatedMergeQuery({ query: value }))
						.on("keydown", HtmlKeyboard.shortcuts(["ArrowDown", "ArrowUp", "Enter"].map((key) => ({ key, whileTyping: true, whileModal: true, message: TriagePageMessage.PressedMergeKey({ key }) }))), { preventDefault: true }),
					targets.length === 0
						? h.p.attrs(sx(styles.quiet)).children("No issue matches.")
						: h.ul.attrs({ id: "merge-targets", role: "listbox", "aria-label": "Issues", ...sx(styles.mergeList) }).children(...targets.map((t, index) => {
							const glyph = statusGlyph(t.values["status"])
							return h.li.key(t.id)
								.attrs({ id: `merge-${t.id}`, role: "option", "aria-selected": `${index === model.merge?.active}`, ...sx(styles.mergeRow, index === model.merge?.active && styles.mergeOn) })
								.on("pointermove", () => (index === model.merge?.active ? undefined : TriagePageMessage.HoveredMergeTarget({ index })))
								.on("click", () => (model.merge === null ? undefined : decide(model.merge.id, { _tag: "Merge", into: t.id })))
								.children(
									glyph !== undefined && GlyphView(h, glyph),
									h.span.attrs(sx(styles.mergeKey)).children(t.id),
									h.span.attrs(sx(styles.mergeTitle)).children(t.title),
								)
						})),
				)]),
			] }),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace), now),
				onCommand: (id) => TriagePageMessage.RequestedCommand({ id }),
			}),
		)] }))
	},
})

/** Keeps the focused row in view as j and k move through the queue. */
const FocusRow = Command.make("TriagePage/FocusRow", { args: { id: Schema.String } }, ({ id }) => Effect.sync(() => {
	document.querySelector<HTMLElement>(`[data-triage-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" })
	return Component.noop
}))

export const TriagePage = TriagePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, GetIssue.layer, TriageIssue.layer).pipe(Layer.provide(IssuesLive)),
))
