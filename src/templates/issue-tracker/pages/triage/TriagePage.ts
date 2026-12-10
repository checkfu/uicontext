import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import type { Item } from "../../../../domain/Record.ts"
import { ago } from "../../components/ago.ts"
import { only } from "../../../../Emit.ts"
import { GlyphView } from "../../../../Glyph.ts"
import { SearchList } from "../../../../SearchList.ts"
import { Kbd } from "../../../../Kbd.ts"
import { BlocksView } from "../../../../EditorBlocks.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, Toaster, ToastProvider } from "../../../../Toast.ts"
import { color, font, leading, motion, space, stroke, tracking, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { statusGlyph, TriageDecision } from "../../domain/Issue.ts"
import { emptyWorkspace, inTriage, isCanceled, teamIn } from "../../domain/Workspace.ts"
import { stateOf, type WorkflowState } from "../../../../domain/Workflow.ts"
import { GetIssue } from "../../queries/GetIssue.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { pageKeys } from "../../../../PageKeys.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { DecideSuggestion, EditIssue, TriageIssue } from "../../writes.ts"
import { TriageActions } from "../../../../TriageActions.ts"
import { TriagePanel, triageMenu, triagePicked } from "../../../../TriageActions.core.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../ContextMenu.ts"
import { isSnoozed, minuteOf, snoozedUntil, triagePresets } from "../../components/triage.ts"
import { TriageSuggestions } from "../../components/TriageSuggestions.ts"
import { ListSuggestions } from "../../queries/ListSuggestions.ts"
import { ColorDot } from "../../../../ColorDot.ts"
import { issueValues } from "../../domain/IssueValues.ts"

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
	RequestedDecision: { id: Schema.String, decision: TriageDecision, note: Schema.optional(Schema.String) },
	/** a triage window opened or closed, on the focused issue (`row` on a narrow page) */
	RequestedPanel: { id: Schema.String, panel: Schema.NullOr(TriagePanel), row: Schema.Boolean },
	RequestedSnooze: { id: Schema.String, until: Schema.NullOr(Schema.String) },
	SucceededSnooze: { id: Schema.String, until: Schema.NullOr(Schema.String) },
	ToggledSnoozed: {},
	/** 2, or Duplicate: pick the issue it duplicates */
	RequestedMerge: { id: Schema.String, row: Schema.optional(Schema.Boolean) },
	/** the issue the search picked: compare the two before marking it a duplicate */
	PickedDuplicate: { of: Schema.String },
	UpdatedMergeQuery: { query: Schema.String },
	ClosedMerge: {},
	ChangedMenu: { menu: ContextMenuState },
	SucceededTriage: { id: Schema.String, text: Schema.String },
	FailedTriage: { id: Schema.String, reason: Schema.String },
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
	RequestedSuggestion: { id: Schema.String, accept: Schema.Boolean, value: Schema.String },
	/** y: accept every field the model suggests for the focused issue */
	PressedAcceptSuggestions: {},
	SucceededSuggestion: {},
	FailedSuggestion: { id: Schema.String, reason: Schema.String },
})
type TriagePageMessage = typeof TriagePageMessage.Type

const TriagePageModel = Schema.Struct({
	focus: Schema.NullOr(Schema.String),
	/** decided here and waiting on the backend: hidden from the queue */
	handled: Schema.Array(Schema.String),
	/** the duplicate picker: which issue, what's typed, which match is highlighted */
	merge: Schema.NullOr(Schema.Struct({ id: Schema.String, query: Schema.String, row: Schema.Boolean })),
	/** an issue and the one it may duplicate, side by side until confirmed */
	menu: ContextMenuState,
	compare: Schema.NullOr(Schema.Struct({ id: Schema.String, of: Schema.String })),
	/** why a suggestion's answer was refused, by suggestion */
	notices: Schema.Record(Schema.String, Schema.String),
	/** the triage window that's open, on which issue, and whether the row's actions opened it */
	panel: Schema.NullOr(Schema.Struct({ id: Schema.String, panel: TriagePanel, row: Schema.Boolean })),
	/** snoozed issues are in the queue too */
	showSnoozed: Schema.Boolean,
})
type TriagePageModel = typeof TriagePageModel.Type

const wide = "@container (min-width: 900px)"
// the row menu offers the queue's decisions; snoozing needs its window, so it stays in the buttons
const menuNames = { accept: "Accept", decline: "Decline", duplicate: "Mark as duplicate", snooze: "Snooze" } as const
const Row = Html.ref("TriagePage.row", "li")
const silent = () => Component.noop

const styles = stylex.create({
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(320px, 440px) minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	queue: { margin: 0, padding: 0, listStyle: "none", overflowY: "auto", overscrollBehavior: "contain", minHeight: 0, borderInlineEndWidth: { default: 0, [wide]: 1 }, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", columnGap: space.md, rowGap: space.xxs,
		paddingBlock: space.md, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	rowOn: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	rowActions: { display: { default: "flex", [wide]: "none" }, flexWrap: "wrap", gap: space.sm, gridColumnStart: "1", gridColumnEnd: "-1", paddingTop: space.sm },
	title: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, fontSize: font.sm, fontWeight: weight.medium },
	key: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end" },
	source: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.xs },
	sourceName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	age: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", textAlign: "end", whiteSpace: "nowrap" },
	preview: { display: { default: "none", [wide]: "flex" }, flexDirection: "column", gap: space.lg, minWidth: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.xl },
	previewTitle: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title, lineHeight: leading.title },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, color: color.muted, fontSize: font.sm },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	quiet: { color: color.faint, fontSize: font.sm, margin: 0 },
	bar: { display: { default: "flex", "@container (max-width: 639px)": "none" }, alignItems: "center", flexWrap: "wrap", gap: space.md, paddingInline: space.xl, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, color: color.faint, fontSize: font.xs },
	barKeys: { display: "inline-flex", alignItems: "center", gap: space.xs },
	loading: { padding: space.xl },
	mergeBody: { display: "grid", gap: space.md },
})

/** A suggestion's answer; a refusal comes back as its notice. */
const decideSuggestion = (id: string, accept: boolean, value: string) =>
	DecideSuggestion.make({ id, accept, value }).pipe(
		Command.match({ onSuccess: () => TriagePageMessage.SucceededSuggestion(), onFailure: ({ reason }) => TriagePageMessage.FailedSuggestion({ id, reason }) }),
		Command.afterRefetch("3 seconds"),
	)


/** The queue: issues waiting in triage that weren't just decided, newest first. */
const queueOf = (issues: ReadonlyArray<Item>, handled: ReadonlyArray<string>, states: ReadonlyArray<WorkflowState>, now: string, showSnoozed: boolean) =>
	issues
		.filter((i) => inTriage(states, i) && !handled.includes(i.id) && (showSnoozed || !isSnoozed(i, now)))
		.sort((a, b) => (issueValues(b).created ?? "").localeCompare(issueValues(a).created ?? ""))

/** The issues an incoming one can duplicate, best match first: its own team's first. */
const mergeTargets = (issues: ReadonlyArray<Item>, from: Item | undefined, query: string, states: ReadonlyArray<WorkflowState>) => {
	const needle = query.trim().toLowerCase()
	const team = from === undefined ? undefined : issueValues(from).team
	return issues
		.filter((i) => i.id !== from?.id && !inTriage(states, i) && !isCanceled(states, i))
		.filter((i) => needle === "" || `${i.id} ${i.title}`.toLowerCase().includes(needle))
		.sort((a, b) => Number(issueValues(b).team === team) - Number(issueValues(a).team === team))
		.slice(0, 30)
}

const focusOf = (model: TriagePageModel, queue: ReadonlyArray<Item>) =>
	queue.find((i) => i.id === model.focus) ?? queue[0]

/** The queue's keys: move, open, and decide on the focused issue. */
const queueKeys = (focus: Item | undefined): ReadonlyArray<{ readonly key: string; readonly message: TriagePageMessage }> => [
	{ key: "j", message: TriagePageMessage.PressedMove({ by: 1 }) },
	{ key: "ArrowDown", message: TriagePageMessage.PressedMove({ by: 1 }) },
	{ key: "k", message: TriagePageMessage.PressedMove({ by: -1 }) },
	{ key: "ArrowUp", message: TriagePageMessage.PressedMove({ by: -1 }) },
	{ key: "Enter", message: TriagePageMessage.PressedOpen() },
	...(focus === undefined ? [] : [
		{ key: "1", message: TriagePageMessage.RequestedDecision({ id: focus.id, decision: { _tag: "Accept" } }) },
		{ key: "2", message: TriagePageMessage.RequestedMerge({ id: focus.id }) },
		{ key: "3", message: TriagePageMessage.RequestedDecision({ id: focus.id, decision: { _tag: "Decline" } }) },
		{ key: "y", message: TriagePageMessage.PressedAcceptSuggestions() },
	]),
]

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
		suggestions: { query: ListSuggestions, args: () => ({}) },
		detail: {
			query: GetIssue,
			args: ({ model, queries, props }) => {
				const focus = focusOf(model, queueOf(AsyncResult.getOrElse(queries.issues, () => []), model.handled, AsyncResult.getOrElse(queries.workspace, () => emptyWorkspace).states, props.now, model.showSnoozed))
				return focus === undefined ? undefined : { id: focus.id }
			},
		},
	},
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
	restore: (model) => ({ ...model, handled: [], merge: null, notices: {}, panel: null }),
}).make({
	init: () => ({ focus: null, handled: [], merge: null, compare: null, menu: contextMenuClosed, notices: {}, panel: null, showSnoozed: false }),
	// the same keys from anywhere on the page, and from the queue when it has focus (a listbox keeps
	// page keys out, so it answers them itself)
	subscriptions: ($) => [
		$.model.merge === null && pageKeys(queueKeys(focusOf($.model, queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed)))),
	],
	update: {
		ClickedRow: ($, { id }) => $.evolve({ focus: id }),
		PressedMove: ($, { by }) => {
			const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed)
			const at = queue.findIndex((i) => i.id === focusOf($.model, queue)?.id)
			const next = queue[Math.min(queue.length - 1, Math.max(0, at + by))]
			return next === undefined ? $.model : $.evolve({ focus: next.id }).run(HtmlCommand.scrollIntoView(Row.at(next.id), silent, { block: "nearest" }))
		},
		PressedOpen: ($) => {
			const focus = focusOf($.model, queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed))
			return focus === undefined ? $.model : $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: focus.id } })).pipe(Command.asNoop))
		},
		RequestedPanel: ($, { id, panel, row }) => $.evolve({ panel: panel === null ? null : { id, panel, row }, ...(panel === "duplicate" ? {} : { compare: null }) }),
		RequestedSnooze: ($, { id, until }) => {
			const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed)
			const at = queue.findIndex((i) => i.id === id)
			const next = $.model.showSnoozed || until === null ? id : (queue[at + 1] ?? queue[at - 1])?.id ?? null
			return $.evolve({ panel: null, focus: next }).run(EditIssue.make({ id, key: "snoozedUntil", value: until }).pipe(
				Command.match({ onSuccess: () => TriagePageMessage.SucceededSnooze({ id, until }), onFailure: (error) => TriagePageMessage.FailedTriage({ id, reason: error._tag === "IssueRefused" ? error.reason : "This issue no longer exists." }) }),
			))
		},
		SucceededSnooze: ($, { id, until }) => $.send(ToastProvider, showToast({ id: `snoozed:${id}`, title: until === null ? `${id} is back in triage` : `Snoozed ${id}`, timeout: 2500 })),
		ToggledSnoozed: ($) => $.evolve({ showSnoozed: (on) => !on }),
		RequestedDecision: ($, { id, decision, note }) => {
			const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed)
			const at = queue.findIndex((i) => i.id === id)
			if (at < 0) return $.model
			// the next issue takes focus, or the one above when this was the last
			const next = queue[at + 1] ?? queue[at - 1]
			return $.evolve({ handled: (h) => [...h, id], focus: next?.id ?? null, merge: null, compare: null, panel: null })
				.run(TriageIssue.make({ id, decision, ...(note === undefined ? {} : { note }) }).pipe(
					Command.match({
						onSuccess: () => TriagePageMessage.SucceededTriage({
							id, text: decision._tag === "Accept" ? `Accepted ${id}` : decision._tag === "Decline" ? `Declined ${id}` : `Merged ${id} into ${decision.into}`,
						}),
						onFailure: (error) => TriagePageMessage.FailedTriage({ id, reason: error._tag === "IssueRefused" ? error.reason : "This issue no longer exists." }),
					}),
					Command.afterRefetch("3 seconds"),
				))
		},
		RequestedMerge: ($, { id, row }) => $.evolve({ merge: { id, query: "", row: row ?? false } }),
		PickedDuplicate: ($, { of }) => {
			const merge = $.model.merge
			return merge === null ? $.model : $.evolve({ merge: null, compare: { id: merge.id, of }, panel: { id: merge.id, panel: "duplicate", row: merge.row } })
		},
		UpdatedMergeQuery: ($, { query }) => $.evolve({ merge: (m) => (m === null ? m : { ...m, query }) }),
		ClosedMerge: ($) => $.evolve({ merge: null }),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		SucceededTriage: ($, { text }) => $.send(ToastProvider, showToast({ id: `triaged:${text}`, title: text, variant: "success", timeout: 2500 })),
		FailedTriage: ($, { id, reason }) =>
			$.evolve({ handled: (h) => h.filter((x) => x !== id), focus: id })
				.send(ToastProvider, showToast({ id: `triage-failed:${id}`, title: `${id} wasn’t triaged`, description: reason, variant: "danger" })),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedSuggestion: ($, { id, accept, value }) => {
			const suggestion = AsyncResult.getOrElse($.queries.suggestions, () => []).find((s) => s.id === id)
			if (suggestion === undefined) return $.model
			// merging closes the issue: it leaves the queue at once, like a 2
			const merging = accept && suggestion.key === "duplicateOf"
			const queue = queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed)
			const at = queue.findIndex((i) => i.id === suggestion.issue)
			const next = queue[at + 1] ?? queue[at - 1]
			const notices = Object.fromEntries(Object.entries($.model.notices).filter(([key]) => key !== id))
			return (merging
				? $.evolve({ notices, handled: (h) => [...h, suggestion.issue], focus: next?.id ?? null })
				: $.evolve({ notices })
			).run(decideSuggestion(id, accept, value))
		},
		PressedAcceptSuggestions: ($) => {
			const focus = focusOf($.model, queueOf(AsyncResult.getOrElse($.queries.issues, () => []), $.model.handled, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states, $.props.now, $.model.showSnoozed))
			const pending = AsyncResult.getOrElse($.queries.suggestions, () => []).filter((s) => s.issue === focus?.id && s.status === "pending" && s.key !== "duplicateOf")
			return pending.length === 0 ? $.model : $.run(...pending.map((s) => decideSuggestion(s.id, true, s.value.value)))
		},
		SucceededSuggestion: ($) => $.model,
		FailedSuggestion: ($, { id, reason }) => {
			// a refused merge puts the issue back in the queue, with the reason on its card
			const issue = AsyncResult.getOrElse($.queries.suggestions, () => []).find((s) => s.id === id)?.issue
			return $.evolve({ notices: (n) => ({ ...n, [id]: reason }), handled: (h) => h.filter((x) => x !== issue) })
		},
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
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { states } = workspace
		const queue = queueOf(issues, model.handled, states, now, model.showSnoozed)
		const snoozed = issues.filter((i) => inTriage(states, i) && isSnoozed(i, now)).length
		const focus = focusOf(model, queue)
		const merging = model.merge === null ? undefined : issues.find((i) => i.id === model.merge?.id)
		const targets = model.merge === null ? [] : mergeTargets(issues, merging, model.merge.query, states)
		const detail = h.queries.detail
		const decide = (id: string, decision: TriageDecision) => TriagePageMessage.RequestedDecision({ id, decision })
		const presets = triagePresets(workspace, now)
		// the issue a duplicate would merge into, as the compare step shows it
		const original = (id: string) => {
			const found = issues.find((i) => i.id === id)
			return found === undefined ? null : { id, subject: `${found.id} ${found.title}`, meta: stateOf(states, issueValues(found).status)?.name ?? "" }
		}
		// the kit's four decisions; the row's copy (narrow pages) takes no page keys, so they fire once
		const actions = (issue: Item, row: boolean) => TriageActions(h, {
			key: `triage:${row ? "row" : "side"}:${issue.id}`,
			props: {
				subject: `${issue.id} ${issue.title}`, now: minuteOf(now), snoozedUntil: snoozedUntil(issue), presets, shortcuts: !row && model.merge === null,
				open: model.panel !== null && model.panel.id === issue.id && model.panel.row === row ? model.panel.panel : null,
				duplicateOf: model.compare?.id === issue.id ? original(model.compare.of) : null,
			},
			onEmit: {
				RequestedPanel: ({ panel }) => TriagePageMessage.RequestedPanel({ id: issue.id, panel, row }),
				Accepted: ({ note }) => TriagePageMessage.RequestedDecision({ id: issue.id, decision: { _tag: "Accept" }, note }),
				Declined: ({ note }) => TriagePageMessage.RequestedDecision({ id: issue.id, decision: { _tag: "Decline" }, note }),
				RequestedDuplicate: () => TriagePageMessage.RequestedMerge({ id: issue.id, row }),
				MarkedDuplicate: ({ of }) => TriagePageMessage.RequestedDecision({ id: issue.id, decision: { _tag: "Merge", into: of } }),
				Snoozed: ({ until }) => TriagePageMessage.RequestedSnooze({ id: issue.id, until }),
				Unsnoozed: () => TriagePageMessage.RequestedSnooze({ id: issue.id, until: null }),
			},
		})
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Triage" }], actions: [
				(snoozed > 0 || model.showSnoozed) && h.button.attrs({ type: "button", "aria-pressed": `${model.showSnoozed}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
					.on("click", TriagePageMessage.ToggledSnoozed()).children(model.showSnoozed ? "Hide snoozed" : `Show snoozed (${snoozed})`),
				h.span.attrs({ role: "status", ...sx(styles.quiet) }).children(
				AsyncResult.isSuccess(h.queries.issues) ? (queue.length === 1 ? "1 issue to triage" : `${queue.length} issues to triage`) : "",
			)] }),
			queue.length > 0 && h.div.attrs({ "aria-hidden": "true", ...sx(styles.bar) }).children(
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "j"), Kbd(h, "k"), "move"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "1"), "accept"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "2"), "duplicate"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "3"), "decline"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "h"), "snooze"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "y"), "take suggestions"),
				h.span.attrs(sx(styles.barKeys)).children(Kbd(h, "enter"), "open"),
			),
			QueryView(h, h.queries.issues, {
				label: "Loading triage",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading triage", shape: "rows", count: 6 })),
				isEmpty: () => queue.length === 0,
				empty: () => EmptyState(h, { headingLevel: 2, art: "tray", title: "Triage is clear", hint: "New requests from support, the error tracker and other teams land here." }),
				copy: { Unreachable: "Couldn’t load the triage queue." },
				retry: TriagePageMessage.ClickedRetry(),
				ready: () => h.div.attrs(sx(styles.split)).children(
						ContextMenu(h, {
							state: model.menu,
							onStateChange: (menu) => TriagePageMessage.ChangedMenu({ menu }),
							entries: triageMenu({ subject: model.menu.target ?? "", shortcuts: false }, (action) => menuNames[action]),
							// the same decisions as the queue's 1, 2 and 3
							onSelect: (event, id) => {
								if (event._tag !== "RequestedPick" || id === null) return undefined
								const picked = triagePicked(event.value)
								return picked === "duplicate" ? TriagePageMessage.RequestedMerge({ id })
									: picked === "accept" || picked === "decline" ? decide(id, { _tag: picked === "accept" ? "Accept" : "Decline" })
									: undefined
							},
							view: (area) => h.ul
							.attrs({ role: "listbox", tabindex: "0", "aria-label": "Issues to triage", "aria-activedescendant": focus === undefined ? undefined : `triage-${focus.id}`, ...sx(styles.queue) })
							.on("keydown", HtmlKeyboard.shortcuts(queueKeys(focus)), { preventDefault: true })
							.children(
							...queue.map((issue) => {
								const team = teamIn(workspace, issueValues(issue).team ?? "")
								const created = issueValues(issue).created ?? now
								const on = issue.id === focus?.id
								return h.li.key(issue.id).ref(Row.at(issue.id))
									.attrs({ id: `triage-${issue.id}`, role: "option", "aria-selected": `${on}`, "data-triage-row": issue.id })
									.on("click", TriagePageMessage.ClickedRow({ id: issue.id }))
									.on("dblclick", TriagePageMessage.PressedOpen())
									// a right click or a long press opens the row's menu
									.children(area(h.div, issue.id, [styles.row, on && styles.rowOn]).children(
										h.span.attrs(sx(styles.title)).children(issue.title),
										h.span.attrs(sx(styles.key)).children(issue.id),
										h.span.attrs(sx(styles.source)).children(
											team !== undefined && ColorDot(h, { color: team.color }),
											h.span.attrs(sx(styles.sourceName)).children(`${issueValues(issue).source ?? "Someone"} · ${team?.name ?? ""}${isSnoozed(issue, now) ? " · Snoozed" : ""}`),
										),
										h.span.attrs({ title: formatTime(created, { locale: localeOf(h, undefined) ?? "en-US" }, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }), ...sx(styles.age) }).children(ago(created, now)),
										// without the side panel, the focused row carries the decisions, for touch
										on && h.div.attrs({ role: "group", "aria-label": `Triage ${issue.id}`, ...sx(styles.rowActions) }).children(
											actions(issue, true),
											h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: issue.id } })), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open"),
										),
									))
							}),
						),
						}),
						h.section.attrs({ "aria-label": "Selected issue", ...sx(styles.preview) }).children(focus === undefined ? null : [
							h.h2.attrs(sx(styles.previewTitle)).children(focus.title),
							h.div.attrs(sx(styles.meta)).children(
								statusGlyph(states, issueValues(focus).status) !== undefined && GlyphView(h, statusGlyph(states, issueValues(focus).status)!),
								h.span.children(focus.id),
								h.span.children(`From ${issueValues(focus).source ?? "someone"}`),
								h.span.children(teamIn(workspace, issueValues(focus).team ?? "")?.name ?? ""),
							),
							h.div.attrs(sx(styles.actions)).children(
								actions(focus, false),
								h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: focus.id } })), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open"),
							),
							TriageSuggestions(h, {
								issue: focus.id,
								suggestions: AsyncResult.getOrElse(h.queries.suggestions, () => []),
								notices: model.notices,
								onDecide: (id, accept, value) => TriagePageMessage.RequestedSuggestion({ id, accept, value }),
							}),
							AsyncResult.isSuccess(detail) && detail.value.issue.id === focus.id
								? (detail.value.description.length === 0
									? h.p.attrs(sx(styles.quiet)).children("No description.")
									: BlocksView(h, { blocks: detail.value.description, density: "compact", label: "Description" }))
								: h.p.attrs(sx(styles.quiet)).children(AsyncResult.isFailure(detail) ? "Couldn’t load the description." : "Loading…"),
						]),
					),
			}),
			Dialog(h, { open: model.merge !== null, title: merging === undefined ? "Mark as duplicate" : `${merging.id} duplicates…`, size: "md", onOpenChange: () => TriagePageMessage.ClosedMerge(), children: [
				DialogBody(h, [h.div.attrs(sx(styles.mergeBody)).children(
					SearchList(h, {
						key: `merge:${model.merge?.id}`,
						props: {
							label: "Find the issue it duplicates", placeholder: "Find an issue by title or key…", filter: "none", empty: "No issue matches.",
							items: targets.map((t) => ({ value: t.id, key: t.id, label: t.title, glyph: statusGlyph(states, issueValues(t).status) })),
						},
						onEmit: only({
							Searched: ({ query }) => TriagePageMessage.UpdatedMergeQuery({ query }),
							Picked: ({ value }) => (model.merge === null ? undefined : TriagePageMessage.PickedDuplicate({ of: value })),
						}),
					}),
				)]),
			] }),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace), now),
				onCommand: (id) => TriagePageMessage.RequestedCommand({ id }),
			}),
		)] }))
	},
})

export const TriagePage = TriagePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, GetIssue.layer, TriageIssue.layer, EditIssue.layer, ListSuggestions.layer, DecideSuggestion.layer).pipe(Layer.provide(IssuesLive)),
))
