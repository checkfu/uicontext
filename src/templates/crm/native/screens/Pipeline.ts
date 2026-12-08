import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { addDays } from "../../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import type { Item } from "../../../../domain/Record.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Board } from "../../../../native/Board.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { drawsLargeTitle, LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { due, localDate, moneyShort } from "../../components/format.ts"
import { type Deal, dealFields, dealItem, isOpen, me, Stage, stageLabel, weighted } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { CrmRoute, dealHref } from "../../routes.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { EditRecord, movedToast } from "../../writes.ts"

// The pipeline on a phone: open deals in columns by stage, side by side, with what the pipeline is
// worth above them. Hold a card to carry it to another stage, or use Move to… in its actions; the
// card lands at once, and a refusal (Won needs an amount) sends it back with the reason. A tap opens
// the deal over the board. Its toast offers Undo. Mine or everyone's, as on the web. The board
// scrolls sideways, so its large title stays put above it.

const PipelineMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedOwner: { owner: Schema.String },
	RequestedEdit: Edit.fields,
	SucceededMove: { request: Schema.String, deal: Schema.String, name: Schema.String, from: Stage, to: Schema.String },
	FailedMove: { request: Schema.String, reason: Schema.String },
	RequestedOpen: { item: Schema.String },
})

const PipelineModel = Schema.Struct({
	owner: Schema.Literals(["mine", "everyone"]),
	outcomes: Schema.Array(Outcome),
})

const styles = themed((t) => ({
	frame: { flex: 1, backgroundColor: t.color.app },
	screen: { flex: 1, backgroundColor: t.color.app, gap: t.space.md, paddingTop: t.space.md },
	// the large title's own space below it is the gap
	titled: { paddingTop: 0 },
	top: { paddingHorizontal: t.space.lg, gap: t.space.md },
	stats: { flexDirection: "row", gap: t.space.md },
	stat: { flex: 1, padding: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, gap: t.space.xxs },
	statLabel: { ...t.type.meta, color: t.color.muted },
	statValue: { ...t.type.section, color: t.color.fg, fontVariant: ["tabular-nums"] },
	board: { flex: 1 },
} as const))

/** What a card says under its name: the next step and when, or that there is none. */
const nextLine = (deal: Deal, today: string) => {
	if (deal.nextStep === null) return { note: "No next step", attention: true }
	const when = deal.nextStep.due === null ? "" : ` · ${due(deal.nextStep.due, today)}`
	return { note: `Next: ${deal.nextStep.text}${when}`, attention: deal.nextStep.due !== null && deal.nextStep.due < today }
}

const settle = (outcomes: ReadonlyArray<Outcome>, request: string, outcome: Outcome) => [...outcomes.filter((x) => x.request !== request), outcome]

export const PipelineScreen = Native.component({
	name: "PipelineScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: PipelineModel,
	message: PipelineMessage,
	reads: { theme: themeSource },
	queries: {
		deals: { query: ListDeals, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
}).make({
	init: () => ({ owner: "mine", outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		PickedOwner: ($, { owner }) => $.evolve({ owner: owner === "everyone" ? "everyone" : "mine" }),
		RequestedEdit: ($, { request, item, key, value }) => {
			const deal = AsyncResult.getOrElse($.queries.deals, () => []).find((d) => d.id === item)
			if (deal === undefined) return $.model
			return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(EditRecord.make({ kind: "deal", id: item, key, value }).pipe(Command.match({
				onSuccess: () => PipelineMessage.SucceededMove({ request, deal: deal.id, name: deal.name, from: deal.stage, to: key === "stage" && typeof value === "string" ? value : "" }),
				onFailure: (e) => PipelineMessage.FailedMove({ request, reason: e._tag === "CrmRefused" ? e.reason : "This deal no longer exists." }),
			})))
		},
		SucceededMove: ($, { request, deal, name, from, to }) => {
			const settled = $.evolve({ outcomes: (o) => settle(o, request, accepted(request)) })
			if (to === "" || to === from) return settled
			// the toast's Undo puts it back: its id carries the deal and the stage it left
			const won = to === "won"
			return settled.send(ToastProvider, showToast({ id: movedToast(deal, from), title: won ? `Won ${name}` : `Moved to ${stageLabel(to)}`, ...(won ? {} : { description: name }), variant: won ? "success" : "neutral" }))
		},
		FailedMove: ($, { request, reason }) => $.evolve({ outcomes: (o) => settle(o, request, refused(request, reason)) }),
		RequestedOpen: ($, { item }) => $.run(Router.push(CrmRoute, CrmRoute.Deal({ params: { id: item } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const today = localDate(h.props.now)
		const deals = AsyncResult.getOrElse(h.queries.deals, () => [])
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const loading = !AsyncResult.isSuccess(h.queries.deals) || AsyncResult.isInitial(h.queries.companies)
		// a failure says so, where the board would otherwise wait
		const loaded = AsyncResult.all([h.queries.deals, h.queries.companies])
		const page = h.props.page
		if (AsyncResult.isFailure(loaded)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, loaded, { label: "Loading the pipeline", fill: true, retry: PipelineMessage.PressedRetry(), ready: () => null }))
		const mine = model.owner === "everyone" ? deals : deals.filter((d) => d.owner === me.id)
		const recent = addDays(today, -30)
		const companyName = new Map(companies.map((c) => [c.id, c.name]))
		// open deals, and those closed this last month, so a win stays in sight for a while
		const records: ReadonlyArray<Item> = mine
			.filter((d) => isOpen(d.stage) || d.closeDate >= recent)
			.map((deal) => {
				const line = isOpen(deal.stage) ? nextLine(deal, today) : { note: deal.stage === "lost" && deal.lostReason !== null ? deal.lostReason : undefined, attention: false }
				const name = companyName.get(deal.company)
				return {
					...dealItem(deal, dealHref(deal.id), null),
					...(name === undefined ? {} : { prefix: name }),
					...(line.note === undefined ? {} : { note: line.note }),
					...(line.attention ? { attention: true } : {}),
				}
			})
		const open = mine.filter((d) => isOpen(d.stage))
		const sum = (list: ReadonlyArray<Deal>, value: (d: Deal) => number) => list.reduce((n, d) => n + value(d), 0)
		const stat = (label: string, value: number) =>
			h.view.style(s.stat).prop("accessible", true).prop("accessibilityLabel", `${label}: ${loading ? "loading" : moneyShort(value)}`).children(
				h.text.style(s.statLabel).children(label),
				h.text.style(s.statValue).children(loading ? "—" : moneyShort(value)),
			)
		return h.view.style(s.frame).children(LargeTitle(h, page), h.view.style({ ...s.screen, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
			h.view.style(s.top).children(
				SegmentedControl(h, {
					label: "Whose deals",
					value: model.owner,
					fullWidth: true,
					options: [{ value: "mine", label: "My deals" }, { value: "everyone", label: "Everyone's" }],
					onChange: (owner) => PipelineMessage.PickedOwner({ owner }),
				}),
				h.view.style(s.stats).children(stat("Open pipeline", sum(open, (d) => d.amount ?? 0)), stat("Weighted", Math.round(sum(open, weighted)))),
			),
			h.view.style(s.board).children(Board(h, {
				key: `board:${model.owner}`,
				props: {
					label: "Pipeline",
					records,
					fields: dealFields(companies),
					view: { groupBy: "stage", sort: [{ key: "closeDate", direction: "asc" }] },
					card: [{ key: "amount" }, { key: "closeDate" }, { key: "owner", at: "corner" }],
					total: "amount",
					outcomes: model.outcomes,
					loading,
					columnWidth: "narrow",
				},
				onEmit: only({
					RequestedEdit: (e) => PipelineMessage.RequestedEdit(e),
					RequestedOpen: ({ item }) => PipelineMessage.RequestedOpen({ item }),
				}),
			})),
		))
	},
})
