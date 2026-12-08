import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays } from "../../../../dates/DateMath.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { PullToRefresh } from "../../../../native/PullToRefresh.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { clockTime, day, localDate } from "../../components/format.ts"
import { type Person, teammateName, type Touch } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { ListDeals } from "../../queries/ListDeals.ts"
import { ListEmails } from "../../queries/ListEmails.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { companyHref, CrmRoute, dealHref, personHref } from "../../routes.ts"
import { ReloadCrm } from "../../queries/ReloadCrm.ts"
import { CreateTask } from "../commands.ts"

// The emails logged against deals and people, on a phone. The inbox lists them newest first, with
// a search and Received or Sent; a tap opens one over the list, with who sent it, their company
// and the deal as links, and a follow-up task for tomorrow in one press.

const Folder = Schema.Literals(["all", "in", "out"])

const InboxMessage = UiSchema.TaggedEnum({
	/** pulled the list down: everything again */
	Pulled: {},
	Refreshed: {},
	PressedRetry: {},
	TypedSearch: { query: Schema.String },
	PickedFolder: { folder: Schema.String },
	PressedEmail: { id: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	tools: { padding: t.space.lg, gap: t.space.md },
	// the large title's own space above is enough
	titled: { paddingTop: 0 },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	grow: { flexGrow: 1 },
	empty: { flex: 1 },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	from: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg, flex: 1 },
	time: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	subject: { ...t.type.body, color: t.color.fg },
	preview: { ...t.type.meta, color: t.color.muted },
	letter: { padding: t.space.xl, gap: t.space.lg },
	heading: { ...t.type.pageTitle, fontSize: t.font.xl, color: t.color.fg },
	meta: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	metaText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	sender: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	metaSub: { ...t.type.meta, color: t.color.muted },
	body: { ...t.type.body, fontSize: t.font.lg, lineHeight: 24, color: t.color.fg },
	links: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	chip: { minHeight: 36, justifyContent: "center", paddingHorizontal: t.space.md, borderRadius: 18, backgroundColor: t.color.raised, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	chipPressed: { backgroundColor: t.color.hover },
	chipText: { ...t.type.body, color: t.color.fg },
	actions: { paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line, flexDirection: "row" },
} as const))

const ROW = 84

/** Who an email is from, as its row names them. */
const fromLine = (e: Touch, contact: Person | undefined) => (e.direction === "in" ? contact?.name ?? "A contact" : `To ${contact?.name ?? "a contact"}`)

export const InboxScreen = Native.component({
	name: "InboxScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ query: Schema.String, folder: Folder, refreshing: Schema.Boolean }),
	message: InboxMessage,
	reads: { theme: themeSource },
	queries: {
		emails: { query: ListEmails, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
	},
}).make({
	init: () => ({ query: "", folder: "all", refreshing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadCrm.make()),
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(ReloadCrm.make().pipe(Command.map(() => InboxMessage.Refreshed())))),
		Refreshed: ($) => $.evolve({ refreshing: false }),
		TypedSearch: ($, { query }) => $.evolve({ query }),
		PickedFolder: ($, { folder }) => $.evolve({ folder: Schema.is(Folder)(folder) ? folder : "all" }),
		PressedEmail: ($, { id }) => $.run(Router.push(CrmRoute, CrmRoute.Email({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const today = localDate(h.props.now)
		const emails = AsyncResult.getOrElse(h.queries.emails, () => [])
		const people = new Map(AsyncResult.getOrElse(h.queries.people, () => []).map((p) => [p.id, p]))
		const contactOf = (e: Touch) => (e.people[0] === undefined ? undefined : people.get(e.people[0]))
		const needle = model.query.trim().toLowerCase()
		const shown = emails
			.filter((e) => model.folder === "all" || e.direction === model.folder)
			.filter((e) => needle === "" || `${e.subject} ${e.body} ${contactOf(e)?.name ?? ""} ${contactOf(e)?.email ?? ""}`.toLowerCase().includes(needle))
		const when = (iso: string) => (localDate(iso) === today ? clockTime(iso) : day(localDate(iso), today))

		const row = (e: Touch, last: boolean) => {
			const contact = contactOf(e)
			const from = fromLine(e, contact)
			return Pressable(h, { onPress: InboxMessage.PressedEmail({ id: e.id }), props: { ...pressFeedback(s.rowPressed) } })
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${from}. ${e.subject}. ${when(e.at)}`)
				.prop("testID", `email-row-${e.id}`)
				.children(
					Avatar(h, { id: contact?.id ?? e.actor, name: e.direction === "in" ? contact?.name ?? "?" : teammateName(e.actor), size: "md", decorative: true }),
					h.view.style(s.text).children(
						h.view.style(s.top).children(
							h.text.style(s.from).prop("numberOfLines", 1).children(from),
							h.text.style(s.time).children(when(e.at)),
						),
						h.text.style(s.subject).prop("numberOfLines", 1).children(e.subject),
						h.text.style(s.preview).prop("numberOfLines", 1).children(e.body.replace(/\s+/gu, " ")),
					),
					!last && RowSeparator(h, { inset: theme.space.lg + 32 + theme.space.md }),
				)
		}

		const page = h.props.page
		// the title, the search and the folders, over the list and scrolling with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style({ ...s.tools, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
				TextField(h, { key: "search", label: "Search emails", value: model.query, placeholder: "Subject, text or sender", onChange: (query) => InboxMessage.TypedSearch({ query }), returnKey: "search", autoCapitalize: "none", testID: "inbox-search" }),
				SegmentedControl(h, {
					label: "Folder",
					value: model.folder,
					fullWidth: true,
					options: [{ value: "all", label: "All" }, { value: "in", label: "Received" }, { value: "out", label: "Sent" }],
					onChange: (folder) => InboxMessage.PickedFolder({ folder }),
				}),
			),
		)

		if (!AsyncResult.isSuccess(h.queries.emails)) return h.view.style(s.screen).children(header, QueryView(h, h.queries.emails, { label: "Loading emails", retry: InboxMessage.PressedRetry(), ready: () => null }))
		// nothing to show stays in the list, so the search keeps its focus as it narrows to none
		const empty = shown.length === 0 && h.view.key("empty").style(s.empty).children(EmptyState(h, emails.length === 0
			? { title: "No emails logged yet", hint: "Emails you log on a deal or a person show here." }
			: { title: "No emails match", hint: "Try another word, or show all emails." }))
		return h.view.style(s.screen).children(VirtualList(h, {
			// a folder is its own list; a search narrows this one and keeps the rows still shown
			key: model.folder,
			props: { keys: shown.map((e) => e.id), itemSize: ROW, initialCount: 12 },
			view: (list) =>
				list.list(h.scroll.style(s.list).contentContainerStyle({ ...s.content, ...(empty === false ? {} : s.grow) }).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page))).children(
					PullToRefresh(h, { refreshing: model.refreshing, onRefresh: InboxMessage.Pulled() }),
					header,
					empty,
					...list.items.map((index) => list.item({ element: h.view.key(shown[index]!.id), index }).children(row(shown[index]!, index === shown.length - 1))),
				),
		}))
	},
})

const EmailMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedLink: { href: Schema.String },
	PressedFollowUp: {},
	SucceededFollowUp: { title: Schema.String },
	FailedFollowUp: { reason: Schema.String },
})

export const EmailScreen = Native.component({
	name: "EmailScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ busy: Schema.Boolean }),
	message: EmailMessage,
	reads: { theme: themeSource },
	queries: {
		emails: { query: ListEmails, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
		deals: { query: ListDeals, args: () => ({}) },
	},
}).make({
	init: () => ({ busy: false }),
	update: {
		PressedLink: ($, { href }) =>
			Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(CrmRoute, route).pipe(Command.asNoop)) }),
		PressedFollowUp: ($) => {
			const found = AsyncResult.getOrElse($.queries.emails, () => []).find((e) => e.id === $.props.id)
			if (found === undefined || $.model.busy) return $.model
			const title = `Reply: ${found.subject.replace(/^Re:\s*/iu, "")}`
			return $.evolve({ busy: true }).run(CreateTask.make({ task: { title, due: addDays(localDate($.props.now), 1), deal: found.deal, person: found.people[0] ?? null } }).pipe(Command.match({
				onSuccess: (task) => EmailMessage.SucceededFollowUp({ title: task.title }),
				onFailure: ({ reason }) => EmailMessage.FailedFollowUp({ reason }),
			})))
		},
		SucceededFollowUp: ($, { title }) =>
			$.evolve({ busy: false }).send(ToastProvider, showToast({ id: `task:${title}`, title: "Follow-up added for tomorrow", description: title, variant: "success" })),
		FailedFollowUp: ($, { reason }) =>
			$.evolve({ busy: false }).send(ToastProvider, showToast({ id: `task-failed:${reason}`, title: "Couldn't add the follow-up", description: reason, variant: "danger" })),
		PressedRetry: ($) => $.run(ReloadCrm.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { id, now } = h.props
		const today = localDate(now)
		if (!AsyncResult.isSuccess(h.queries.emails)) return h.view.style(s.screen).children(QueryView(h, h.queries.emails, { label: "Loading the email", fill: true, retry: EmailMessage.PressedRetry(), ready: () => null }))
		const open = AsyncResult.getOrElse(h.queries.emails, () => []).find((e) => e.id === id)
		if (open === undefined) {
			return h.view.style(s.screen).children(EmptyState(h, { title: "This email isn't here", hint: "It may have been removed." }))
		}
		const contact = open.people[0] === undefined ? undefined : AsyncResult.getOrElse(h.queries.people, () => []).find((p) => p.id === open.people[0])
		const company = open.company === null ? undefined : AsyncResult.getOrElse(h.queries.companies, () => []).find((c) => c.id === open.company)
		const deal = open.deal === null ? undefined : AsyncResult.getOrElse(h.queries.deals, () => []).find((d) => d.id === open.deal)
		const sender = open.direction === "in" ? contact?.name ?? "A contact" : teammateName(open.actor)
		const recipient = open.direction === "in" ? teammateName(open.actor) : contact?.name ?? "a contact"
		const chip = (key: string, label: string, href: string) =>
			Pressable(h, { onPress: EmailMessage.PressedLink({ href }), props: { ...pressFeedback(s.chipPressed) } })
				.key(key)
				.style(s.chip)
				.prop("role", "link")
				.prop("accessibilityLabel", label)
				.children(h.text.style(s.chipText).prop("numberOfLines", 1).children(label))
		return h.scroll.style(s.screen).contentContainerStyle(s.letter).children(
			h.text.style(s.heading).prop("role", "heading").children(open.subject),
			h.view.style(s.meta).children(
				Avatar(h, { id: open.direction === "in" ? contact?.id ?? "x" : open.actor, name: sender, size: "lg", decorative: true }),
				h.view.style(s.metaText).children(
					h.text.style(s.sender).children(sender),
					h.text.style(s.metaSub).children(`To ${recipient} · ${day(localDate(open.at), today)}, ${clockTime(open.at)}`),
				),
				Badge(h, { label: open.direction === "in" ? "Received" : "Sent", size: "sm", tone: open.direction === "in" ? "info" : "neutral" }),
			),
			h.text.style(s.body).children(open.body),
			h.view.style(s.links).prop("accessibilityLabel", "Linked to").children(
				contact !== undefined && chip("person", contact.name, personHref(contact.id)),
				company !== undefined && chip("company", company.name, companyHref(company.id)),
				deal !== undefined && chip("deal", deal.name, dealHref(deal.id)),
			),
			h.view.style(s.actions).children(
				Button(h, { label: "Follow up tomorrow", busy: model.busy, busyLabel: "Adding", onPress: EmailMessage.PressedFollowUp(), testID: "email-follow-up" }),
			),
		)
	},
})
