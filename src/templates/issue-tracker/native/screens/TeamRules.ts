import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { Menu } from "../../../../native/Menu.ts"
import { SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { labelChoices } from "../../../../domain/Labels.ts"
import { activeTeams, emptyWorkspace } from "../../domain/Workspace.ts"
import { slaRulesOf } from "../../domain/Team.ts"
import { fieldChoice, fieldChoices, priorityChoice, priorityChoices, templateMenu, TemplatesLogic, TemplatesMessage, templateSummary } from "../../issueTemplates.ts"
import { SlaLogic, SlaMessage, slaRows } from "../../sla.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"

// SLA rules and issue templates on a phone, under the workflow on the Team tab. A template is
// written in a sheet with the keyboard up. What they do is in ../../sla.ts and ../../issueTemplates.ts,
// shared with the browser.

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, paddingVertical: t.space.xs },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	what: { flex: 1, minWidth: 0, gap: t.space.xxs },
	meta: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	problem: { ...t.type.body, color: t.color.danger },
	label: { ...t.type.control, color: t.color.fg },
	group: { gap: t.space.xs },
	team: { padding: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	fields: { gap: t.space.sm },
	field: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
} as const))

const fieldNames = { team: "Team", status: "Status", assignee: "Assignee", estimate: "Estimate" } as const

export const SlaRules = Native.component(SlaLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const rules = slaRulesOf(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).slaRules, model.team)
		return h.view.prop("testID", "sla-rules").children(
			model.problem !== null && h.text.key("problem").style(s.problem).prop("role", "alert").children(model.problem),
			SettingsSection(h, {
				title: "SLA by priority",
				description: "How long each priority gives before an issue is late. Each team sets its own.",
				card: "flush",
				children: h.view.children(
					h.view.key("team").style(s.team).children(
						SegmentedControl(h, { key: "sla-team", label: "Team", value: model.team, fullWidth: true, options: activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)).map((t) => ({ value: t.id, label: t.name })), onChange: (team) => SlaMessage.PickedTeam({ team }) }),
					),
					...slaRows(rules).map((row, i, all) =>
					h.view.key(row.priority).style(s.row).prop("testID", `sla-${row.priority}`).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(row.label),
						Menu(h, {
							key: `sla:${row.priority}`,
							props: { label: row.length, entries: row.entries, emphasis: "ghost", size: "sm" },
							onEmit: only({ RequestedPickRadio: ({ group, value }) => SlaMessage.PickedLength({ priority: group, value }) }),
						}),
						i < all.length - 1 && RowSeparator(h, { inset: theme.space.md }),
					)),
				),
			}),
		)
	},
})

export const IssueTemplates = Native.component(TemplatesLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { templates, states, teams: liveTeams, labels: labelSet } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const labelOptions = labelChoices(labelSet)
		const choices = fieldChoices(states)
		const d = model.editing
		const removing = templates.find((t) => t.id === model.removing)
		return h.view.prop("testID", "issue-templates").children(
			model.problem !== null && d === null && h.text.key("problem").style(s.problem).prop("role", "alert").children(model.problem),
			SettingsSection(h, {
				title: "Templates",
				aside: Button(h, { label: "New", size: "sm", emphasis: "ghost", onPress: TemplatesMessage.PressedNew(), testID: "new-template" }),
				card: "flush",
				children: templates.length === 0
					? h.text.style(s.empty).children("No templates yet.")
					: h.view.children(templates.map((t, i) =>
						h.view.key(t.id).style(s.row).prop("testID", `template-${t.id}`).children(
							h.view.style(s.what).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(t.name),
								h.text.style(s.meta).prop("numberOfLines", 1).children(templateSummary(t, states, liveTeams, labelOptions)),
							),
							Menu(h, {
								key: `template:${t.id}`,
								props: { label: `${t.name} options`, entries: templateMenu, iconOnly: true, emphasis: "ghost", size: "sm" },
								onEmit: only({ RequestedPick: ({ value }) => TemplatesMessage.PickedAction({ id: t.id, action: value }) }),
							}),
							i < templates.length - 1 && RowSeparator(h, { inset: theme.space.md }),
						))),
			}),
			Sheet(h, {
				key: "template-form",
				open: d !== null,
				title: d?.id == null ? "New template" : `Edit ${templates.find((t) => t.id === d.id)?.name ?? "template"}`,
				onOpenChange: (open) => (open ? undefined : TemplatesMessage.PressedCancel()),
				children: d === null ? [] : [
					TextField(h, {
						key: "name", label: "Name", value: d.name, placeholder: "Bug report", returnKey: "next",
						onChange: (value) => TemplatesMessage.EditedName({ value }),
						...(model.problem === null ? {} : { error: model.problem }),
						testID: "template-name",
					}),
					TextField(h, { key: "title", label: "Issue title", value: d.title, optional: true, onChange: (value) => TemplatesMessage.EditedTitle({ value }), testID: "template-title" }),
					TextField(h, { key: "description", label: "Description", value: d.description, optional: true, multiline: true, onChange: (value) => TemplatesMessage.EditedDescription({ value }), testID: "template-description" }),
					h.view.key("fields").style(s.fields).children(
						...(["team", "status", "assignee", "estimate"] as const).map((field) => {
							const options = choices[field]
							return h.view.key(field).style(s.field).children(
								h.text.style(s.label).children(fieldNames[field]),
								Menu(h, {
									key: field,
									props: { label: options.find((o) => o.value === fieldChoice(d[field]))?.label ?? options[0]!.label, entries: [{ _tag: "Radio", group: field, label: fieldNames[field], value: fieldChoice(d[field]), options }], emphasis: "outline", size: "sm" },
									onEmit: only({ RequestedPickRadio: ({ value }) => TemplatesMessage.PickedField({ field, value }) }),
								}),
							)
						}),
					),
					h.view.key("priority").style(s.group).children(
						h.text.style(s.label).children("Priority"),
						ChipList(h, { label: "Priority" }, priorityChoices.map((c) =>
							Chip(h, { label: c.label, selected: priorityChoice(d.priority) === c.value, onPress: TemplatesMessage.PickedPriority({ value: c.value }) }).key(c.value))),
					),
					h.view.key("labels").style(s.group).children(
						h.text.style(s.label).children("Labels"),
						ChipList(h, { label: "Labels" }, labelOptions.map((o) => {
							const on = d.labels.includes(o.value)
							return Chip(h, { label: o.label, selected: on, onPress: TemplatesMessage.ToggledLabel({ value: o.value, on: !on }) }).key(o.value)
						})),
					),
				],
				footer: d === null ? [] : [Button(h, { label: d.id === null ? "Create template" : "Save", tone: "primary", busy: model.busy, onPress: TemplatesMessage.PressedSave(), testID: "save-template" })],
			}),
			ConfirmDialog(h, {
				key: "remove-template",
				open: removing !== undefined,
				title: `Remove ${removing?.name ?? "this template"}?`,
				description: "Issues made from it stay as they are.",
				confirmLabel: "Remove template",
				onCancel: TemplatesMessage.PressedCancel(),
				onConfirm: TemplatesMessage.PressedConfirmRemove(),
			}),
		)
	},
})
