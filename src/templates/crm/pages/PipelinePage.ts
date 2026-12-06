import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { Stat } from "../../../charts/Stat.ts"
import { addDays } from "../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { type Item, Value } from "../../../domain/Record.ts"
import { Select } from "../../../FormControls.ts"
import { Board } from "../../../Board.ts"
import { Edit } from "../../../Property.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { sx } from "../../../Sx.ts"
import { showToast, ToastProvider } from "../../../Toast.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { frame, PageBar, FrameIcon } from "../../../AppFrame.ts"
import { due, localDate } from "../components/format.ts"
import { NewDealDialog } from "../components/NewDeal.ts"
import { CrmTag, type Deal, dealFields, dealItem, isOpen, me, NewDeal, Stage, stageLabel, team, weighted } from "../domain/Crm.ts"
import { ListCompanies } from "../queries/ListCompanies.ts"
import { ListDeals } from "../queries/ListDeals.ts"
import { ReloadCrm } from "../queries/ReloadCrm.ts"
import { CrmRoute, dealHref, SIDEBAR } from "../routes.ts"
import { Crm, CrmLive } from "../services/Crm.ts"
import { pageKeys } from "../../../PageKeys.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`: the pipeline. Open deals in columns by stage, each column's amount on its header, and above
// them what the pipeline is worth: open, weighted by each stage's odds, closing this month, and won
// this month. Drag a card (or press Mod+Arrow on it) to move a deal; the move shows at once, a
// refusal sends the card back with the reason, and a toast offers Undo. Every card says its next
// step, and a deal without one, or with one overdue, asks for attention.

export const PipelinePageMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	SucceededMoveDeal: { request: Schema.String, deal: Schema.String, from: Stage, to: Stage },
	FailedMoveDeal: { request: Schema.String, reason: Schema.String },
	RequestedOpen: { item: Schema.String },
	RequestedNewDeal: { stage: Schema.optional(Schema.String) },
	ClosedNewDeal: {},
	SubmittedNewDeal: { deal: NewDeal },
	SucceededCreateDeal: { id: Schema.String, name: Schema.String },
	FailedCreateDeal: { reason: Schema.String },
	PickedOwner: { owner: Schema.String },
	/** an agent moves a deal to a stage by the deal's id */
	RequestedMoveDeal: { deal: Schema.String, stage: Stage },
	ClickedRetry: {},
})

export class MoveDeal extends Command.Service<MoveDeal>()("crm/MoveDeal", {
	args: { request: Schema.String, deal: Schema.String, from: Stage, key: Schema.String, value: Value },
	success: PipelinePageMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ request, deal, from, key, value }) =>
		crm.update({ kind: "deal", id: deal, key, value }).pipe(Effect.match({
			onSuccess: () => PipelinePageMessage.SucceededMoveDeal({ request, deal, from, to: key === "stage" && Schema.is(Stage)(value) ? value : from }),
			onFailure: (error) => PipelinePageMessage.FailedMoveDeal({ request, reason: error._tag === "CrmRefused" ? error.reason : "This deal no longer exists." }),
		}))))
}

export class CreateDeal extends Command.Service<CreateDeal>()("crm/CreateDeal", {
	args: { deal: NewDeal },
	success: PipelinePageMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ deal }) =>
		crm.createDeal(deal).pipe(Effect.match({
			onSuccess: (created) => PipelinePageMessage.SucceededCreateDeal({ id: created.id, name: created.name }),
			onFailure: ({ reason }) => PipelinePageMessage.FailedCreateDeal({ reason }),
		}))))
}

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	stats: { display: "grid", gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", "@container (max-width: 900px)": "repeat(2, minmax(0, 1fr))" },
		gap: space.md, paddingInline: { default: space.xl, [narrow]: space.lg }, paddingBlock: space.lg, flexShrink: 0 },
	stat: { paddingBlock: space.lg, paddingInline: space.lg },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden",
		paddingInline: { default: space.lg, [narrow]: space.sm } },
	owner: { width: "11rem", maxWidth: "40vw" },
	newLabel: { display: { default: "inline", "@container (max-width: 480px)": "none" } },
})

const PipelinePageModel = Schema.Struct({
	outcomes: Schema.Array(Outcome),
	/** moves sent and not answered yet: the stats count each deal where it was dropped */
	moving: Schema.Record(Schema.String, Stage),
	/** the new-deal form: the stage it starts in, or null when closed */
	creating: Schema.NullOr(Schema.Struct({ stage: Stage, error: Schema.NullOr(Schema.String), busy: Schema.Boolean, key: Schema.Number })),
	/** "all", or a teammate's id */
	owner: Schema.String,
	opened: Schema.Number,
})
type PipelinePageModel = typeof PipelinePageModel.Type

const PipelineAgent = Agent.contract({
	component: "PipelinePage",
	message: PipelinePageMessage,
	id: () => "crm-pipeline",
	label: () => "Pipeline",
	snapshot: {
		schema: Schema.Struct({ owner: Schema.String, creating: Schema.Boolean }),
		from: (model: PipelinePageModel) => ({ owner: model.owner, creating: model.creating !== null }),
	},
	actions: {
		RequestedMoveDeal: { description: "Move a deal to a stage: lead, qualified, proposal, negotiation, won or lost" },
		SubmittedNewDeal: { description: "Create a deal with a name, a company (Existing by id, or New by name), a stage, an amount, a close date and an owner" },
		PickedOwner: { description: "Show one teammate's deals by id (jordan, priya, marcus, sofia, kenji), or all" },
	},
})

/** What a card says under its name: the next step and when, or that there is none. */
const nextLine = (deal: Deal, today: string) => {
	if (deal.nextStep === null) return { note: "No next step", attention: true }
	const when = deal.nextStep.due === null ? "" : ` · ${due(deal.nextStep.due, today)}`
	return { note: `Next: ${deal.nextStep.text}${when}`, attention: deal.nextStep.due !== null && deal.nextStep.due < today }
}

const firstOfMonth = (today: string) => `${today.slice(0, 8)}01`

export const PipelinePageNoDeps = Html.component({
	name: "PipelinePage",
	props: Schema.Struct({ now: Schema.String }),
	model: PipelinePageModel,
	message: PipelinePageMessage,
	queries: {
		deals: { query: ListDeals, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], moving: {}, creating: null }),
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
}).make({
	init: () => ({ outcomes: [], moving: {}, creating: null, owner: "all", opened: 0 }),
	subscriptions: ($) => [
		PipelineAgent($),
		// n adds a deal, as the button does; never while typing or with a dialog open
		pageKeys("Pipeline", [{ key: "n", message: PipelinePageMessage.RequestedNewDeal({}) }]),
	],
	update: {
		RequestedEdit: ($, { request, item, key, value }) => {
			const deal = AsyncResult.getOrElse($.queries.deals, () => []).find((d) => d.id === item)
			if (deal === undefined) return $.model
			return $.evolve({
				outcomes: (o) => [...o.slice(-40), pending(request)],
				moving: (m) => (key === "stage" && Schema.is(Stage)(value) ? { ...m, [item]: value } : m),
			}).run(MoveDeal.make({ request, deal: item, from: deal.stage, key, value }).pipe(Command.afterRefetch("3 seconds")))
		},
		RequestedMoveDeal: ($, { deal, stage }) => {
			const found = AsyncResult.getOrElse($.queries.deals, () => []).find((d) => d.id === deal)
			if (found === undefined || found.stage === stage) return $.model
			const request = `agent:${deal}:${stage}:${$.model.outcomes.length}`
			return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)], moving: (m) => ({ ...m, [deal]: stage }) })
				.run(MoveDeal.make({ request, deal, from: found.stage, key: "stage", value: stage }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededMoveDeal: ($, { request, deal, from, to }) => {
			const settled = $.evolve({
				outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)],
				moving: (m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== deal)),
			})
			if (from === to) return settled
			const name = AsyncResult.getOrElse($.queries.deals, () => []).find((d) => d.id === deal)?.name ?? "The deal"
			const won = to === "won"
			return $.send(ToastProvider, showToast({
				id: `moved:${deal}:${from}`,
				title: won ? `Won ${name}` : `Moved to ${stageLabel(to)}`,
				...(won ? {} : { description: name }),
				variant: won ? "success" : "neutral",
			})).evolve({
				outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)],
				moving: (m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== deal)),
			})
		},
		FailedMoveDeal: ($, { request, reason }) => $.evolve({
			outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)],
			moving: (m) => {
				const deal = request.startsWith("agent:") ? request.split(":")[1] : undefined
				return deal === undefined ? {} : Object.fromEntries(Object.entries(m).filter(([id]) => id !== deal))
			},
		}),
		RequestedOpen: ($, { item }) => $.run(Router.push(CrmRoute, CrmRoute.Deal({ params: { id: item } })).pipe(Command.asNoop)),
		RequestedNewDeal: ($, { stage }) => $.model.creating !== null ? $.model : $.evolve({
			creating: { stage: Schema.is(Stage)(stage) && stage !== "won" && stage !== "lost" ? stage : "lead", error: null, busy: false, key: $.model.opened + 1 },
			opened: (n) => n + 1,
		}),
		ClosedNewDeal: ($) => $.evolve({ creating: null }),
		SubmittedNewDeal: ($, { deal }) => $.evolve({ creating: (c) => (c === null ? c : { ...c, busy: true, error: null }) })
			.run(CreateDeal.make({ deal }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededCreateDeal: ($, { id, name }) => $.send(ToastProvider, showToast({ id: `created:${id}`, title: `Added ${name}`, variant: "success" }))
			.evolve({ creating: null }),
		FailedCreateDeal: ($, { reason }) => $.evolve({ creating: (c) => (c === null ? c : { ...c, busy: false, error: reason }) }),
		PickedOwner: ($, { owner }) => $.evolve({ owner }),
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const today = localDate(h.props.now)
		const dealsResult = h.queries.deals
		const deals = AsyncResult.getOrElse(dealsResult, () => [])
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		// the cards name each deal's company, so they wait for the companies too rather than change
		// when the names land; companies that fail to load leave the cards without them
		const loading = !AsyncResult.isSuccess(dealsResult) || AsyncResult.isInitial(h.queries.companies)
		const mine = model.owner === "all" ? deals : deals.filter((d) => d.owner === model.owner)
		// where each deal is now, counting moves still on their way
		const live = mine.map((d) => (model.moving[d.id] === undefined ? d : { ...d, stage: model.moving[d.id]! }))
		const recent = addDays(today, -30)
		const companyName = new Map(companies.map((c) => [c.id, c.name]))
		const records: ReadonlyArray<Item> = mine
			.filter((d) => isOpen(d.stage) || d.closeDate >= recent || model.moving[d.id] !== undefined)
			.map((deal) => {
				const line = isOpen(deal.stage) ? nextLine(deal, today) : { note: deal.stage === "lost" && deal.lostReason !== null ? deal.lostReason : undefined, attention: false }
				return {
					...dealItem(deal, dealHref(deal.id), null),
					prefix: companyName.get(deal.company),
					...(line.note === undefined ? {} : { note: line.note }),
					...(line.attention ? { attention: true } : {}),
				}
			})
		const open = live.filter((d) => isOpen(d.stage))
		const sum = (list: ReadonlyArray<Deal>, value: (d: Deal) => number) => list.reduce((s, d) => s + value(d), 0)
		const monthStart = firstOfMonth(today)
		const nextMonth = addDays(`${today.slice(0, 7)}-28`, 4).slice(0, 8) + "01"
		const closingThisMonth = open.filter((d) => d.closeDate >= monthStart && d.closeDate < nextMonth)
		const wonThisMonth = live.filter((d) => d.stage === "won" && d.closeDate >= monthStart)
		const fields = dealFields(companies)
		const creating = model.creating
		const pipeline = () => h.div.attrs(sx(frame.page)).children(
			h.div.attrs({ role: "group", "aria-label": "Pipeline summary", ...sx(styles.stats) }).children(
				// one label loading or loaded: a count added on arrival wrapped it to a second line on a
				// phone and pushed the board down; the sidebar's Deals link counts the open deals
				Stat(h, { label: "Open pipeline", value: loading ? null : sum(open, (d) => d.amount ?? 0), loading, format: { style: "currency", currency: "USD" }, style: styles.stat, locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Weighted forecast", value: loading ? null : Math.round(sum(open, weighted)), loading, format: { style: "currency", currency: "USD" }, style: styles.stat, locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Closing this month", value: loading ? null : sum(closingThisMonth, (d) => d.amount ?? 0), loading, format: { style: "currency", currency: "USD" }, style: styles.stat, locale: localeOf(h, undefined) ?? "en-US" }),
				Stat(h, { label: "Won this month", value: loading ? null : sum(wonThisMonth, (d) => d.amount ?? 0), loading, format: { style: "currency", currency: "USD" }, style: styles.stat, locale: localeOf(h, undefined) ?? "en-US" }),
			),
			h.div.attrs({ "data-pipeline-board": "", ...sx(styles.stage) }).children(Board(h, {
				key: `board:${model.owner}`,
				props: {
					label: "Pipeline",
					agentId: "crm-board",
					records,
					fields,
					view: { groupBy: "stage", sort: [{ key: "closeDate", direction: "asc" }] },
					card: [{ key: "amount" }, { key: "closeDate" }, { key: "owner", at: "corner" }],
					total: "amount",
					create: "New deal",
					shortcuts: [{ key: "s", field: "stage" }, { key: "o", field: "owner" }],
					outcomes: model.outcomes,
					loading,
					locale: localeOf(h, undefined) ?? "en-US",
				},
				onEmit: only({
					RequestedEdit: (e) => PipelinePageMessage.RequestedEdit(e),
					RequestedOpen: ({ item }) => PipelinePageMessage.RequestedOpen({ item }),
					RequestedCreate: ({ group }) => PipelinePageMessage.RequestedNewDeal(group === undefined ? {} : { stage: group }),
				}),
			})),
		)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Sales" }, { label: "Pipeline" }],
				actions: [
					h.div.attrs(sx(styles.owner)).children(Select(h, { style: frame.control }).attrs({ "aria-label": "Owner" }).value(model.owner)
						.on("change", ({ value }) => PipelinePageMessage.PickedOwner({ owner: value }))
						.children(h.option.attr("value", "all").children("Everyone’s deals"), team.map((t) => h.option.key(t.id).attr("value", t.id).children(t.id === me.id ? "My deals" : t.name)))),
					Button(h, { tone: "primary", size: "sm" }).attrs({ "aria-label": "New deal", "aria-keyshortcuts": "n" }).on("click", PipelinePageMessage.RequestedNewDeal({}))
						.children(FrameIcon(h, "plus"), h.span.attrs(sx(styles.newLabel)).children("New deal")),
				],
			}),
			QueryView(h, dealsResult, {
				label: "Loading the pipeline",
				fill: true,
				loading: () => pipeline(),
				isEmpty: (all) => !loading && all.length === 0,
				empty: () => EmptyState(h, {
					heading: "h2", title: "No deals yet", icon: "◎",
					hint: "Add the first deal you’re working on, or bring in your contacts from a spreadsheet.",
					actions: [
						Button(h, { tone: "primary" }).on("click", PipelinePageMessage.RequestedNewDeal({})).children("Add a deal"),
						h.a.attrs({ href: CrmRoute.print(CrmRoute.Import()) }).children("Import contacts"),
					],
				}),
				copy: { Unreachable: "Couldn’t load the pipeline." },
				retry: PipelinePageMessage.ClickedRetry(),
				ready: () => pipeline(),
			}),
			creating !== null && NewDealDialog(h, {
				key: `new-deal:${creating.key}`,
				props: {
					stage: creating.stage, companies: companies.map((c) => ({ id: c.id, name: c.name })), closeDate: addDays(today, 30), today,
					owner: model.owner === "all" ? me.id : model.owner, error: creating.error, busy: creating.busy,
				},
				onEmit: {
					RequestedSubmit: ({ deal }) => PipelinePageMessage.SubmittedNewDeal({ deal }),
					RequestedClose: () => PipelinePageMessage.ClosedNewDeal(),
				},
			}),
		)
	},
})

/** The page with its queries and Commands, over the root's `Crm`. */
export const PipelinePage = PipelinePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListDeals.layer, ListCompanies.layer, MoveDeal.layer, CreateDeal.layer).pipe(Layer.provide(CrmLive)),
))
