import { Component, Mount } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { ColorDot } from "../../../ColorDot.ts"
import { ConfirmDialog, DialogBody } from "../../../Dialog.ts"
import { only } from "../../../Emit.ts"
import { FormField, Input, Select } from "../../../FormControls.ts"
import { Menu } from "../../../Menu.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { sx } from "../../../Sx.ts"
import { color, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { stateOf } from "../../../domain/Workflow.ts"
import { emptyWorkspace } from "../domain/Workspace.ts"
import { intoChoices, issueCount, issueCounts, stateMenu, WorkflowLogic, WorkflowMessage, workflowGroups } from "../workflow.ts"

// The workflow's states in the browser: a section per category, a row per state with its color, its
// issue count and a menu; a name field in place to rename or add one; and a confirm that asks where
// a removed state's issues go. What it does is in ../workflow.ts, shared with the phone.

const styles = stylex.create({
	list: { listStyle: "none", margin: 0, padding: 0 },
	row: {
		display: "flex", alignItems: "center", gap: space.md, minHeight: density.row, paddingInline: space.lg, paddingBlock: space.xs,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderColor: color.line,
	},
	name: { flex: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	count: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	input: { flex: 1, minWidth: 0 },
	empty: { margin: 0, padding: space.lg, fontSize: font.sm, color: color.muted },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
})

const FocusOnMount = Mount.make("WorkflowStates.FocusOnMount", { args: {} }, (node: HTMLInputElement) =>
	Effect.sync(() => node.select()).pipe(Effect.as(Component.noop)),
)

const notes: Partial<Record<string, string>> = {
	triage: "New requests wait here until someone accepts them.",
	unstarted: "New issues start in the first one.",
	completed: "Moving an issue here marks it done.",
}

export const WorkflowStates = Html.component(WorkflowLogic).make({
	view: (h, model) => {
		const states = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).states
		const counts = issueCounts(AsyncResult.getOrElse(h.queries.issues, () => []))
		const editing = model.editing
		const nameField = (label: string) =>
			h.li.key(`edit:${editing?.state ?? editing?.category}`).attrs(sx(styles.row)).children(
				Input(h, { size: "sm", style: styles.input })
					.attrs({ type: "text", "aria-label": label, placeholder: "State name", autocomplete: "off", maxlength: "30" })
					.value(editing?.name ?? "")
					.onMount(FocusOnMount())
					.on("input", ({ value }) => WorkflowMessage.EditedName({ name: value }))
					.on("keydown", HtmlKeyboard.shortcuts([
						{ key: "Enter", whileTyping: true, message: WorkflowMessage.PressedSave() },
						{ key: "Escape", whileTyping: true, message: WorkflowMessage.PressedCancel() },
					]), { preventDefault: true }),
				Button(h, { size: "sm", tone: "primary" }).on("click", WorkflowMessage.PressedSave()).children("Save"),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", WorkflowMessage.PressedCancel()).children("Cancel"),
			)
		const removing = model.removing === null ? undefined : stateOf(states, model.removing.state)
		const moving = removing === undefined ? 0 : counts[removing.id] ?? 0
		return SettingsBody(h, {
			title: "Workflow",
			headingLevel: 1,
			lead: "The states issues move through, in order. Removing one moves its issues to another.",
			children: [
				model.problem !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(model.problem),
				...workflowGroups(states).map((group) => SettingsSection(h, {
					title: group.label,
					...(notes[group.category] === undefined ? {} : { description: notes[group.category] }),
					...(group.category === "triage" ? {} : {
						aside: Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Add a ${group.label.toLowerCase()} state` })
							.on("click", WorkflowMessage.PressedAdd({ category: group.category })).children("Add state"),
					}),
					card: "flush",
					children: h.ul.attrs({ "aria-label": `${group.label} states`, ...sx(styles.list) }).children(
						...group.states.map((state) => editing?.state === state.id
							? nameField(`Rename ${state.name}`)
							: h.li.key(state.id).attrs(sx(styles.row)).children(
								ColorDot(h, { color: state.color, label: `${state.name}’s color` }),
								h.span.attrs(sx(styles.name)).children(state.name),
								h.span.attrs(sx(styles.count)).children(issueCount(counts[state.id] ?? 0)),
								Menu(h, {
									key: `menu:${state.id}`,
									props: { label: `${state.name} options`, entries: stateMenu(states, state), iconOnly: true, emphasis: "ghost", size: "xs", align: "end" },
									onEmit: only({
										RequestedPick: ({ value }) => WorkflowMessage.PickedAction({ state: state.id, action: value }),
										RequestedPickRadio: ({ value }) => WorkflowMessage.PickedColor({ state: state.id, color: value }),
									}),
								}),
							)),
						editing !== null && editing.state === null && editing.category === group.category && nameField(`New ${group.label.toLowerCase()} state`),
					),
				})),
				ConfirmDialog(h, {
					key: "remove-state",
					open: removing !== undefined,
					title: `Remove ${removing?.name ?? "this state"}?`,
					description: moving === 0 ? "No issues are in it." : `${issueCount(moving)} in it move to the state you pick.`,
					confirmLabel: "Remove state",
					onCancel: WorkflowMessage.PressedCancel(),
					onConfirm: WorkflowMessage.PressedConfirmRemove(),
					body: removing === undefined || moving === 0 ? [] : [DialogBody(h, [
						FormField(h, { id: "remove-state-into", label: "Move its issues to" }, (attrs) =>
							Select(h).attrs(attrs).value(model.removing?.into ?? "")
								.on("change", ({ value }) => WorkflowMessage.PickedInto({ state: value }))
								.children(intoChoices(states, removing.id).map((s) => h.option.key(s.id).attrs({ value: s.id }).children(s.name)))),
					])],
				}),
			],
		})
	},
})
