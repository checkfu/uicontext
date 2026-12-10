import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { Item } from "../../../../domain/Record.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { statusGlyph, TriageDecision } from "../../domain/Issue.ts"
import { issueValues } from "../../domain/IssueValues.ts"
import { emptyWorkspace, inTriage, isCanceled, teamIn } from "../../domain/Workspace.ts"
import { stateOf, type WorkflowState } from "../../../../domain/Workflow.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { DecideSuggestion, EditIssue, TriageIssue } from "../../writes.ts"
import { TriageActions } from "../../../../native/TriageActions.ts"
import { TriagePanel, triagePicked } from "../../../../TriageActions.core.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../native/ContextMenu.ts"
import { isSnoozed, minuteOf, snoozedUntil, triagePresets, triageRowMenu } from "../../components/triage.ts"
import { ListSuggestions } from "../../queries/ListSuggestions.ts"
import { TriageSuggestions } from "../suggestions.ts"

// The triage queue on a phone: incoming issues, newest first, each with where it came from and its
// three answers. Accept moves it to the team's Todo, Duplicate closes it into another issue picked
// from a sheet, and Decline closes it. A decided issue leaves the queue at once; a refusal puts it
// back with the reason in a toast. A tap on the title opens the issue. Under each, what the model
// suggests for it: a likely duplicate to merge into, and values for its fields. A long press on an
// issue offers the same decisions in a menu.

const TriageModel = Schema.Struct({
	/** decided here and waiting on the service: hidden from the queue */
	handled: Schema.Array(Schema.String),
	/** the issue being merged, and the search for what it duplicates */
	merge: Schema.NullOr(Schema.Struct({ id: Schema.String, query: Schema.String })),
	/** an issue and the one it may duplicate, side by side until confirmed */
	compare: Schema.NullOr(Schema.Struct({ id: Schema.String, of: Schema.String })),
	/** why a suggestion's answer was refused, by suggestion */
	notices: Schema.Record(Schema.String, Schema.String),
	/** the triage sheet that's open, and on which issue */
	panel: Schema.NullOr(Schema.Struct({ id: Schema.String, panel: TriagePanel })),
	showSnoozed: Schema.Boolean,
	/** the long-press menu, and on which issue */
	menu: ContextMenuState,
})

const TriageMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedIssue: { id: Schema.String },
	Decided: { id: Schema.String, decision: TriageDecision, note: Schema.optional(Schema.String) },
	RequestedPanel: { id: Schema.String, panel: Schema.NullOr(TriagePanel) },
	RequestedSnooze: { id: Schema.String, until: Schema.NullOr(Schema.String) },
	SucceededSnooze: { id: Schema.String, until: Schema.NullOr(Schema.String) },
	PressedSnoozed: {},
	PressedDuplicate: { id: Schema.String },
	TypedMerge: { query: Schema.String },
	/** the issue the search picked: compare the two before marking it a duplicate */
	PickedDuplicate: { of: Schema.String },
	ClosedMerge: {},
	ChangedMenu: { menu: ContextMenuState },
	Succeeded: { text: Schema.String },
	Failed: { id: Schema.String, reason: Schema.String },
	DecidedSuggestion: { id: Schema.String, accept: Schema.Boolean, value: Schema.String },
	SucceededSuggestion: {},
	FailedSuggestion: { id: Schema.String, reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	countRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.sm },
	count: { ...t.type.meta, color: t.color.muted },
	card: { gap: t.space.sm, padding: t.space.xl, backgroundColor: t.color.panel },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	pressed: { opacity: t.state.pressed },
	key: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	source: { ...t.type.meta, color: t.color.muted },
	actions: { flexDirection: "row", gap: t.space.sm, paddingTop: t.space.xs },
	target: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm },
	targets: { gap: t.space.xxs },
} as const))

/** The queue: issues waiting in triage that weren't just decided, newest first. */
const queueOf = (issues: ReadonlyArray<Item>, handled: ReadonlyArray<string>, states: ReadonlyArray<WorkflowState>, now: string, showSnoozed: boolean) =>
	issues
		.filter((i) => inTriage(states, i) && !handled.includes(i.id) && (showSnoozed || !isSnoozed(i, now)))
		.sort((a, b) => String(b.values["created"] ?? "").localeCompare(String(a.values["created"] ?? "")))

/** The issues an incoming one can duplicate, best match first: its own team's first. */
const mergeTargets = (issues: ReadonlyArray<Item>, from: Item | undefined, query: string, states: ReadonlyArray<WorkflowState>) => {
	const needle = query.trim().toLowerCase()
	return issues
		.filter((i) => i.id !== from?.id && !inTriage(states, i) && !isCanceled(states, i))
		.filter((i) => needle === "" || `${i.id} ${i.title}`.toLowerCase().includes(needle))
		.sort((a, b) => Number(b.values["team"] === from?.values["team"]) - Number(a.values["team"] === from?.values["team"]))
		.slice(0, 12)
}

const decideSuggestion = <M>(id: string, accept: boolean, value: string, ok: NoInfer<M>, failed: (reason: string) => M) =>
	DecideSuggestion.make({ id, accept, value }).pipe(
		Command.match({ onSuccess: () => ok, onFailure: ({ reason }) => failed(reason) }),
		Command.afterRefetch("3 seconds"),
	)

const said = (id: string, decision: TriageDecision) =>
	decision._tag === "Accept" ? `Accepted ${id}` : decision._tag === "Decline" ? `Declined ${id}` : `Merged ${id} into ${decision.into}`

export const TriageScreen = Native.component({
	name: "TrackerTriage",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: TriageModel,
	message: TriageMessage,
	reads: { theme: themeSource },
	queries: { issues: { query: ListIssues, args: () => ({}) }, suggestions: { query: ListSuggestions, args: () => ({}) }, workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({ handled: [], merge: null, compare: null, notices: {}, panel: null, showSnoozed: false, menu: contextMenuClosed }),
	update: {
		PressedRetry: ($) => $.run(ReloadIssues.make()),
		PressedIssue: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		RequestedPanel: ($, { id, panel }) => $.evolve({ panel: panel === null ? null : { id, panel }, ...(panel === "duplicate" ? {} : { compare: null }) }),
		RequestedSnooze: ($, { id, until }) => $.evolve({ panel: null }).run(EditIssue.make({ id, key: "snoozedUntil", value: until }).pipe(Command.match({
			onSuccess: () => TriageMessage.SucceededSnooze({ id, until }),
			onFailure: (e) => TriageMessage.Failed({ id, reason: e._tag === "IssueRefused" ? e.reason : `${id} is gone.` }),
		}))),
		SucceededSnooze: ($, { id, until }) => $.send(ToastProvider, showToast({ id: `snoozed:${id}`, title: until === null ? `${id} is back in triage` : `Snoozed ${id}` })),
		PressedSnoozed: ($) => $.evolve({ showSnoozed: (on) => !on }),
		Decided: ($, { id, decision, note }) =>
			$.evolve({ handled: (h) => [...h, id], merge: null, compare: null, panel: null, menu: contextMenuClosed }).run(
				TriageIssue.make({ id, decision, ...(note === undefined ? {} : { note }) }).pipe(Command.match({
					onSuccess: () => TriageMessage.Succeeded({ text: said(id, decision) }),
					onFailure: (e) => TriageMessage.Failed({ id, reason: e._tag === "IssueRefused" ? e.reason : `${id} is gone.` }),
				})),
			),
		DecidedSuggestion: ($, { id, accept, value }) => {
			const suggestion = AsyncResult.getOrElse($.queries.suggestions, () => []).find((x) => x.id === id)
			if (suggestion === undefined) return $.model
			const notices = Object.fromEntries(Object.entries($.model.notices).filter(([key]) => key !== id))
			// a merge closes the issue, so it leaves the queue at once
			return (accept && suggestion.key === "duplicateOf" ? $.evolve({ notices, handled: (h) => [...h, suggestion.issue] }) : $.evolve({ notices }))
				.run(decideSuggestion<typeof TriageMessage.Type>(id, accept, value, TriageMessage.SucceededSuggestion(), (reason) => TriageMessage.FailedSuggestion({ id, reason })))
		},
		SucceededSuggestion: ($) => $.model,
		FailedSuggestion: ($, { id, reason }) => {
			const issue = AsyncResult.getOrElse($.queries.suggestions, () => []).find((x) => x.id === id)?.issue
			return $.evolve({ notices: (n) => ({ ...n, [id]: reason }), handled: (h) => h.filter((x) => x !== issue) })
		},
		PressedDuplicate: ($, { id }) => $.evolve({ merge: { id, query: "" }, menu: contextMenuClosed }),
		PickedDuplicate: ($, { of }) => {
			const merge = $.model.merge
			return merge === null ? $.model : $.evolve({ merge: null, compare: { id: merge.id, of }, panel: { id: merge.id, panel: "duplicate" } })
		},
		TypedMerge: ($, { query }) => $.evolve({ merge: (m) => (m === null ? m : { ...m, query }) }),
		ClosedMerge: ($) => $.evolve({ merge: null }),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		Succeeded: ($, { text }) => $.send(ToastProvider, showToast({ id: `triaged:${text}`, title: text, variant: "success" })),
		Failed: ($, { id, reason }) =>
			$.evolve({ handled: (h) => h.filter((x) => x !== id) })
				.send(ToastProvider, showToast({ id: `triage-failed:${id}`, title: `${id} wasn't triaged`, description: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.issues)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.issues, { label: "Loading triage", fill: true, retry: TriageMessage.PressedRetry(), ready: () => null }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const { states } = workspace
		const { now } = h.props
		const queue = queueOf(issues, model.handled, states, now, model.showSnoozed)
		const snoozed = issues.filter((i) => inTriage(states, i) && isSnoozed(i, now)).length
		const presets = triagePresets(workspace, now)
		// the issue a duplicate would merge into, as the compare step shows it
		const original = (id: string) => {
			const found = issues.find((i) => i.id === id)
			return found === undefined ? null : { id, subject: `${found.id} ${found.title}`, meta: stateOf(states, issueValues(found).status)?.name ?? "" }
		}
		if (queue.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "Triage is clear", hint: "New issues from outside the team land here.", art: "tray", ...(snoozed > 0 ? { actions: Button(h, { label: `Show snoozed (${snoozed})`, size: "sm", emphasis: "outline", onPress: TriageMessage.PressedSnoozed(), testID: "triage-snoozed" }) } : {}) }))

		const card = (issue: Item, last: boolean) => {
			const team = teamIn(workspace, String(issue.values["team"] ?? ""))
			const glyph = statusGlyph(states, issue.values["status"])
			return h.view.key(issue.id).style(s.card).prop("testID", `triage-${issue.id}`).children(
				// a long press opens the issue's menu
				Pressable(h, { onPress: TriageMessage.PressedIssue({ id: issue.id }), onLongPress: TriageMessage.ChangedMenu({ menu: { open: true, target: issue.id, submenu: null } }), props: { ...pressFeedback(s.pressed) } })
					.prop("role", "button")
					.prop("accessibilityLabel", `${issue.id} ${issue.title}`)
					.children(
						h.view.style(s.head).children(
							glyph !== undefined && GlyphView(h, glyph, 14),
							h.text.style(s.key).children(issue.id),
						),
						h.text.style(s.title).prop("numberOfLines", 3).children(issue.title),
					),
				h.text.style(s.source).prop("numberOfLines", 1).children(`From ${String(issue.values["source"] ?? "someone")}${team === undefined ? "" : ` · ${team.name}`}`),
				TriageSuggestions(h, {
					issue: issue.id,
					suggestions: AsyncResult.getOrElse(h.queries.suggestions, () => []),
					notices: model.notices,
					onDecide: (id, accept, value) => TriageMessage.DecidedSuggestion({ id, accept, value }),
				}),
				h.view.style(s.actions).prop("testID", `triage-actions-${issue.id}`).children(TriageActions(h, {
					key: `triage:${issue.id}`,
					props: {
						subject: `${issue.id} ${issue.title}`, now: minuteOf(now), snoozedUntil: snoozedUntil(issue), presets,
						open: model.panel?.id === issue.id ? model.panel.panel : null,
						duplicateOf: model.compare?.id === issue.id ? original(model.compare.of) : null,
					},
					onEmit: {
						RequestedPanel: ({ panel }) => TriageMessage.RequestedPanel({ id: issue.id, panel }),
						Accepted: ({ note }) => TriageMessage.Decided({ id: issue.id, decision: { _tag: "Accept" }, note }),
						Declined: ({ note }) => TriageMessage.Decided({ id: issue.id, decision: { _tag: "Decline" }, note }),
						RequestedDuplicate: () => TriageMessage.PressedDuplicate({ id: issue.id }),
						MarkedDuplicate: ({ of }) => TriageMessage.Decided({ id: issue.id, decision: { _tag: "Merge", into: of } }),
						Snoozed: ({ until }) => TriageMessage.RequestedSnooze({ id: issue.id, until }),
						Unsnoozed: () => TriageMessage.RequestedSnooze({ id: issue.id, until: null }),
					},
				})),
				!last && RowSeparator(h),
			)
		}

		const merging = model.merge === null ? undefined : issues.find((i) => i.id === model.merge!.id)
		const menuFor = queue.find((i) => i.id === model.menu.target)
		return h.view.style(s.screen).children(ContextMenu(h, {
			state: model.menu,
			fill: true,
			title: menuFor === undefined ? undefined : `${menuFor.id} ${menuFor.title}`,
			onStateChange: (menu) => TriageMessage.ChangedMenu({ menu }),
			entries: triageRowMenu(menuFor === undefined ? "" : `${menuFor.id} ${menuFor.title}`),
			// the same decisions as the card's buttons, without their note
			onSelect: (event, id) => {
				if (event._tag !== "RequestedPick" || id === null) return undefined
				const picked = triagePicked(event.value)
				return picked === "duplicate" ? TriageMessage.PressedDuplicate({ id })
					: picked === "accept" || picked === "decline" ? TriageMessage.Decided({ id, decision: { _tag: picked === "accept" ? "Accept" : "Decline" } })
					: undefined
			},
			view: () => h.scroll.style(s.list).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.countRow).children(
					h.text.style(s.count).prop("role", "status").children(queue.length === 1 ? "1 issue to triage" : `${queue.length} issues to triage`),
					(snoozed > 0 || model.showSnoozed) && Button(h, { label: model.showSnoozed ? "Hide snoozed" : `Show snoozed (${snoozed})`, size: "sm", emphasis: "ghost", onPress: TriageMessage.PressedSnoozed(), testID: "triage-snoozed" }),
				),
				...queue.map((issue, i) => card(issue, i === queue.length - 1)),
			),
		}),
			model.merge !== null && merging !== undefined && h.view.children(Sheet(h, {
				open: true,
				title: `${merging.id} duplicates`,
				onOpenChange: (open) => (open ? undefined : TriageMessage.ClosedMerge()),
				children: [
					TextField(h, { key: "search", label: "Find the issue", testID: "triage-merge-search", value: model.merge.query, placeholder: "Key or title", autoCapitalize: "none", onChange: (query) => TriageMessage.TypedMerge({ query }) }),
					h.view.key("targets").style(s.targets).children(
						mergeTargets(issues, merging, model.merge.query, states).map((target) =>
							Pressable(h, { onPress: TriageMessage.PickedDuplicate({ of: target.id }), props: { ...pressFeedback(s.pressed) } })
								.key(target.id)
								.style(s.target)
								.prop("role", "button")
								.prop("accessibilityLabel", `${target.id} ${target.title}`)
								.children(
									h.text.style(s.key).children(target.id),
									h.text.style({ ...s.title, flex: 1 }).prop("numberOfLines", 1).children(target.title),
								),
						),
					),
				],
			})),
		)
	},
})
