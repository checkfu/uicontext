import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { addDays, isIsoDate } from "../../../../dates/DateMath.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { Input } from "../../../../FormControls.ts"
import { Detail } from "../../../../Detail.ts"
import { Edit } from "../../../../Property.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { due, localDate } from "../../components/format.ts"
import { PeopleRows, Section, TaskRows } from "../../components/Related.ts"
import { History, LogTouch } from "../../components/History.ts"
import { type Company, type CrmNotFound, type CrmRefused, CrmTag, type DealDetail, dealFields, dealItem, isOpen, NewTouch, type Stage, stages, team } from "../../domain/Crm.ts"
import { GetDeal } from "../../queries/GetDeal.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { companyHref, CrmRoute, SIDEBAR } from "../../routes.ts"
import { Crm, CrmLive } from "../../services/Crm.ts"
import { DatePicker } from "../../../../DatePicker.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/deals/:id`: one deal. The stage path on top moves it; every field edits in place on the side;
// the next step is the first thing in the body, then the people on the deal and its tasks; below
// them, a form to log a call, a meeting, an email or a note, and the deal's whole history.

export const DealPageMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	ClickedStage: { stage: Schema.String },
	SucceededEditDeal: { request: Schema.String },
	FailedEditDeal: { request: Schema.String, reason: Schema.String },
	DraftedNextStep: { text: Schema.String },
	DraftedNextStepDue: { due: Schema.String },
	PickedNextStepDue: { due: Schema.String },
	CommittedNextStep: {},
	ClickedCompleteNextStep: {},
	SubmittedLog: { touch: NewTouch },
	SucceededLog: {},
	FailedLog: { reason: Schema.String },
	ToggledTask: { id: Schema.String, done: Schema.Boolean },
	DraftedTask: { title: Schema.String },
	DraftedTaskDue: { due: Schema.String },
	SubmittedTask: {},
	SucceededTask: {},
	FailedTask: { reason: Schema.String },
	ClickedRetry: {},
})

const reasonOf = (error: { readonly _tag: string; readonly reason?: string }) =>
	error._tag === "CrmRefused" && error.reason !== undefined ? error.reason : "This deal no longer exists."

export class EditDeal extends Command.Service<EditDeal>()("crm/EditDeal", {
	args: { request: Schema.String, id: Schema.String, key: Schema.String, value: Value },
	success: DealPageMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ request, id, key, value }) =>
		crm.update({ kind: "deal", id, key, value }).pipe(Effect.match({
			onSuccess: () => DealPageMessage.SucceededEditDeal({ request }),
			onFailure: (error) => DealPageMessage.FailedEditDeal({ request, reason: reasonOf(error) }),
		}))))
}

export class LogDealTouch extends Command.Service<LogDealTouch>()("crm/LogDealTouch", {
	args: { touch: NewTouch },
	success: DealPageMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ touch }) =>
		crm.log(touch).pipe(Effect.match({ onSuccess: () => DealPageMessage.SucceededLog(), onFailure: ({ reason }) => DealPageMessage.FailedLog({ reason }) }))))
}

export class ChangeDealTask extends Command.Service<ChangeDealTask>()("crm/ChangeDealTask", {
	args: { change: Schema.Union([
		Schema.TaggedStruct("Add", { title: Schema.String, due: Schema.String, deal: Schema.String, person: Schema.NullOr(Schema.String) }),
		Schema.TaggedStruct("Toggle", { id: Schema.String, done: Schema.Boolean }),
	]) },
	success: DealPageMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ change }) =>
		(change._tag === "Add" ? Effect.asVoid(crm.createTask(change)) : crm.setTaskDone(change.id, change.done) as Effect.Effect<void, CrmRefused | CrmNotFound>).pipe(Effect.match({
			onSuccess: () => DealPageMessage.SucceededTask(),
			onFailure: (error) => DealPageMessage.FailedTask({ reason: reasonOf(error) }),
		}))))
}

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1080, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box" },
	path: { display: "flex", gap: 2, marginBottom: space.xl, overflowX: "auto", scrollbarWidth: "none" },
	step: {
		position: "relative", flexGrow: 1, flexBasis: 0, minWidth: "6.5rem", height: `calc(${density.control} + 4px)`, borderWidth: 0, paddingInline: space.lg, cursor: "pointer",
		fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, whiteSpace: "nowrap", color: color.muted,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)",
		transitionProperty: "background-color, color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -4,
	},
	stepFirst: { clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)", borderStartStartRadius: corner.control, borderEndStartRadius: corner.control },
	stepPassed: { color: color.fg, backgroundColor: { default: `color-mix(in srgb, ${color.accent} 14%, ${color.panel})`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.accent} 22%, ${color.panel})` } } },
	stepCurrent: { color: color.accentFg, backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } } },
	stepWon: { color: color.accentFg, backgroundColor: { default: color.success, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.success } } },
	stepLost: { color: color.accentFg, backgroundColor: { default: color.danger, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger } } },
	stack: { display: "grid", gap: space.xl },
	next: { display: "grid", gap: space.sm, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	nextMissing: { borderColor: `color-mix(in srgb, ${color.warning} 55%, ${color.line})`, backgroundColor: `color-mix(in srgb, ${color.warning} 7%, ${color.panel})` },
	nextLabel: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, textTransform: "uppercase", letterSpacing: "0.04em" },
	nextRow: { display: "flex", gap: space.sm, alignItems: "center", flexWrap: { default: "nowrap", [narrow]: "wrap" } },
	grow: { flexGrow: 1, minWidth: 0, flexBasis: "14rem" },
	date: { width: "10.5rem", flexShrink: 0 },
	late: { margin: 0, fontSize: font.xs, color: color.danger },
	company: { display: "flex", alignItems: "baseline", gap: space.sm, flexWrap: "wrap", fontSize: font.sm, color: color.muted },
	companyLink: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, fontWeight: weight.medium, textDecoration: "none" },
	addTask: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

const DealPageModel = Schema.Struct({
	outcomes: Schema.Array(Outcome),
	/** the next step as typed on this visit; null until it's edited, then it stays the inputs' value */
	nextStep: Schema.NullOr(Schema.Struct({ text: Schema.String, due: Schema.String })),
	/** each log starts a fresh form: the count of logs is the form's key */
	logged: Schema.Number,
	logBusy: Schema.Boolean,
	logError: Schema.NullOr(Schema.String),
	taskTitle: Schema.String,
	taskDue: Schema.String,
	taskError: Schema.NullOr(Schema.String),
	edits: Schema.Number,
})
type DealPageModel = typeof DealPageModel.Type

const DealPageProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const DealAgent = Agent.contract({
	component: "DealPage",
	message: DealPageMessage,
	id: (props: typeof DealPageProps.Type) => `crm-deal:${props.id}`,
	label: (_model: DealPageModel, props) => `Deal ${props.id}`,
	snapshot: { schema: Schema.Struct({ id: Schema.String }), from: (_model, props) => ({ id: props.id }) },
	actions: {
		ClickedStage: { description: "Move this deal to a stage: lead, qualified, proposal, negotiation, won or lost" },
		RequestedEdit: { description: "Change a field of this deal (item is the deal's id): stage, amount, owner, closeDate, source, nextStep, lostReason" },
		SubmittedLog: { description: "Log an email, call, meeting or note on this deal" },
	},
})

const editRequest = (model: DealPageModel, key: string) => `deal:${key}:${model.edits}`

export const DealPageNoDeps = Html.component({
	name: "DealPage",
	props: DealPageProps,
	model: DealPageModel,
	message: DealPageMessage,
	reads: { locale: localeSource },
	queries: {
		detail: { query: GetDeal, args: ({ props }) => ({ id: props.id }) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], logBusy: false, logError: null }),
}).make({
	init: () => ({ outcomes: [], nextStep: null, logged: 0, logBusy: false, logError: null, taskTitle: "", taskDue: "", taskError: null, edits: 0 }),
	subscriptions: ($) => [DealAgent($)],
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditDeal.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		ClickedStage: ($, { stage }) => {
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (deal === undefined || deal.stage === stage) return $.model
			const request = editRequest($.model, "stage")
			return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)], edits: (n) => n + 1 })
				.run(EditDeal.make({ request, id: deal.id, key: "stage", value: stage }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededEditDeal: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditDeal: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		DraftedNextStep: ($, { text }) => {
			const stored = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal.nextStep : null
			return $.evolve({ nextStep: (n) => ({ text, due: n?.due ?? stored?.due ?? "" }) })
		},
		DraftedNextStepDue: ($, { due }) => {
			const stored = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal.nextStep : null
			return $.evolve({ nextStep: (n) => ({ text: n?.text ?? stored?.text ?? "", due }) })
		},
		// a day picked from the calendar saves at once when the step's words are already saved; new
		// words save with their day when the field loses focus
		PickedNextStepDue: ($, { due }) => {
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			const stored = deal?.nextStep ?? null
			const text = ($.model.nextStep?.text ?? stored?.text ?? "").trim()
			const dueDate = isIsoDate(due) ? due : null
			const drafted = { nextStep: (n: DealPageModel["nextStep"]) => ({ text: n?.text ?? stored?.text ?? "", due }) }
			if (deal === undefined || text === "" || text !== (stored?.text ?? "") || dueDate === (stored?.due ?? null)) return $.evolve(drafted)
			return $.evolve({ ...drafted, edits: (n: number) => n + 1 })
				.run(EditDeal.make({ request: `deal:nextStepDue:${$.model.edits + 1}`, id: deal.id, key: "nextStepDue", value: dueDate }).pipe(Command.afterRefetch("3 seconds")))
		},
		CommittedNextStep: ($) => {
			const draft = $.model.nextStep
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (draft === null || deal === undefined) return $.model
			const text = draft.text.trim()
			const dueDate = isIsoDate(draft.due) ? draft.due : null
			const changedText = text !== (deal.nextStep?.text ?? "")
			const changedDue = dueDate !== (deal.nextStep?.due ?? null)
			const textRequest = editRequest($.model, "nextStep")
			const saveText = EditDeal.make({ request: textRequest, id: deal.id, key: "nextStep", value: text }).pipe(Command.afterRefetch("3 seconds"))
			// queued after the text, so a first next step gets its date too
			const saveDue = EditDeal.make({ request: `deal:nextStepDue:${$.model.edits + 1}`, id: deal.id, key: "nextStepDue", value: dueDate }).pipe(Command.afterRefetch("3 seconds"))
			const settled = { edits: (n: number) => n + 2, outcomes: (o: DealPageModel["outcomes"]) => (changedText ? [...o.slice(-40), pending(textRequest)] : o) }
			if (changedText && changedDue && text !== "") return $.evolve(settled).run(saveText).run(saveDue)
			if (changedText) return $.evolve(settled).run(saveText)
			if (changedDue && text !== "") return $.evolve(settled).run(saveDue)
			return $.model
		},
		// done with the next step: it's logged as a note, and the field clears for the one after
		ClickedCompleteNextStep: ($) => {
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (deal?.nextStep == null) return $.model
			const request = editRequest($.model, "nextStep")
			return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)], edits: (n) => n + 1, nextStep: { text: "", due: "" } })
				.run(LogDealTouch.make({ touch: { kind: "note", deal: deal.id, company: deal.company, people: deal.contacts, subject: `Done: ${deal.nextStep.text}`, body: "" } }))
				.run(EditDeal.make({ request, id: deal.id, key: "nextStep", value: null }).pipe(Command.afterRefetch("3 seconds")))
		},
		SubmittedLog: ($, { touch }) => $.evolve({ logBusy: true, logError: null }).run(LogDealTouch.make({ touch }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededLog: ($) => $.evolve({ logBusy: false, logged: (n) => n + 1 }),
		FailedLog: ($, { reason }) => $.evolve({ logBusy: false, logError: reason }),
		ToggledTask: ($, { id, done }) => $.run(ChangeDealTask.make({ change: { _tag: "Toggle", id, done } }).pipe(Command.afterRefetch("3 seconds"))),
		DraftedTask: ($, { title }) => $.evolve({ taskTitle: title, taskError: null }),
		DraftedTaskDue: ($, { due }) => $.evolve({ taskDue: due }),
		SubmittedTask: ($) => {
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (deal === undefined) return $.model
			if ($.model.taskTitle.trim() === "") return $.evolve({ taskError: "Say what the task is." })
			const dueDate = isIsoDate($.model.taskDue) ? $.model.taskDue : localDate($.props.now)
			return $.evolve({ taskTitle: "", taskDue: "" })
				.run(ChangeDealTask.make({ change: { _tag: "Add", title: $.model.taskTitle, due: dueDate, deal: deal.id, person: deal.contacts[0] ?? null } }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededTask: ($) => $.model,
		FailedTask: ($, { reason }) => $.evolve({ taskError: reason }),
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const today = localDate(h.props.now)
		const result = h.queries.detail
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const name = AsyncResult.isSuccess(result) ? result.value.deal.name : "Deal"
		const dealsHref = CrmRoute.print(CrmRoute.Deals())
		// a deal that isn't there is said plainly, with the way back; any other failure offers Try again
		const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "CrmNotFound")
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: "Deals", href: dealsHref }, { label: name }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(missing
				? EmptyState(h, { headingLevel: 2, title: "This deal doesn’t exist", hint: "It may have been deleted, or the link is mistyped.",
					actions: [h.a.attrs({ href: dealsHref }).children("Back to deals")] })
				: QueryView(h, result, {
					label: "Loading deal",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading deal", shape: "text", count: 8 }),
					copy: { Unreachable: "Couldn’t load this deal." },
					retry: DealPageMessage.ClickedRetry(),
					ready: (value) => DealView(h, value, model, today, h.props.now, companies),
				}))),
		)
	},
})

type H = Html.H<typeof DealPageMessage.Type>

const DealView = (h: H, detail: DealDetail, model: DealPageModel, today: string, now: string, companies: ReadonlyArray<Company>) => {
	const { deal, company, contacts, touches, tasks } = detail
	const locale = localeOf(h, undefined) ?? "en-US"
	const names: Record<string, string> = Object.fromEntries([...team.map((t) => [t.id, t.name] as const), ...contacts.map((p) => [p.id, p.name] as const)])
	const pendingStage = model.outcomes.findLast((o) => o._tag === "Pending" && o.request.startsWith("deal:stage:")) !== undefined
	const current = deal.stage
	const reached = stages.findIndex((s) => s.value === current)
	const draft = model.nextStep ?? { text: deal.nextStep?.text ?? "", due: deal.nextStep?.due ?? "" }
	const late = deal.nextStep?.due != null && deal.nextStep.due < today
	return Detail(h, {
		key: deal.id,
		props: {
			record: dealItem(deal, "", touches.find((t) => t.kind !== "stage")?.at ?? null),
			fields: dealFields(companies).filter((f) => f.key !== "nextStep"),
			panel: ["stage", "amount", "weighted", "closeDate", "owner", "company", "source", "lastTouch"],
			outcomes: model.outcomes, titleEditable: true, agentId: `crm-deal-detail:${deal.id}`, locale: localeOf(h, undefined) ?? "en-US", panelLabel: "Deal",
		},
		slots: {
			body: h.div.attrs(sx(styles.stack)).children(
				h.nav.attrs({ "aria-label": "Stage", ...sx(styles.path) }).children(stages.map((s, i) => {
					const isCurrent = s.value === current
					const passed = isOpen(current) ? i < reached : s.open
					return h.button.key(s.value).attrs({
						type: "button", "aria-current": isCurrent ? "step" : undefined, "aria-busy": isCurrent && pendingStage ? "true" : undefined,
						title: isCurrent ? `${s.label}, the current stage` : `Move to ${s.label}`,
						...sx(styles.step, i === 0 && styles.stepFirst, passed && styles.stepPassed, isCurrent && (s.value === "won" ? styles.stepWon : s.value === "lost" ? styles.stepLost : styles.stepCurrent)),
					}).on("click", DealPageMessage.ClickedStage({ stage: s.value })).children(s.label)
				})),
				h.div.attrs(sx(styles.company)).children(
					company === null ? "No company" : h.a.attrs({ href: companyHref(company.id), ...sx(styles.companyLink) }).children(company.name),
					company?.industry !== undefined && company.industry !== "" && h.span.children(`· ${company.industry}`),
					deal.stage === "lost" && deal.lostReason !== null && h.span.children(`· Lost: ${deal.lostReason}`),
				),
				isOpen(deal.stage) && h.section.attrs({ "aria-labelledby": "next-step-label", ...sx(styles.next, (deal.nextStep === null || late) && styles.nextMissing) }).children(
					h.h2.attrs({ id: "next-step-label", ...sx(styles.nextLabel) }).children("Next step"),
					h.div.attrs(sx(styles.nextRow)).on("keydown", ({ key }) => (key === "Enter" ? DealPageMessage.CommittedNextStep() : undefined)).children(
						h.div.attrs(sx(styles.grow)).children(Input(h).attrs({ "aria-label": "Next step", placeholder: "What has to happen next?", autocomplete: "off" })
							.value(draft.text).on("input", ({ value }) => DealPageMessage.DraftedNextStep({ text: value })).on("blur", DealPageMessage.CommittedNextStep())),
						h.div.attrs(sx(styles.date)).children(DatePicker(h, { key: "next-due", props: { label: "Next step due", hideLabel: true, value: isIsoDate(draft.due) ? draft.due : null, today, min: addDays(today, -365), locale: localeOf(h, undefined) ?? "en-US", id: "next-step-due" },
							onEmit: { RequestedChange: ({ value }) => DealPageMessage.PickedNextStepDue({ due: value ?? "" }) } })),
						deal.nextStep !== null && Button(h, { size: "md" }).on("click", DealPageMessage.ClickedCompleteNextStep()).children("Done"),
					),
					deal.nextStep === null
						? h.p.attrs(sx(styles.late)).children("Every open deal needs a next step. Add one so it doesn’t stall.")
						: late && deal.nextStep.due !== null && h.p.attrs(sx(styles.late)).children(`Due ${due(deal.nextStep.due, today, locale).toLowerCase()}.`),
				),
				Section(h, { id: "deal-people", title: "People", count: contacts.length, children: [PeopleRows(h, contacts, { empty: "No contacts on this deal yet." })] }),
				Section(h, { id: "deal-tasks", title: "Tasks", count: tasks.filter((t) => !t.done).length, children: [
					TaskRows(h, [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due)),
						{ today, empty: "No tasks yet.", toggle: (id, done) => DealPageMessage.ToggledTask({ id, done }) }),
					h.form.attrs({ novalidate: "", "aria-label": "Add a task", ...sx(styles.addTask) }).on("submit", DealPageMessage.SubmittedTask(), { preventDefault: true }).children(
						h.div.attrs(sx(styles.grow)).children(Input(h).attrs({ "aria-label": "New task", placeholder: "Add a task…", autocomplete: "off" })
							.value(model.taskTitle).on("input", ({ value }) => DealPageMessage.DraftedTask({ title: value }))),
						h.div.attrs(sx(styles.date)).children(DatePicker(h, { key: "task-due", props: { label: "Task due", hideLabel: true, value: isIsoDate(model.taskDue) ? model.taskDue : null, today, locale: localeOf(h, undefined) ?? "en-US", id: "deal-task-due" },
							onEmit: { RequestedChange: ({ value }) => DealPageMessage.DraftedTaskDue({ due: value ?? "" }) } })),
						Button(h, { type: "submit" }).children("Add"),
					),
					model.taskError !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.taskError),
				] }),
			),
			activity: Section(h, { id: "deal-activity", title: "Activity", children: [
				LogTouch(h, {
					key: `log:${model.logged}`,
					props: { deal: deal.id, company: deal.company, people: deal.contacts, error: model.logError, busy: model.logBusy },
					onEmit: { RequestedSubmit: ({ touch }) => DealPageMessage.SubmittedLog({ touch }) },
				}),
				History(h, { key: "history", props: { label: `History of ${deal.name}`, touches, now, names } }),
			] }),
		},
		onEmit: only({ RequestedEdit: (e) => DealPageMessage.RequestedEdit(e) }),
	})
}

/** The page with its queries and Commands, over the root's `Crm`. */
export const DealPage = DealPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetDeal.layer, ListCompanies.layer, EditDeal.layer, LogDealTouch.layer, ChangeDealTask.layer).pipe(Layer.provide(CrmLive)),
))
