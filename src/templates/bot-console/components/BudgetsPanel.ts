import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { only } from "../../../Emit.ts"
import { QueryView } from "../../../QueryView.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { UsageLimit } from "../../../Usage.ts"
import { type Budget, MAX_LIMIT, resetsWords, stopped } from "../budgets.ts"
import { GetBudgets, ReloadBudgets, SetLimit } from "../queries/Budgets.ts"
import { BotsLive } from "../services/Bots.ts"

// This month's budgets on the usage page: the team's first, then each bot's. Owners and admins set or
// remove a limit; everyone else reads where each stands.

const BudgetsPanelMessage = UiSchema.TaggedEnum({
	Asked: { key: Schema.String, bot: Schema.NullOr(Schema.String), limit: Schema.NullOr(Schema.Number) },
	Settled: { key: Schema.String },
	Refused: { key: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg },
	label: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	item: { paddingBlock: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	lead: { margin: 0, fontSize: font.sm, color: color.muted },
})

const keyOf = (b: Budget) => b.bot ?? "team"

export const BudgetsPanelNoDeps = Html.component({
	name: "BudgetsPanel",
	props: Schema.Struct({ bots: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: BudgetsPanelMessage,
	queries: { budgets: { query: GetBudgets, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null }),
	update: {
		Asked: ($, { key, bot, limit }) => $.evolve({ outcome: pending(key) }).run(SetLimit.make({ bot, limit }).pipe(Command.match({
			onSuccess: () => BudgetsPanelMessage.Settled({ key }),
			onFailure: ({ reason }) => BudgetsPanelMessage.Refused({ key, reason }),
		}))),
		Settled: ($, { key }) => $.evolve({ outcome: accepted(key) }),
		Refused: ($, { key, reason }) => $.evolve({ outcome: refused(key, reason) }),
		ClickedRetry: ($) => $.run(ReloadBudgets.make({})),
	},
	view: (h, model) => {
		const nameOf = (bot: string) => h.props.bots.find((b) => b.id === bot)?.name ?? bot
		const limitOf = (b: Budget, resets: string, canSet: boolean) => {
			const key = keyOf(b)
			const team = b.bot === null
			return UsageLimit(h, {
				key,
				props: {
					agentId: `budget-${key}`,
					label: team ? "Team" : nameOf(b.bot ?? ""),
					scope: team ? "every bot together" : undefined,
					used: b.used, limit: b.limit, held: b.held, unit: "USD", currency: "USD", period: "this month",
					// the month turns for every budget at once, so the team's says it
					...(team ? { resets } : {}),
					atLimit: stopped(b) ? `New turns ${team ? "for every bot" : `for ${nameOf(b.bot ?? "")}`} wait for the month to turn or a higher limit. Running turns finish.` : undefined,
					can: canSet ? ["edit", "clear"] : [], min: 0.01, max: MAX_LIMIT,
					...(model.outcome?.request === key ? { outcome: model.outcome } : {}),
				},
				onEmit: only({
					RequestedLimit: ({ limit }) => BudgetsPanelMessage.Asked({ key, bot: b.bot, limit }),
					RequestedClearLimit: () => BudgetsPanelMessage.Asked({ key, bot: b.bot, limit: null }),
				}),
			})
		}
		return h.section.attrs({ "aria-labelledby": "budgets-title", ...sx(styles.root) }).children(
			h.h2.attrs({ id: "budgets-title", ...sx(styles.label) }).children("Monthly budgets"),
			QueryView(h, h.queries.budgets, {
				label: "Loading budgets",
				copy: { Unreachable: "Couldn’t load the budgets." },
				retry: BudgetsPanelMessage.ClickedRetry(),
				ready: (budgets) => {
					const resets = resetsWords(budgets.resets)
					return [
						h.p.key("lead").attrs(sx(styles.lead)).children(budgets.canSet
							? "A turn holds a little while it runs. At a limit, new turns wait for the month to turn."
							: "Owners and admins set these. At a limit, new turns wait for the month to turn."),
						h.ul.key("list").attrs({ "aria-label": "Budgets", ...sx(styles.list) }).children(
							[budgets.team, ...budgets.bots].map((b) => h.li.key(keyOf(b)).attrs(sx(styles.item)).children(limitOf(b, resets, budgets.canSet))),
						),
					]
				},
			}),
		)
	},
})

export const BudgetsPanel = BudgetsPanelNoDeps.pipe(Component.provide(Layer.mergeAll(GetBudgets.layer, SetLimit.layer).pipe(Layer.provide(BotsLive))))
