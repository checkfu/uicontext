import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import type { Item, Property } from "../../../../domain/Record.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Detail } from "../../../../native/Detail.ts"
import { type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { companyFields, companyItem, type Deal, dealFields, dealItem, personFields, personItem, stageLabel, type Touch, teammateName } from "../../domain/Crm.ts"
import { GetCompany } from "../../queries/GetCompany.ts"
import { GetDeal } from "../../queries/GetDeal.ts"
import { GetPerson } from "../../queries/GetPerson.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { companyHref, CrmRoute, dealHref, personHref } from "../../routes.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { EditRecord } from "../../writes.ts"
import { RecordActions } from "../components/RecordActions.ts"

// A deal, a company or a person on a phone, pushed over its list: the name and the fields as rows,
// then what it's about and its history. A tap on a field edits it in a sheet; the new value shows at
// once, and a refusal (Won needs an amount) puts the old one back and says why. Related records
// (a deal's company and contacts, a company's deals and people) open over this one.

const RecordMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	PressedRelated: { href: Schema.String },
})
type RecordMessage = typeof RecordMessage.Type

const RecordProps = Schema.Struct({ id: Schema.String, now: Schema.String })
const RecordModel = Schema.Struct({ outcomes: Schema.Array(Outcome) })
type RecordModel = typeof RecordModel.Type

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	entry: { ...t.type.body, color: t.color.muted },
	who: { color: t.color.fg, fontWeight: t.weight.medium },
	related: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	relatedPressed: { backgroundColor: t.color.hover },
	relatedTitle: { ...t.type.body, color: t.color.fg, flex: 1 },
	relatedMeta: { ...t.type.meta, color: t.color.muted },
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
	Pressable(h, { onPress, props: { pressedStyle: s.relatedPressed } })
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
const loadingOrGone = <A, E>(h: Native.H<RecordMessage>, theme: Theme, result: AsyncResult.AsyncResult<A, E>, noun: string) =>
	h.view.style(styles(theme).screen).children(
		QueryView(h, result, {
			label: `Loading the ${noun}`,
			fill: true,
			retry: RecordMessage.PressedRetry(),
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


export const DealScreen = Native.component({
	name: "DealScreen",
	props: RecordProps,
	model: RecordModel,
	message: RecordMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetDeal, args: ({ props }) => ({ id: props.id }) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(EditRecord.make({ kind: "deal", id: item, key, value }).pipe(Command.match({
				onSuccess: () => RecordMessage.SucceededEdit({ request }),
				onFailure: (e) => RecordMessage.FailedEdit({ request, reason: e._tag === "CrmRefused" ? e.reason : "This deal no longer exists." }),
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
		if (!AsyncResult.isSuccess(result)) return loadingOrGone(h, theme, result, "deal")
		const { deal, company, contacts, touches } = result.value
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		return detail(h, {
			record: dealItem(deal, "", touches.find((t) => t.kind !== "stage")?.at ?? null),
			fields: dealFields(companies),
			panel: ["stage", "amount", "weighted", "closeDate", "owner", "company", "source", "nextStep", "lastTouch"],
			panelLabel: "Deal",
			outcomes: model.outcomes,
			onEdit: (e) => RecordMessage.RequestedEdit(e),
			body: section(h, s, "With", [
				...(company === null ? [] : [relatedRow(h, s, company.id, company.name, company.industry, RecordMessage.PressedRelated({ href: companyHref(company.id) }))]),
				...contacts.map((p) => relatedRow(h, s, p.id, p.name, p.title, RecordMessage.PressedRelated({ href: personHref(p.id) }))),
			]),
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
		if (!AsyncResult.isSuccess(result)) return loadingOrGone(h, theme, result, "company")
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
		if (!AsyncResult.isSuccess(result)) return loadingOrGone(h, theme, result, "person")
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
