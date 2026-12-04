import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatCount, formatNumber } from "../../../../domain/Format.ts"
import { formatCost, formatTokenCount } from "../../../../kit/TurnFooter.ts"
import { UsageMeter } from "../../../../kit/Usage.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke } from "../../../../tokens.stylex.ts"
import { chatsOf, models, usageOf, Workspace } from "../../domain/Workspace.ts"
import { GetBudget } from "../../queries/GetBudget.ts"
import { WorkspacesLive } from "../../services/Workspaces.ts"
import { workspaceHref } from "../../routes.ts"

// `/usage`: what the agents cost. Spend against the runner's budget (when it sets one), tokens and
// spend by model and by repository, and the workspaces that cost the most, sorted by cost or tokens.

const UsagePageProps = Schema.Struct({ workspaces: Schema.Array(Workspace) })
const UsagePageMessage = UiSchema.TaggedEnum({ ClickedSort: { by: Schema.Literals(["cost", "tokens"]) } })

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xxl, inlineSize: "100%", maxInlineSize: 960, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 640px)": space.lg } },
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: "-0.01em" },
	tiles: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", "@container (max-width: 560px)": "minmax(0, 1fr)" }, gap: space.md, margin: 0 },
	tile: { display: "flex", flexDirection: "column", gap: space.xs, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	tileLabel: { margin: 0, fontSize: font.xs, color: color.muted, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.06em" },
	tileValue: { margin: 0, fontSize: 26, fontWeight: 600, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.01em" },
	section: { display: "flex", flexDirection: "column", gap: space.md },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	label: { margin: 0, fontSize: font.xs, fontWeight: 600, color: color.faint, fontFamily: font.mono, textTransform: "uppercase", letterSpacing: "0.06em" },
	rows: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.control} + 4px)`, backgroundColor: color.panel, overflow: "hidden" },
	row: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) 9rem 6rem minmax(0, 8rem) 5.5rem", "@container (max-width: 640px)": "minmax(0, 1fr) 5.5rem" },
		alignItems: "center",
		columnGap: space.lg,
		minBlockSize: `calc(${density.row} + 8px)`,
		paddingInline: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		fontSize: font.sm,
	},
	first: { borderTopWidth: 0 },
	name: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	archived: { color: color.faint },
	muted: { color: color.muted, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: { default: "block", "@container (max-width: 640px)": "none" } },
	num: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	numWide: { display: { default: "block", "@container (max-width: 640px)": "none" } },
	bar: { blockSize: 6, borderRadius: corner.pill, backgroundColor: color.raised, overflow: "hidden", display: { default: "block", "@container (max-width: 640px)": "none" } },
	fill: { blockSize: "100%", borderRadius: corner.pill, backgroundColor: color.agent },
	groups: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 720px)": "minmax(0, 1fr)" }, gap: space.xxl },
	modelList: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	models: { display: "grid", gridTemplateColumns: "minmax(0, 10rem) minmax(0, 1fr) 4rem 5rem", alignItems: "center", columnGap: space.lg, fontSize: font.sm },
	sort: { display: "inline-flex", gap: 2, padding: 2, borderRadius: corner.control, backgroundColor: color.raised },
	sortButton: { minBlockSize: `calc(${density.control} - 6px)`, paddingInline: space.md, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`, backgroundColor: "transparent", color: color.muted, fontFamily: font.mono, fontSize: font.xs, cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	sortOn: { backgroundColor: color.panel, color: color.fg, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}` },
	ellipsis: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	empty: { margin: 0, padding: space.lg, fontSize: font.sm, color: color.muted },
})

/** Tokens and spend for one model or repository, with its share of all tokens. */
interface Share { readonly name: string; readonly tokens: number; readonly cost: number }

const spent = (r: { readonly tokens: number; readonly cost: number }) => r.tokens > 0 || r.cost > 0

export const UsagePageNoDeps = Html.component({
	name: "UsagePage",
	props: UsagePageProps,
	model: Schema.Struct({ by: Schema.Literals(["cost", "tokens"]) }),
	message: UsagePageMessage,
	queries: { budget: { query: GetBudget, args: () => ({}) } },
}).make({
	init: () => ({ by: "cost" as const }),
	update: { ClickedSort: ($, { by }) => $.evolve({ by }) },
	view: (h, model) => {
		const all = h.props.workspaces
		const rows = all.map((w) => ({ w, ...usageOf(w) })).filter(spent).sort((a, b) => (model.by === "cost" ? b.cost - a.cost : b.tokens - a.tokens))
		const total = rows.reduce((s, r) => ({ tokens: s.tokens + r.tokens, cost: s.cost + r.cost }), { tokens: 0, cost: 0 })
		const top = Math.max(...rows.map((r) => (model.by === "cost" ? r.cost : r.tokens)), 1)
		const turns = all.flatMap((w) => chatsOf(w).flatMap((c) => c.turns))
		const byModel: ReadonlyArray<Share> = models.map((m) => {
			const of = turns.filter((t) => t.model === m.id)
			return { name: m.name, tokens: of.reduce((s, t) => s + t.tokens, 0), cost: of.reduce((s, t) => s + t.cost, 0) }
		})
		const byRepo: ReadonlyArray<Share> = [...new Set(rows.map((r) => r.w.repo))].map((repo) => {
			const of = rows.filter((r) => r.w.repo === repo)
			return { name: repo, tokens: of.reduce((s, r) => s + r.tokens, 0), cost: of.reduce((s, r) => s + r.cost, 0) }
		}).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
		const budget = AsyncResult.isSuccess(h.queries.budget) ? h.queries.budget.value : null
		const shares = (id: string, title: string, label: string, list: ReadonlyArray<Share>) =>
			h.section.attrs({ "aria-labelledby": id, ...sx(styles.section) }).children(
				h.h2.attrs({ id, ...sx(styles.label) }).children(title),
				list.length === 0
					? h.p.attrs(sx(styles.empty)).children("Nothing spent yet.")
					: h.ul.attrs({ "aria-label": label, ...sx(styles.modelList) }).children(list.map((m) => {
						const share = total.tokens === 0 ? 0 : m.tokens / total.tokens
						return h.li.key(m.name).attrs(sx(styles.models)).children(
							h.span.attrs({ title: m.name, ...sx(styles.ellipsis) }).children(m.name),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.bar) }).children(h.span.attrs({ ...sx(styles.fill), style: `inline-size:${Math.round(share * 100)}%;display:block` })),
							h.span.attrs({ "aria-label": `${Math.round(share * 100)}% of tokens`, ...sx(styles.num) }).children(`${Math.round(share * 100)}%`),
							h.span.attrs(sx(styles.num)).children(formatCost(m.cost)),
						)
					})),
			)
		return h.div.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.body)).children(
			h.h1.attrs(sx(styles.title)).children("Usage"),
			h.dl.attrs(sx(styles.tiles)).children(
				([["Workspaces", formatNumber(all.length)], ["Est. cost", formatCost(total.cost)], ["Tokens", formatTokenCount(total.tokens)]] as const).map(([label, value]) =>
					h.div.key(label).attrs(sx(styles.tile)).children(h.dt.attrs(sx(styles.tileLabel)).children(label), h.dd.attrs(sx(styles.tileValue)).children(value))),
			),
			budget !== null && UsageMeter(h, {
				label: "Budget", used: Math.round(total.cost * 100) / 100, limit: budget.dollars, unit: "USD", period: budget.period,
				...(budget.resets === undefined ? {} : { resets: budget.resets }), ...(budget.atLimit === undefined ? {} : { atLimit: budget.atLimit }),
			}),
			h.div.attrs(sx(styles.groups)).children(
				shares("usage-models", "Models", "Usage by model", byModel),
				shares("usage-repos", "By repository", "Usage by repository", byRepo),
			),
			h.section.attrs({ "aria-labelledby": "usage-workspaces", ...sx(styles.section) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.h2.attrs({ id: "usage-workspaces", ...sx(styles.label) }).children("Workspaces"),
					h.div.attrs({ role: "group", "aria-label": "Sort by", ...sx(styles.sort) }).children((["cost", "tokens"] as const).map((by) =>
						h.button.key(by).attrs({ type: "button", "aria-pressed": `${model.by === by}`, ...sx(styles.sortButton, model.by === by && styles.sortOn) })
							.on("click", UsagePageMessage.ClickedSort({ by })).children(by === "cost" ? "Cost" : "Tokens"))),
				),
				rows.length === 0
					? h.p.attrs(sx(styles.empty)).children("No agent has run yet this month.")
					: h.ul.attrs({ "aria-label": `Workspaces by ${model.by}`, ...sx(styles.rows) }).children(rows.map((r, i) => {
						const value = model.by === "cost" ? r.cost : r.tokens
						return h.li.key(r.w.id).attrs(sx(styles.row, i === 0 && styles.first)).children(
							h.a.attrs({ href: workspaceHref(r.w.id), ...sx(styles.name, r.w.archived && styles.archived) }).children(r.w.title),
							h.span.attrs(sx(styles.muted)).children(r.w.repo),
							h.span.attrs({ title: formatCount(r.tokens, "token"), ...sx(styles.num, styles.numWide) }).children(formatTokenCount(r.tokens)),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.bar) }).children(h.span.attrs({ ...sx(styles.fill), style: `inline-size:${Math.max(2, Math.round((value / top) * 100))}%;display:block` })),
							h.span.attrs(sx(styles.num)).children(formatCost(r.cost)),
						)
					})),
			),
		))
	},
})

/** The usage page, reading the budget from `Workspaces`. */
export const UsagePage = UsagePageNoDeps.pipe(Component.provide(GetBudget.layer.pipe(Layer.provide(WorkspacesLive))))
