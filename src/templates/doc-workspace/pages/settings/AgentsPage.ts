import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AgentEditor } from "../../../../AgentEditor.ts"
import { AgentList, AgentRow } from "../../../../AgentList.ts"
import { Approval } from "../../../../Approval.ts"
import { Button } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { personaFor } from "../../../../domain/Persona.ts"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../States.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { RunHistory } from "../../../../Runs.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { AgentChange, agentEditorProps, type CustomAgent, levelChoices, live, runApproval, runSummary, nextLabel, whenOf } from "../../domain/Agents.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { ChangeAgent, GetSettings } from "../../queries/Settings.ts"
import { DocsLive } from "../../services/Docs.ts"

// The settings' Agents tab (`/settings/agents`): agents that do a job in the workspace on their own,
// when run, on a schedule, or when a page is added under one they watch. The list opens one agent's
// settings (the kit's agent settings form), its runs, and any write a run waits on you to allow.

const AgentsMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	Opened: { agent: Schema.NullOr(Schema.String) },
	ClickedNew: {},
	ClosedNew: {},
	TypedNew: { field: Schema.Literals(["name", "instructions"]), value: Schema.String },
	SubmittedNew: {},
	Requested: { request: Schema.String, change: AgentChange },
	Settled: { request: Schema.String, made: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	ClickedShare: {},
	ClosedShare: {},
	PickedShare: { field: Schema.Literals(["page", "level"]), value: Schema.String },
	SubmittedShare: {},
})
type AgentsMessage = typeof AgentsMessage.Type

const styles = stylex.create({
	contents: { display: "contents" },
	// as wide as the settings form under it
	head: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", maxWidth: 720 },
	grow: { flexGrow: 1 },
	column: { maxWidth: 720 },
	fields: { display: "grid", gap: space.md },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	refused: { margin: 0, fontSize: font.sm, color: color.danger },
})

/** A change to an agent, answered under `request` once it settles. */
const changed = (request: string, change: AgentChange) =>
	ChangeAgent.make({ change }).pipe(Command.match({
		onSuccess: (made) => AgentsMessage.Settled({ request, made }),
		onFailure: ({ reason }) => AgentsMessage.Refused({ request, reason }),
	}))

const ask = (request: string, change: AgentChange) => AgentsMessage.Requested({ request, change })

export const AgentsPageNoDeps = Html.component({
	name: "DocAgents",
	props: Schema.Struct({}),
	model: Schema.Struct({
		open: Schema.NullOr(Schema.String),
		creating: Schema.Boolean,
		name: Schema.String,
		instructions: Schema.String,
		sharing: Schema.Boolean,
		sharePage: Schema.String,
		shareLevel: Schema.String,
		outcome: Schema.NullOr(Outcome),
	}),
	message: AgentsMessage,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, creating: false, sharing: false, outcome: null }),
}).make({
	init: () => ({ open: null, creating: false, name: "", instructions: "", sharing: false, sharePage: "", shareLevel: "view", outcome: null }),
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		Opened: ($, { agent }) => $.evolve({ open: agent, outcome: null }),
		ClickedNew: ($) => $.evolve({ creating: true, name: "", instructions: "", outcome: null }),
		ClosedNew: ($) => $.evolve({ creating: false }),
		TypedNew: ($, { field, value }) => $.evolve(field === "name" ? { name: value } : { instructions: value }),
		SubmittedNew: ($) =>
			$.model.name.trim() === ""
				? $.evolve({ outcome: refused("create", "Give the agent a name.") })
				: $.evolve({ outcome: pending("create") }).run(changed("create", { _tag: "Create", name: $.model.name, instructions: $.model.instructions })),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request, made }) => {
			if (request === "create") return $.evolve({ creating: false, outcome: null, open: made })
			if (request === "delete") return $.evolve({ open: null, outcome: null })
			if (request === "knowledge") return $.evolve({ sharing: false, outcome: accepted(request) })
			return $.evolve({ outcome: accepted(request) })
		},
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedShare: ($) => $.evolve({ sharing: true, sharePage: "", shareLevel: "view", outcome: null }),
		ClosedShare: ($) => $.evolve({ sharing: false }),
		PickedShare: ($, { field, value }) => $.evolve(field === "page" ? { sharePage: value } : { shareLevel: value }),
		SubmittedShare: ($) => {
			const id = $.model.open
			if (id === null) return $.model
			if ($.model.sharePage === "") return $.evolve({ outcome: refused("knowledge", "Pick a page to share.") })
			const level = $.model.shareLevel === "edit" || $.model.shareLevel === "comment" ? $.model.shareLevel : "view"
			return $.evolve({ outcome: pending("knowledge") }).run(changed("knowledge", { _tag: "Share", id, page: $.model.sharePage, level }))
		},
	},
	view: (h, model) => {
		const outcome = model.outcome
		const refusal = (request: string) => outcome?._tag === "Refused" && outcome.request === request ? h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(outcome.reason) : null
		// a wrapper the layout ignores: a query's view may be nothing
		return h.div.attrs(sx(styles.contents)).children(QueryView(h, h.queries.settings, {
			label: "Loading agents",
			loading: () => SkeletonList(h, { label: "Loading agents", shape: "rows", count: 3 }),
			copy: { Unreachable: "Couldn’t load agents." },
			retry: AgentsMessage.ClickedRetry(),
			ready: ({ agents, runs, shareable }) => {
				const titleOf = (page: string) => shareable.find((p) => p.id === page)?.title ?? ""
				const open: CustomAgent | undefined = agents.find((a) => a.id === model.open)
				const newDialog = Dialog(h, {
					key: "new-agent",
					open: model.creating,
					onOpenChange: (open) => (open ? undefined : AgentsMessage.ClosedNew()),
					title: "New agent",
					description: "It opens only the pages you share with it, and asks before it writes.",
					onSubmit: AgentsMessage.SubmittedNew(),
					children: DialogBody(h, [h.div.attrs(sx(styles.fields)).children(
						FormField(h, { id: "agent-name", label: "Name", required: true, reserveError: false }, (attrs) =>
							Input(h).attrs({ ...attrs, value: model.name, placeholder: "Weekly digest", autocomplete: "off" }).on("input", ({ value }) => AgentsMessage.TypedNew({ field: "name", value }))),
						FormField(h, { id: "agent-instructions", label: "Instructions", description: "The job, as you'd tell a teammate. You can change it later." }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "5", value: model.instructions, placeholder: "Every week, summarize what changed in the pages you can open." }).on("input", ({ value }) => AgentsMessage.TypedNew({ field: "instructions", value }))),
						refusal("create"),
					)]),
					footer: [
						Button(h).attrs({ type: "button" }).on("click", AgentsMessage.ClosedNew()).children("Cancel"),
						Button(h, { tone: "primary" }).attrs({ type: "submit" }).disabled(outcome?._tag === "Pending").children(outcome?._tag === "Pending" && outcome.request === "create" ? "Creating…" : "Create agent"),
					],
				})
				if (open === undefined) {
					return SettingsBody(h, { title: "Agents", headingLevel: 1, lead: "An agent does a job in the workspace on its own: when you run it, on a schedule, or when a page is added under one it watches.", children: [
						SettingsSection(h, {
							title: "Your agents",
							aside: Button(h, { tone: "primary", size: "sm" }).on("click", AgentsMessage.ClickedNew()).children("New agent"),
							card: agents.length === 0 ? "padded" : "flush",
							children: agents.length === 0
								? EmptyState(h, { title: "No agents yet", hint: "Make one for a job you'd hand to a teammate.", density: "compact" })
								: AgentList(h, { label: "Agents", children: agents.map((a) => {
									const last = runs.find((r) => r.agent === a.id)
									return AgentRow(h, {
										key: a.id,
										name: a.name,
										persona: personaFor(a.id),
										state: a.paused ? "idle" : last?.stage === "waiting" ? "waiting" : last?.stage === "running" ? "working" : "idle",
										preview: [whenOf(a, titleOf), nextLabel(a, runs, timeZone), a.paused ? "Paused" : undefined, last?.stage === "waiting" ? "Needs you" : undefined].filter((x) => x !== undefined).join(" · "),
										lines: 1,
										onSelect: AgentsMessage.Opened({ agent: a.id }),
									})
								}) }),
						}),
						newDialog,
					] })
				}
				const mine = runs.filter((r) => r.agent === open.id)
				const running = mine.some((r) => live(r.stage))
				const waiting = mine.flatMap((r) => {
					const approval = runApproval(r, open)
					return approval === null ? [] : [approval]
				})
				const editorOutcome = outcome !== null && ["save", "choice", "knowledge", "delete"].includes(outcome.request) ? outcome : null
				const shareChoices = shareable.filter((p) => !open.pages.some((o) => o.page === p.id))
				return SettingsBody(h, { title: "Agents", headingLevel: 1, children: [
					h.div.key("head").attrs(sx(styles.head)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", AgentsMessage.Opened({ agent: null })).children("‹ All agents"),
						h.span.attrs(sx(styles.grow)),
						Button(h, { size: "sm" }).on("click", ask("pause", { _tag: "Pause", id: open.id, paused: !open.paused })).children(open.paused ? "Resume" : "Pause"),
						Button(h, { size: "sm", tone: "primary" }).disabled(open.paused || running || (outcome?._tag === "Pending" && outcome.request === "run")).on("click", ask("run", { _tag: "Run", id: open.id })).children(outcome?._tag === "Pending" && outcome.request === "run" ? "Starting…" : "Run now"),
					),
					h.p.key("paused").attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(open.paused ? "Paused: nothing starts it until you resume it." : null),
					refusal("run"),
					refusal("pause"),
					...waiting.map((approval) => h.div.key(`wait-${approval.id}`).attrs(sx(styles.column)).children(Approval(h, {
						key: approval.id,
						props: { ...approval, outcome: outcome?.request === approval.id ? outcome : null },
						onEmit: { RequestedPick: ({ choice }) => ask(approval.id, { _tag: "Answer", run: approval.id, allow: choice === "allow" }) },
					}))),
					AgentEditor(h, {
						key: `agent-${open.id}`,
						props: agentEditorProps(open, shareable, editorOutcome),
						onEmit: only({
							RequestedSave: ({ id, name, instructions }) => ask("save", { _tag: "Setup", id, ...(name === undefined ? {} : { name }), ...(instructions === undefined ? {} : { instructions }) }),
							RequestedChoice: ({ id, choice, value }) => ask("choice", choice === "trigger"
								? { _tag: "Setup", id, trigger: value === "schedule" || value === "page_added" ? value : "manual" }
								: choice === "every" ? { _tag: "Setup", id, every: Number(value) } : { _tag: "Setup", id, watch: value }),
							RequestedAddKnowledge: () => AgentsMessage.ClickedShare(),
							RequestedRemoveKnowledge: ({ id, source }) => ask("knowledge", { _tag: "Share", id, page: source, level: "none" }),
							RequestedDelete: ({ id }) => ask("delete", { _tag: "Delete", id }),
						}),
					}),
					h.div.key("runs").attrs(sx(styles.column)).children(RunHistory(h, {
							key: `runs-${open.id}`,
							props: { label: "Runs", runs: mine.map((r) => runSummary(r, titleOf)), status: "ready", timeZone, filters: false, hideColumns: ["trigger", "duration", "cost"], empty: { title: "No runs yet", hint: "Run now starts one." } },
							onEmit: only({ RequestedStop: ({ id }) => ask("stop", { _tag: "Stop", run: id }) }),
						})),
					Dialog(h, {
						key: "share",
						open: model.sharing,
						onOpenChange: (open) => (open ? undefined : AgentsMessage.ClosedShare()),
						title: "Share a page",
						description: `${open.name} opens it as its own member of the workspace, and its subpages with it.`,
						onSubmit: AgentsMessage.SubmittedShare(),
						children: DialogBody(h, [h.div.attrs(sx(styles.fields)).children(
							FormField(h, { id: "share-page", label: "Page" }, (attrs) =>
								Select(h).attrs(attrs).value(model.sharePage).on("change", ({ value }) => AgentsMessage.PickedShare({ field: "page", value })).children(
									h.option.key("").attrs({ value: "" }).children("Pick a page"),
									...shareChoices.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(p.title)),
								)),
							FormField(h, { id: "share-level", label: "Access" }, (attrs) =>
								Select(h).attrs(attrs).value(model.shareLevel).on("change", ({ value }) => AgentsMessage.PickedShare({ field: "level", value })).children(
									...levelChoices.map((l) => h.option.key(l.value).attrs({ value: l.value }).children(l.label)),
								)),
							refusal("knowledge"),
						)]),
						footer: [
							Button(h).attrs({ type: "button" }).on("click", AgentsMessage.ClosedShare()).children("Cancel"),
							Button(h, { tone: "primary" }).attrs({ type: "submit" }).children("Share"),
						],
					}),
				] })
			},
		}))
	},
})

export const AgentsPage = AgentsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeAgent.layer).pipe(Layer.provide(DocsLive))))
