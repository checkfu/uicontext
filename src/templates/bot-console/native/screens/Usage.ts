import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatCost, formatNumber, formatTokenCount } from "../../../../domain/Format.ts"
import { BarList } from "../../../../native/BarList.ts"
import { Callout } from "../../../../native/Callout.ts"
import { FactGrid } from "../../../../native/FactGrid.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { GetUsage, ReloadUsage } from "../../queries/GetUsage.ts"
import { GetBudgets, ReloadBudgets, SetLimit } from "../../queries/Budgets.ts"
import { type Budget, limitProblem, resetsWords, stopped } from "../../budgets.ts"
import { Button } from "../../../../native/Button.ts"
import { Meter } from "../../../../native/Meter.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"

import { WatchBots } from "../../queries/WatchBots.ts"
import { sessionLimit, totalOf, totalsBy, unpricedNote, UsagePeriod, usagePeriods } from "../../usage.ts"

// What the bots cost on a phone: the period, the totals, then cost by bot and by person, with the
// same notes as the browser for requests with no price and a month read only in part.

const UsageMessage = UiSchema.TaggedEnum({
	PickedPeriod: { period: UsagePeriod },
	PressedRetry: {},
	PressedRetryBudgets: {},
	PressedLimit: { bot: Schema.NullOr(Schema.String), draft: Schema.String },
	TypedLimit: { draft: Schema.String },
	PressedSave: {},
	PressedRemove: {},
	ClosedLimit: {},
	Saved: {},
	Refused: { reason: Schema.String },
})

/** The limit being set in the sheet: no bot is the team's. */
const Editing = Schema.Struct({ bot: Schema.NullOr(Schema.String), draft: Schema.String, saving: Schema.Boolean, error: Schema.optional(Schema.String) })

const dollars = (n: number) => formatCost(n)
const setLimit = (bot: string | null, limit: number | null) => SetLimit.make({ bot, limit }).pipe(Command.match({
	onSuccess: () => UsageMessage.Saved(),
	onFailure: ({ reason }) => UsageMessage.Refused({ reason }),
}))
const limitDraft = (b: Budget) => (b.limit === null ? "" : String(b.limit))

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
	budget: { gap: t.space.xs, paddingVertical: t.space.sm, borderRadius: t.corner.control },
	plain: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: t.space.md },
	plainName: { ...t.type.control, color: t.color.fg },
	plainValue: { ...t.type.control, fontWeight: t.weight.regular, color: t.color.muted, fontVariant: ["tabular-nums"] },
	budgetAction: { ...t.type.meta, color: t.color.accent, alignSelf: "flex-end" },
	pressed: { opacity: t.state.pressed },
} as const))

export const UsageScreen = Native.component({
	name: "UsageScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ period: UsagePeriod, editing: Schema.optional(Schema.NullOr(Editing)) }),
	message: UsageMessage,
	reads: { theme: themeSource },
	queries: {
		usage: { query: GetUsage, args: ({ model }) => ({ period: model.period }) },
		bots: { query: WatchBots, args: () => ({}) },
		budgets: { query: GetBudgets, args: () => ({}) },
	},
}).make({
	init: () => ({ period: "7d" as const }),
	update: {
		PickedPeriod: ($, { period }) => $.evolve({ period }),
		PressedRetry: ($) => $.run(ReloadUsage.make({ period: $.model.period })),
		PressedRetryBudgets: ($) => $.run(ReloadBudgets.make({})),
		PressedLimit: ($, { bot, draft }) => $.evolve({ editing: { bot, draft, saving: false } }),
		TypedLimit: ($, { draft }) => ($.model.editing == null ? $.model : $.evolve({ editing: { ...$.model.editing, draft, error: undefined } })),
		PressedSave: ($) => {
			const editing = $.model.editing
			if (editing == null || editing.saving) return $.model
			const limit = Number(editing.draft.trim().replace(/^\$/u, ""))
			const problem = editing.draft.trim() === "" ? "Enter an amount above $0." : limitProblem(limit)
			return problem !== undefined ? $.evolve({ editing: { ...editing, error: problem } }) : $.evolve({ editing: { ...editing, saving: true } }).run(setLimit(editing.bot, limit))
		},
		PressedRemove: ($) => ($.model.editing == null || $.model.editing.saving ? $.model : $.evolve({ editing: { ...$.model.editing, saving: true } }).run(setLimit($.model.editing.bot, null))),
		ClosedLimit: ($) => $.evolve({ editing: null }),
		Saved: ($) => $.evolve({ editing: null }),
		Refused: ($, { reason }) => ($.model.editing == null ? $.model : $.evolve({ editing: { ...$.model.editing, saving: false, error: reason } })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const bots = AsyncResult.isSuccess(h.queries.bots) ? h.queries.bots.value : []
		const nameOf = (bot: string) => bots.find((b) => b.id === bot)?.name ?? bot
		const page = h.props.page
		const editing = model.editing ?? null
		const budgets = QueryView(h, h.queries.budgets, {
			label: "Loading budgets",
			retry: UsageMessage.PressedRetryBudgets(),
			ready: (all) => {
				const resets = resetsWords(all.resets)
				const row = (b: Budget) => {
					const name = b.bot === null ? "Team" : nameOf(b.bot)
					const words = b.limit === null ? `${dollars(b.used)} · no limit` : `${dollars(b.used)} of ${dollars(b.limit)}`
					const meter = [
						// no limit, no bar: a full one would read as used up
						b.limit === null
							? h.view.style(s.plain).children(h.text.style(s.plainName).children(name), h.text.style(s.plainValue).children(words))
							: Meter(h, {
								key: b.bot ?? "team", label: name, value: Math.min(b.used, b.limit), max: b.limit, valueText: words, thin: true,
								...(stopped(b) ? { advice: `New turns wait until the month turns. ${resets}.` } : {}),
							}),
						all.canSet && h.text.style(s.budgetAction).children(b.limit === null ? "Set a limit" : "Change limit"),
					]
					// an owner or admin presses the row to set its limit; everyone else reads it
					return all.canSet
						? Pressable(h, { onPress: UsageMessage.PressedLimit({ bot: b.bot, draft: limitDraft(b) }), props: { ...pressFeedback(s.pressed) } }).key(b.bot ?? "team").style(s.budget)
							.prop("role", "button").prop("accessibilityLabel", `${name}, ${words}`).prop("accessibilityHint", "Sets the monthly limit").prop("testID", `budget-${b.bot ?? "team"}`).children(...meter)
						: h.view.key(b.bot ?? "team").style(s.budget).children(...meter)
				}
				return h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Monthly budgets"),
					h.text.style(s.empty).children(`${all.canSet ? "A turn holds a little while it runs." : "Owners and admins set these."} At a limit, new turns wait. ${resets}.`),
					row(all.team),
					...all.bots.map(row),
				)
			},
		})
		const editingName = editing === null ? "" : editing.bot === null ? "the team" : nameOf(editing.bot)
		const editingLimit = editing === null || !AsyncResult.isSuccess(h.queries.budgets) ? null
			: (editing.bot === null ? h.queries.budgets.value.team : h.queries.budgets.value.bots.find((b) => b.bot === editing.bot))?.limit ?? null
		const sheet = Sheet(h, {
			key: "limit",
			open: editing !== null,
			title: editing === null ? "" : `Monthly limit for ${editingName}`,
			description: "In dollars. At the limit, new turns wait for the month to turn.",
			onOpenChange: (open) => (open ? undefined : UsageMessage.ClosedLimit()),
			children: editing === null ? [] : [TextField(h, {
				key: "limit-field", label: "Limit", value: editing.draft, keyboard: "decimal-pad", placeholder: "50", autoFocus: true, returnKey: "done",
				...(editing.error === undefined ? {} : { error: editing.error }),
				onChange: (draft) => UsageMessage.TypedLimit({ draft }), onSubmit: UsageMessage.PressedSave(), testID: "budget-limit",
			})],
			footer: editing === null ? [] : [
				editingLimit !== null && Button(h, { label: "Remove limit", emphasis: "ghost", disabled: editing.saving, onPress: UsageMessage.PressedRemove() }),
				Button(h, { label: editing.saving ? "Saving…" : "Save", tone: "primary", busy: editing.saving, onPress: UsageMessage.PressedSave() }),
			],
		})
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
				SegmentedControl(h, {
					key: "period", label: "Period", value: model.period, fullWidth: true,
					options: usagePeriods.map((p) => ({ value: p.value, label: p.label })),
					onChange: (value) => UsageMessage.PickedPeriod({ period: value === "30d" ? "30d" : "7d" }),
				}),
				budgets,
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
			sheet,
		)
	},
})
