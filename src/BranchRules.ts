import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AGENT_CHOICES, BranchRulesEvents, BranchRulesLogic, BranchRulesMessage, BranchRulesProps, busyOf, editableOf, problemKey, refusedOf, ruleSummary } from "./BranchRules.core.ts"
import type { BranchRule, BranchRuleProblem } from "./domain/BranchRule.ts"
import { MAX_REVIEWS } from "./domain/BranchRule.ts"
import { formatNumber } from "./domain/Format.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { EmptyState } from "./EmptyState.ts"
import { FormField, Input, Select } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { branchRulesLabels } from "./locale/en/branchRules.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, family, font, leading, space, stroke, weight } from "./tokens.stylex.ts"

// Branch Rules: what it takes to change a repository's branches. Each rule names branches by a
// pattern and says how many reviews a pull request needs, whether its checks must pass, whether a
// force push is allowed, and what coding agents may do there. One rule opens to edit at a time;
// Remove asks in place. Every change is a request the app answers through `outcome`.
//
//   BranchRules(h, { props: { label: "Branch rules for fieldwork/web", rules, outcome },
//     onEmit: only({ RequestedSave: ({ rule }) => Msg.SavedRule({ rule }), RequestedRemove: ({ id }) => Msg.RemovedRule({ id }) }) })

export { BranchRulesEvents, BranchRulesProps }

const { t } = labels(branchRulesLabels)

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	row: { display: "flex", flexDirection: "column", gap: space.md, paddingBlock: space.md, paddingInline: space.lg, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	line: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	pattern: { margin: 0, fontFamily: family.mono, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere" },
	summary: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	form: { display: "flex", flexDirection: "column", gap: space.md },
	fields: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(11rem, 1fr))", alignItems: "start", gap: space.md },
	mono: { fontFamily: family.mono },
	checks: { display: "flex", flexWrap: "wrap", gap: space.lg },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	problem: { marginInlineEnd: "auto", fontSize: font.sm, color: color.danger },
	confirm: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.fg },
	confirmText: { marginInlineEnd: "auto", display: "flex", flexDirection: "column", gap: space.xxs },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
})

export const BranchRules = /* @__PURE__ */ Html.component(BranchRulesLogic).make({
	view: (h, model) => {
		const p = h.props
		const editable = editableOf(p)
		const draft = model.draft
		const isNew = draft !== null && !p.rules.some((r) => r.id === draft.id)
		const problemText = (problem: string | null) => (problem === null ? null : t(h, problemKey(problem as BranchRuleProblem)))
		const form = (rule: BranchRule) => {
			const id = (field: string) => h.id(`branch-rule-${field}`)
			const busy = busyOf(p, rule.id)
			const refused = refusedOf(p, rule.id)
			return h.form.attrs({ "aria-label": isNew ? t(h, "branchRules.newRule") : t(h, "branchRules.editPattern", { pattern: rule.pattern }), novalidate: "", ...sx(styles.form) })
				.on("submit", BranchRulesMessage.ClickedSave(), { preventDefault: true })
				.children(
					h.div.attrs(sx(styles.fields)).children(
						FormField(h, { id: id("pattern"), label: t(h, "branchRules.branches"), description: t(h, "branchRules.branchesHint"), ...(model.problem === "pattern" || model.problem === "spaces" || model.problem === "taken" ? { error: problemText(model.problem)! } : {}) }, (attrs) =>
							Input(h, { style: styles.mono }).attrs({ ...attrs, spellcheck: "false", autocomplete: "off", placeholder: t(h, "branchRules.patternPlaceholder") }).value(rule.pattern)
								.on("input", ({ value }) => BranchRulesMessage.EditedPattern({ pattern: value }))),
						FormField(h, { id: id("reviews"), label: t(h, "branchRules.reviews") }, (attrs) =>
							Select(h).attrs(attrs).on("change", ({ value }) => BranchRulesMessage.PickedReviews({ reviews: Number(value) })).children(
								Array.from({ length: MAX_REVIEWS + 1 }, (_, n) => h.option.key(String(n)).attrs({ value: String(n), selected: n === rule.reviews ? "" : undefined }).children(n === 0 ? t(h, "branchRules.noReviews") : formatNumber(n))))),
						FormField(h, { id: id("agents"), label: t(h, "branchRules.agents") }, (attrs) =>
							Select(h).attrs(attrs).on("change", ({ value }) => BranchRulesMessage.PickedAgents({ agents: value })).children(
								AGENT_CHOICES.map((c) => h.option.key(c.value).attrs({ value: c.value, selected: c.value === rule.agents ? "" : undefined }).children(t(h, c.label))))),
					),
					h.div.attrs(sx(styles.checks)).children(
						Checkbox(h, { key: "checks", checked: rule.checks, label: t(h, "branchRules.checks"), onToggle: (on) => BranchRulesMessage.ToggledChecks({ on }) }),
						Checkbox(h, { key: "force", checked: rule.forcePush, label: t(h, "branchRules.forcePush"), onToggle: (on) => BranchRulesMessage.ToggledForcePush({ on }) }),
					),
					h.div.attrs(sx(styles.footer)).children(
						h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem === "reviews" ? problemText(model.problem) : refused),
						Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button" }).on("click", BranchRulesMessage.ClickedCancel()).children(t(h, "branchRules.cancel")),
						Button(h, { size: "sm", tone: "primary", emphasis: "solid" }).attrs({ type: "submit", "aria-busy": busy ? "true" : undefined }).disabled(busy).children(t(h, "branchRules.save")),
					),
				)
		}
		const row = (rule: BranchRule) => {
			const editing = draft !== null && draft.id === rule.id
			const removing = model.removing === rule.id
			return h.li.key(rule.id).attrs({ "aria-label": rule.pattern, ...sx(styles.row) }).children(
				editing ? form(draft) : h.div.attrs(sx(styles.line)).children(
					h.div.attrs(sx(styles.text)).children(
						h.p.attrs(sx(styles.pattern)).children(rule.pattern),
						h.p.attrs(sx(styles.summary)).children(ruleSummary(h, rule)),
					),
					editable && !removing && h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": t(h, "branchRules.editPattern", { pattern: rule.pattern }) }).disabled(draft !== null || busyOf(p, rule.id))
							.on("click", BranchRulesMessage.ClickedEdit({ id: rule.id })).children(t(h, "branchRules.edit")),
						Button(h, { size: "sm", emphasis: "ghost", tone: "danger" }).attrs({ type: "button", "aria-label": t(h, "branchRules.removePattern", { pattern: rule.pattern }) }).disabled(busyOf(p, rule.id))
							.on("click", BranchRulesMessage.ClickedRemove({ id: rule.id })).children(t(h, "branchRules.remove")),
					),
				),
				removing && h.div.attrs({ role: "group", "aria-label": t(h, "branchRules.removePattern", { pattern: rule.pattern }), ...sx(styles.confirm) }).children(
					h.div.attrs(sx(styles.confirmText)).children(
						h.span.children(t(h, "branchRules.removePattern", { pattern: rule.pattern })),
						h.span.attrs(sx(styles.note)).children(t(h, "branchRules.removeNote")),
					),
					Button(h, { size: "sm" }).attrs({ type: "button" }).on("click", BranchRulesMessage.ClickedKeep()).children(t(h, "branchRules.keep")),
					Button(h, { size: "sm", tone: "danger", emphasis: "solid" }).attrs({ type: "button" }).on("click", BranchRulesMessage.ConfirmedRemove({ id: rule.id })).children(t(h, "branchRules.remove")),
				),
				!editing && refusedOf(p, rule.id) !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(refusedOf(p, rule.id)),
			)
		}
		return h.div.attrs({ role: "group", "aria-label": p.label, ...sx(styles.root) }).children(
			p.rules.length === 0 && !isNew
				? EmptyState(h, { title: t(h, "branchRules.empty"), hint: t(h, "branchRules.emptyHint"), density: "compact", headingLevel: 3 })
				: h.ul.attrs(sx(styles.list)).children(
					p.rules.map(row),
					isNew && h.li.key(draft.id).attrs({ "aria-label": t(h, "branchRules.newRule"), ...sx(styles.row) }).children(form(draft)),
				),
			editable && draft === null && h.div.children(Button(h, { size: "sm", emphasis: "outline" }).attrs({ type: "button" }).on("click", BranchRulesMessage.ClickedAdd()).children(t(h, "branchRules.add"))),
			p.readOnly !== undefined && h.p.attrs(sx(styles.note)).children(p.readOnly),
		)
	},
})
