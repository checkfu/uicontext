import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatCost, formatNumber, formatTokenCount } from "../../../../domain/Format.ts"
import { BarList } from "../../../../native/BarList.ts"
import { Callout } from "../../../../native/Callout.ts"
import { FactGrid } from "../../../../native/FactGrid.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { GetUsage, ReloadUsage } from "../../queries/GetUsage.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { sessionLimit, totalOf, totalsBy, unpricedNote, UsagePeriod, usagePeriods } from "../../usage.ts"

// What the bots cost on a phone: the period, the totals, then cost by bot and by person, with the
// same notes as the browser for requests with no price and a month read only in part.

const UsageMessage = UiSchema.TaggedEnum({
	PickedPeriod: { period: UsagePeriod },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	body: { padding: t.space.xl, gap: t.space.xl, paddingBottom: 0 },
	// under a large title, which brings its own gap
	titled: { paddingTop: 0 },
	heading: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	section: { gap: t.space.sm },
	stack: { gap: t.space.xl },
	empty: { ...t.type.meta, color: t.color.muted },
} as const))

export const UsageScreen = Native.component({
	name: "UsageScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ period: UsagePeriod }),
	message: UsageMessage,
	reads: { theme: themeSource },
	queries: {
		usage: { query: GetUsage, args: ({ model }) => ({ period: model.period }) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: () => ({ period: "7d" as const }),
	update: {
		PickedPeriod: ($, { period }) => $.evolve({ period }),
		PressedRetry: ($) => $.run(ReloadUsage.make({ period: $.model.period })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const bots = AsyncResult.isSuccess(h.queries.bots) ? h.queries.bots.value : []
		const nameOf = (bot: string) => bots.find((b) => b.id === bot)?.name ?? bot
		const page = h.props.page
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
				SegmentedControl(h, {
					key: "period", label: "Period", value: model.period, fullWidth: true,
					options: usagePeriods.map((p) => ({ value: p.value, label: p.label })),
					onChange: (value) => UsageMessage.PickedPeriod({ period: value === "30d" ? "30d" : "7d" }),
				}),
				QueryView(h, h.queries.usage, {
					label: "Loading usage",
					retry: UsageMessage.PressedRetry(),
					ready: (report) => {
						if (report.rows.length === 0) return h.text.style(s.empty).children("No bot has run in this period.")
						const total = totalOf(report.rows)
						const unpriced = unpricedNote(total.unpriced)
						const list = (title: string, key: "bot" | "person") => h.view.key(key).style(s.section).children(
							h.text.style(s.heading).prop("role", "heading").children(title),
							BarList(h, {
								label: `Cost ${title.toLowerCase()}`, headings: [key === "bot" ? "Bot" : "Person", "Cost", "Tokens"], format: (n) => formatCost(n), sorted: false,
								items: totalsBy(report.rows, key).map((t) => ({ id: t.id, label: key === "bot" ? nameOf(t.id) : t.id, value: t.cost, columns: [formatTokenCount(t.tokens)] })),
							}),
						)
						return h.view.style(s.stack).children(
							FactGrid(h, {
								columns: 2, size: "lg",
								facts: [
									{ label: "Est. cost", value: formatCost(total.cost) },
									{ label: "Sessions", value: formatNumber(total.sessions), hint: `${formatTokenCount(total.tokens)} tokens` },
								],
							}),
							report.truncated && Callout(h, { tone: "warning" }, `These totals count the newest ${formatNumber(sessionLimit)} sessions; there were more.`),
							unpriced !== undefined && Callout(h, { tone: "info" }, unpriced),
							list("By bot", "bot"),
							report.scope === "everyone"
								? list("By person", "person")
								: h.text.style(s.empty).children("Only your own. The workspace owner sees everyone's."),
						)
					},
				}),
			),
		)
	},
})
