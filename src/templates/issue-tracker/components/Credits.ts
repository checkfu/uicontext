import * as stylex from "@stylexjs/stylex"
import { AsyncResult } from "effect/reactivity"
import { Html } from "effect/ui/html"
import { Button } from "../../../Button.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { FormField, Input, Select } from "../../../FormControls.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { Switch } from "../../../Switch.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { UsageLimit } from "../../../Usage.ts"
import { formatTime } from "../../../domain/Time.ts"
import { CreditsLogic, CreditsMessage, limitProps, noticeAt, reloadShown, scopeOptions } from "../credits.ts"
import { AiFeature, aiFeatureName, balanceOf, CreditPool, dollars, MIN_TOP_UP, periodName, poolBalance, poolLabel, runCost, SpendPeriod, spentOf, totalsBy, UsageRange, usageRangeName, usesIn } from "../domain/Credits.ts"
import { personName } from "../domain/Workspace.ts"

// AI credits in the browser's Settings. What it does is in ../credits.ts, shared with the phone.

const styles = stylex.create({
	notice: { margin: 0, fontSize: font.sm, color: color.success },
	danger: { color: color.danger },
	balance: { margin: 0, fontSize: font.xxl, fontWeight: weight.semibold, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" },
	pools: { margin: 0, display: "flex", flexWrap: "wrap", columnGap: space.md, rowGap: 2, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	list: { listStyle: "none", margin: 0, padding: 0 },
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.sm, paddingInline: space.lg, paddingBlock: space.sm,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderColor: color.line, fontSize: font.sm,
	},
	what: { display: "grid", gap: 2, minWidth: 0 },
	meta: { fontSize: font.xs, color: color.muted },
	ended: { color: color.faint },
	figure: { fontVariantNumeric: "tabular-nums", color: color.fg },
	form: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.sm },
	amount: { inlineSize: "8rem" },
	line: { flexBasis: "100%" },
	limits: { display: "grid", gap: space.lg },
	limit: { paddingBlockEnd: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderColor: color.line },
	columns: { display: "grid", gridTemplateColumns: { default: "1fr 1fr", "@media (max-width: 639px)": "1fr" }, gap: space.lg },
	empty: { margin: 0, padding: space.lg, fontSize: font.sm, color: color.muted },
	spent: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	spentTotal: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

const day = (iso: string) => formatTime(iso, {}, { month: "short", day: "numeric", year: "numeric" })

export const CreditsPanel = Html.component(CreditsLogic).make({
	view: (h, model) => {
		const { now } = h.props
		const loaded = AsyncResult.isSuccess(h.queries.credits) ? h.queries.credits.value : null
		if (loaded === null) return SettingsBody(h, { title: "Credits", headingLevel: 1, children: [h.p.attrs({ role: "status", ...sx(styles.empty) }).children(AsyncResult.isFailure(h.queries.credits) ? "Couldn’t load the credits." : "Loading…")] })
		const credits = loaded
		const reload = reloadShown(model, credits.reload)
		const uses = usesIn(credits.uses, model.usage, now)
		// what the last change said, beside its form
		const said = (...at: ReadonlyArray<string>) => {
			const notice = noticeAt(model, ...at)
			return h.p.attrs({ role: notice?.tone === "danger" ? "alert" : "status", ...sx(liveRegion.quiet, styles.notice, notice?.tone === "danger" && styles.danger, styles.line) }).children(notice?.text ?? null)
		}
		const total = (rows: ReadonlyArray<{ readonly key: string; readonly amount: number }>, label: (key: string) => string, name: string) =>
			rows.length === 0 ? h.p.attrs(sx(styles.empty)).children(model.usage === "all" ? "Nothing spent yet." : `Nothing spent in the last ${usageRangeName[model.usage]}.`) : h.ul.attrs({ "aria-label": name, ...sx(styles.list) }).children(...rows.map((r) =>
				h.li.key(r.key).attrs(sx(styles.row)).children(h.span.children(label(r.key)), h.span.attrs(sx(styles.figure)).children(dollars(r.amount)))))
		return SettingsBody(h, {
			title: "Credits",
			headingLevel: 1,
			lead: "What the AI’s runs draw on. A run takes from the credits that end soonest; a feature switched off, an empty balance or a spend limit stops it before it starts.",
			children: [
				SettingsSection(h, {
					title: "Balance",
					children: [
						h.p.attrs(sx(styles.balance)).children(dollars(balanceOf(credits, now))),
						h.p.attrs(sx(styles.pools)).children(...CreditPool.literals.map((p) => h.span.key(p).children(`${poolLabel[p]} ${dollars(poolBalance(credits, p, now))}`))),
					],
				}),
				SettingsSection(h, {
					title: "Credits and when they end",
					card: "flush",
					children: h.ul.attrs({ "aria-label": "Credits and when they end", ...sx(styles.list) }).children(...credits.grants.toSorted((a, b) => b.expires.localeCompare(a.expires)).map((g) => {
						const ended = g.expires <= now
						return h.li.key(g.id).attrs(sx(styles.row, ended && styles.ended)).children(
							h.span.attrs(sx(styles.what)).children(poolLabel[g.pool], h.span.attrs(sx(styles.meta)).children(ended ? `Ended ${day(g.expires)}` : `Ends ${day(g.expires)} · ${dollars(g.amount)} at first`)),
							h.span.attrs(sx(styles.figure)).children(`${dollars(g.left)} left`),
						)
					})),
				}),
				SettingsSection(h, {
					title: "Add credits",
					description: `Purchased credits last a year. The smallest top-up is ${dollars(MIN_TOP_UP)}.`,
					children: h.form.attrs({ novalidate: "", "aria-label": "Add credits", ...sx(styles.form) }).on("submit", CreditsMessage.PressedTopUp()).children(
						FormField(h, { id: "credits-top-up", label: "Amount (USD)" }, (attrs) => Input(h, { style: styles.amount }).attrs({ ...attrs, inputmode: "decimal", placeholder: "100" }).value(model.topUp).on("input", ({ value }) => CreditsMessage.EditedTopUp({ value }))),
						Button(h, { tone: "primary" }).attrs({ type: "submit", ...(model.busy ? { "aria-disabled": "true" } : {}) }).children("Add credits"),
						said("TopUp"),
					),
				}),
				SettingsSection(h, {
					title: "Automatic reload",
					description: "Buys more once the balance falls under a line, so runs don’t stop.",
					children: h.form.attrs({ novalidate: "", "aria-label": "Automatic reload", ...sx(styles.form) }).on("submit", CreditsMessage.PressedSaveReload()).children(
						h.div.attrs(sx(styles.line)).children(Switch(h, { checked: reload.on, label: "Reload automatically", onToggle: (on) => CreditsMessage.ToggledReload({ on }) })),
						FormField(h, { id: "credits-below", label: "When under (USD)" }, (attrs) => Input(h, { style: styles.amount }).attrs({ ...attrs, inputmode: "decimal", ...(reload.on ? {} : { disabled: "" }) }).value(reload.below).on("input", ({ value }) => CreditsMessage.EditedReload({ field: "below", value }))),
						FormField(h, { id: "credits-add", label: "Add (USD)" }, (attrs) => Input(h, { style: styles.amount }).attrs({ ...attrs, inputmode: "decimal", ...(reload.on ? {} : { disabled: "" }) }).value(reload.add).on("input", ({ value }) => CreditsMessage.EditedReload({ field: "add", value }))),
						Button(h, {}).attrs({ type: "submit", ...(model.busy ? { "aria-disabled": "true" } : {}) }).children("Save reload"),
						said("Reload"),
					),
				}),
				SettingsSection(h, {
					title: "Spend limits",
					description: "A limit stops the runs it covers once they’ve spent it, until the period ends.",
					children: h.div.attrs(sx(styles.limits)).children(
						...credits.limits.map((limit) => h.div.key(limit.id).attrs(sx(styles.limit)).children(UsageLimit(h, {
							key: limit.id,
							props: limitProps(limit),
							onEmit: { RequestedLimit: ({ limit: cap }) => CreditsMessage.ChangedLimit({ id: limit.id, cap }), RequestedClearLimit: () => CreditsMessage.ChangedLimit({ id: limit.id, cap: null }), RequestedMore: () => undefined },
						}))),
						credits.limits.length === 0 && h.p.attrs(sx(styles.meta)).children("No spend limits."),
						h.form.attrs({ novalidate: "", "aria-label": "New spend limit", ...sx(styles.form) }).on("submit", CreditsMessage.PressedAddLimit()).children(
							FormField(h, { id: "limit-scope", label: "For" }, (attrs) => Select(h).attrs(attrs).value(model.limit.scope).on("change", ({ value }) => CreditsMessage.EditedLimit({ field: "scope", value }))
								.children(...scopeOptions.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)))),
							FormField(h, { id: "limit-cap", label: "Limit (USD)" }, (attrs) => Input(h, { style: styles.amount }).attrs({ ...attrs, inputmode: "decimal", placeholder: "50" }).value(model.limit.cap).on("input", ({ value }) => CreditsMessage.EditedLimit({ field: "cap", value }))),
							FormField(h, { id: "limit-period", label: "Every" }, (attrs) => Select(h).attrs(attrs).value(model.limit.period).on("change", ({ value }) => CreditsMessage.EditedLimit({ field: "period", value }))
								.children(...SpendPeriod.literals.map((p) => h.option.key(p).attrs({ value: p }).children(periodName[p])))),
							Button(h, {}).attrs({ type: "submit", ...(model.busy ? { "aria-disabled": "true" } : {}) }).children("Set limit"),
							said("SetLimit", "ClearLimit"),
						),
					),
				}),
				SettingsSection(h, {
					title: "AI features",
					description: "A feature switched off hides where it starts and refuses its runs.",
					aside: said("Switch"),
					card: "flush",
					children: h.ul.attrs({ "aria-label": "AI features", ...sx(styles.list) }).children(...AiFeature.literals.map((f) =>
						h.li.key(f).attrs(sx(styles.row)).children(
							h.span.attrs(sx(styles.what)).children(aiFeatureName[f], h.span.attrs(sx(styles.meta)).children(`About ${dollars(runCost[f])} a run`)),
							Switch(h, { checked: !credits.off.includes(f), ariaLabel: aiFeatureName[f], onToggle: (on) => CreditsMessage.ToggledFeature({ feature: f, on }) }),
						))),
				}),
				h.div.attrs(sx(styles.spent)).children(
					SegmentedControl(h, { label: "Spent in", value: model.usage, size: "sm", options: UsageRange.literals.map((r) => ({ value: r, label: usageRangeName[r] })), onChange: (value) => CreditsMessage.PickedUsageRange({ value }) }),
					h.p.attrs({ role: "status", ...sx(styles.spentTotal) }).children(`${dollars(spentOf(uses))} spent`),
				),
				h.div.attrs(sx(styles.columns)).children(
					SettingsSection(h, { title: "Spent by feature", card: "flush", children: total(totalsBy(uses, (u) => u.feature), (k) => aiFeatureName[AiFeature.literals.find((f) => f === k) ?? "writer"], "Spent by feature") }),
					SettingsSection(h, { title: "Spent by person", card: "flush", children: total(totalsBy(uses, (u) => u.person), personName, "Spent by person") }),
				),
			],
		})
	},
})
