import { Component, Mount } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { ColorDot } from "../../../ColorDot.ts"
import { ConfirmDialog } from "../../../Dialog.ts"
import { only } from "../../../Emit.ts"
import { Input } from "../../../FormControls.ts"
import { Menu } from "../../../Menu.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { sx } from "../../../Sx.ts"
import { choice, color, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { labelSections } from "../../../domain/Labels.ts"
import { emptyWorkspace } from "../domain/Workspace.ts"
import { issueCount } from "../workflow.ts"
import { groupMenu, labelCounts, labelMenu, LabelsLogic, LabelsMessage, removeCopy, toneNames } from "../labels.ts"

// The workspace's labels in the browser: a section per group, the free labels first, a row per label
// with its color, its issue count and a menu; a name field in place to rename or add one. What it
// does is in ../labels.ts, shared with the phone.

const styles = stylex.create({
	list: { listStyle: "none", margin: 0, padding: 0 },
	row: {
		display: "flex", alignItems: "center", gap: space.md, minHeight: density.row, paddingInline: space.lg, paddingBlock: space.xs,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderColor: color.line,
	},
	name: { flex: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	count: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	input: { flex: 1, minWidth: 0 },
	empty: { margin: 0, paddingInline: space.lg, paddingBlock: space.md, fontSize: font.sm, color: color.muted },
	asides: { display: "flex", alignItems: "center", gap: space.xs },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
})

const FocusOnMount = Mount.make("LabelSettings.FocusOnMount", { args: {} }, (node: HTMLInputElement) =>
	Effect.sync(() => node.select()).pipe(Effect.as(Component.noop)),
)

export const LabelSettings = Html.component(LabelsLogic).make({
	view: (h, model) => {
		const set = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).labels
		const counts = labelCounts(AsyncResult.getOrElse(h.queries.issues, () => []))
		const editing = model.editing
		const nameField = (key: string, label: string, placeholder: string) =>
			h.li.key(`edit:${key}`).attrs(sx(styles.row)).children(
				Input(h, { size: "sm", style: styles.input })
					.attrs({ type: "text", "aria-label": label, placeholder, autocomplete: "off", maxlength: "40" })
					.value(editing?.name ?? "")
					.onMount(FocusOnMount())
					.on("input", ({ value }) => LabelsMessage.EditedName({ name: value }))
					.on("keydown", HtmlKeyboard.shortcuts([
						{ key: "Enter", whileTyping: true, message: LabelsMessage.PressedSave() },
						{ key: "Escape", whileTyping: true, message: LabelsMessage.PressedCancel() },
					]), { preventDefault: true }),
				editing?.kind === "group" && editing.id === null &&
					Checkbox(h, { label: "One per issue", checked: editing.exclusive, onToggle: (on) => LabelsMessage.ToggledExclusive({ on }) }),
				Button(h, { size: "sm", tone: "primary" }).on("click", LabelsMessage.PressedSave()).children("Save"),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", LabelsMessage.PressedCancel()).children("Cancel"),
			)
		const removing = removeCopy(set, model.removing, counts)
		return SettingsBody(h, {
			title: "Labels",
			headingLevel: 1,
			lead: "Labels sort issues across teams. A group marked one per issue lets an issue carry only one of its labels.",
			children: [
				model.problem !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(model.problem),
				...labelSections(set).map(({ group, labels }) => SettingsSection(h, {
					title: group === null ? "Labels" : group.name,
					...(group === null ? {} : { description: group.exclusive ? "One per issue." : "Any number per issue." }),
					aside: h.div.attrs(sx(styles.asides)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": group === null ? "Add a label" : `Add a label to ${group.name}` })
							.on("click", LabelsMessage.PressedAddLabel({ group: group?.id ?? null })).children("Add label"),
						group !== null && Menu(h, {
							key: `group-menu:${group.id}`,
							props: { label: `${group.name} options`, entries: groupMenu, iconOnly: true, emphasis: "ghost", size: "xs", align: "end" },
							onEmit: only({ RequestedPick: ({ value }) => LabelsMessage.PickedGroupAction({ group: group.id, action: value }) }),
						}),
					),
					card: "flush",
					children: [
						editing?.kind === "group" && editing.id === group?.id && group !== null && h.ul.attrs(sx(styles.list)).children(nameField(`group:${group.id}`, `Rename ${group.name}`, "Group name")),
						h.ul.attrs({ "aria-label": group === null ? "Labels" : `${group.name} labels`, ...sx(styles.list) }).children(
							...labels.map((label) => editing?.kind === "label" && editing.id === label.id
								? nameField(label.id, `Rename ${label.name}`, "Label name")
								: h.li.key(label.id).attrs(sx(styles.row)).children(
									ColorDot(h, { color: choice[label.tone], label: toneNames[label.tone] }),
									h.span.attrs(sx(styles.name)).children(label.name),
									h.span.attrs(sx(styles.count)).children(issueCount(counts[label.id] ?? 0)),
									Menu(h, {
										key: `menu:${label.id}`,
										props: { label: `${label.name} options`, entries: labelMenu(set, label), iconOnly: true, emphasis: "ghost", size: "xs", align: "end" },
										onEmit: only({
											RequestedPick: ({ value }) => LabelsMessage.PickedLabelAction({ label: label.id, action: value }),
											RequestedPickRadio: ({ group: radio, value }) => LabelsMessage.PickedLabelRadio({ label: label.id, group: radio, value }),
										}),
									}),
								)),
							editing?.kind === "label" && editing.id === null && editing.group === (group?.id ?? null) && nameField("new", group === null ? "New label" : `New label in ${group.name}`, "Label name"),
							labels.length === 0 && !(editing?.kind === "label" && editing.id === null && editing.group === (group?.id ?? null)) &&
								h.li.key("empty").children(h.p.attrs(sx(styles.empty)).children("No labels yet.")),
						),
					],
				})),
				editing?.kind === "group" && editing.id === null
					? SettingsSection(h, { title: "New group", card: "flush", children: h.ul.attrs(sx(styles.list)).children(nameField("new-group", "New group", "Group name")) })
					: h.div.children(Button(h, { size: "sm" }).on("click", LabelsMessage.PressedAddGroup()).children("Add group")),
				ConfirmDialog(h, {
					key: "remove-label",
					open: model.removing !== null,
					title: removing.title,
					description: removing.description,
					confirmLabel: model.removing?.kind === "group" ? "Remove group" : "Remove label",
					onCancel: LabelsMessage.PressedCancel(),
					onConfirm: LabelsMessage.PressedConfirmRemove(),
				}),
			],
		})
	},
})
