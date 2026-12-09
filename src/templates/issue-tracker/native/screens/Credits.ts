import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Menu } from "../../../../native/Menu.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingsSection } from "../../../../native/Settings.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { UsageLimit } from "../../../../native/Usage.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { CreditsLogic, CreditsMessage, limitProps, noticeAt, reloadShown, scopeOptions } from "../../credits.ts"
import { AiFeature, aiFeatureName, balanceOf, CreditPool, dollars, MIN_TOP_UP, periodName, poolBalance, poolLabel, runCost, SpendPeriod, spentOf, totalsBy, UsageRange, usageRangeName, usesIn } from "../../domain/Credits.ts"
import { personName } from "../../domain/Workspace.ts"

// AI credits on a phone, in Settings' AI tab. What it does is in ../../credits.ts, shared with the
// browser: the balance, adding credits, the reload, spend limits with the kit's Usage Limit, and the
// feature switches, then what was spent by feature and by person, as far back as picked.

const styles = themed((t) => ({
	notice: { ...t.type.meta, color: t.color.success },
	danger: { color: t.color.danger },
	balance: { ...t.type.figure, color: t.color.fg },
	pools: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	block: { gap: t.space.sm, padding: t.space.md },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: 52, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	what: { flex: 1, gap: 2 },
	name: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	form: { gap: t.space.md, padding: t.space.md },
	pick: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	end: { flexDirection: "row", justifyContent: "flex-end" },
	figure: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	subhead: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.md, paddingTop: t.space.md },
} as const))

const day = (iso: string) => formatTime(iso, {}, { month: "short", day: "numeric", year: "numeric" })

export const CreditsSection = Native.component(CreditsLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now } = h.props
		const credits = AsyncResult.isSuccess(h.queries.credits) ? h.queries.credits.value : null
		if (credits === null) return h.view
		const reload = reloadShown(model, credits.reload)
		// what the last change said, beside its form
		const said = (...at: ReadonlyArray<string>) => {
			const notice = noticeAt(model, ...at)
			return notice === null ? null : h.text.style({ ...s.notice, ...(notice.tone === "danger" ? s.danger : {}) }).prop("role", notice.tone === "danger" ? "alert" : "none").children(notice.text)
		}
		const uses = usesIn(credits.uses, model.usage, now)
		const totals = (name: string, rows: ReadonlyArray<{ readonly key: string; readonly amount: number }>, label: (key: string) => string) => h.view.key(name).children(
			h.text.style(s.subhead).prop("role", "heading").children(name),
			...rows.map((r, i) => h.view.key(r.key).children(
				i > 0 && RowSeparator(h, { inset: theme.space.md }),
				h.view.style(s.row).children(h.text.style({ ...s.name, flex: 1 }).prop("numberOfLines", 1).children(label(r.key)), h.text.style(s.figure).children(dollars(r.amount))),
			)),
		)
		const live = credits.grants.filter((g) => g.expires > now && g.left > 0).toSorted((a, b) => a.expires.localeCompare(b.expires))
		return h.view.prop("testID", "credits").children(
			SettingsSection(h, {
				title: "AI credits",
				card: "flush",
				children: h.view.children(
					h.view.style(s.block).children(
						h.text.style(s.balance).prop("testID", "credits-balance").children(dollars(balanceOf(credits, now))),
						h.text.style(s.pools).children(CreditPool.literals.map((p) => `${poolLabel[p]} ${dollars(poolBalance(credits, p, now))}`).join(" · ")),
					),
					...live.map((g) => h.view.key(g.id).children(
						RowSeparator(h, { inset: theme.space.md }),
						h.view.style(s.row).children(
							h.view.style(s.what).children(h.text.style(s.name).children(poolLabel[g.pool]), h.text.style(s.meta).children(`Ends ${day(g.expires)}`)),
							h.text.style(s.meta).children(`${dollars(g.left)} left`),
						),
					)),
				),
			}),
			SettingsSection(h, {
				title: "Add credits",
				description: `Purchased credits last a year. The smallest top-up is ${dollars(MIN_TOP_UP)}.`,
				card: "flush",
				children: h.view.style(s.form).children(
					TextField(h, { key: "top-up", label: "Amount (USD)", placeholder: "100", value: model.topUp, keyboard: "decimal-pad", returnKey: "done", onChange: (value) => CreditsMessage.EditedTopUp({ value }), onSubmit: CreditsMessage.PressedTopUp(), testID: "credits-top-up" }),
					said("TopUp"),
					h.view.style(s.end).children(Button(h, { label: "Add credits", tone: "primary", busy: model.busy, onPress: CreditsMessage.PressedTopUp(), testID: "credits-add" })),
				),
			}),
			SettingsSection(h, {
				title: "Automatic reload",
				card: "flush",
				children: h.view.style(s.form).children(
					Switch(h, { checked: reload.on, label: "Reload automatically", description: "Buys more once the balance falls under a line.", onToggle: (on) => CreditsMessage.ToggledReload({ on }), testID: "credits-reload" }),
					reload.on && TextField(h, { key: "below", label: "When under (USD)", value: reload.below, keyboard: "decimal-pad", onChange: (value) => CreditsMessage.EditedReload({ field: "below", value }) }),
					reload.on && TextField(h, { key: "add", label: "Add (USD)", value: reload.add, keyboard: "decimal-pad", onChange: (value) => CreditsMessage.EditedReload({ field: "add", value }) }),
					said("Reload"),
					h.view.style(s.end).children(Button(h, { label: "Save reload", busy: model.busy, onPress: CreditsMessage.PressedSaveReload(), testID: "credits-save-reload" })),
				),
			}),
			SettingsSection(h, {
				title: "Spend limits",
				description: "A limit stops the runs it covers once they’ve spent it, until the period ends.",
				card: "flush",
				children: h.view.children(
					...credits.limits.map((limit, i) => h.view.key(limit.id).children(
						i > 0 && RowSeparator(h, { inset: theme.space.md }),
						h.view.style(s.block).children(UsageLimit(h, {
							key: limit.id,
							props: limitProps(limit),
							onEmit: { RequestedLimit: ({ limit: cap }) => CreditsMessage.ChangedLimit({ id: limit.id, cap }), RequestedClearLimit: () => CreditsMessage.ChangedLimit({ id: limit.id, cap: null }), RequestedMore: () => undefined },
						})),
					)),
					RowSeparator(h, { inset: theme.space.md }),
					h.view.style(s.form).children(
						h.view.style(s.pick).children(
							h.text.style({ ...s.name, flex: 1 }).children("New limit for"),
							Menu(h, {
								key: "limit-scope",
								props: {
									label: scopeOptions.find((o) => o.value === model.limit.scope)?.label ?? "Workspace",
									title: "Limit for",
									entries: [{ _tag: "Radio", group: "scope", value: model.limit.scope, options: scopeOptions.map(({ value, label }) => ({ value, label })) }],
									size: "sm",
								},
								onEmit: only({ RequestedPickRadio: ({ value }) => CreditsMessage.EditedLimit({ field: "scope", value }) }),
							}),
						),
						TextField(h, { key: "cap", label: "Limit (USD)", placeholder: "50", value: model.limit.cap, keyboard: "decimal-pad", onChange: (value) => CreditsMessage.EditedLimit({ field: "cap", value }), testID: "credits-limit-cap" }),
						SegmentedControl(h, { key: "period", label: "Every", value: model.limit.period, fullWidth: true, size: "sm", options: SpendPeriod.literals.map((p) => ({ value: p, label: periodName[p] })), onChange: (value) => CreditsMessage.EditedLimit({ field: "period", value }) }),
						said("SetLimit", "ClearLimit"),
						h.view.style(s.end).children(Button(h, { label: "Set limit", busy: model.busy, onPress: CreditsMessage.PressedAddLimit(), testID: "credits-set-limit" })),
					),
				),
			}),
			SettingsSection(h, {
				title: "AI features",
				description: "A feature switched off hides where it starts and refuses its runs.",
				card: "flush",
				children: h.view.children(said("Switch"), ...AiFeature.literals.map((f, i) => h.view.key(f).children(
					i > 0 && RowSeparator(h, { inset: theme.space.md }),
					h.view.style(s.row).children(
						h.view.style(s.what).children(h.text.style(s.name).children(aiFeatureName[f]), h.text.style(s.meta).children(`About ${dollars(runCost[f])} a run`)),
						Switch(h, { checked: !credits.off.includes(f), ariaLabel: aiFeatureName[f], onToggle: (on) => CreditsMessage.ToggledFeature({ feature: f, on }), testID: `feature-${f}` }),
					),
				))),
			}),
			SettingsSection(h, {
				title: "Spent",
				card: "flush",
				children: h.view.prop("testID", "credits-spending").children(
					h.view.style(s.block).children(
						SegmentedControl(h, { key: "usage", label: "Spent in", value: model.usage, fullWidth: true, size: "sm", options: UsageRange.literals.map((r) => ({ value: r, label: usageRangeName[r] })), onChange: (value) => CreditsMessage.PickedUsageRange({ value }), testID: "credits-usage-range" }),
						h.text.style(s.balance).prop("testID", "credits-spent").children(dollars(spentOf(uses))),
					),
					uses.length === 0
						? h.text.style({ ...s.meta, ...s.block }).children(model.usage === "all" ? "Nothing spent yet." : `Nothing spent in the last ${usageRangeName[model.usage]}.`)
						: [
							totals("By feature", totalsBy(uses, (u) => u.feature), (k) => aiFeatureName[AiFeature.literals.find((f) => f === k) ?? "writer"]),
							totals("By person", totalsBy(uses, (u) => u.person), personName),
						],
				),
			}),
		)
	},
})
