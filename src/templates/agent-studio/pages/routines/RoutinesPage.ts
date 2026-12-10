import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button, buttonStyle } from "../../../../Button.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { RoutineCard, type RoutineResult } from "../../../../Routine.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { localeSource } from "../../../../Locale.ts"
import { only } from "../../../../Emit.ts"
import type { Outcome } from "../../../../domain/Outcome.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { cronProblem, cronWords, nextCrons } from "../../../../domain/Cron.ts"
import { CAUSE_WORDS, draftOf, draftProblem, emptyDraft, EVENT_WORDS, HostEvent, mayChange, mayStop, MAX_NAME, MAX_PROMPT, nextRunOf, OFF_WORDS, type Routine, RoutineAct, RoutineDraft, type RoutineRun, RUN_WORDS, runningOf, SCHEDULE_PRESETS, triggerWords } from "../../domain/Routine.ts"
import { Effort, effortName, me, type ModelInfo, models as sampleModels } from "../../domain/Workspace.ts"
import { effortsOf, tuned } from "../../../../domain/AgentDefault.ts"
import { ActOnRoutine, GetRoutines, SaveRoutine } from "../../queries/GetRoutines.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { workspaceHref } from "../../routes.ts"
import { WorkspacesLive } from "../../services/Workspaces.ts"

// `/routines`: prompts an agent runs on a schedule (cron, UTC) or when something happens on the code
// host, each run a workspace of its own, as the person who made the routine. Make one, change it, run
// it now, turn it off and on, delete it; read each run, where it ran and why one was refused.

const Field = Schema.Literals(["name", "repo", "prompt", "kind", "cron", "on", "label", "model", "effort"])

const RoutinesPageMessage = UiSchema.TaggedEnum({
	ClickedNew: {},
	ClickedEdit: { id: Schema.String },
	EditedDraft: { field: Field, value: Schema.String },
	ToggledReuse: { on: Schema.Boolean },
	PickedSavedPrompt: { name: Schema.String },
	SubmittedDraft: {},
	ClickedCancel: {},
	Saved: { name: Schema.String },
	SaveRefused: { reason: Schema.String },
	RequestedAct: { id: Schema.String, act: RoutineAct },
	Acted: { id: Schema.String, act: RoutineAct },
	ActRefused: { id: Schema.String, act: RoutineAct, reason: Schema.String },
	ToggledHistory: { id: Schema.String },
})
type Msg = typeof RoutinesPageMessage.Type

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xl, inlineSize: "100%", maxInlineSize: 820, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 639px)": space.lg } },
	// the page's header row over its scrolling body, as every page in the app heads itself
	bar: {
		position: "sticky", insetBlockStart: 0, zIndex: 1, display: "flex", alignItems: "center", gap: space.md, flexShrink: 0, minBlockSize: density.header, boxSizing: "border-box",
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.xs, backgroundColor: color.panel,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	title: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	copy: { margin: 0, fontSize: font.sm, color: color.muted, maxInlineSize: "62ch" },
	// rows divided by hairlines, not cards
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	item: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, paddingBlockEnd: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	more: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm },
	meta: { margin: 0, fontSize: font.xs, color: color.muted, minWidth: 0, overflowWrap: "anywhere" },
	grow: { flexGrow: 1, flexBasis: { default: "auto", "@container (max-width: 559px)": "100%" } },
	form: { display: "flex", flexDirection: "column", gap: space.lg, padding: { default: space.xl, "@container (max-width: 639px)": space.lg }, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.raised },
	formTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	pair: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 559px)": "minmax(0, 1fr)" }, gap: space.md },
	mono: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", direction: "ltr" },
	next: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	actions: { display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: space.sm },
	runs: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	run: { display: "grid", gridTemplateColumns: { default: "6.5rem minmax(0, 1fr) auto", "@container (max-width: 559px)": "minmax(0, 1fr) auto" }, alignItems: "baseline", columnGap: space.md, rowGap: space.xxs, paddingBlock: space.sm, paddingInline: space.md, fontSize: font.sm, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	runState: { fontWeight: weight.medium },
	failed: { color: color.danger },
	runWhy: { color: color.muted, minWidth: 0, overflowWrap: "anywhere", gridColumn: { default: "auto", "@container (max-width: 559px)": "1 / -1" } },
	when: { color: color.faint, fontSize: font.xs, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
})

const RoutinesPageProps = Schema.Struct({ now: Schema.String })

const Model = Schema.Struct({
	draft: Schema.NullOr(RoutineDraft),
	saving: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
	/** the last act's answer, per routine */
	acting: Schema.NullOr(Schema.Struct({ id: Schema.String, act: RoutineAct, refused: Schema.NullOr(Schema.String) })),
	open: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.String),
})
type Model = typeof Model.Type

const KIT_ACT = { run: "test", on: "resume", off: "pause", delete: "delete" } as const
const DONE: Record<RoutineAct, string> = { run: "Started. The run shows below in a moment.", on: "Turned on.", off: "Turned off.", delete: "Deleted." }

const outcomeOf = (m: Model, id: string): Outcome | null => {
	if (m.acting === null || m.acting.id !== id) return null
	const request = KIT_ACT[m.acting.act]
	return m.acting.refused === null ? { _tag: "Pending", request } : { _tag: "Refused", request, reason: m.acting.refused }
}

const resultOf = (run: RoutineRun): typeof RoutineResult.Type => ({
	id: run.id,
	at: run.at,
	status: run.state === "finished" ? "succeeded" : run.state,
	...(run.reason === undefined ? {} : { reason: run.reason }),
	...(run.workspace === undefined ? {} : { href: workspaceHref(run.workspace) }),
})

const act = (id: string, a: RoutineAct) => ActOnRoutine.make({ id, act: a }).pipe(Command.match({
	onSuccess: () => RoutinesPageMessage.Acted({ id, act: a }),
	onFailure: ({ reason }) => RoutinesPageMessage.ActRefused({ id, act: a, reason }),
}))

const RoutinesPageNoDeps = Html.component({
	name: "RoutinesPage",
	props: RoutinesPageProps,
	model: Model,
	message: RoutinesPageMessage,
	reads: { locale: localeSource },
	queries: {
		routines: { query: GetRoutines, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		models: { query: ListModels, args: () => ({}) },
	},
	restore: (m) => ({ ...m, saving: false, acting: null, notice: null }),
}).make({
	init: () => ({ draft: null, saving: false, problem: null, acting: null, open: null, notice: null }),
	update: {
		ClickedNew: ($) => {
			const repo = AsyncResult.getOrElse($.queries.repos, () => [])[0]?.id ?? ""
			const model = AsyncResult.getOrElse($.queries.models, () => [])[0]?.id ?? ""
			return $.evolve({ draft: emptyDraft(repo, model), problem: null, notice: null })
		},
		ClickedEdit: ($, { id }) => {
			const r = AsyncResult.getOrElse($.queries.routines, () => []).find((x) => x.id === id)
			return r === undefined ? $.model : $.evolve({ draft: draftOf(r), problem: null, notice: null })
		},
		EditedDraft: ($, { field, value }) => {
			const d = $.model.draft
			if (d === null) return $.model
			const next: RoutineDraft = field === "kind" ? { ...d, kind: value === "Event" ? "Event" : "Schedule" }
				: field === "on" ? { ...d, on: Schema.is(HostEvent)(value) ? value : d.on }
					: field === "effort" ? { ...d, effort: Schema.is(Effort)(value) ? value : d.effort }
						// a model that doesn't take the effort picked falls back to Default
						: field === "model" ? { ...d, model: value, effort: tuned(AsyncResult.getOrElse($.queries.models, () => sampleModels), value, d.effort, false).effort }
							: { ...d, [field]: value }
			return $.evolve({ draft: next, problem: null })
		},
		ToggledReuse: ($, { on }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, reuse: on } })),
		PickedSavedPrompt: ($, { name }) => {
			const d = $.model.draft
			const saved = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.prompts.find((p) => p.name === name) : undefined
			return d === null || saved === undefined ? $.model : $.evolve({ draft: { ...d, prompt: saved.body.replaceAll("$ARGUMENTS", "").trim() } })
		},
		SubmittedDraft: ($) => {
			const d = $.model.draft
			if (d === null || $.model.saving) return $.model
			const problem = draftProblem(d, Date.parse($.props.now))
			if (problem !== null) return $.evolve({ problem })
			return $.evolve({ saving: true, problem: null }).run(SaveRoutine.make({ draft: d }).pipe(Command.match({
				onSuccess: (r) => RoutinesPageMessage.Saved({ name: r.name }),
				onFailure: ({ reason }) => RoutinesPageMessage.SaveRefused({ reason }),
			})))
		},
		ClickedCancel: ($) => $.evolve({ draft: null, problem: null }),
		Saved: ($, { name }) => $.evolve({ draft: null, saving: false, notice: `Saved “${name}”.` }),
		SaveRefused: ($, { reason }) => $.evolve({ saving: false, problem: reason }),
		RequestedAct: ($, { id, act: a }) => $.evolve({ acting: { id, act: a, refused: null }, notice: null }).run(act(id, a)),
		Acted: ($, { act: a }) => $.evolve({ acting: null, notice: DONE[a] }),
		ActRefused: ($, { id, act: a, reason }) => $.evolve({ acting: { id, act: a, refused: reason } }),
		ToggledHistory: ($, { id }) => $.evolve({ open: $.model.open === id ? null : id }),
	},
	view: (h, model) => {
		const now = h.props.now
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const settings = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value : null
		const adminOn = (repo: string) => settings?.repos.find((r) => r.repo === repo)?.admin === true
		const repoName = (id: string) => repos.find((r) => r.id === id)?.name ?? id
		const ready = (routines: ReadonlyArray<Routine>) => h.div.attrs(sx(styles.body)).children(
			h.p.attrs(sx(styles.copy)).children("Prompts an agent runs on a schedule, or when something happens in a repository. Each run is a workspace, working as the person who made the routine."),
			model.draft !== null && model.draft.id === "" && form(h, model.draft, model, repos, settings?.prompts ?? [], AsyncResult.getOrElse(h.queries.models, () => []), now),
			routines.length === 0 && model.draft === null
				? EmptyState(h, {
					headingLevel: 2,
					title: "No routines yet",
					hint: repos.length === 0 ? "Connect a repository first." : "Make one to run an agent every morning, or whenever checks fail.",
				})
				: h.ul.attrs({ "aria-label": "Routines", ...sx(styles.list) }).children(routines.map((r) => {
					const owner = mayChange(r, me.id)
					const stopper = mayStop(r, me.id, adminOn(r.repo))
					const running = runningOf(r)
					const editing = model.draft !== null && model.draft.id === r.id
					return h.li.key(r.id).attrs(sx(styles.item)).children(
						editing
							? form(h, model.draft!, model, repos, settings?.prompts ?? [], AsyncResult.getOrElse(h.queries.models, () => []), now)
							: RoutineCard(h, {
								key: r.id,
								props: {
									id: r.id,
									agentId: `agent-studio-routine:${r.id}`,
									title: r.name,
									look: "row",
									trigger: r.trigger._tag === "Schedule"
										? { kind: "schedule", text: triggerWords(r.trigger), ...(triggerWords(r.trigger) === r.trigger.cron ? {} : { parsed: r.trigger.cron }) }
										: { kind: "event", text: triggerWords(r.trigger) },
									state: r.on ? "active" : "paused",
									stateLabel: running !== undefined ? "Running" : r.on ? "On" : "Off",
									...(r.on || r.offReason === undefined ? {} : { pausedReason: OFF_WORDS[r.offReason] }),
									...(r.trigger._tag === "Schedule" ? { nextRun: nextRunOf(r, now) } : {}),
									timeZone: "UTC",
									timeZones: ["UTC"],
									lastResults: r.runs.slice(0, 5).map(resultOf),
									can: [...(owner ? (running === undefined ? (["test", "resume"] as const) : (["resume"] as const)) : []), ...(stopper ? (["pause", "delete"] as const) : [])],
									labels: { test: "Run now", pause: "Turn off", resume: "Turn on" },
									...(owner || stopper ? {} : { readOnly: `Only ${r.ownerName} changes this routine. It runs as them.` }),
									outcome: outcomeOf(model, r.id),
								},
								onEmit: only({
									RequestedTest: ({ id }) => RoutinesPageMessage.RequestedAct({ id, act: "run" }),
									RequestedPause: ({ id }) => RoutinesPageMessage.RequestedAct({ id, act: "off" }),
									RequestedResume: ({ id }) => RoutinesPageMessage.RequestedAct({ id, act: "on" }),
									RequestedDelete: ({ id }) => RoutinesPageMessage.RequestedAct({ id, act: "delete" }),
								}),
							}),
						!editing && h.div.attrs(sx(styles.more)).children(
							h.p.attrs(sx(styles.meta, styles.grow)).children(`${repoName(r.repo)} · ${r.ownerName === me.name ? "you" : r.ownerName} · ${r.model} · ${r.effort} effort${r.reuse ? " · reuses its workspace" : ""}`),
							r.runs.length > 0 && h.button.attrs({ type: "button", "aria-expanded": model.open === r.id ? "true" : "false", "aria-controls": `runs-${r.id}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", RoutinesPageMessage.ToggledHistory({ id: r.id }))
								.children(model.open === r.id ? "Hide history" : `History · ${formatCount(r.runs.length, "run")}`),
							owner && model.draft === null && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", RoutinesPageMessage.ClickedEdit({ id: r.id }))
								.children("Edit"),
						),
						!editing && model.open === r.id && history(h, r, now),
					)
				})),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.meta) }).children(model.notice),
		)
		return h.div.attrs(sx(styles.page)).children(h.header.attrs(sx(styles.bar)).children(
			h.h1.attrs(sx(styles.title)).children("Routines"),
			model.draft === null && repos.length > 0 && Button(h, { size: "sm", tone: "primary", emphasis: "solid" }).on("click", RoutinesPageMessage.ClickedNew()).children("New routine"),
		), QueryView(h, h.queries.routines, {
			label: "Loading routines",
			loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading routines", shape: "block" })),
			copy: { Unreachable: "Couldn’t load the routines." },
			ready,
		}))
	},
})

const history = (h: Html.H<Msg>, r: Routine, now: string) =>
	h.ul.attrs({ id: `runs-${r.id}`, "aria-label": `Runs of ${r.name}`, ...sx(styles.runs) }).children(r.runs.map((run) => h.li.key(run.id).attrs(sx(styles.run)).children(
		h.span.attrs(sx(styles.runState, (run.state === "failed" || run.state === "refused") && styles.failed)).children(RUN_WORDS[run.state]),
		h.span.attrs(sx(styles.runWhy)).children(
			CAUSE_WORDS[run.cause],
			run.reason === undefined ? "" : ` · ${run.reason}`,
			run.workspace !== undefined && " · ",
			run.workspace !== undefined && h.a.attrs({ href: workspaceHref(run.workspace) }).children("Open workspace"),
		),
		h.time.attrs({ datetime: run.at, title: run.at, ...sx(styles.when) }).children(relativeTime(run.at, now)),
	)))

const form = (
	h: Html.H<Msg>,
	d: RoutineDraft,
	model: Model,
	repos: ReadonlyArray<{ readonly id: string; readonly name: string }>,
	prompts: ReadonlyArray<{ readonly name: string }>,
	models: ReadonlyArray<ModelInfo>,
	now: string,
) => {
	const edit = (field: typeof Field.Type) => ({ value }: { readonly value: string }) => RoutinesPageMessage.EditedDraft({ field, value })
	const preset = SCHEDULE_PRESETS.find((p) => p.cron === d.cron.trim())?.cron ?? ""
	const cronIssue = d.kind === "Schedule" && d.cron.trim() !== "" ? cronProblem(d.cron, Date.parse(now)) : null
	const next = d.kind === "Schedule" && cronIssue === null ? nextCrons(d.cron, Date.parse(now), 1)[0] : undefined
	return h.form.attrs({ "aria-label": d.id === "" ? "New routine" : `Edit ${d.name}`, novalidate: "", ...sx(styles.form) })
		.on("submit", RoutinesPageMessage.SubmittedDraft(), { preventDefault: true })
		.children(
			h.h2.attrs(sx(styles.formTitle)).children(d.id === "" ? "New routine" : "Edit routine"),
			h.div.attrs(sx(styles.pair)).children(
				FormField(h, { id: "routine-name", label: "Name" }, (attrs) =>
					Input(h).attrs({ ...attrs, maxlength: String(MAX_NAME), placeholder: "Morning triage", autocomplete: "off" }).value(d.name).on("input", edit("name"))),
				FormField(h, { id: "routine-repo", label: "Repository", ...(d.id === "" ? {} : { description: "A routine stays on its repository." }) }, (attrs) =>
					Select(h).attrs(attrs).disabled(d.id !== "").on("change", edit("repo")).children(
						repos.map((r) => h.option.key(r.id).attrs({ value: r.id, selected: r.id === d.repo ? "" : undefined }).children(r.name)))),
			),
			prompts.length > 0 && FormField(h, { id: "routine-saved", label: "Start from a saved prompt", optional: true }, (attrs) =>
				Select(h).attrs(attrs).on("change", ({ value }) => RoutinesPageMessage.PickedSavedPrompt({ name: value })).children(
					h.option.key("").attrs({ value: "", selected: "" }).children("Pick one to copy its words"),
					...prompts.map((p) => h.option.key(p.name).attrs({ value: p.name }).children(`/${p.name}`)))),
			FormField(h, { id: "routine-prompt", label: "Prompt", description: "What the agent does on every run." }, (attrs) =>
				Textarea(h).attrs({ ...attrs, rows: "5", maxlength: String(MAX_PROMPT), placeholder: "Read the issues opened since yesterday and label each one." }).value(d.prompt).on("input", edit("prompt"))),
			h.div.attrs(sx(styles.pair)).children(
				FormField(h, { id: "routine-kind", label: "Runs" }, (attrs) =>
					Select(h).attrs(attrs).on("change", edit("kind")).children(
						h.option.key("Schedule").attrs({ value: "Schedule", selected: d.kind === "Schedule" ? "" : undefined }).children("On a schedule"),
						h.option.key("Event").attrs({ value: "Event", selected: d.kind === "Event" ? "" : undefined }).children("When something happens"))),
				d.kind === "Schedule"
					? FormField(h, { id: "routine-preset", label: "Schedule" }, (attrs) =>
						Select(h).attrs(attrs).on("change", ({ value }) => (value === "" ? RoutinesPageMessage.EditedDraft({ field: "cron", value: d.cron }) : RoutinesPageMessage.EditedDraft({ field: "cron", value }))).children(
							...SCHEDULE_PRESETS.map((p) => h.option.key(p.cron).attrs({ value: p.cron, selected: p.cron === preset ? "" : undefined }).children(p.label)),
							h.option.key("custom").attrs({ value: "", selected: preset === "" ? "" : undefined }).children("Custom")))
					: FormField(h, { id: "routine-event", label: "Event" }, (attrs) =>
						Select(h).attrs(attrs).on("change", edit("on")).children(
							HostEvent.literals.map((e) => h.option.key(e).attrs({ value: e, selected: e === d.on ? "" : undefined }).children(EVENT_WORDS[e])))),
			),
			d.kind === "Schedule" && FormField(h, {
				id: "routine-cron",
				label: "Cron, in UTC",
				description: "Minute, hour, day, month, weekday.",
				...(cronIssue === null ? {} : { error: cronIssue }),
			}, (attrs) => Input(h, { style: styles.mono }).attrs({ ...attrs, spellcheck: "false", autocomplete: "off", maxlength: "120" }).value(d.cron).on("input", edit("cron"))),
			next !== undefined && h.p.attrs(sx(styles.next)).children(`${cronWords(d.cron)} · next ${new Date(next).toISOString().slice(0, 16).replace("T", " ")} UTC`),
			d.kind === "Event" && d.on === "issue_labelled" && FormField(h, { id: "routine-label", label: "Label", optional: true, description: "Any label when empty." }, (attrs) =>
				Input(h).attrs({ ...attrs, maxlength: "60", placeholder: "bug" }).value(d.label).on("input", edit("label"))),
			h.div.attrs(sx(styles.pair)).children(
				FormField(h, { id: "routine-model", label: "Model" }, (attrs) =>
					Select(h).attrs(attrs).on("change", edit("model")).children(
						models.map((m) => h.option.key(m.id).attrs({ value: m.id, selected: m.id === d.model ? "" : undefined }).children(m.name)))),
				effortsOf(models, d.model).length > 1 && FormField(h, { id: "routine-effort", label: "Effort" }, (attrs) =>
					Select(h).attrs(attrs).on("change", edit("effort")).children(
						effortsOf(models, d.model).map((e) => h.option.key(e).attrs({ value: e, selected: e === d.effort ? "" : undefined }).children(effortName[e])))),
			),
			Checkbox(h, { checked: d.reuse, label: "Run in its last workspace while that one is idle", onToggle: (on) => RoutinesPageMessage.ToggledReuse({ on }) }),
			h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.error) }).children(model.problem),
			h.div.attrs(sx(styles.actions)).children(
				Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button" }).on("click", RoutinesPageMessage.ClickedCancel()).children("Cancel"),
				Button(h, { size: "sm", tone: "primary", emphasis: "solid" }).attrs({ type: "submit" }).disabled(model.saving).children(model.saving ? "Saving…" : d.id === "" ? "Make routine" : "Save routine"),
			),
		)
}

/** The routines page, reading and writing through `Workspaces`. */
export const RoutinesPage = RoutinesPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetRoutines.layer, ListRepos.layer, GetSettings.layer, ListModels.layer, SaveRoutine.layer, ActOnRoutine.layer).pipe(Layer.provide(WorkspacesLive))))
