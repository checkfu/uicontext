import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { ConfirmDialog, Dialog, DialogBody } from "../../../Dialog.ts"
import { only } from "../../../Emit.ts"
import { FormField, Input, Textarea } from "../../../FormControls.ts"
import { Menu, type MenuEntry } from "../../../Menu.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { sx } from "../../../Sx.ts"
import { color, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { labelChoices } from "../../../domain/Labels.ts"
import { activeTeams, emptyWorkspace } from "../domain/Workspace.ts"
import { fieldChoice, fieldChoices, priorityChoice, priorityChoices, templateMenu, TemplatesLogic, TemplatesMessage, templatesLead, templateSummary } from "../issueTemplates.ts"
import { SlaLogic, SlaMessage, slaLead, slaRows } from "../sla.ts"
import { slaRulesOf } from "../domain/Team.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"

// SLA rules and issue templates in the browser's Settings. What they do is in ../sla.ts and
// ../issueTemplates.ts, shared with the phone.

const styles = stylex.create({
	list: { listStyle: "none", margin: 0, padding: 0 },
	row: {
		display: "flex", alignItems: "center", gap: space.md, minHeight: density.row, paddingInline: space.lg, paddingBlock: space.xs,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderColor: color.line,
	},
	name: { flex: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	what: { flex: 1, minWidth: 0, display: "grid", gap: 2 },
	meta: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	form: { display: "grid", gap: space.lg },
	description: { resize: "vertical", minBlockSize: 120, fontFamily: "inherit" },
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm },
})

const fieldNames = { team: "Team", status: "Status", assignee: "Assignee", estimate: "Estimate" } as const

/** A menu button for one field a template sets: "Status: Todo". */
const fieldMenu = (h: Html.H<TemplatesMessage>, field: keyof typeof fieldNames, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, value: string | null) =>
	Menu(h, {
		key: field,
		props: {
			label: `${fieldNames[field]}: ${options.find((o) => o.value === fieldChoice(value))?.label ?? options[0]?.label}`, size: "sm",
			entries: [{ _tag: "Radio", group: field, label: fieldNames[field], value: fieldChoice(value), options }],
		},
		onEmit: only({ RequestedPickRadio: ({ value }) => TemplatesMessage.PickedField({ field, value }) }),
	})

export const SlaRules = Html.component(SlaLogic).make({
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const rules = slaRulesOf(workspace.slaRules, model.team)
		const teams = activeTeams(workspace).map((t) => ({ value: t.id, label: t.name }))
		const team = teams.find((t) => t.value === model.team)?.label ?? "the team"
		return SettingsBody(h, {
			title: "SLAs",
			headingLevel: 1,
			lead: slaLead,
			children: [
				model.problem !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(model.problem),
				SettingsSection(h, {
					title: "By priority",
					description: "Issues without a priority have no SLA.",
					aside: SegmentedControl(h, { key: "sla-team", label: "Team", size: "sm", value: model.team, options: teams, onChange: (team) => SlaMessage.PickedTeam({ team }) }),
					card: "flush",
					children: h.ul.attrs({ "aria-label": `${team} SLA by priority`, ...sx(styles.list) }).children(
						...slaRows(rules).map((row) => h.li.key(row.priority).attrs(sx(styles.row)).children(
							h.span.attrs(sx(styles.name)).children(row.label),
							Menu(h, {
								key: `sla:${row.priority}`,
								props: { label: row.length, entries: row.entries, size: "sm", emphasis: "ghost", align: "end" },
								onEmit: only({ RequestedPickRadio: ({ group, value }) => SlaMessage.PickedLength({ priority: group, value }) }),
							}),
						)),
					),
				}),
			],
		})
	},
})

export const IssueTemplates = Html.component(TemplatesLogic).make({
	view: (h, model) => {
		const { templates, states, teams: liveTeams, labels: labelSet } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const labelOptions = labelChoices(labelSet)
		const choices = fieldChoices(states)
		const d = model.editing
		const removing = templates.find((t) => t.id === model.removing)
		const labelEntries: ReadonlyArray<MenuEntry> = labelOptions.map((o) => ({ _tag: "Checkbox", value: o.value, label: o.label, checked: d?.labels.includes(o.value) === true }))
		const labelNames = labelOptions.filter((o) => d?.labels.includes(o.value) === true).map((o) => o.label)
		return SettingsBody(h, {
			title: "Templates",
			headingLevel: 1,
			lead: templatesLead,
			children: [
				model.problem !== null && d === null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(model.problem),
				SettingsSection(h, {
					title: "Issue templates",
					aside: Button(h, { size: "sm", emphasis: "ghost" }).on("click", TemplatesMessage.PressedNew()).children("New template"),
					card: "flush",
					children: templates.length === 0
						? h.p.attrs(sx(styles.row, styles.meta)).children("No templates yet.")
						: h.ul.attrs({ "aria-label": "Issue templates", ...sx(styles.list) }).children(
							...templates.map((t) => h.li.key(t.id).attrs(sx(styles.row)).children(
								h.div.attrs(sx(styles.what)).children(
									h.span.attrs(sx(styles.name)).children(t.name),
									h.span.attrs(sx(styles.meta)).children(templateSummary(t, states, liveTeams, labelOptions)),
								),
								Menu(h, {
									key: `template:${t.id}`,
									props: { label: `${t.name} options`, entries: templateMenu, iconOnly: true, emphasis: "ghost", size: "xs", align: "end" },
									onEmit: only({ RequestedPick: ({ value }) => TemplatesMessage.PickedAction({ id: t.id, action: value }) }),
								}),
							)),
						),
				}),
				Dialog(h, {
					key: "template-form",
					open: d !== null,
					title: d?.id == null ? "New template" : `Edit ${templates.find((t) => t.id === d.id)?.name ?? "template"}`,
					size: "md",
					onSubmit: TemplatesMessage.PressedSave(),
					onOpenChange: () => TemplatesMessage.PressedCancel(),
					children: d === null ? [] : [DialogBody(h, [h.div.attrs(sx(styles.form)).children(
						FormField(h, { id: "template-name", label: "Name", ...(model.problem === null ? {} : { error: model.problem }) }, (attrs) =>
							Input(h).attrs({ ...attrs, autofocus: "", autocomplete: "off", maxlength: "40", placeholder: "Bug report" })
								.value(d.name).on("input", ({ value }) => TemplatesMessage.EditedName({ value }))),
						FormField(h, { id: "template-title", label: "Issue title", description: "Optional. Left empty, the writer names the issue." }, (attrs) =>
							Input(h).attrs({ ...attrs, autocomplete: "off" })
								.value(d.title).on("input", ({ value }) => TemplatesMessage.EditedTitle({ value }))),
						FormField(h, { id: "template-description", label: "Description", description: "Markdown works." }, (attrs) =>
							Textarea(h, { style: styles.description }).attrs({ ...attrs, rows: "6" })
								.value(d.description).on("input", ({ value }) => TemplatesMessage.EditedDescription({ value }))),
						h.div.attrs({ role: "group", "aria-label": "Fields", ...sx(styles.chips) }).children(
							...(["team", "status"] as const).map((field) => fieldMenu(h, field, choices[field], d[field])),
							Menu(h, {
								key: "priority",
								props: {
									label: `Priority: ${priorityChoices.find((c) => c.value === priorityChoice(d.priority))?.label ?? "No priority"}`, size: "sm",
									entries: [{ _tag: "Radio", group: "priority", label: "Priority", value: priorityChoice(d.priority), options: priorityChoices }],
								},
								onEmit: only({ RequestedPickRadio: ({ value }) => TemplatesMessage.PickedPriority({ value }) }),
							}),
							...(["assignee", "estimate"] as const).map((field) => fieldMenu(h, field, choices[field], d[field])),
							Menu(h, {
								key: "labels",
								props: { label: labelNames.length === 0 ? "Labels" : `Labels: ${labelNames.join(", ")}`, size: "sm", entries: labelEntries },
								onEmit: only({ RequestedToggle: ({ value, checked }) => TemplatesMessage.ToggledLabel({ value, on: checked }) }),
							}),
						),
					)])],
					footer: [
						Button(h).attr("type", "button").on("click", TemplatesMessage.PressedCancel()).children("Cancel"),
						Button(h, { tone: "primary" }).attrs({ type: "submit" }).children(d?.id == null ? "Create template" : "Save"),
					],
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
			],
		})
	},
})
