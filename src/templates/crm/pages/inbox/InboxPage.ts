import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { Input } from "../../../../FormControls.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { clockTime, day, localDate } from "../../components/format.ts"
import { CrmTag, teammateName, type Touch } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListEmails } from "../../queries/ListEmails.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { companyHref, CrmRoute, dealHref, emailHref, personHref, SIDEBAR } from "../../routes.ts"
import { Crm, CrmLive } from "../../services/Crm.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/inbox` and `/inbox/:id`: the emails logged against deals and people, newest first, beside the
// one being read. Each email links to who sent it, their company and the deal, and turns into a
// follow-up task in one press. On a phone the list and the email are two screens.

export const InboxPageMessage = UiSchema.TaggedEnum({
	SearchedEmails: { query: Schema.String },
	PickedFolder: { folder: Schema.String },
	ClickedFollowUp: { email: Schema.String },
	SucceededFollowUp: { title: Schema.String },
	FailedFollowUp: { reason: Schema.String },
	ClickedRetry: {},
})

export class AddFollowUp extends Command.Service<AddFollowUp>()("crm/AddFollowUp", {
	args: { title: Schema.String, due: Schema.String, deal: Schema.NullOr(Schema.String), person: Schema.NullOr(Schema.String) },
	success: InboxPageMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => (task) =>
		crm.createTask(task).pipe(Effect.match({ onSuccess: ({ title }) => InboxPageMessage.SucceededFollowUp({ title }), onFailure: ({ reason }) => InboxPageMessage.FailedFollowUp({ reason }) }))))
}

const Folder = Schema.Literals(["all", "in", "out"])

const narrow = "@container (max-width: 760px)"
const styles = stylex.create({
	split: { display: "flex", flexGrow: 1, minHeight: 0, minWidth: 0 },
	listPane: { display: "flex", flexDirection: "column", width: { default: 380, [narrow]: "100%" }, flexShrink: 0, minHeight: 0,
		borderInlineEndWidth: { default: 1, [narrow]: 0 }, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	hideNarrow: { display: { default: "flex", [narrow]: "none" } },
	tools: { display: "grid", gap: space.sm, padding: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	list: { listStyle: "none", margin: 0, padding: 0, overflowY: "auto", flexGrow: 1, overscrollBehavior: "contain" },
	row: { borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	rowLink: { display: "grid", gridTemplateColumns: "32px minmax(0, 1fr)", columnGap: space.md, padding: space.md, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2 },
	rowCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	rowText: { display: "grid", gap: 2, minWidth: 0 },
	rowTop: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0 },
	from: { flexGrow: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	time: { flexShrink: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	subject: { fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	preview: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	readPane: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	letter: { display: "grid", gap: space.lg, width: "100%", maxWidth: 760, boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xxl, [narrow]: space.lg } },
	back: { display: { default: "none", [narrow]: "inline-flex" }, alignItems: "center", gap: space.xs, color: color.muted, textDecoration: "none", fontSize: font.sm,
		minHeight: 40, alignSelf: "start" },
	heading: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em", lineHeight: 1.25, overflowWrap: "anywhere" },
	meta: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	metaText: { display: "grid", minWidth: 0, fontSize: font.sm },
	metaSub: { color: color.muted, fontSize: font.xs, overflowWrap: "anywhere" },
	body: { margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.6, overflowWrap: "anywhere", maxWidth: "65ch" },
	links: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: `calc(${density.control} - 4px)`, paddingInline: space.md, borderRadius: corner.pill, fontSize: font.sm,
		color: color.fg, textDecoration: "none", backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	pad: { padding: space.lg },
})

const InboxPageModel = Schema.Struct({ query: Schema.String, folder: Folder })
const InboxPageProps = Schema.Struct({ email: Schema.NullOr(Schema.String), now: Schema.String })

const InboxAgent = Agent.contract({
	component: "InboxPage",
	message: InboxPageMessage,
	id: () => "crm-inbox",
	label: () => "Inbox",
	snapshot: {
		schema: Schema.Struct({ email: Schema.NullOr(Schema.String), search: Schema.String, folder: Schema.String }),
		from: (model: typeof InboxPageModel.Type, props: typeof InboxPageProps.Type) => ({ email: props.email, search: model.query, folder: model.folder }),
	},
	actions: {
		SearchedEmails: { description: "Search logged emails by subject, text or sender" },
		PickedFolder: { description: "Show all emails, only those from customers (in), or only those sent (out)" },
		ClickedFollowUp: { description: "Add a follow-up task due tomorrow for an email, by its id" },
	},
})

export const InboxPageNoDeps = Html.component({
	name: "InboxPage",
	props: InboxPageProps,
	model: InboxPageModel,
	message: InboxPageMessage,
	queries: {
		emails: { query: ListEmails, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
		deals: { query: ListDeals, args: () => ({}) },
	},
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true } },
}).make({
	init: () => ({ query: "", folder: "all" }),
	subscriptions: ($) => [InboxAgent($)],
	update: {
		SearchedEmails: ($, { query }) => $.evolve({ query }),
		PickedFolder: ($, { folder }) => $.evolve({ folder: Schema.is(Folder)(folder) ? folder : "all" }),
		ClickedFollowUp: ($, { email }) => {
			const found = AsyncResult.getOrElse($.queries.emails, () => []).find((e) => e.id === email)
			if (found === undefined) return $.model
			const tomorrow = new Date(Date.parse(`${localDate($.props.now)}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
			return $.run(AddFollowUp.make({ title: `Reply: ${found.subject.replace(/^Re:\s*/iu, "")}`, due: tomorrow, deal: found.deal, person: found.people[0] ?? null }))
		},
		SucceededFollowUp: ($, { title }) => $.send(ToastProvider, showToast({ id: `task:${title}`, title: "Follow-up added for tomorrow", description: title, variant: "success" })).evolve({}),
		FailedFollowUp: ($, { reason }) => $.send(ToastProvider, showToast({ id: `task-failed:${reason}`, title: "Couldn’t add the follow-up", description: reason, variant: "danger" })).evolve({}),
		ClickedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const { now, email: openId } = h.props
		const today = localDate(now)
		const locale = localeOf(h, undefined) ?? "en-US"
		const emails = AsyncResult.getOrElse(h.queries.emails, () => [])
		const people = new Map(AsyncResult.getOrElse(h.queries.people, () => []).map((p) => [p.id, p]))
		const companies = new Map(AsyncResult.getOrElse(h.queries.companies, () => []).map((c) => [c.id, c]))
		const deals = new Map(AsyncResult.getOrElse(h.queries.deals, () => []).map((d) => [d.id, d]))
		const needle = model.query.trim().toLowerCase()
		const contactOf = (e: Touch) => (e.people[0] === undefined ? undefined : people.get(e.people[0]))
		const fromName = (e: Touch) => (e.direction === "in" ? contactOf(e)?.name ?? "A contact" : `To ${contactOf(e)?.name ?? "a contact"}`)
		const shown = emails
			.filter((e) => model.folder === "all" || e.direction === model.folder)
			.filter((e) => needle === "" || `${e.subject} ${e.body} ${contactOf(e)?.name ?? ""} ${contactOf(e)?.email ?? ""}`.toLowerCase().includes(needle))
		const open = openId === null ? undefined : emails.find((e) => e.id === openId)
		const loading = !AsyncResult.isSuccess(h.queries.emails)
		const when = (iso: string) => (localDate(iso) === today ? clockTime(iso, locale) : day(localDate(iso), today, locale))
		const list = h.div.attrs(sx(styles.listPane, openId !== null && styles.hideNarrow)).children(
			h.div.attrs(sx(styles.tools)).children(
				Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search emails", placeholder: "Search emails…" })
					.value(model.query).on("input", ({ value }) => InboxPageMessage.SearchedEmails({ query: value })),
				SegmentedControl(h, { label: "Folder", size: "sm", fullWidth: true, value: model.folder,
					options: [{ value: "all", label: "All" }, { value: "in", label: "Received" }, { value: "out", label: "Sent" }],
					onChange: (folder) => InboxPageMessage.PickedFolder({ folder }) }),
			),
			QueryView(h, h.queries.emails, {
				label: "Loading emails",
				fill: true,
				loading: () => h.div.attrs(sx(styles.pad)).children(SkeletonList(h, { label: "Loading emails", shape: "rows", count: 8 })),
				isEmpty: () => shown.length === 0,
				empty: () => EmptyState(h, { title: emails.length === 0 ? "No emails logged yet" : "No emails match", hint: emails.length === 0 ? "Emails you log on a deal or a person show here." : "Try another word, or show all emails." }),
				copy: { Unreachable: "Couldn’t load emails." },
				retry: InboxPageMessage.ClickedRetry(),
				ready: () => h.ul.attrs({ "aria-label": "Emails", ...sx(styles.list) }).children(shown.map((e) => {
					const contact = contactOf(e)
					return h.li.key(e.id).attrs(sx(styles.row)).children(h.a.attrs({ href: emailHref(e.id), "aria-current": e.id === openId ? "page" : undefined, ...sx(styles.rowLink, e.id === openId && styles.rowCurrent) }).children(
						Avatar(h, { id: contact?.id ?? e.actor, name: e.direction === "in" ? contact?.name ?? "?" : teammateName(e.actor), size: "md", decorative: true }),
						h.span.attrs(sx(styles.rowText)).children(
							h.span.attrs(sx(styles.rowTop)).children(h.span.attrs(sx(styles.from)).children(fromName(e)), h.time.attrs({ datetime: e.at, ...sx(styles.time) }).children(when(e.at))),
							h.span.attrs(sx(styles.subject)).children(e.subject),
							h.span.attrs(sx(styles.preview)).children(e.body.replace(/\s+/gu, " ").slice(0, 140)),
						),
					))
				})),
			}),
		)
		const reading = open === undefined
			? h.div.attrs(sx(styles.readPane, openId === null && styles.hideNarrow)).children(
				openId === null || loading
					? EmptyState(h, { title: "Pick an email to read", icon: "✉" })
					: EmptyState(h, { headingLevel: 2, title: "This email isn’t here", hint: "It may have been removed.", actions: [h.a.attrs({ href: CrmRoute.print(CrmRoute.Inbox()) }).children("Back to the inbox")] }),
			)
			: (() => {
				const contact = contactOf(open)
				const company = open.company === null ? undefined : companies.get(open.company)
				const deal = open.deal === null ? undefined : deals.get(open.deal)
				const sender = open.direction === "in" ? contact?.name ?? "A contact" : teammateName(open.actor)
				const recipient = open.direction === "in" ? teammateName(open.actor) : contact?.name ?? "a contact"
				return h.article.attrs({ "aria-labelledby": "email-subject", ...sx(styles.readPane) }).children(h.div.attrs(sx(styles.letter)).children(
					h.a.attrs({ href: CrmRoute.print(CrmRoute.Inbox()), ...sx(styles.back) }).children(FrameIcon(h, "back", 16), "Inbox"),
					h.h2.attrs({ id: "email-subject", ...sx(styles.heading) }).children(open.subject),
					h.div.attrs(sx(styles.meta)).children(
						Avatar(h, { id: open.direction === "in" ? contact?.id ?? "x" : open.actor, name: sender, size: "lg", decorative: true }),
						h.div.attrs(sx(styles.metaText)).children(
							h.span.children(h.strong.children(sender), open.direction === "in" && contact !== undefined ? ` <${contact.email}>` : ""),
							h.span.attrs(sx(styles.metaSub)).children(`To ${recipient} · ${day(localDate(open.at), today, locale)}, ${clockTime(open.at, locale)} · ${since(open.at, now, localeOf(h, undefined) ?? "en-US")}`),
						),
						Badge(h, { size: "sm", tone: open.direction === "in" ? "info" : "neutral" }).children(open.direction === "in" ? "Received" : "Sent"),
					),
					h.p.attrs(sx(styles.body)).children(open.body),
					h.div.attrs({ "aria-label": "Linked to", role: "group", ...sx(styles.links) }).children(
						contact !== undefined && h.a.attrs({ href: personHref(contact.id), ...sx(styles.chip) }).children(FrameIcon(h, "person", 13), contact.name),
						company !== undefined && h.a.attrs({ href: companyHref(company.id), ...sx(styles.chip) }).children(FrameIcon(h, "building", 13), company.name),
						deal !== undefined && h.a.attrs({ href: dealHref(deal.id), ...sx(styles.chip) }).children(FrameIcon(h, "target", 13), deal.name),
					),
					h.div.attrs(sx(styles.actions)).children(
						contact !== undefined && h.a.attrs({ href: `mailto:${contact.email}?subject=${encodeURIComponent(open.subject.startsWith("Re:") ? open.subject : `Re: ${open.subject}`)}`, ...sx(styles.chip) }).children(FrameIcon(h, "mail", 13), "Reply"),
						Button(h, { size: "sm" }).on("click", InboxPageMessage.ClickedFollowUp({ email: open.id })).children(FrameIcon(h, "check", 14), "Follow up tomorrow"),
					),
				))
			})()
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: "Inbox" }] }),
			h.div.attrs(sx(styles.split)).children(list, reading),
		)
	},
})

export const InboxPage = InboxPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListEmails.layer, ListPeople.layer, ListCompanies.layer, ListDeals.layer, AddFollowUp.layer).pipe(Layer.provide(CrmLive)),
))
