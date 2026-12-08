import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { stateOf } from "../../../../domain/Workflow.ts"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { ColorDot } from "../../../../native/ColorDot.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { Menu } from "../../../../native/Menu.ts"
import { SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { intoChoices, issueCount, issueCounts, stateMenu, WorkflowLogic, WorkflowMessage, workflowGroups } from "../../workflow.ts"

// The workflow's states on a phone: a card per category, a row per state with its color, how many
// issues sit in it and its menu. Renaming and adding happen in a sheet with the keyboard up; removing
// asks where the issues go. What it does is in ../../workflow.ts, shared with the browser.

const styles = themed((t) => ({
	sections: { gap: t.space.xl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	problem: { ...t.type.body, color: t.color.danger },
	label: { ...t.type.control, color: t.color.fg },
	into: { gap: t.space.xs },
} as const))

export const WorkflowStates = Native.component(WorkflowLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const states = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).states
		const counts = issueCounts(AsyncResult.getOrElse(h.queries.issues, () => []))
		const editing = model.editing
		const editingState = editing?.state == null ? undefined : stateOf(states, editing.state)
		const removing = model.removing === null ? undefined : stateOf(states, model.removing.state)
		const moving = removing === undefined ? 0 : counts[removing.id] ?? 0
		return h.view.style(s.sections).prop("testID", "workflow").children(
			model.problem !== null && h.text.key("problem").style(s.problem).prop("role", "alert").children(model.problem),
			...workflowGroups(states).map((group) => h.view.key(group.category).children(SettingsSection(h, {
				title: group.label,
				...(group.category === "triage" ? {} : {
					aside: Button(h, { label: "Add", size: "sm", emphasis: "ghost", onPress: WorkflowMessage.PressedAdd({ category: group.category }), testID: `add-${group.category}` }),
				}),
				card: "flush",
				children: h.view.children(group.states.map((state, i) =>
					h.view.key(state.id).style(s.row).prop("testID", `state-${state.id}`).children(
						ColorDot(h, { color: state.color, size: "md" }),
						h.text.style(s.name).prop("numberOfLines", 1).children(state.name),
						h.text.style(s.count).children(issueCount(counts[state.id] ?? 0)),
						Menu(h, {
							key: `menu:${state.id}`,
							props: { label: `${state.name} options`, entries: stateMenu(states, state), iconOnly: true, emphasis: "ghost", size: "sm", align: "end" },
							onEmit: only({
								RequestedPick: ({ value }) => WorkflowMessage.PickedAction({ state: state.id, action: value }),
								RequestedPickRadio: ({ value }) => WorkflowMessage.PickedColor({ state: state.id, color: value }),
							}),
						}),
						i < group.states.length - 1 && RowSeparator(h, { inset: themeOf(h).space.md + 10 + themeOf(h).space.md }),
					))),
			}))),
			Sheet(h, {
				key: "state-name",
				open: editing !== null,
				title: editingState === undefined ? `New ${workflowGroups(states).find((g) => g.category === editing?.category)?.label.toLowerCase() ?? ""} state` : `Rename ${editingState.name}`,
				onOpenChange: (open) => (open ? undefined : WorkflowMessage.PressedCancel()),
				children: editing === null ? [] : [
					TextField(h, {
						key: "name", label: "Name", value: editing.name, placeholder: "In QA", returnKey: "done",
						onChange: (name) => WorkflowMessage.EditedName({ name }),
						onSubmit: WorkflowMessage.PressedSave(),
						...(model.problem === null ? {} : { error: model.problem }),
						testID: "state-name",
					}),
				],
				footer: editing === null ? [] : [Button(h, { label: "Save", tone: "primary", busy: model.busy, onPress: WorkflowMessage.PressedSave(), testID: "save-state" })],
			}),
			ConfirmDialog(h, {
				key: "remove-state",
				open: removing !== undefined,
				title: `Remove ${removing?.name ?? "this state"}?`,
				description: moving === 0 ? "No issues are in it." : `${issueCount(moving)} in it move to the state you pick.`,
				confirmLabel: "Remove state",
				onCancel: WorkflowMessage.PressedCancel(),
				onConfirm: WorkflowMessage.PressedConfirmRemove(),
				...(removing === undefined || moving === 0 ? {} : {
					body: h.view.style(s.into).children(
						h.text.style(s.label).children("Move its issues to"),
						ChipList(h, { label: "Move its issues to" }, intoChoices(states, removing.id).map((into) =>
							Chip(h, { label: into.name, selected: model.removing?.into === into.id, onPress: WorkflowMessage.PickedInto({ state: into.id }) }).key(into.id))),
					),
				}),
			}),
		)
	},
})
