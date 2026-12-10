import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { BarList } from "../../../../BarList.ts"
import { Callout } from "../../../../Callout.ts"
import { formatCost, formatNumber, formatTokenCount } from "../../../../domain/Format.ts"
import { FactGrid } from "../../../../FactGrid.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { color, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { BudgetsPanel } from "../../components/BudgetsPanel.ts"
import { Bot } from "../../domain/Bot.ts"
import { GetUsage, ReloadUsage } from "../../queries/GetUsage.ts"
import { botHref } from "../../routes.ts"
import { BotsLive } from "../../services/Bots.ts"
import { sessionLimit, totalOf, totalsBy, unpricedNote, UsagePeriod, usagePeriods, type UsageReport, type UsageTotal } from "../../usage.ts"

// `/usage`: what the bots cost over the last 7 or 30 days. Totals first, then by bot and by person,
// each with its sessions and tokens. Requests to a model with no known price are counted apart, and
// a month with more sessions than a report reads says its totals are partial.

const phone = "@container usage (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "usage", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	section: { display: "flex", flexDirection: "column", gap: space.md },
	label: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	// one list over the other, so each keeps room for its tokens and sessions
	groups: { display: "flex", flexDirection: "column", gap: space.xl },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	notes: { display: "flex", flexDirection: "column", gap: space.sm },
})

const UsagePageMessage = UiSchema.TaggedEnum({
	PickedPeriod: { period: UsagePeriod },
	ClickedRetry: {},
})

const sessionsOf = (n: number) => `${formatNumber(n)} ${n === 1 ? "session" : "sessions"}`

export const UsagePageNoDeps = Html.component({
	name: "UsagePage",
	props: Schema.Struct({ bots: Schema.Array(Bot), sidebarId: Schema.String }),
	model: Schema.Struct({ period: UsagePeriod }),
	message: UsagePageMessage,
	queries: { usage: { query: GetUsage, args: ({ model }) => ({ period: model.period }) } },
}).make({
	init: () => ({ period: "7d" as const }),
	update: {
		PickedPeriod: ($, { period }) => $.evolve({ period }),
		ClickedRetry: ($) => $.run(ReloadUsage.make({ period: $.model.period })),
	},
	view: (h, model) => {
		const nameOf = (bot: string) => h.props.bots.find((b) => b.id === bot)?.name ?? bot
		const shares = (id: string, title: string, list: ReadonlyArray<UsageTotal>, link: boolean) =>
			h.section.attrs({ "aria-labelledby": id, ...sx(styles.section) }).children(
				h.h2.attrs({ id, ...sx(styles.label) }).children(title),
				BarList(h, {
					label: `Cost ${title.toLowerCase()}`, headings: [title === "By bot" ? "Bot" : "Person", "Cost", "Tokens", "Sessions"], format: (n) => formatCost(n), sorted: false,
					items: list.map((t) => ({
						id: t.id, label: link ? nameOf(t.id) : t.id, value: t.cost, ...(link ? { href: botHref(t.id) } : {}),
						columns: [formatTokenCount(t.tokens), formatNumber(t.sessions)],
					})),
				}),
			)
		const ready = (report: UsageReport) => {
			const total = totalOf(report.rows)
			const unpriced = unpricedNote(total.unpriced)
			if (report.rows.length === 0) return h.p.attrs(sx(styles.empty)).children("No bot has run in this period.")
			return [
				h.div.key("facts").children(FactGrid(h, {
					label: usagePeriods.find((p) => p.value === report.period)?.label ?? "", columns: 3, minWidth: 96, size: "lg",
					facts: [
						{ label: "Est. cost", value: formatCost(total.cost) },
						{ label: "Tokens", value: formatTokenCount(total.tokens) },
						{ label: "Sessions", value: formatNumber(total.sessions), hint: `${formatNumber(total.requests)} model requests` },
					],
				})),
				(unpriced !== undefined || report.truncated) && h.div.key("notes").attrs(sx(styles.notes)).children(
					report.truncated && Callout(h, { tone: "warning" }, `These totals count the newest ${formatNumber(sessionLimit)} sessions; there were more.`),
					unpriced !== undefined && Callout(h, { tone: "info" }, unpriced),
				),
				h.div.key("groups").attrs(sx(styles.groups)).children(
					shares("usage-bots", "By bot", totalsBy(report.rows, "bot"), true),
					report.scope === "everyone"
						? shares("usage-people", "By person", totalsBy(report.rows, "person"), false)
						: h.p.attrs(sx(styles.empty)).children(`Only your own: ${sessionsOf(total.sessions)}. The workspace owner sees everyone's.`),
				),
			]
		}
		return h.section.attrs({ "aria-labelledby": "usage-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "usage-title", ...sx(styles.title) }).children("Usage"),
				SegmentedControl(h, {
					key: "period", label: "Period", size: "sm", value: model.period,
					options: usagePeriods.map((p) => ({ value: p.value, label: p.label })),
					onChange: (value) => UsagePageMessage.PickedPeriod({ period: value === "30d" ? "30d" : "7d" }),
				}),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				BudgetsPanel(h, { key: "budgets", props: { bots: h.props.bots.map((b) => ({ id: b.id, name: b.name })) } }),
				QueryView(h, h.queries.usage, {
					label: "Loading usage",
					copy: { Unreachable: "Couldn’t load usage." },
					retry: UsagePageMessage.ClickedRetry(),
					ready: (report) => ready(report),
				}),
			)),
		)
	},
})

export const UsagePage = UsagePageNoDeps.pipe(Component.provide(GetUsage.layer.pipe(Layer.provide(BotsLive))))
