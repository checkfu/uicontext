import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AgentEditor } from "../../../../AgentEditor.ts"
import { AgentList, AgentRow } from "../../../../AgentList.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { personaFor } from "../../../../domain/Persona.ts"
import { only } from "../../../../Emit.ts"
import { FormField, Input, Textarea } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { RunHistory } from "../../../../Runs.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { loopEditorProps, runSummary, triggerText } from "../../domain/Loops.ts"
import { personName } from "../../domain/Workspace.ts"
import { ask, LoopsLogic, LoopsMessage } from "../../loops.ts"
import { ChangeLoop, ListLoops } from "../../queries/Loops.ts"
import { SIDEBAR } from "../../routes.ts"
import { LoopsLive } from "../../services/Loops.ts"

// `/loops`: agents that work on their own in the tracker. The list says what starts each one; a loop
// opens in the kit's settings form, with Pause, Run now and its runs, where a failed run can run again.
// What it does is ../../loops.ts, shared with the phone.

const styles = stylex.create({
	contents: { display: "contents" },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", maxWidth: 720 },
	grow: { flexGrow: 1 },
	column: { maxWidth: 720 },
	fields: { display: "grid", gap: space.md },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	refused: { margin: 0, fontSize: font.sm, color: color.danger },
})

const LoopsPageNoDeps = Html.component(LoopsLogic).make({
	view: (h, model) => {
		const outcome = model.outcome
		const refusal = (request: string) => outcome?._tag === "Refused" && outcome.request === request ? h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(outcome.reason) : null
		const busy = (request: string) => outcome?._tag === "Pending" && outcome.request === request
		const body = QueryView(h, h.queries.loops, {
			label: "Loading loops",
			loading: () => SkeletonList(h, { label: "Loading loops", shape: "rows", count: 3 }),
			copy: { Unreachable: "Couldn’t load the loops." },
			retry: LoopsMessage.PressedRetry(),
			ready: ({ loops, runs }) => {
				const open = loops.find((l) => l.id === model.open)
				const newDialog = Dialog(h, {
					key: "new-loop",
					open: model.creating,
					onOpenChange: (open) => (open ? undefined : LoopsMessage.PressedNew({ open: false })),
					title: "New loop",
					description: "It acts as you, reaching only what you can. It starts every day until you change when it runs.",
					onSubmit: LoopsMessage.SubmittedNew(),
					children: DialogBody(h, [h.div.attrs(sx(styles.fields)).children(
						FormField(h, { id: "loop-name", label: "Name", required: true, reserveError: false }, (attrs) =>
							Input(h).attrs({ ...attrs, value: model.name, placeholder: "Triage sweep", autocomplete: "off" }).on("input", ({ value }) => LoopsMessage.TypedNew({ field: "name", value }))),
						FormField(h, { id: "loop-instructions", label: "Instructions", description: "The job, as you'd tell a teammate." }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "5", value: model.instructions, placeholder: "Find issues in triage older than a week and suggest an owner for each." }).on("input", ({ value }) => LoopsMessage.TypedNew({ field: "instructions", value }))),
						refusal("create"),
					)]),
					footer: [
						Button(h).attrs({ type: "button" }).on("click", LoopsMessage.PressedNew({ open: false })).children("Cancel"),
						Button(h, { tone: "primary" }).attrs({ type: "submit" }).disabled(busy("create")).children(busy("create") ? "Creating…" : "Create loop"),
					],
				})
				if (open === undefined) {
					return SettingsBody(h, { title: "Loops", headingLevel: 1, lead: "A loop is an agent that works on its own: on a schedule, or when an issue, a project or a cycle changes.", children: [
						SettingsSection(h, {
							title: "Your loops",
							aside: Button(h, { tone: "primary", size: "sm" }).on("click", LoopsMessage.PressedNew({ open: true })).children("New loop"),
							card: loops.length === 0 ? "padded" : "flush",
							children: loops.length === 0
								? EmptyState(h, { title: "No loops yet", hint: "Make one for a job you'd hand to a teammate.", density: "compact" })
								: AgentList(h, { label: "Loops", children: loops.map((l) => {
									const last = runs.find((r) => r.loop === l.id)
									return AgentRow(h, {
										key: l.id,
										name: l.name,
										persona: personaFor(l.id),
										state: l.paused ? "idle" : last?.status === "running" ? "working" : "idle",
										preview: [triggerText(l), personName(l.owner), l.paused ? "Paused" : undefined, last?.status === "failed" ? "Last run failed" : undefined].filter((x) => x !== undefined).join(" · "),
										lines: 1,
										onSelect: LoopsMessage.Opened({ loop: l.id }),
									})
								}) }),
						}),
						newDialog,
					] })
				}
				const mine = runs.filter((r) => r.loop === open.id)
				const editorOutcome = outcome !== null && ["save", "choice", "tool", "delete"].includes(outcome.request) ? outcome : null
				return SettingsBody(h, { title: "Loops", headingLevel: 1, children: [
					h.div.key("head").attrs(sx(styles.head)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", LoopsMessage.Opened({ loop: null })).children("‹ All loops"),
						h.span.attrs(sx(styles.grow)),
						Button(h, { size: "sm" }).on("click", ask("pause", { _tag: "Pause", id: open.id, paused: !open.paused })).children(open.paused ? "Resume" : "Pause"),
						Button(h, { size: "sm", tone: "primary" }).disabled(open.paused || busy("run")).on("click", ask("run", { _tag: "Run", id: open.id })).children(busy("run") ? "Starting…" : "Run now"),
					),
					h.p.key("paused").attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(open.paused ? "Paused: nothing starts it until you resume it." : null),
					refusal("run"),
					refusal("pause"),
					AgentEditor(h, {
						key: `loop-${open.id}`,
						props: loopEditorProps(open, editorOutcome),
						onEmit: only({
							RequestedSave: ({ id, name, instructions }) => ask("save", { _tag: "Save", id, ...(name === undefined ? {} : { name }), ...(instructions === undefined ? {} : { instructions }) }),
							RequestedChoice: ({ id, choice, value }) => ask("choice", { _tag: "Choose", id, choice, value }),
							RequestedTool: ({ id, tool, on }) => ask("tool", { _tag: "Allow", id, tool: tool === "code" ? "code" : "outside", on }),
							RequestedDelete: ({ id }) => ask("delete", { _tag: "Delete", id }),
						}),
					}),
					h.div.key("runs").attrs(sx(styles.column)).children(RunHistory(h, {
						key: `runs-${open.id}`,
						props: { label: "Runs", runs: mine.map(runSummary), status: "ready", timeZone, filters: false, hideColumns: ["duration", "cost"], empty: { title: "No runs yet", hint: "Run now starts one." } },
						onEmit: only({ RequestedReplay: ({ ids }) => ask("retry", { _tag: "Retry", run: ids[0] ?? "" }) }),
					})),
					refusal("retry"),
				] })
			},
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Loops" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.contents)).children(body)),
		)
	},
})

export const LoopsPage = LoopsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListLoops.layer, ChangeLoop.layer).pipe(Layer.provide(LoopsLive))))
