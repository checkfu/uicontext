import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Layer } from "effect"
import { personaFor } from "../../../../domain/Persona.ts"
import { only } from "../../../../Emit.ts"
import { AgentEditor } from "../../../../native/AgentEditor.ts"
import { AgentList, AgentRow } from "../../../../native/AgentList.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RunHistory } from "../../../../native/RunHistory.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { timeZone } from "../../../shared/clock.ts"
import { loopEditorProps, runSummary, triggerText } from "../../domain/Loops.ts"
import { personName } from "../../domain/Workspace.ts"
import { ask, LoopsLogic, LoopsMessage } from "../../loops.ts"
import { ChangeLoop, ListLoops } from "../../queries/Loops.ts"
import { LoopsLive } from "../../services/Loops.ts"

// Loops on a phone: the browser's (../../loops.ts) with the kit's phone pieces. The list, then one
// loop in the settings form with Pause, Run now and its runs; New loop in a sheet.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	stack: { gap: t.space.xxl },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, alignItems: "center" },
	note: { ...t.type.meta, color: t.color.muted },
	refused: { ...t.type.meta, color: t.color.danger },
	form: { gap: t.space.lg },
} as const))

const LoopsScreenNoDeps = Native.component(LoopsLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.loops
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading loops", fill: true, retry: LoopsMessage.PressedRetry(), ready: () => null }))
		const { loops, runs } = result.value
		const outcome = model.outcome
		const busy = (request: string) => outcome?._tag === "Pending" && outcome.request === request
		const refusal = (request: string) => outcome?._tag === "Refused" && outcome.request === request ? h.text.key(`refused-${request}`).style(s.refused).prop("role", "alert").children(outcome.reason) : null
		const open = loops.find((l) => l.id === model.open)
		if (open === undefined) {
			return h.view.style(s.screen).prop("testID", "loops").children(SettingsBody(h, {
				title: "Loops",
				titleInBar: true,
				page: h.props.page,
				lead: "A loop is an agent that works on its own: on a schedule, or when an issue, a project or a cycle changes.",
				children: [
					SettingsSection(h, {
						title: "Your loops",
						aside: Button(h, { label: "New", size: "sm", tone: "primary", onPress: LoopsMessage.PressedNew({ open: true }), testID: "loops-new" }),
						card: false,
						children: loops.length === 0
							? EmptyState(h, { title: "No loops yet", hint: "Make one for a job you'd hand to a teammate.", density: "compact" })
							: AgentList(h, { label: "Loops" }, loops.map((l, i) => {
								const last = runs.find((r) => r.loop === l.id)
								return AgentRow(h, {
									key: l.id,
									name: l.name,
									persona: personaFor(l.id),
									state: l.paused ? "idle" : last?.status === "running" ? "working" : "idle",
									preview: [triggerText(l), personName(l.owner), l.paused ? "Paused" : undefined, last?.status === "failed" ? "Last run failed" : undefined].filter((x) => x !== undefined).join(" · "),
									onSelect: LoopsMessage.Opened({ loop: l.id }),
									last: i === loops.length - 1,
								})
							})),
					}),
					Sheet(h, {
						key: "new-loop",
						open: model.creating,
						title: "New loop",
						description: "It acts as you, reaching only what you can.",
						onOpenChange: (open) => (open ? undefined : LoopsMessage.PressedNew({ open: false })),
						children: h.view.style(s.form).children(
							TextField(h, { key: "new-name", label: "Name", value: model.name, required: true, placeholder: "Triage sweep", autoFocus: true, onChange: (value) => LoopsMessage.TypedNew({ field: "name", value }), testID: "new-loop-name" }),
							TextField(h, { key: "new-instructions", label: "Instructions", value: model.instructions, multiline: true, description: "The job, as you'd tell a teammate.", onChange: (value) => LoopsMessage.TypedNew({ field: "instructions", value }), testID: "new-loop-instructions" }),
							refusal("create"),
							Button(h, { label: "Create loop", tone: "primary", busy: busy("create"), busyLabel: "Creating…", onPress: LoopsMessage.SubmittedNew(), testID: "new-loop-create" }),
						),
					}),
				],
			}))
		}
		const mine = runs.filter((r) => r.loop === open.id)
		const editorOutcome = outcome !== null && ["save", "choice", "tool", "delete"].includes(outcome.request) ? outcome : null
		return h.view.style(s.screen).prop("testID", `loop-${open.id}`).children(SettingsBody(h, {
			title: "Loop",
			titleInBar: true,
			page: h.props.page,
			children: h.view.style(s.stack).children(
				h.view.key("actions").style(s.actions).children(
					Button(h, { label: "All loops", size: "sm", emphasis: "ghost", onPress: LoopsMessage.Opened({ loop: null }), testID: "loops-back" }),
					Button(h, { label: open.paused ? "Resume" : "Pause", size: "sm", busy: busy("pause"), onPress: ask("pause", { _tag: "Pause", id: open.id, paused: !open.paused }), testID: "loop-pause" }),
					Button(h, { label: "Run now", size: "sm", tone: "primary", busy: busy("run"), busyLabel: "Starting…", disabled: open.paused, onPress: ask("run", { _tag: "Run", id: open.id }), testID: "loop-run" }),
				),
				open.paused && h.text.key("paused").style(s.note).prop("role", "status").children("Paused: nothing starts it until you resume it."),
				refusal("run"),
				refusal("pause"),
				AgentEditor(h, {
					key: `editor-${open.id}`,
					props: loopEditorProps(open, editorOutcome),
					onEmit: only({
						RequestedSave: ({ id, name, instructions }) => ask("save", { _tag: "Save", id, ...(name === undefined ? {} : { name }), ...(instructions === undefined ? {} : { instructions }) }),
						RequestedChoice: ({ id, choice, value }) => ask("choice", { _tag: "Choose", id, choice, value }),
						RequestedTool: ({ id, tool, on }) => ask("tool", { _tag: "Allow", id, tool: tool === "code" ? "code" : "outside", on }),
						RequestedDelete: ({ id }) => ask("delete", { _tag: "Delete", id }),
					}),
				}),
				RunHistory(h, {
					key: `runs:${open.id}`,
					props: { label: "Runs", runs: mine.map(runSummary), status: "ready", timeZone, filters: false, hideColumns: ["duration", "cost"], empty: { title: "No runs yet", hint: "Run now starts one." } },
					onEmit: only({ RequestedReplay: ({ ids }) => ask("retry", { _tag: "Retry", run: ids[0] ?? "" }) }),
				}),
				refusal("retry"),
			),
		}))
	},
})

export const LoopsScreen = LoopsScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListLoops.layer, ChangeLoop.layer).pipe(Layer.provide(LoopsLive))))
