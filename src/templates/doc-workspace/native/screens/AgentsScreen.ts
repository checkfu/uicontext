import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { personaFor } from "../../../../domain/Persona.ts"
import { only } from "../../../../Emit.ts"
import { AgentEditor } from "../../../../native/AgentEditor.ts"
import { AgentList, AgentRow } from "../../../../native/AgentList.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { timeZone } from "../../../shared/clock.ts"
import { AgentChange, agentEditorProps, causeOf, type CustomAgent, levelChoices, live, runApproval, nextLabel, whenOf } from "../../domain/Agents.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { ChangeAgent, GetSettings } from "../../queries/Settings.ts"

// Custom agents on a phone, the browser's Settings > Agents (../../pages/settings/AgentsPage.ts): the
// list, then one agent's settings with Run now and Pause, the writes its runs wait on, and its runs.
// New agent and Share a page open sheets.

const AgentsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Opened: { agent: Schema.NullOr(Schema.String) },
	PressedNew: {},
	ClosedNew: {},
	TypedNew: { field: Schema.Literals(["name", "instructions"]), value: Schema.String },
	PressedCreate: {},
	Requested: { request: Schema.String, change: AgentChange },
	Settled: { request: Schema.String, made: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	PressedShare: {},
	ClosedShare: {},
	PickedShare: { field: Schema.Literals(["page", "level"]), value: Schema.String },
	PressedShareDone: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	stack: { gap: t.space.xxl },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, alignItems: "center" },
	note: { ...t.type.meta, color: t.color.muted },
	refused: { ...t.type.meta, color: t.color.danger },
	form: { gap: t.space.lg },
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	label: { ...t.type.control, color: t.color.fg },
	run: { gap: t.space.xs, paddingVertical: t.space.md, paddingHorizontal: t.space.lg },
	runHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	runTitle: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.lg },
} as const))

const noGlyph = { _tag: "Text", text: "" } as const
const runTone = { running: "info", waiting: "warning", done: "success", failed: "danger", stopped: "neutral" } as const
const runWords = { running: "Running", waiting: "Needs you", done: "Done", failed: "Failed", stopped: "Stopped" } as const

const changed = (request: string, change: AgentChange) =>
	ChangeAgent.make({ change }).pipe(Command.match({
		onSuccess: (made) => AgentsMessage.Settled({ request, made }),
		onFailure: ({ reason }) => AgentsMessage.Refused({ request, reason }),
	}))

const ask = (request: string, change: AgentChange) => AgentsMessage.Requested({ request, change })

export const AgentsScreen = Native.component({
	name: "DocAgentsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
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
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ open: null, creating: false, name: "", instructions: "", sharing: false, sharePage: "", shareLevel: "view", outcome: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		Opened: ($, { agent }) => $.evolve({ open: agent, outcome: null }),
		PressedNew: ($) => $.evolve({ creating: true, name: "", instructions: "", outcome: null }),
		ClosedNew: ($) => $.evolve({ creating: false }),
		TypedNew: ($, { field, value }) => $.evolve(field === "name" ? { name: value } : { instructions: value }),
		PressedCreate: ($) =>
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
		PressedShare: ($) => $.evolve({ sharing: true, sharePage: "", shareLevel: "view", outcome: null }),
		ClosedShare: ($) => $.evolve({ sharing: false }),
		PickedShare: ($, { field, value }) => $.evolve(field === "page" ? { sharePage: value } : { shareLevel: value }),
		PressedShareDone: ($) => {
			const id = $.model.open
			if (id === null) return $.model
			if ($.model.sharePage === "") return $.evolve({ outcome: refused("knowledge", "Pick a page to share.") })
			const level = $.model.shareLevel === "edit" || $.model.shareLevel === "comment" ? $.model.shareLevel : "view"
			return $.evolve({ outcome: pending("knowledge") }).run(changed("knowledge", { _tag: "Share", id, page: $.model.sharePage, level }))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.settings
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading agents", fill: true, retry: AgentsMessage.PressedRetry(), ready: () => null }))
		}
		const { agents, runs, shareable } = result.value
		const outcome = model.outcome
		const busy = (request: string) => outcome?._tag === "Pending" && outcome.request === request
		const refusal = (request: string) => outcome?._tag === "Refused" && outcome.request === request ? h.text.key(`refused-${request}`).style(s.refused).prop("role", "alert").children(outcome.reason) : null
		const titleOf = (page: string) => shareable.find((p) => p.id === page)?.title ?? ""
		const open: CustomAgent | undefined = agents.find((a) => a.id === model.open)

		const newSheet = Sheet(h, {
			key: "new-agent",
			open: model.creating,
			title: "New agent",
			description: "It opens only the pages you share with it, and asks before it writes.",
			onOpenChange: (open) => (open ? undefined : AgentsMessage.ClosedNew()),
			children: h.view.style(s.form).children(
				TextField(h, { key: "new-name", label: "Name", value: model.name, required: true, placeholder: "Weekly digest", autoFocus: true, onChange: (value) => AgentsMessage.TypedNew({ field: "name", value }), testID: "new-agent-name" }),
				TextField(h, { key: "new-instructions", label: "Instructions", value: model.instructions, multiline: true, description: "The job, as you'd tell a teammate.", onChange: (value) => AgentsMessage.TypedNew({ field: "instructions", value }), testID: "new-agent-instructions" }),
				refusal("create"),
				Button(h, { label: "Create agent", tone: "primary", busy: busy("create"), busyLabel: "Creating…", onPress: AgentsMessage.PressedCreate(), testID: "new-agent-create" }),
			),
		})

		if (open === undefined) {
			return h.view.style(s.screen).prop("testID", "agents").children(SettingsBody(h, {
				title: "Agents",
				titleInBar: true,
				page: h.props.page,
				lead: "Agents do a job on their own: when you run them, on a schedule, or when a page is added under one they watch.",
				children: [
					SettingsSection(h, {
						title: "Your agents",
						aside: Button(h, { label: "New", size: "sm", tone: "primary", onPress: AgentsMessage.PressedNew(), testID: "agents-new" }),
						card: false,
						children: agents.length === 0
							? EmptyState(h, { title: "No agents yet", hint: "Make one for a job you'd hand to a teammate.", density: "compact" })
							: AgentList(h, { label: "Agents" }, agents.map((a, i) => {
								const last = runs.find((r) => r.agent === a.id)
								return AgentRow(h, {
									key: a.id,
									name: a.name,
									persona: personaFor(a.id),
									state: a.paused ? "idle" : last?.stage === "waiting" ? "waiting" : last?.stage === "running" ? "working" : "idle",
									preview: [whenOf(a, titleOf), nextLabel(a, runs, timeZone), a.paused ? "Paused" : undefined, last?.stage === "waiting" ? "Needs you" : undefined].filter((x) => x !== undefined).join(" · "),
									onSelect: AgentsMessage.Opened({ agent: a.id }),
									last: i === agents.length - 1,
								})
							})),
					}),
					newSheet,
				],
			}))
		}

		const mine = runs.filter((r) => r.agent === open.id)
		const running = mine.some((r) => live(r.stage))
		const editorOutcome = outcome !== null && ["save", "choice", "knowledge", "delete"].includes(outcome.request) ? outcome : null
		const shareChoices = shareable.filter((p) => !open.pages.some((o) => o.page === p.id))
		return h.view.style(s.screen).prop("testID", `agent-${open.id}`).children(SettingsBody(h, {
			title: "Agent",
			titleInBar: true,
			page: h.props.page,
			children: h.view.style(s.stack).children(
				h.view.key("actions").style(s.actions).children(
					Button(h, { label: "All agents", size: "sm", emphasis: "ghost", onPress: AgentsMessage.Opened({ agent: null }), testID: "agents-back" }),
					Button(h, { label: open.paused ? "Resume" : "Pause", size: "sm", busy: busy("pause"), onPress: ask("pause", { _tag: "Pause", id: open.id, paused: !open.paused }), testID: "agent-pause" }),
					Button(h, { label: "Run now", size: "sm", tone: "primary", busy: busy("run"), busyLabel: "Starting…", disabled: open.paused || running, onPress: ask("run", { _tag: "Run", id: open.id }), testID: "agent-run" }),
				),
				open.paused && h.text.key("paused").style(s.note).prop("role", "status").children("Paused: nothing starts it until you resume it."),
				refusal("run"),
				refusal("pause"),
				...mine.flatMap((r) => {
					const approval = runApproval(r, open)
					return approval === null ? [] : [h.view.key(`wait-${r.id}`).children(Approval(h, {
						key: r.id,
						props: { ...approval, outcome: outcome?.request === r.id ? outcome : null },
						onEmit: { RequestedPick: ({ choice }) => ask(r.id, { _tag: "Answer", run: r.id, allow: choice === "allow" }) },
					}))]
				}),
				AgentEditor(h, {
					key: `editor-${open.id}`,
					props: agentEditorProps(open, shareable, editorOutcome),
					onEmit: only({
						RequestedSave: ({ id, name, instructions }) => ask("save", { _tag: "Setup", id, ...(name === undefined ? {} : { name }), ...(instructions === undefined ? {} : { instructions }) }),
						RequestedChoice: ({ id, choice, value }) => ask("choice", choice === "trigger"
							? { _tag: "Setup", id, trigger: value === "schedule" || value === "page_added" ? value : "manual" }
							: choice === "every" ? { _tag: "Setup", id, every: Number(value) } : { _tag: "Setup", id, watch: value }),
						RequestedAddKnowledge: () => AgentsMessage.PressedShare(),
						RequestedRemoveKnowledge: ({ id, source }) => ask("knowledge", { _tag: "Share", id, page: source, level: "none" }),
						RequestedDelete: ({ id }) => ask("delete", { _tag: "Delete", id }),
					}),
				}),
				SettingsSection(h, {
					title: "Runs",
					card: "flush",
					children: mine.length === 0
						? h.text.style(s.empty).children("No runs yet. Run now starts one.")
						: h.view.children(mine.map((r, i) =>
							h.view.key(r.id).style(s.run).prop("testID", `run-${r.id}`).children(
								h.view.style(s.runHead).children(
									h.text.style(s.runTitle).prop("numberOfLines", 1).children(r.page === "" ? causeOf(r) : `${causeOf(r)}: ${titleOf(r.page) || "a page"}`),
									StatusBadge(h, { tone: runTone[r.stage], label: runWords[r.stage] }),
								),
								h.text.style(s.note).children(`v${r.version + 1} · ${r.note}`),
								live(r.stage) && h.view.style(s.actions).children(Button(h, { label: "Stop", size: "sm", emphasis: "ghost", tone: "danger", onPress: ask("stop", { _tag: "Stop", run: r.id }) })),
								i < mine.length - 1 && RowSeparator(h, { inset: themeOf(h).space.lg }),
							))),
				}),
				Sheet(h, {
					key: "share",
					open: model.sharing,
					title: "Share a page",
					description: `${open.name} opens it as its own member of the workspace.`,
					onOpenChange: (open) => (open ? undefined : AgentsMessage.ClosedShare()),
					children: h.view.style(s.form).children(
						h.text.style(s.label).children("Page"),
						h.view.style(s.control).children(Combobox(h, {
							key: "share-page",
							props: {
								name: "Page",
								options: shareChoices.map((p) => ({ value: p.id, label: p.title, glyph: noGlyph })),
								selected: model.sharePage,
								empty: { value: "", label: "Pick a page", glyph: noGlyph },
							},
							onEmit: { RequestedChange: ({ value }) => AgentsMessage.PickedShare({ field: "page", value }) },
						})),
						SegmentedControl(h, { key: "share-level", label: "Access", value: model.shareLevel, fullWidth: true, options: levelChoices.map((l) => ({ value: l.value, label: l.label })), onChange: (value) => AgentsMessage.PickedShare({ field: "level", value }), testID: "share-level" }),
						refusal("knowledge"),
						Button(h, { label: "Share", tone: "primary", busy: busy("knowledge"), busyLabel: "Sharing…", onPress: AgentsMessage.PressedShareDone(), testID: "share-done" }),
					),
				}),
			),
		}))
	},
})
