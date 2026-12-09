import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { labelSections } from "../../../../domain/Labels.ts"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { ColorDot } from "../../../../native/ColorDot.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { Menu } from "../../../../native/Menu.ts"
import { SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { groupMenu, labelCounts, labelMenu, LabelsLogic, LabelsMessage, removeCopy, toneNames } from "../../labels.ts"
import { issueCount } from "../../workflow.ts"

// The workspace's labels on a phone: a card per group, the free labels first, a row per label with
// its color, how many issues carry it and its menu. Naming happens in a sheet with the keyboard up;
// removing asks first. What it does is in ../../labels.ts, shared with the browser.

const styles = themed((t) => ({
	sections: { gap: t.space.xl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	asides: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

export const LabelSettings = Native.component(LabelsLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const set = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).labels
		const counts = labelCounts(AsyncResult.getOrElse(h.queries.issues, () => []))
		const editing = model.editing
		const naming = editing === null ? ""
			: editing.kind === "group" ? (editing.id === null ? "New group" : `Rename ${set.groups.find((g) => g.id === editing.id)?.name ?? "group"}`)
			: editing.id === null ? (editing.group === null ? "New label" : `New label in ${set.groups.find((g) => g.id === editing.group)?.name ?? "group"}`)
			: `Rename ${set.labels.find((l) => l.id === editing.id)?.name ?? "label"}`
		const removing = removeCopy(set, model.removing, counts)
		return h.view.style(s.sections).prop("testID", "labels").children(
			model.problem !== null && editing === null && h.text.key("problem").style(s.problem).prop("role", "alert").children(model.problem),
			...labelSections(set).map(({ group, labels }) => h.view.key(group?.id ?? "free").children(SettingsSection(h, {
				title: group === null ? "Labels" : group.name,
				...(group === null ? {} : { description: group.exclusive ? "One per issue." : "Any number per issue." }),
				aside: h.view.style(s.asides).children(
					Button(h, { label: "Add", size: "sm", emphasis: "ghost", onPress: LabelsMessage.PressedAddLabel({ group: group?.id ?? null }), testID: `add-label-${group?.id ?? "free"}` }),
					group !== null && Menu(h, {
						key: `group-menu:${group.id}`,
						props: { label: `${group.name} options`, entries: groupMenu, iconOnly: true, emphasis: "ghost", size: "sm", align: "end" },
						onEmit: only({ RequestedPick: ({ value }) => LabelsMessage.PickedGroupAction({ group: group.id, action: value }) }),
					}),
				),
				card: "flush",
				children: labels.length === 0
					? h.text.style(s.empty).children("No labels yet.")
					: h.view.children(labels.map((label, i) =>
						h.view.key(label.id).style(s.row).prop("testID", `label-${label.id}`).children(
							ColorDot(h, { color: theme.choice[label.tone], size: "md", label: toneNames[label.tone] }),
							h.text.style(s.name).prop("numberOfLines", 1).children(label.name),
							h.text.style(s.count).children(issueCount(counts[label.id] ?? 0)),
							Menu(h, {
								key: `menu:${label.id}`,
								props: { label: `${label.name} options`, entries: labelMenu(set, label), iconOnly: true, emphasis: "ghost", size: "sm", align: "end" },
								onEmit: only({
									RequestedPick: ({ value }) => LabelsMessage.PickedLabelAction({ label: label.id, action: value }),
									RequestedPickRadio: ({ group: radio, value }) => LabelsMessage.PickedLabelRadio({ label: label.id, group: radio, value }),
								}),
							}),
							i < labels.length - 1 && RowSeparator(h, { inset: theme.space.md + 10 + theme.space.md }),
						))),
			}))),
			Button(h, { label: "Add group", size: "sm", onPress: LabelsMessage.PressedAddGroup(), testID: "add-label-group" }),
			Sheet(h, {
				key: "label-name",
				open: editing !== null,
				title: naming,
				onOpenChange: (open) => (open ? undefined : LabelsMessage.PressedCancel()),
				children: editing === null ? [] : [
					TextField(h, {
						key: "name", label: "Name", value: editing.name, placeholder: editing.kind === "group" ? "Type" : "Regression", returnKey: "done",
						onChange: (name) => LabelsMessage.EditedName({ name }),
						onSubmit: LabelsMessage.PressedSave(),
						...(model.problem === null ? {} : { error: model.problem }),
						testID: "label-name",
					}),
					editing.kind === "group" && editing.id === null &&
						Switch(h, { key: "exclusive", label: "One per issue", description: "An issue carries only one of its labels.", checked: editing.exclusive, onToggle: (on) => LabelsMessage.ToggledExclusive({ on }) }),
				],
				footer: editing === null ? [] : [Button(h, { label: "Save", tone: "primary", busy: model.busy, onPress: LabelsMessage.PressedSave(), testID: "save-label" })],
			}),
			ConfirmDialog(h, {
				key: "remove-label",
				open: model.removing !== null,
				title: removing.title,
				description: removing.description,
				confirmLabel: model.removing?.kind === "group" ? "Remove group" : "Remove label",
				onCancel: LabelsMessage.PressedCancel(),
				onConfirm: LabelsMessage.PressedConfirmRemove(),
			}),
		)
	},
})
