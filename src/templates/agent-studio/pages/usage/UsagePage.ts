import { Component, UiSchema } from "effect/ui"
import { EmptyState } from "../../../../States.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatCount, formatNumber } from "../../../../domain/Format.ts"
import { formatCost, formatTokenCount } from "../../../../TurnFooter.ts"
import { UsageMeter } from "../../../../Usage.ts"
import { BarList } from "../../../../BarList.ts"
import { FactGrid } from "../../../../FactGrid.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { chatsOf, me, models, ownerOf, Repo, usageOf, Workspace } from "../../domain/Workspace.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetBudget } from "../../queries/GetBudget.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { WorkspacesLive } from "../../services/Workspaces.ts"
import { workspaceHref } from "../../routes.ts"
import { localeSource } from "../../../../Locale.ts"

// `/usage`: what the agents cost. Spend against the runner's budget (when it sets one), tokens and
// spend by model, by repository and by person, each repository's monthly limit (warned at 80%), and
// the workspaces that cost the most, sorted by cost or tokens.

const UsagePageProps = Schema.Struct({
	workspaces: Schema.Array(Workspace),
	/** the repositories, to show each by its name rather than its id */
	repos: Schema.optional(Schema.Array(Repo)),
})
const UsagePageMessage = UiSchema.TaggedEnum({ ClickedSort: { by: Schema.Literals(["cost", "tokens"]) } })

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xxl, inlineSize: "100%", maxInlineSize: 960, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 639px)": space.lg } },
	// the page's header row over its scrolling body, as every page in the app heads itself
	bar: {
		position: "sticky", insetBlockStart: 0, zIndex: 1, display: "flex", alignItems: "center", gap: space.md, flexShrink: 0, minBlockSize: density.header, boxSizing: "border-box",
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.xs, backgroundColor: color.panel,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	title: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	section: { display: "flex", flexDirection: "column", gap: space.md },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	label: { margin: 0, fontSize: font.meta, fontWeight: weight.medium, color: color.faint },
	rows: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) 9rem 6rem minmax(0, 8rem) 5.5rem", "@container (max-width: 639px)": "minmax(0, 1fr) 5.5rem" },
		alignItems: "center",
		columnGap: space.lg,
		// no lines between rows, as every list in the app
		minBlockSize: density.row,
		paddingInline: space.md,
		borderRadius: corner.control,
		fontSize: font.sm,
	},
	name: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	archived: { color: color.faint },
	muted: { color: color.muted, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: { default: "block", "@container (max-width: 639px)": "none" } },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	numWide: { display: { default: "block", "@container (max-width: 639px)": "none" } },
	meter: { blockSize: 6, borderRadius: corner.pill, backgroundColor: color.raised, overflow: "hidden", display: { default: "block", "@container (max-width: 639px)": "none" } },
	fill: { display: "block", blockSize: "100%", borderRadius: corner.pill, backgroundColor: color.agent },
	share: (inlineSize: string) => ({ inlineSize }),
	groups: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 720px)": "minmax(0, 1fr)" }, gap: space.xxl },
})

/** Tokens and spend for one model or repository, with its share of all tokens. */
interface Share { readonly name: string; readonly tokens: number; readonly cost: number }

const spent = (r: { readonly tokens: number; readonly cost: number }) => r.tokens > 0 || r.cost > 0

export const UsagePageNoDeps = Html.component({
	name: "UsagePage",
	props: UsagePageProps,
	model: Schema.Struct({ by: Schema.Literals(["cost", "tokens"]) }),
	message: UsagePageMessage,
	reads: { locale: localeSource },
	queries: { budget: { query: GetBudget, args: () => ({}) }, models: { query: ListModels, args: () => ({}) }, settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({ by: "cost" as const }),
	update: { ClickedSort: ($, { by }) => $.evolve({ by }) },
	view: (h, model) => {
		const all = h.props.workspaces
		const repoName = (id: string) => h.props.repos?.find((r) => r.id === id)?.name ?? id
		const rows = all.map((w) => ({ w, ...usageOf(w) })).filter(spent).sort((a, b) => (model.by === "cost" ? b.cost - a.cost : b.tokens - a.tokens))
		const total = rows.reduce((s, r) => ({ tokens: s.tokens + r.tokens, cost: s.cost + r.cost }), { tokens: 0, cost: 0 })
		const top = Math.max(...rows.map((r) => (model.by === "cost" ? r.cost : r.tokens)), 1)
		const turns = all.flatMap((w) => chatsOf(w).flatMap((c) => c.turns))
		// the models anything was spent on, by the provider's names; a model that's gone keeps its id
		const known = AsyncResult.isSuccess(h.queries.models) ? h.queries.models.value : models
		const byModel: ReadonlyArray<Share> = [...new Set([...known.map((m) => m.id), ...turns.map((t) => t.model)])].map((id) => {
			const of = turns.filter((t) => t.model === id)
			return { name: known.find((m) => m.id === id)?.name ?? id, tokens: of.reduce((s, t) => s + t.tokens, 0), cost: of.reduce((s, t) => s + t.cost, 0) }
		}).filter(spent).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
		const byRepo: ReadonlyArray<Share> = [...new Set(rows.map((r) => r.w.repo))].map((repo) => {
			const of = rows.filter((r) => r.w.repo === repo)
			return { name: repoName(repo), tokens: of.reduce((s, r) => s + r.tokens, 0), cost: of.reduce((s, r) => s + r.cost, 0) }
		}).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
		const byPerson: ReadonlyArray<Share> = [...new Set(rows.map((r) => ownerOf(r.w, me.name)))].map((name) => {
			const of = rows.filter((r) => ownerOf(r.w, me.name) === name)
			return { name, tokens: of.reduce((s, r) => s + r.tokens, 0), cost: of.reduce((s, r) => s + r.cost, 0) }
		}).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
		const limits = (AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.repos : []).flatMap((r) => (r.budget === null ? [] : [{
			repo: r.repo, limit: r.budget, used: Math.round(rows.filter((x) => x.w.repo === r.repo).reduce((s, x) => s + x.cost, 0) * 100) / 100,
		}]))
		const budget = AsyncResult.isSuccess(h.queries.budget) ? h.queries.budget.value : null
		const shares = (id: string, title: string, label: string, list: ReadonlyArray<Share>) =>
			h.section.attrs({ "aria-labelledby": id, ...sx(styles.section) }).children(
				h.h2.attrs({ id, ...sx(styles.label) }).children(title),
				list.length === 0
					? EmptyState(h, { title: "Nothing spent yet", hint: "Spend shows here once an agent works.", density: "compact" })
					: BarList(h, {
						label,
						headings: [title === "Models" ? "Model" : title === "By person" ? "Person" : "Repository", "Cost", "Tokens"],
						format: formatCost,
						sorted: false,
						items: list.map((m) => ({ id: m.name, label: m.name, value: m.cost, columns: [formatTokenCount(m.tokens)] })),
					}),
			)
		return h.div.attrs(sx(styles.page)).children(h.header.attrs(sx(styles.bar)).children(h.h1.attrs(sx(styles.title)).children("Usage")), h.div.attrs(sx(styles.body)).children(
			FactGrid(h, {
				label: "This month",
				columns: 3,
				minWidth: 96,
				size: "lg",
				facts: [
					{ label: "Workspaces", value: formatNumber(all.length) },
					{ label: "Est. cost", value: formatCost(total.cost) },
					{ label: "Tokens", value: formatTokenCount(total.tokens) },
				],
			}),
			budget !== null && UsageMeter(h, {
				label: "Budget", used: Math.round(total.cost * 100) / 100, limit: budget.dollars, unit: "USD", period: budget.period,
				...(budget.resets === undefined ? {} : { resets: budget.resets }), ...(budget.atLimit === undefined ? {} : { atLimit: budget.atLimit }),
			}),
			limits.length > 0 && h.section.attrs({ "aria-labelledby": "usage-limits", ...sx(styles.section) }).children(
				h.h2.attrs({ id: "usage-limits", ...sx(styles.label) }).children("Repository limits"),
				h.div.attrs(sx(styles.groups)).children(limits.map((l) => h.div.key(l.repo).children(UsageMeter(h, {
					label: repoName(l.repo), used: l.used, limit: l.limit, unit: "USD", period: "this month",
					atLimit: "New turns in this repository wait until the limit rises or the month ends.",
				})))),
			),
			h.div.attrs(sx(styles.groups)).children(
				shares("usage-models", "Models", "Usage by model", byModel),
				shares("usage-repos", "By repository", "Usage by repository", byRepo),
				byPerson.length > 1 && shares("usage-people", "By person", "Usage by person", byPerson),
			),
			h.section.attrs({ "aria-labelledby": "usage-workspaces", ...sx(styles.section) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.h2.attrs({ id: "usage-workspaces", ...sx(styles.label) }).children("Workspaces"),
					SegmentedControl(h, {
						label: "Sort by",
						size: "sm",
						value: model.by,
						options: [{ value: "cost", label: "Cost" }, { value: "tokens", label: "Tokens" }],
						onChange: (by) => UsagePageMessage.ClickedSort({ by: by === "tokens" ? "tokens" : "cost" }),
					}),
				),
				rows.length === 0
					? EmptyState(h, { title: "No runs this month", hint: "Each workspace shows here once its agent runs.", density: "compact" })
					: h.ul.attrs({ "aria-label": `Workspaces by ${model.by}`, ...sx(styles.rows) }).children(rows.map((r) => {
						const value = model.by === "cost" ? r.cost : r.tokens
						return h.li.key(r.w.id).attrs(sx(styles.row)).children(
							h.a.attrs({ href: workspaceHref(r.w.id), ...sx(styles.name, r.w.archived && styles.archived) }).children(r.w.title),
							h.span.attrs(sx(styles.muted)).children(repoName(r.w.repo)),
							h.span.attrs({ title: formatCount(r.tokens, "token"), ...sx(styles.num, styles.numWide) }).children(formatTokenCount(r.tokens)),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.meter) }).children(h.span.attrs(sx(styles.fill, styles.share(`${Math.max(2, Math.round((value / top) * 100))}%`)))),
							h.span.attrs(sx(styles.num)).children(formatCost(r.cost)),
						)
					})),
			),
		))
	},
})

/** The usage page, reading the budget from `Workspaces`. */
export const UsagePage = UsagePageNoDeps.pipe(Component.provide(Layer.mergeAll(GetBudget.layer, GetSettings.layer).pipe(Layer.provide(WorkspacesLive), Layer.merge(ListModels.layer))))
