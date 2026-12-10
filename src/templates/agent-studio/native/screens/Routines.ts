import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { cronProblem, cronWords, nextCrons } from "../../../../domain/Cron.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { ScreenActions } from "../../../../native/BarActions.ts"
import { Button } from "../../../../native/Button.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { CAUSE_WORDS, draftOf, draftProblem, emptyDraft, EVENT_WORDS, HostEvent, mayChange, mayStop, MAX_PROMPT, nextRunOf, OFF_WORDS, type Routine, RoutineAct, RoutineDraft, RUN_WORDS, runningOf, SCHEDULE_PRESETS, triggerWords } from "../../domain/Routine.ts"
import { Effort, effortName, me, type ModelInfo } from "../../domain/Workspace.ts"
import { tuned } from "../../../../domain/AgentDefault.ts"
import { AgentFields } from "../AgentFields.ts"
import { ActOnRoutine, GetRoutines, SaveRoutine } from "../../queries/GetRoutines.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { StudioRoute, workspaceRoute } from "../../routes.ts"

// Routines on a phone: the list, then one routine on its own screen, with On, Run now, what it
// runs and when, and every run (a run opens its workspace). New and Edit open a sheet with the
// browser's fields. The same service and rules as the browser's /routines.

const RoutinesMessage = UiSchema.TaggedEnum({
	PressedRoutine: { id: Schema.String },
	PressedWorkspace: { id: Schema.String },
	PressedNew: {},
	PressedEdit: {},
	LoadedRoutines: { owned: Schema.Array(Schema.String) },
	ClosedEditor: {},
	EditedDraft: { draft: RoutineDraft },
	PressedSave: {},
	Saved: {},
	SaveRefused: { reason: Schema.String },
	Requested: { act: RoutineAct },
	AskedDelete: { open: Schema.Boolean },
	Acted: { act: RoutineAct },
	Refused: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	lead: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.xl, paddingVertical: t.space.lg },
	head: { paddingHorizontal: t.space.xl, paddingTop: t.space.lg, gap: t.space.xs },
	title: { ...t.type.pageTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	notice: { ...t.type.meta, color: t.color.danger },
	onRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.lg },
	onText: { flex: 1, gap: t.space.xxs },
	onLabel: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	prompt: { ...t.type.body, color: t.color.fg, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.lg },
	status: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.sm },
	error: { ...t.type.meta, color: t.color.danger },
	hint: { ...t.type.meta, color: t.color.muted },
} as const))

const push = (route: StudioRoute) => Router.push(StudioRoute, route).pipe(Command.asNoop)
const back = Router.Back.make().pipe(Command.asNoop)

const act = (id: string, a: RoutineAct) => ActOnRoutine.make({ id, act: a }).pipe(Command.match({
	onSuccess: () => RoutinesMessage.Acted({ act: a }),
	onFailure: ({ reason }) => RoutinesMessage.Refused({ reason }),
}))

const stateWords = (r: Routine) => (runningOf(r) !== undefined ? "Running" : r.on ? "On" : "Off")

export const RoutinesScreen = Native.component({
	name: "RoutinesScreen",
	// `routine`: the one shown, or null for the list; `page`: the list as a first screen, or the routine heading itself
	props: Schema.Struct({ routine: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		draft: Schema.NullOr(RoutineDraft), saving: Schema.Boolean, problem: Schema.NullOr(Schema.String), busy: Schema.NullOr(RoutineAct), deleting: Schema.Boolean, notice: Schema.NullOr(Schema.String),
		/** the routines the reader changes: the bar's Edit reads them from here, as it sees only the Model */
		owned: Schema.Array(Schema.String),
	}),
	message: RoutinesMessage,
	reads: {
		theme: themeSource,
		// Edit sits in the bar over a routine its reader owns; a teammate's has none
		bar: {
			provider: ScreenActions,
			optional: true,
			report: (model, props) => (props.routine !== null && model.owned.includes(props.routine) ? [{ id: "edit", label: "Edit", disabled: model.busy !== null }] : []),
			onChange: ({ pressed }) => (pressed?.action === "edit" ? RoutinesMessage.PressedEdit() : undefined),
		},
	},
	queries: {
		routines: {
			query: GetRoutines,
			args: () => ({}),
			onChange: (result) => (AsyncResult.isSuccess(result) ? RoutinesMessage.LoadedRoutines({ owned: result.value.filter((r) => mayChange(r, me.id)).map((r) => r.id) }) : undefined),
		},
		repos: { query: ListRepos, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		models: { query: ListModels, args: () => ({}) },
	},
}).make({
	init: () => ({ draft: null, saving: false, problem: null, busy: null, deleting: false, notice: null, owned: [] }),
	update: {
		PressedRoutine: ($, { id }) => $.run(push(StudioRoute.Routines({ search: { routine: id } }))),
		PressedWorkspace: ($, { id }) => $.run(push(workspaceRoute(id))),
		PressedNew: ($) => $.evolve({
			draft: emptyDraft(AsyncResult.getOrElse($.queries.repos, () => [])[0]?.id ?? "", AsyncResult.getOrElse($.queries.models, () => [])[0]?.id ?? ""),
			problem: null, notice: null,
		}),
		PressedEdit: ($) => {
			const r = AsyncResult.getOrElse($.queries.routines, () => []).find((x) => x.id === $.props.routine)
			return r === undefined ? $.model : $.evolve({ draft: draftOf(r), problem: null, notice: null })
		},
		LoadedRoutines: ($, { owned }) => $.evolve({ owned }),
		ClosedEditor: ($) => ($.model.saving ? $.model : $.evolve({ draft: null, problem: null })),
		EditedDraft: ($, { draft }) => $.evolve({ draft, problem: null }),
		PressedSave: ($) => {
			const d = $.model.draft
			if (d === null || $.model.saving) return $.model
			const problem = draftProblem(d, Date.parse($.props.now))
			if (problem !== null) return $.evolve({ problem })
			return $.evolve({ saving: true, problem: null }).run(SaveRoutine.make({ draft: d }).pipe(Command.match({
				onSuccess: () => RoutinesMessage.Saved(),
				onFailure: ({ reason }) => RoutinesMessage.SaveRefused({ reason }),
			})))
		},
		Saved: ($) => $.evolve({ draft: null, saving: false, notice: "Saved." }),
		SaveRefused: ($, { reason }) => $.evolve({ saving: false, problem: reason }),
		Requested: ($, { act: a }) => {
			const id = $.props.routine
			return id === null || $.model.busy !== null ? $.model : $.evolve({ busy: a, deleting: false, notice: null }).run(act(id, a))
		},
		AskedDelete: ($, { open }) => $.evolve({ deleting: open }),
		// a deleted routine's screen has nothing left to show
		Acted: ($, { act: a }) => (a === "delete" ? $.evolve({ busy: null }).run(back) : $.evolve({ busy: null, notice: null })),
		Refused: ($, { reason }) => $.evolve({ busy: null, notice: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const list = h.props.routine === null ? h.props.page : undefined
		if (!AsyncResult.isSuccess(h.queries.routines)) return h.view.style(s.screen).children(LargeTitle(h, list), QueryView(h, h.queries.routines, { label: "Loading routines", fill: true, ready: () => null }))
		const routines = h.queries.routines.value
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const repoName = (id: string) => repos.find((r) => r.id === id)?.name ?? id
		const editor = model.draft === null ? null : RoutineEditor(h, model.draft, model.saving, model.problem, repos, AsyncResult.getOrElse(h.queries.models, () => []), h.props.now)

		if (h.props.routine === null) {
			const add = repos.length > 0 && h.view.style(s.actions).children(Button(h, { label: "New routine", size: "sm", emphasis: "outline", onPress: RoutinesMessage.PressedNew(), testID: "routine-new" }))
			if (routines.length === 0) return h.view.style(s.screen).children(LargeTitle(h, list), EmptyState(h, { title: "No routines yet", hint: repos.length === 0 ? "Connect a repository first." : "Make one to run an agent every morning, or whenever checks fail." }), add, editor)
			return h.view.style(s.screen).children(
				h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, list)).children(
					LargeTitle(h, list),
					h.text.style(s.lead).children("Prompts an agent runs on a schedule, or when something happens. Each run is a workspace."),
					GroupedSection(h, {
						rows: routines.map((r) => GroupedRow(h, {
							key: r.id,
							label: r.name,
							detail: `${triggerWords(r.trigger)} · ${repoName(r.repo)}`,
							value: stateWords(r),
							onPress: RoutinesMessage.PressedRoutine({ id: r.id }),
							testID: `routine-row-${r.id}`,
						})),
					}),
					add,
					model.notice !== null && h.text.style(s.status).prop("accessibilityLiveRegion", "polite").children(model.notice),
				),
				editor,
			)
		}

		const r = routines.find((x) => x.id === h.props.routine)
		if (r === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This routine is gone", hint: "It was deleted. Its runs' workspaces are still in the list." }))
		const admin = AsyncResult.isSuccess(h.queries.settings) && h.queries.settings.value.repos.find((x) => x.repo === r.repo)?.admin === true
		const owner = mayChange(r, me.id)
		const stopper = mayStop(r, me.id, admin)
		const running = runningOf(r)
		const next = nextRunOf(r, h.props.now)
		const status = running !== undefined ? "A run is working now. It lists below."
			: !r.on ? (r.offReason === undefined ? "Off." : OFF_WORDS[r.offReason])
				: next !== null ? `Runs next ${relativeTime(next, h.props.now)}.` : `Runs when: ${triggerWords(r.trigger).toLowerCase()}.`
		const canToggle = r.on ? stopper : owner
		return h.view.style(s.screen).children(
			// the bar's title, the routine's name, fades in once this one is under the bar
			h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(r.name),
					h.text.style(s.meta).children(`${repoName(r.repo)} · runs as ${r.owner === me.id ? "you" : r.ownerName}`),
				),
				h.view.style(s.onRow).children(
					h.view.style(s.onText).children(
						h.text.style(s.onLabel).children(stateWords(r)),
						h.text.style(s.meta).children(status),
					),
					Switch(h, { checked: r.on, ariaLabel: `${r.name} on`, disabled: model.busy !== null || !canToggle, onToggle: (on) => RoutinesMessage.Requested({ act: on ? "on" : "off" }), testID: "routine-on" }),
				),
				!owner && h.text.style(s.status).children(stopper ? `It runs as ${r.ownerName}, so only they change it or run it. As an admin you can turn it off or delete it.` : `Only ${r.ownerName} changes this routine. It runs as them.`),
				h.view.style(s.actions).children(
					owner && Button(h, { label: "Run now", size: "sm", emphasis: "outline", busy: model.busy === "run", busyLabel: "Starting…", disabled: model.busy !== null || !r.on || running !== undefined, onPress: RoutinesMessage.Requested({ act: "run" }), testID: "routine-run" }),
					stopper && Button(h, { label: "Delete", size: "sm", emphasis: "ghost", tone: "danger", disabled: model.busy !== null, onPress: RoutinesMessage.AskedDelete({ open: true }), testID: "routine-delete" }),
				),
				model.notice !== null && h.text.style(s.status).prop("accessibilityLiveRegion", "polite").children(model.notice),
				h.text.style(s.prompt).children(r.prompt),
				GroupedSection(h, {
					key: "how",
					title: "How it runs",
					rows: [
						GroupedRow(h, { key: "when", label: "When", value: triggerWords(r.trigger), ...(r.trigger._tag === "Schedule" ? { detail: `${r.trigger.cron} · UTC` } : {}) }),
						GroupedRow(h, { key: "model", label: "Model", value: AsyncResult.getOrElse(h.queries.models, () => []).find((m) => m.id === r.model)?.name ?? r.model }),
						GroupedRow(h, { key: "effort", label: "Effort", value: effortName[r.effort] }),
						GroupedRow(h, { key: "reuse", label: "Workspace", value: r.reuse ? "Its last, while idle" : "A new one each run" }),
					],
				}),
				GroupedSection(h, {
					key: "runs",
					title: "Runs",
					...(r.runs.length === 0 ? { note: "No runs yet. Run now starts the first." } : {}),
					rows: r.runs.map((run) => GroupedRow(h, {
						key: run.id,
						label: `${RUN_WORDS[run.state]} · ${CAUSE_WORDS[run.cause]}`,
						...(run.reason === undefined ? {} : { detail: run.reason }),
						value: relativeTime(run.at, h.props.now),
						...(run.state === "failed" || run.state === "refused" ? { tone: "danger" as const } : {}),
						...(run.workspace === undefined ? {} : { onPress: RoutinesMessage.PressedWorkspace({ id: run.workspace }), role: "link" as const }),
						testID: `routine-run-${run.id}`,
					})),
				}),
			),
			editor,
			ConfirmDialog(h, {
				key: "delete", open: model.deleting, title: `Delete ${r.name}?`, description: "It stops running. The workspaces its runs made stay.",
				confirmLabel: "Delete routine", onCancel: RoutinesMessage.AskedDelete({ open: false }), onConfirm: RoutinesMessage.Requested({ act: "delete" }),
			}),
		)
	},
})

type Msg = typeof RoutinesMessage.Type

/** The New or Edit sheet: the browser form's fields, one under another. */
const RoutineEditor = (
	h: Native.H<Msg>,
	d: RoutineDraft,
	saving: boolean,
	problem: string | null,
	repos: ReadonlyArray<{ readonly id: string; readonly name: string }>,
	models: ReadonlyArray<ModelInfo>,
	now: string,
) => {
	const s = styles(themeOf(h))
	const set = (patch: Partial<RoutineDraft>) => RoutinesMessage.EditedDraft({ draft: { ...d, ...patch } })
	const cronIssue = d.kind === "Schedule" ? cronProblem(d.cron, Date.parse(now)) : null
	const next = d.kind === "Schedule" && cronIssue === null ? nextCrons(d.cron, Date.parse(now), 1)[0] : undefined
	return Sheet(h, {
		key: "routine-editor",
		open: true,
		size: "lg",
		title: d.id === "" ? "New routine" : "Edit routine",
		onOpenChange: (open) => (open ? undefined : RoutinesMessage.ClosedEditor()),
		children: [
			TextField(h, { key: "name", label: "Name", value: d.name, placeholder: "Morning triage", onChange: (name) => set({ name }), testID: "routine-name" }),
			d.id === "" && repos.length > 1 && RadioGroup(h, { key: "repo", label: "Repository", value: d.repo, options: repos.map((r) => ({ value: r.id, label: r.name })), onChange: (repo) => set({ repo }) }),
			TextField(h, { key: "prompt", label: "Prompt", description: "What the agent does on every run.", multiline: true, value: d.prompt, placeholder: "Read the issues opened since yesterday and label each one.", onChange: (prompt) => set({ prompt: prompt.slice(0, MAX_PROMPT) }), testID: "routine-prompt" }),
			SegmentedControl(h, {
				key: "kind", label: "Runs", value: d.kind,
				options: [{ value: "Schedule", label: "On a schedule" }, { value: "Event", label: "On an event" }],
				onChange: (kind) => set({ kind: kind === "Event" ? "Event" : "Schedule" }),
			}),
			d.kind === "Schedule" && RadioGroup(h, {
				key: "preset", label: "Schedule", value: SCHEDULE_PRESETS.find((p) => p.cron === d.cron.trim())?.cron ?? "custom",
				options: [...SCHEDULE_PRESETS.map((p) => ({ value: p.cron, label: p.label })), { value: "custom", label: "Custom", description: "Write five cron fields below" }],
				onChange: (cron) => set({ cron: cron === "custom" ? d.cron : cron }),
			}),
			d.kind === "Schedule" && TextField(h, {
				key: "cron", label: "Cron, in UTC", value: d.cron, autoCapitalize: "none", description: "Minute, hour, day, month, weekday.",
				...(cronIssue === null ? {} : { error: cronIssue }), onChange: (cron) => set({ cron }), testID: "routine-cron",
			}),
			next !== undefined && h.text.key("next").style(s.hint).children(`${cronWords(d.cron)} · next ${relativeTime(new Date(next).toISOString(), now)}`),
			d.kind === "Event" && RadioGroup(h, { key: "event", label: "Event", value: d.on, options: HostEvent.literals.map((e) => ({ value: e, label: EVENT_WORDS[e] })), onChange: (on) => set({ on: Schema.is(HostEvent)(on) ? on : d.on }) }),
			d.kind === "Event" && d.on === "issue_labelled" && TextField(h, { key: "label", label: "Label", optional: true, description: "Any label when empty.", value: d.label, autoCapitalize: "none", onChange: (label) => set({ label }) }),
			...AgentFields(h, {
				// a routine runs on the first agent: it picks a model and effort only
				choice: { harness: "", model: d.model, effort: d.effort, fast: false }, list: models,
				picked: (field, value) => field === "model" ? set({ model: value, effort: tuned(models, value, d.effort, false).effort }) : field === "effort" && Schema.is(Effort)(value) ? set({ effort: value }) : set({}),
				toggledFast: () => set({}),
				only: ["model", "effort"],
			}),
			Switch(h, { key: "reuse", checked: d.reuse, label: "Reuse its last workspace", description: "While that one is idle, instead of a new branch each run.", onToggle: (reuse) => set({ reuse }) }),
			problem !== null && h.text.key("problem").style(s.error).prop("accessibilityLiveRegion", "polite").children(problem),
		],
		footer: [
			Button(h, { label: d.id === "" ? "Make routine" : "Save routine", tone: "accent", busy: saving, busyLabel: "Saving…", onPress: RoutinesMessage.PressedSave(), testID: "routine-save" }),
		],
	})
}
