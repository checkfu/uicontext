import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Callout } from "../../../../native/Callout.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Meter } from "../../../../native/Meter.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { modelName, usageOf } from "../../domain/Workspace.ts"
import { ALERT_STEPS, alertNotice, alertsOf, type Share, usageBy } from "../../domain/Usage.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { SetBudgetAlerts } from "../../queries/SetBudgetAlerts.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetBudget } from "../../queries/GetBudget.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { cost, tokens } from "../words.ts"

// What the agents cost, on a phone: spend against the budget and each repository's monthly limit,
// the budget's alerts, then tokens and spend by model, by repository, by person (when teammates spent
// too) and by workspace, costliest first.

const UsageMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedSort: { by: Schema.Literals(["cost", "tokens"]) },
	ToggledAlert: { alerts: Schema.Array(Schema.Number) },
	AnsweredAlerts: { refused: Schema.NullOr(Schema.String) },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	body: { padding: t.space.xl, gap: t.space.xl, paddingBottom: 0 },
	// under a large title, which brings its own gap
	titled: { paddingTop: 0 },
	total: { ...t.type.figure, color: t.color.fg, fontVariant: ["tabular-nums"] },
	caption: { ...t.type.meta, color: t.color.muted },
	section: { gap: t.space.xs },
	limit: { paddingBottom: t.space.sm },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row },
	name: { ...t.type.body, color: t.color.fg },
	figure: { ...t.type.body, color: t.color.muted, fontVariant: ["tabular-nums"] },
	strong: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"], minWidth: 64, textAlign: "right" },
} as const))

export const Usage = Native.component({
	name: "Usage",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ by: Schema.Literals(["cost", "tokens"]), refused: Schema.NullOr(Schema.String) }),
	message: UsageMessage,
	reads: { theme: themeSource },
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		budget: { query: GetBudget, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
	},
}).make({
	init: () => ({ by: "cost" as const, refused: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStudio.make()),
		PickedSort: ($, { by }) => $.evolve({ by }),
		ToggledAlert: ($, { alerts }) => $.evolve({ refused: null }).run(SetBudgetAlerts.make({ alerts }).pipe(Command.match({
			onSuccess: () => UsageMessage.AnsweredAlerts({ refused: null }),
			onFailure: ({ reason }) => UsageMessage.AnsweredAlerts({ refused: reason }),
		}))),
		AnsweredAlerts: ($, { refused }) => $.evolve({ refused }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.workspaces)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspaces, { label: "Loading usage", fill: true, retry: UsageMessage.PressedRetry(), ready: () => null }))
		const workspaces = AsyncResult.getOrElse(h.queries.workspaces, () => [])
		const repos = AsyncResult.getOrElse(h.queries.repos, () => [])
		const budget = AsyncResult.getOrElse(h.queries.budget, () => null)
		const total = workspaces.reduce((sum, w) => { const u = usageOf(w); return { tokens: sum.tokens + u.tokens, cost: sum.cost + u.cost } }, { tokens: 0, cost: 0 })
		if (total.tokens === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No usage yet", hint: "Spend shows here once an agent works." }))

		const key = model.by
		const sorted = <A extends { readonly tokens: number; readonly cost: number }>(rows: ReadonlyArray<A>) => [...rows].sort((a, b) => b[key] - a[key])
		const repoName = (id: string) => repos.find((r) => r.id === id)?.name ?? id
		const spentIn = (repo: string) => workspaces.filter((w) => w.repo === repo).reduce((sum, w) => sum + usageOf(w).cost, 0)
		const limits = AsyncResult.getOrElse(h.queries.settings, () => ({ repos: [] as const })).repos.flatMap((r) => (r.budget === null ? [] : [{ repo: r.repo, limit: r.budget, used: spentIn(r.repo) }]))
		const byModel = usageBy(workspaces, "model", modelName)
		const byRepo = usageBy(workspaces, "repo", repoName)
		const byPerson = usageBy(workspaces, "person")
		const notice = budget === null ? null : alertNotice(total.cost, budget)
		const line = (id: string, name: string, sub: string | null, u: { readonly tokens: number; readonly cost: number }, last: boolean) =>
			h.view.key(id).style(s.row).prop("accessible", true).prop("accessibilityLabel", `${name}, ${cost(u.cost)}, ${tokens(u.tokens)} tokens`).children(
				h.view.style({ flex: 1, minWidth: 0 }).children(
					h.text.style(s.name).prop("numberOfLines", 1).children(name),
					sub !== null && h.text.style(s.caption).prop("numberOfLines", 1).children(sub),
				),
				h.text.style(s.figure).children(tokens(u.tokens)),
				h.text.style(s.strong).children(cost(u.cost)),
				!last && RowSeparator(h, { inset: 0 }),
			)

		const shares = (title: string, list: ReadonlyArray<Share>) =>
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(title),
				...sorted(list).map((u, i, all) => line(`${title}-${u.id}`, u.name, null, u, i === all.length - 1)),
			)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
				h.view.style(s.section).children(
					h.text.style(s.total).children(cost(total.cost)),
					h.text.style(s.caption).children(`${tokens(total.tokens)} tokens${budget === null ? "" : ` · ${budget.period}`}`),
				),
				notice !== null && Callout(h, { tone: "warning" }, notice),
				budget !== null && h.view.style(s.section).children(
					Meter(h, { label: `Budget ${budget.period}`, value: total.cost, max: budget.dollars, valueText: `${cost(total.cost)} of ${cost(budget.dollars)}`, warn: budget.dollars * 0.8, critical: budget.dollars }),
					budget.resets !== undefined && h.text.style(s.caption).children(budget.resets),
				),
				budget !== null && h.view.style(s.section).prop("accessibilityLabel", "Tell owners at").children(
					h.text.style(s.heading).prop("role", "heading").children("Alerts"),
					h.view.style(s.chips).children(ALERT_STEPS.map((n) => {
						const on = alertsOf(budget).includes(n)
						const next = on ? alertsOf(budget).filter((a) => a !== n) : [...alertsOf(budget), n]
						return Chip(h, { label: `${formatNumber(n)}%`, selected: on, onPress: UsageMessage.ToggledAlert({ alerts: next }), testID: `alert-${n}` }).key(String(n))
					})),
					h.text.style(s.caption).children(model.refused ?? "Owners hear when spend passes each share of the budget."),
				),
				limits.length > 0 && h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Repository limits"),
					...limits.map((l) => h.view.key(l.repo).style(s.limit).children(
						Meter(h, { label: repoName(l.repo), value: l.used, max: l.limit, valueText: `${cost(l.used)} of ${cost(l.limit)}`, warn: l.limit * 0.8, critical: l.limit }),
					)),
				),
				SegmentedControl(h, {
					value: key,
					label: "Sort by",
					options: [{ value: "cost", label: "Cost" }, { value: "tokens", label: "Tokens" }],
					onChange: (by) => UsageMessage.PickedSort({ by: by === "tokens" ? "tokens" : "cost" }),
				}),
				shares("By model", byModel),
				byRepo.length > 1 && shares("By repository", byRepo),
				byPerson.length > 1 && shares("By person", byPerson),
				h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("By workspace"),
					...sorted(workspaces.map((w) => ({ w, ...usageOf(w) }))).filter((u) => u.tokens > 0).slice(0, 12).map((u, i, all) => line(`w-${u.w.id}`, u.w.title, repoName(u.w.repo), u, i === all.length - 1)),
				),
			),
		)
	},
})
