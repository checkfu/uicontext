import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../Avatar.ts"
import { accepted, Outcome, pending, refused } from "../../../domain/Outcome.ts"
import { Value } from "../../../domain/Record.ts"
import { Detail } from "../../../Detail.ts"
import { Edit } from "../../../Property.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../AppFrame.ts"
import {
	type CompanyDetail,
	companyFields,
	companyItem,
	CrmTag,
	isOpen,
	NewTouch,
	type PersonDetail,
	personFields,
	personItem,
	team,
} from "../domain/Crm.ts"
import { GetCompany } from "../queries/GetCompany.ts"
import { GetPerson } from "../queries/GetPerson.ts"
import { ListCompanies } from "../queries/ListCompanies.ts"
import { ReloadCrm } from "../queries/ReloadCrm.ts"
import { companyHref, CrmRoute, personHref, SIDEBAR } from "../routes.ts"
import { Crm, CrmLive } from "../services/Crm.ts"
import { localDate, money } from "./format.ts"
import { DealRows, PeopleRows, Section, TaskRows } from "./Related.ts"
import { History, LogTouch } from "./History.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// A company's or a person's page: its fields on the side (what enrichment found says so), the
// deals and people it's tied to, its tasks, and every touch with it, newest first.

export const ProfileMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	SucceededEditProfile: { request: Schema.String },
	FailedEditProfile: { request: Schema.String, reason: Schema.String },
	SubmittedLog: { touch: NewTouch },
	SucceededLog: {},
	FailedLog: { reason: Schema.String },
	ToggledTask: { id: Schema.String, done: Schema.Boolean },
	CompletedToggleTask: {},
	ClickedRetry: {},
})

const reasonOf = (error: { readonly _tag: string; readonly reason?: string }) =>
	error._tag === "CrmRefused" && error.reason !== undefined ? error.reason : "This record no longer exists."

export class EditProfile extends Command.Service<EditProfile>()("crm/EditProfile", {
	args: { request: Schema.String, kind: Schema.Literals(["company", "person"]), id: Schema.String, key: Schema.String, value: Value },
	success: ProfileMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ request, kind, id, key, value }) =>
		crm.update({ kind, id, key, value }).pipe(Effect.match({
			onSuccess: () => ProfileMessage.SucceededEditProfile({ request }),
			onFailure: (error) => ProfileMessage.FailedEditProfile({ request, reason: reasonOf(error) }),
		}))))
}

export class LogProfileTouch extends Command.Service<LogProfileTouch>()("crm/LogProfileTouch", {
	args: { touch: NewTouch },
	success: ProfileMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ touch }) =>
		crm.log(touch).pipe(Effect.match({ onSuccess: () => ProfileMessage.SucceededLog(), onFailure: ({ reason }) => ProfileMessage.FailedLog({ reason }) }))))
}

export class ToggleProfileTask extends Command.Service<ToggleProfileTask>()("crm/ToggleProfileTask", {
	args: { id: Schema.String, done: Schema.Boolean },
	success: ProfileMessage,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ id, done }) => Effect.as(Effect.ignore(crm.setTaskDone(id, done)), ProfileMessage.CompletedToggleTask())))
}

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 1080, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box" },
	stack: { display: "grid", gap: space.xl },
	intro: { display: "flex", alignItems: "center", gap: space.lg, minWidth: 0 },
	introText: { display: "grid", gap: space.xxs, minWidth: 0 },
	line: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	link: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, fontWeight: weight.medium, textDecoration: "none" },
	figures: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))", gap: space.md },
	figure: { display: "grid", gap: space.xxs, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	figureLabel: { fontSize: font.xs, color: color.muted },
	figureValue: { fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.01em" },
})

const ProfileModel = Schema.Struct({
	outcomes: Schema.Array(Outcome),
	logged: Schema.Number,
	logBusy: Schema.Boolean,
	logError: Schema.NullOr(Schema.String),
})

const ProfileProps = Schema.Struct({ kind: Schema.Literals(["company", "person"]), id: Schema.String, now: Schema.String })

export const ProfileNoDeps = Html.component({
	name: "Profile",
	props: ProfileProps,
	model: ProfileModel,
	message: ProfileMessage,
	reads: { locale: localeSource },
	queries: {
		company: { query: GetCompany, args: ({ props }) => (props.kind === "company" ? { id: props.id } : undefined) },
		person: { query: GetPerson, args: ({ props }) => (props.kind === "person" ? { id: props.id } : undefined) },
		companies: { query: ListCompanies, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], logBusy: false, logError: null }),
}).make({
	init: () => ({ outcomes: [], logged: 0, logBusy: false, logError: null }),
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditProfile.make({ request, kind: $.props.kind, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededEditProfile: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEditProfile: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		SubmittedLog: ($, { touch }) => $.evolve({ logBusy: true, logError: null }).run(LogProfileTouch.make({ touch }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededLog: ($) => $.evolve({ logBusy: false, logged: (n) => n + 1 }),
		FailedLog: ($, { reason }) => $.evolve({ logBusy: false, logError: reason }),
		ToggledTask: ($, { id, done }) => $.run(ToggleProfileTask.make({ id, done }).pipe(Command.afterRefetch("3 seconds"))),
		CompletedToggleTask: ($) => $.model,
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const { kind, now } = h.props
		const today = localDate(now)
		const companies = AsyncResult.getOrElse(h.queries.companies, () => [])
		const companyName = (id: string) => companies.find((c) => c.id === id)?.name
		const listHref = CrmRoute.print(kind === "company" ? CrmRoute.Companies() : CrmRoute.People())
		const noun = kind === "company" ? "Companies" : "People"
		const title = AsyncResult.isSuccess(h.queries.company) && kind === "company" ? h.queries.company.value.company.name
			: AsyncResult.isSuccess(h.queries.person) && kind === "person" ? h.queries.person.value.person.name : noun
		const log = (company: string | null, people: ReadonlyArray<string>, deal: string | null) => LogTouch(h, {
			key: `log:${model.logged}`,
			props: { deal, company, people, error: model.logError, busy: model.logBusy },
			onEmit: { RequestedSubmit: ({ touch }) => ProfileMessage.SubmittedLog({ touch }) },
		})
		const onEmit = { RequestedOpen: () => undefined, RequestedEdit: (e: Edit) => ProfileMessage.RequestedEdit(e), RequestedAction: () => undefined }
		const company = (detail: CompanyDetail) => {
			const { people, deals, touches } = detail
			const open = deals.filter((d) => isOpen(d.stage))
			const won = deals.filter((d) => d.stage === "won")
			const names = Object.fromEntries([...team.map((t) => [t.id, t.name] as const), ...people.map((p) => [p.id, p.name] as const)])
			const dealNames = Object.fromEntries(deals.map((d) => [d.id, d.name] as const))
			return Detail(h, {
				key: detail.company.id,
				props: {
					record: companyItem(detail.company, companyHref(detail.company.id), deals, people.length),
					fields: companyFields, panel: ["owner", "domain", "industry", "employees", "revenue", "location", "founded"], panelLabel: "Company",
					outcomes: model.outcomes, titleEditable: true, agentId: `crm-company:${detail.company.id}`, locale: localeOf(h, undefined) ?? "en-US",
				},
				slots: {
					body: h.div.attrs(sx(styles.stack)).children(
						detail.company.about !== "" && h.p.attrs(sx(styles.line)).children(detail.company.about),
						h.div.attrs({ role: "group", "aria-label": "Deals at a glance", ...sx(styles.figures) }).children(
							Figure(h, "Open pipeline", money(open.reduce((s, d) => s + (d.amount ?? 0), 0))),
							Figure(h, "Won to date", money(won.reduce((s, d) => s + (d.amount ?? 0), 0))),
							Figure(h, "Open deals", String(open.length)),
						),
						Section(h, { id: "company-deals", title: "Deals", count: deals.length, children: [
							DealRows(h, [...deals].sort((a, b) => Number(!isOpen(a.stage)) - Number(!isOpen(b.stage)) || b.closeDate.localeCompare(a.closeDate)), { today, empty: "No deals with this company yet." }),
						] }),
						Section(h, { id: "company-people", title: "People", count: people.length, children: [PeopleRows(h, people, { empty: "No one from this company yet." })] }),
					),
					activity: Section(h, { id: "company-activity", title: "Activity", children: [
						log(detail.company.id, [], null),
						History(h, { key: "history", props: { label: `History with ${detail.company.name}`, touches, now, names, deals: dealNames } }),
					] }),
				},
				onEmit,
			})
		}
		const person = (detail: PersonDetail) => {
			const { person: p, deals, touches, tasks } = detail
			const names = Object.fromEntries([...team.map((t) => [t.id, t.name] as const), [p.id, p.name] as const])
			const dealNames = Object.fromEntries(deals.map((d) => [d.id, d.name] as const))
			return Detail(h, {
				key: p.id,
				props: {
					record: personItem(p, personHref(p.id)),
					fields: personFields(companies), panel: ["role", "company", "email", "phone", "owner", "lastTouch"], panelLabel: "Person",
					outcomes: model.outcomes, titleEditable: true, agentId: `crm-person:${p.id}`, locale: localeOf(h, undefined) ?? "en-US",
				},
				slots: {
					body: h.div.attrs(sx(styles.stack)).children(
						h.div.attrs(sx(styles.intro)).children(
							Avatar(h, { id: p.id, name: p.name, size: "lg", decorative: true }),
							h.div.attrs(sx(styles.introText)).children(
								h.p.attrs(sx(styles.line)).children(
									p.title,
									p.company !== null && (p.title === "" ? "" : " at "),
									p.company !== null && h.a.attrs({ href: companyHref(p.company), ...sx(styles.link) }).children(companyName(p.company) ?? "their company"),
								),
								h.p.attrs(sx(styles.line)).children(h.a.attrs({ href: `mailto:${p.email}`, ...sx(styles.link) }).children(p.email)),
							),
						),
						Section(h, { id: "person-deals", title: "Deals", count: deals.length, children: [DealRows(h, deals, { today, empty: "Not on any deal yet.", company: companyName })] }),
						Section(h, { id: "person-tasks", title: "Tasks", count: tasks.filter((t) => !t.done).length, children: [
							TaskRows(h, tasks, { today, empty: "No tasks with them.", toggle: (id, done) => ProfileMessage.ToggledTask({ id, done }) }),
						] }),
					),
					activity: Section(h, { id: "person-activity", title: "Activity", count: touches.length, children: [
						log(p.company, [p.id], deals.find((d) => isOpen(d.stage))?.id ?? null),
						History(h, { key: "history", props: { label: `History with ${p.name}`, touches, now, names, deals: dealNames } }),
					] }),
				},
				onEmit,
			})
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: noun, href: listHref }, { label: title }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				kind === "company"
					? missing(h.queries.company)
						? EmptyState(h, { headingLevel: 2, title: "This company doesn’t exist", hint: "It may have been merged or deleted.", actions: [h.a.attrs({ href: listHref }).children("Back to companies")] })
						: QueryView(h, h.queries.company, {
							label: "Loading company",
							loading: () => SkeletonList(h, { label: "Loading company", shape: "text", count: 8 }),
							copy: { Unreachable: "Couldn’t load this company." },
							retry: ProfileMessage.ClickedRetry(),
							ready: company,
						})
					: missing(h.queries.person)
						? EmptyState(h, { headingLevel: 2, title: "This person doesn’t exist", hint: "They may have been merged or deleted.", actions: [h.a.attrs({ href: listHref }).children("Back to people")] })
						: QueryView(h, h.queries.person, {
							label: "Loading person",
							loading: () => SkeletonList(h, { label: "Loading person", shape: "text", count: 8 }),
							copy: { Unreachable: "Couldn’t load this person." },
							retry: ProfileMessage.ClickedRetry(),
							ready: person,
						}),
			)),
		)
	},
})

/** The record isn't there, as opposed to not loading: it gets its own words and a way back. */
const missing = (result: AsyncResult.AsyncResult<unknown, { readonly _tag: string }>) => Option.exists(AsyncResult.error(result), (e) => e._tag === "CrmNotFound")

const Figure = <M>(h: Html.H<M>, label: string, value: string) =>
	h.div.attrs(sx(styles.figure)).children(h.span.attrs(sx(styles.figureLabel)).children(label), h.span.attrs(sx(styles.figureValue)).children(value))

export const Profile = ProfileNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetCompany.layer, GetPerson.layer, ListCompanies.layer, EditProfile.layer, LogProfileTouch.layer, ToggleProfileTask.layer).pipe(Layer.provide(CrmLive)),
))
