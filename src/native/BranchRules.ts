import * as Native from "@effect/ui-native/Native"
import { AGENT_CHOICES, BranchRulesLogic, BranchRulesMessage, busyOf, editableOf, problemKey, refusedOf, ruleSummary } from "../BranchRules.core.ts"
import type { BranchRule, BranchRuleProblem } from "../domain/BranchRule.ts"
import { MAX_REVIEWS } from "../domain/BranchRule.ts"
import { formatNumber } from "../domain/Format.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { EmptyState } from "./EmptyState.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"
import { labels } from "../locale/labels.ts"
import { branchRulesLabels } from "../locale/en/branchRules.ts"

export { BranchRulesEvents, BranchRulesProps } from "../BranchRules.core.ts"

const { t } = labels(branchRulesLabels)

// Branch rules on a phone: the browser's list (../BranchRules.core.ts) as a card of rows. Editing
// opens the rule in its row: the pattern a field, reviews and agents rows of chips, checks and force
// pushes switches. Remove asks in the row.
//
//   BranchRules(h, { key: "rules", props: { label: "Branch rules for fieldwork/web", rules, outcome },
//     onEmit: { RequestedSave: ({ rule }) => Msg.SavedRule({ rule }), RequestedRemove: ({ id }) => Msg.RemovedRule({ id }) } })

const styles = themed((t) => ({
	root: { gap: t.space.md, alignSelf: "stretch" },
	card: { backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, borderCurve: "continuous", overflow: "hidden" },
	row: { gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	pattern: { ...t.type.code, color: t.color.fg },
	summary: { ...t.type.meta, color: t.color.muted },
	section: { gap: t.space.sm },
	heading: { ...t.type.control, color: t.color.fg },
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: t.space.sm },
	problem: { ...t.type.meta, color: t.color.danger },
	note: { ...t.type.meta, color: t.color.muted },
	confirm: { ...t.type.body, color: t.color.fg },
} as const))

export const BranchRules = /* @__PURE__ */ Native.component(BranchRulesLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const editable = editableOf(props)
		const draft = model.draft
		const isNew = draft !== null && !props.rules.some((r) => r.id === draft.id)
		const problemText = (problem: string | null) => (problem === null ? undefined : t(h, problemKey(problem as BranchRuleProblem)))
		const choices = (heading: string, options: ReadonlyArray<{ readonly value: string; readonly label: string; readonly selected: boolean; readonly message: typeof BranchRulesMessage.Type }>) =>
			h.view.style(s.section).prop("role", "radiogroup").prop("accessibilityLabel", heading).children(
				h.text.style(s.heading).children(heading),
				h.view.style(s.wrap).children(options.map((o) => Chip(h, { label: o.label, selected: o.selected, onPress: o.message, testID: `branch-rule-${o.value}` }).key(o.value))),
			)
		const form = (rule: BranchRule) => {
			const busy = busyOf(props, rule.id)
			const refused = refusedOf(props, rule.id)
			const patternProblem = model.problem === "reviews" ? undefined : problemText(model.problem)
			return h.view.style(s.root).prop("accessibilityLabel", isNew ? t(h, "branchRules.newRule") : t(h, "branchRules.editPattern", { pattern: rule.pattern })).children(
				TextField(h, {
					key: "pattern",
					label: t(h, "branchRules.branches"),
					description: t(h, "branchRules.branchesHint"),
					value: rule.pattern,
					placeholder: t(h, "branchRules.patternPlaceholder"),
					autoCapitalize: "none",
					returnKey: "done",
					onChange: (pattern) => BranchRulesMessage.EditedPattern({ pattern }),
					onSubmit: BranchRulesMessage.ClickedSave(),
					testID: "branch-rule-pattern",
					...(patternProblem === undefined ? {} : { error: patternProblem }),
				}),
				choices(t(h, "branchRules.reviews"), Array.from({ length: MAX_REVIEWS + 1 }, (_, n) =>
					({ value: `reviews-${n}`, label: n === 0 ? t(h, "branchRules.noReviews") : formatNumber(n), selected: n === rule.reviews, message: BranchRulesMessage.PickedReviews({ reviews: n }) }))),
				choices(t(h, "branchRules.agents"), AGENT_CHOICES.map((c) =>
					({ value: `agents-${c.value}`, label: t(h, c.label), selected: c.value === rule.agents, message: BranchRulesMessage.PickedAgents({ agents: c.value }) }))),
				Switch(h, { key: "checks", label: t(h, "branchRules.checks"), checked: rule.checks, onToggle: (on) => BranchRulesMessage.ToggledChecks({ on }) }),
				Switch(h, { key: "force", label: t(h, "branchRules.forcePush"), checked: rule.forcePush, onToggle: (on) => BranchRulesMessage.ToggledForcePush({ on }) }),
				(refused !== null || model.problem === "reviews") && h.text.style(s.problem).prop("role", "alert").children(refused ?? problemText(model.problem)!),
				h.view.style(s.actions).children(
					Button(h, { label: t(h, "branchRules.cancel"), size: "sm", emphasis: "ghost", onPress: BranchRulesMessage.ClickedCancel() }),
					Button(h, { label: t(h, "branchRules.save"), size: "sm", tone: "primary", busy, onPress: BranchRulesMessage.ClickedSave(), testID: "branch-rule-save" }),
				),
			)
		}
		const row = (rule: BranchRule, i: number) => {
			const editing = draft !== null && draft.id === rule.id
			const removing = model.removing === rule.id
			const refused = refusedOf(props, rule.id)
			return h.view.key(rule.id).style({ ...s.row, ...(i === 0 ? s.first : {}) }).prop("testID", `branch-rule-${rule.id}`).children(
				editing ? form(draft) : h.view.style(s.line).children(
					h.view.style(s.text).prop("accessible", true).prop("accessibilityLabel", `${rule.pattern}, ${ruleSummary(h, rule)}`).children(
						h.text.style(s.pattern).children(rule.pattern),
						h.text.style(s.summary).children(ruleSummary(h, rule)),
					),
					editable && !removing && Button(h, { label: t(h, "branchRules.edit"), size: "sm", emphasis: "ghost", disabled: draft !== null || busyOf(props, rule.id), accessibilityLabel: t(h, "branchRules.editPattern", { pattern: rule.pattern }), onPress: BranchRulesMessage.ClickedEdit({ id: rule.id }), testID: `branch-rule-edit-${rule.id}` }),
					editable && !removing && Button(h, { label: t(h, "branchRules.remove"), size: "sm", emphasis: "ghost", tone: "danger", disabled: busyOf(props, rule.id), accessibilityLabel: t(h, "branchRules.removePattern", { pattern: rule.pattern }), onPress: BranchRulesMessage.ClickedRemove({ id: rule.id }), testID: `branch-rule-remove-${rule.id}` }),
				),
				removing && h.view.style(s.section).children(
					h.text.style(s.confirm).children(t(h, "branchRules.removePattern", { pattern: rule.pattern })),
					h.text.style(s.note).children(t(h, "branchRules.removeNote")),
					h.view.style(s.actions).children(
						Button(h, { label: t(h, "branchRules.keep"), size: "sm", onPress: BranchRulesMessage.ClickedKeep() }),
						Button(h, { label: t(h, "branchRules.remove"), size: "sm", tone: "danger", emphasis: "solid", onPress: BranchRulesMessage.ConfirmedRemove({ id: rule.id }), testID: `branch-rule-confirm-${rule.id}` }),
					),
				),
				!editing && refused !== null && h.text.style(s.problem).prop("role", "alert").children(refused),
			)
		}
		return h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			props.rules.length === 0 && !isNew
				? EmptyState(h, { title: t(h, "branchRules.empty"), hint: t(h, "branchRules.emptyHint"), density: "compact" })
				: h.view.style(s.card).children(
					props.rules.map(row),
					isNew && h.view.key(draft.id).style({ ...s.row, ...(props.rules.length === 0 ? s.first : {}) }).children(form(draft)),
				),
			editable && draft === null && Button(h, { label: t(h, "branchRules.add"), size: "sm", emphasis: "outline", onPress: BranchRulesMessage.ClickedAdd(), testID: "branch-rule-add" }),
			props.readOnly !== undefined && h.text.style(s.note).children(props.readOnly),
		)
	},
})
