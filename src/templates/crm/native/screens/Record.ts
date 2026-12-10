import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Detail } from "../../../../native/Detail.ts"
import { type Theme, themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { companyFields, companyItem, type Deal, dealFields, dealItem, isOpen, personFields, personItem, Stage, stageLabel, stages, type Touch, teammateName } from "../../domain/Crm.ts"
import { GetCompany } from "../../queries/GetCompany.ts"
import { GetDeal } from "../../queries/GetDeal.ts"
import { GetPerson } from "../../queries/GetPerson.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { companyHref, CrmRoute, dealHref, personHref } from "../../routes.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { EditRecord, LogTouch } from "../../writes.ts"
import { localDate } from "../../components/format.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { TextField } from "../../../../native/TextField.ts"
import { formatDate, IsoDate } from "../../../../dates/DateMath.ts"
import { RecordActions } from "../components/RecordActions.ts"

// A deal, a company or a person on a phone, pushed over its list: the name and the fields as rows,
// then what it's about and its history. A tap on a field edits it in a sheet; the new value shows at
// once, and a refusal (Won needs an amount) puts the old one back and says why. Related records
// (a deal's company and contacts, a company's deals and people) open over this one.

const recordCases = {
	PressedRetry: {},
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	PressedRelated: { href: Schema.String },
}
const RecordMessage = UiSchema.TaggedEnum(recordCases)

// a deal adds the browser's stage path and its next step: words, a day, and Done
const DealMessage = UiSchema.TaggedEnum({
	...recordCases,
	PickedStage: { stage: Stage },
	ChangedNextStep: { text: Schema.String },
	PickedNextStepDue: { due: Schema.NullOr(Schema.String) },
	PressedSaveNextStep: {},
	PressedNextStepDone: {},
})

const DealModel = Schema.Struct({
	outcomes: Schema.Array(Outcome),
	/** the next step as typed here, not saved yet */
	nextStep: Schema.NullOr(Schema.Struct({ text: Schema.String, due: Schema.NullOr(Schema.String) })),
	/** numbers each edit's request */
	edits: Schema.Number,
})
type RecordMessage = typeof RecordMessage.Type

const RecordProps = Schema.Struct({ id: Schema.String, now: Schema.String })
const RecordModel = Schema.Struct({ outcomes: Schema.Array(Outcome) })
type RecordModel = typeof RecordModel.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// Detail pads itself to the screen's gutter
	content: { paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	entry: { ...t.type.body, color: t.color.muted },
	who: { color: t.color.fg, fontWeight: t.weight.medium },
	related: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	relatedPressed: { backgroundColor: t.color.hover },
	relatedTitle: { ...t.type.body, color: t.color.fg, flex: 1 },
	relatedMeta: { ...t.type.meta, color: t.color.muted },
	stack: { gap: t.space.xl },
	path: { flexDirection: "row", gap: t.space.sm },
	next: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	nextMissing: { borderColor: t.color.warning },
	nextActions: { flexDirection: "row", gap: t.space.sm },
	late: { ...t.type.meta, color: t.color.warning },
	refusal: { ...t.type.meta, color: t.color.danger },
} as const))

const edited = (outcomes: RecordModel["outcomes"], request: string, outcome: Outcome) => [...outcomes.filter((x) => x.request !== request), outcome]

const touchLine = <M>(h: Native.H<M>, s: ReturnType<typeof styles>, touch: Touch, now: string) =>
	h.text.key(touch.id).style(s.entry).children(
		h.text.style(s.who).children(teammateName(touch.actor)),
		touch.kind === "stage" && touch.to !== undefined
			? ` moved it to ${stageLabel(touch.to)} · ${since(touch.at, now)}`
			: ` ${touch.kind === "email" ? "emailed" : touch.kind === "call" ? "called" : touch.kind === "meeting" ? "met" : "noted"}: ${touch.subject} · ${since(touch.at, now)}`,
	)

const relatedRow = <M>(h: Native.H<M>, s: ReturnType<typeof styles>, key: string, title: string, meta: string, onPress: M) =>
	Pressable(h, { onPress, props: { ...pressFeedback(s.relatedPressed) } })
		.key(key)
		.style(s.related)
		.prop("role", "link")
		.prop("accessibilityLabel", meta === "" ? title : `${title}, ${meta}`)
		.children(h.text.style(s.relatedTitle).prop("numberOfLines", 1).children(title), meta !== "" && h.text.style(s.relatedMeta).children(meta))

const section = <M, R>(h: Native.H<M>, s: ReturnType<typeof styles>, title: string, rows: ReadonlyArray<Native.NoTextInput<M, R>>) =>
	h.view.style(s.section).children(rows.length > 0 && h.text.style(s.heading).prop("role", "heading").children(title), ...rows)

/** What's been logged, newest first, under the actions that add to it. */
const history = <M, A>(h: Native.H<M>, s: ReturnType<typeof styles>, touches: ReadonlyArray<Touch>, now: string, actions: Native.NoTextInput<M, A>) =>
	h.view.style(s.section).children(
		h.text.style(s.heading).prop("role", "heading").children("History"),
		actions,
		...touches.slice(0, 8).map((t) => touchLine(h, s, t, now)),
	)

/** A record's query until it arrives: placeholders, then the failure with Try again, or that it's gone. */
const loadingOrGone = <M, A, E>(h: Native.H<M>, theme: Theme, result: AsyncResult.AsyncResult<A, E>, noun: string, retry: M) =>
	h.view.style(styles(theme).screen).children(
		QueryView(h, result, {
			label: `Loading the ${noun}`,
			fill: true,
			retry,
			copy: { CrmNotFound: { sentence: `This ${noun} is gone.`, nextStep: "It may have been deleted or merged." } },
			ready: () => null,
		}),
	)

const detail = <M, B, A>(h: Native.H<M>, options: {
	readonly record: Item
	readonly fields: ReadonlyArray<Property>
	readonly panel: ReadonlyArray<string>
	readonly panelLabel: string
	readonly outcomes: RecordModel["outcomes"]
	readonly onEdit: (e: typeof Edit.Type) => M
	readonly body: Native.NoTextInput<M, B>
	readonly activity: Native.NoTextInput<M, A>
}) =>
	h.scroll.style(styles(themeOf(h)).screen).contentContainerStyle(styles(themeOf(h)).content).keyboardShouldPersistTaps("handled").children(
		Detail(h, {
			key: options.record.id,
			props: { record: options.record, fields: options.fields, panel: options.panel, panelLabel: options.panelLabel, outcomes: options.outcomes, titleEditable: true },
			onEmit: { RequestedEdit: options.onEdit, RequestedAction: () => undefined, RequestedOpen: () => undefined },
			slots: { body: options.body, activity: options.activity },
		}),
	)


/** A deal's edit, answered with the screen's message. */
const editDeal = (request: string, id: string, key: string, value: typeof Edit.Type["value"]) =>
	EditRecord.make({ kind: "deal", id, key, value }).pipe(Command.match({
		onSuccess: () => DealMessage.SucceededEdit({ request }),
		onFailure: (e) => DealMessage.FailedEdit({ request, reason: e._tag === "CrmRefused" ? e.reason : "This deal no longer exists." }),
	}))

export const DealScreen = Native.component({
	name: "DealScreen",
	props: RecordProps,
	model: DealModel,
	message: DealMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetDeal, args: ({ props }) => ({ id: props.id }) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [], nextStep: null, edits: 0 }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(editDeal(request, item, key, value)),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => edited(o, request, accepted(request)) }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => edited(o, request, refused(request, reason)) }),
		PressedRelated: ($, { href }) =>
			Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(CrmRoute, route).pipe(Command.asNoop)) }),
		// the path moves the deal at once; a refusal (Won needs an amount) shows on the stage row
		PickedStage: ($, { stage }) => {
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (deal === undefined || deal.stage === stage) return $.model
			const request = `stage:${$.model.edits + 1}`
			return $.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)], edits: (n) => n + 1 }).run(editDeal(request, deal.id, "stage", stage))
		},
		ChangedNextStep: ($, { text }) => {
			const stored = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal.nextStep : null
			return $.evolve({ nextStep: (n) => ({ text, due: n?.due ?? stored?.due ?? null }) })
		},
		PickedNextStepDue: ($, { due }) => {
			const stored = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal.nextStep : null
			return $.evolve({ nextStep: (n) => ({ text: n?.text ?? stored?.text ?? "", due }) })
		},
		// the words first, then the day, so a first next step gets its day too
		PressedSaveNextStep: ($) => {
			const draft = $.model.nextStep
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (draft === null || deal === undefined) return $.model
			const text = draft.text.trim()
			const n = $.model.edits
			const step = $.evolve({ nextStep: null, edits: n + 2 })
			const withText = text === (deal.nextStep?.text ?? "") ? step : step.run(editDeal(`nextStep:${n + 1}`, deal.id, "nextStep", text === "" ? null : text))
			return text === "" || draft.due === (deal.nextStep?.due ?? null) ? withText : withText.run(editDeal(`nextStepDue:${n + 2}`, deal.id, "nextStepDue", draft.due))
		},
		// done: it's logged as a note, and the field clears for the one after
		PressedNextStepDone: ($) => {
			const deal = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.deal : undefined
			if (deal?.nextStep == null) return $.model
			const request = `nextStep:${$.model.edits + 1}`
			return $.evolve({ nextStep: null, edits: (n) => n + 1 })
				.run(LogTouch.make({ touch: { kind: "note", deal: deal.id, company: deal.company, people: deal.contacts, subject: `Done: ${deal.nextStep.text}`, body: "" } }).pipe(Command.match({
					onSuccess: () => DealMessage.SucceededEdit({ request: `${request}:log` }),
					onFailure: (e) => DealMessage.FailedEdit({ request: `${request}:log`, reason: e.reason }),
				})))
				.run(editDeal(request, deal.id, "nextStep", null))
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) return loadingOrGone(h, theme, result, "deal", DealMessage.PressedRetry())
		const { deal, company, contacts, touches } = result.value
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const today = localDate(h.props.now)
		const draft = model.nextStep ?? { text: deal.nextStep?.text ?? "", due: deal.nextStep?.due ?? null }
		const changed = model.nextStep !== null && (draft.text.trim() !== (deal.nextStep?.text ?? "") || draft.due !== (deal.nextStep?.due ?? null))
		const late = deal.nextStep?.due != null && deal.nextStep.due < today
		const path = h.scroll.horizontal(true).prop("showsHorizontalScrollIndicator", false).contentContainerStyle(s.path).prop("role", "radiogroup").prop("accessibilityLabel", "Stage").children(
			stages.map((st) => h.view.key(st.value).children(Chip(h, { label: st.label, selected: st.value === deal.stage, onPress: DealMessage.PickedStage({ stage: st.value }), testID: `stage-${st.value}` }))),
		)
		// the path's and the next step's own edits: a refusal says why here, as the panel's rows do
		const last = model.outcomes.at(-1)
		const refusal = last?._tag === "Refused" && /^(stage|nextStep)/u.test(last.request) ? last.reason : null
		const next = isOpen(deal.stage) && h.view.style(deal.nextStep === null || late ? { ...s.next, ...s.nextMissing } : s.next).children(
			TextField(h, { key: "next-step", label: "Next step", value: draft.text, placeholder: "What has to happen next?", onChange: (text) => DealMessage.ChangedNextStep({ text }), onSubmit: DealMessage.PressedSaveNextStep(), returnKey: "done", testID: "next-step" }),
			DatePicker(h, { key: "next-due", props: { label: "Due", value: draft.due !== null && Schema.is(IsoDate)(draft.due) ? draft.due : null, today }, onEmit: { RequestedChange: ({ value }) => DealMessage.PickedNextStepDue({ due: value }) } }),
			h.view.style(s.nextActions).children(
				changed && Button(h, { label: "Save", tone: "accent", size: "sm", onPress: DealMessage.PressedSaveNextStep(), testID: "next-step-save" }),
				!changed && deal.nextStep !== null && Button(h, { label: "Done", size: "sm", emphasis: "outline", onPress: DealMessage.PressedNextStepDone(), testID: "next-step-done" }),
			),
			deal.nextStep === null
				? h.text.style(s.late).children("Every open deal needs a next step. Add one so it doesn’t stall.")
				: late && deal.nextStep.due !== null && h.text.style(s.late).children(`It was due ${formatDate(deal.nextStep.due, "en-US")}.`),
		)
		return detail(h, {
			record: dealItem(deal, "", touches.find((t) => t.kind !== "stage")?.at ?? null),
			fields: dealFields(companies),
			panel: ["stage", "amount", "weighted", "closeDate", "owner", "company", "source", "lastTouch"],
			panelLabel: "Deal",
			outcomes: model.outcomes,
			onEdit: (e) => DealMessage.RequestedEdit(e),
			body: h.view.style(s.stack).children(
				path,
				refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
				next,
				section(h, s, "With", [
					...(company === null ? [] : [relatedRow(h, s, company.id, company.name, company.industry, DealMessage.PressedRelated({ href: companyHref(company.id) }))]),
					...contacts.map((p) => relatedRow(h, s, p.id, p.name, p.title, DealMessage.PressedRelated({ href: personHref(p.id) }))),
				]),
			),
			activity: history(h, s, touches, h.props.now, RecordActions(h, { key: `actions:${deal.id}`, props: { deal: deal.id, company: deal.company, people: contacts.map((p) => p.id), tasks: true, now: h.props.now } })),
		})
	},
})

const dealRow = <M>(h: Native.H<M>, s: ReturnType<typeof styles>, deal: Deal, onPress: M) =>
	relatedRow(h, s, deal.id, deal.name, stageLabel(deal.stage), onPress)

export const CompanyScreen = Native.component({
	name: "CompanyScreen",
	props: RecordProps,
	model: RecordModel,
	message: RecordMessage,
	reads: { theme: themeSource },
	queries: { detail: { query: GetCompany, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(EditRecord.make({ kind: "company", id: item, key, value }).pipe(Command.match({
				onSuccess: () => RecordMessage.SucceededEdit({ request }),
				onFailure: (e) => RecordMessage.FailedEdit({ request, reason: e._tag === "CrmRefused" ? e.reason : "This company no longer exists." }),
			}))),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => edited(o, request, accepted(request)) }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => edited(o, request, refused(request, reason)) }),
		PressedRelated: ($, { href }) =>
			Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(CrmRoute, route).pipe(Command.asNoop)) }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) return loadingOrGone(h, theme, result, "company", RecordMessage.PressedRetry())
		const { company, people, deals, touches } = result.value
		return detail(h, {
			record: companyItem(company, companyHref(company.id), deals, people.length),
			fields: companyFields,
			panel: ["owner", "domain", "industry", "employees", "revenue", "location", "founded"],
			panelLabel: "Company",
			outcomes: model.outcomes,
			onEdit: (e) => RecordMessage.RequestedEdit(e),
			body: h.view.style({ gap: theme.space.lg }).children(
				company.about !== "" && h.text.style(s.body).children(company.about),
				section(h, s, "Deals", deals.map((d) => dealRow(h, s, d, RecordMessage.PressedRelated({ href: dealHref(d.id) })))),
				section(h, s, "People", people.map((p) => relatedRow(h, s, p.id, p.name, p.title, RecordMessage.PressedRelated({ href: personHref(p.id) })))),
			),
			activity: history(h, s, touches, h.props.now, RecordActions(h, { key: `actions:${company.id}`, props: { deal: null, company: company.id, people: [], tasks: false, now: h.props.now } })),
		})
	},
})

export const PersonScreen = Native.component({
	name: "PersonScreen",
	props: RecordProps,
	model: RecordModel,
	message: RecordMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetPerson, args: ({ props }) => ({ id: props.id }) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(EditRecord.make({ kind: "person", id: item, key, value }).pipe(Command.match({
				onSuccess: () => RecordMessage.SucceededEdit({ request }),
				onFailure: (e) => RecordMessage.FailedEdit({ request, reason: e._tag === "CrmRefused" ? e.reason : "This person no longer exists." }),
			}))),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => edited(o, request, accepted(request)) }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => edited(o, request, refused(request, reason)) }),
		PressedRelated: ($, { href }) =>
			Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(CrmRoute, route).pipe(Command.asNoop)) }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) return loadingOrGone(h, theme, result, "person", RecordMessage.PressedRetry())
		const { person, company, deals, touches } = result.value
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		return detail(h, {
			record: personItem(person, personHref(person.id)),
			fields: personFields(companies),
			panel: ["role", "company", "email", "phone", "owner", "lastTouch"],
			panelLabel: "Person",
			outcomes: model.outcomes,
			onEdit: (e) => RecordMessage.RequestedEdit(e),
			body: h.view.style({ gap: theme.space.lg }).children(
				company !== null && section(h, s, "Works at", [relatedRow(h, s, company.id, company.name, company.industry, RecordMessage.PressedRelated({ href: companyHref(company.id) }))]),
				section(h, s, "Deals", deals.map((d) => dealRow(h, s, d, RecordMessage.PressedRelated({ href: dealHref(d.id) })))),
			),
			activity: history(h, s, touches, h.props.now, RecordActions(h, { key: `actions:${person.id}`, props: { deal: null, company: person.company, people: [person.id], tasks: true, now: h.props.now } })),
		})
	},
})

export type { RecordMessage }
