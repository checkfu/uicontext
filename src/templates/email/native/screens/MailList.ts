import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { PageHeader } from "../../../../native/PageHeader.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { listTime } from "../../components/format.ts"
import { isImportant, listMail, Split } from "../../components/listing.ts"
import { newDraft } from "../../components/drafts.ts"
import { displayName, Draft, type Label, Outgoing, systemBoxes, type ThreadSummary } from "../../domain/Mail.ts"
import { ListLabels } from "../../queries/ListLabels.ts"
import { ListThreads } from "../../queries/ListThreads.ts"
import { boxRoute, MailRoute, threadRoute } from "../../routes.ts"
import { Compose } from "./Compose.ts"

// A mailbox on a phone: the inbox split into Important and Other, any other box or label, or search
// results. A row opens its conversation over the list; Mailboxes switches box; Compose writes a new
// message in a sheet.

const MailListMessage = UiSchema.TaggedEnum({
	PickedSplit: { split: Split },
	PressedRow: { id: Schema.String },
	PressedMailboxes: {},
	ClosedMailboxes: {},
	PickedBox: { box: Schema.String },
	PressedSearch: {},
	TypedSearch: { text: Schema.String },
	SubmittedSearch: {},
	PressedCompose: {},
	SentMessage: { outgoing: Outgoing },
	ClosedCompose: {},
})

const MailListProps = Schema.Struct({
	/** a system box's id or `label:<id>` */
	box: Schema.String,
	/** the search, on the search routes */
	query: Schema.NullOr(Schema.String),
	now: Schema.String,
})

const MailListModel = Schema.Struct({
	split: Split,
	mailboxes: Schema.Boolean,
	search: Schema.String,
	composing: Schema.NullOr(Draft),
	seq: Schema.Number,
})

const go = (route: MailRoute) => Router.push(MailRoute, route).pipe(Command.asNoop)
const swap = (route: MailRoute) => Router.replace(MailRoute, route).pipe(Command.asNoop)

const boxName = (box: string, labels: ReadonlyArray<Label>) =>
	box.startsWith("label:") ? labels.find((l) => l.id === box.slice(6))?.name ?? "Label" : systemBoxes.find((b) => b.id === box)?.label ?? "Mail"

const senderLine = (t: ThreadSummary) => {
	const names = t.senders.map(displayName)
	const shown = names.length > 3 ? [names[0]!, "…", ...names.slice(-2)] : names
	return shown.join(", ") + (t.count > 1 ? ` (${t.count})` : "")
}

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	bar: { paddingHorizontal: t.space.xl, paddingBottom: t.space.md, gap: t.space.md },
	list: { flex: 1 },
	content: { paddingBottom: 96 },
	group: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
	dotOn: { backgroundColor: t.color.accent },
	text: { flex: 1, minWidth: 0, gap: 2 },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	from: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	strong: { fontWeight: t.weight.semibold },
	time: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	subject: { ...t.type.body, color: t.color.fg },
	snippet: { ...t.type.body, color: t.color.muted },
	compose: { position: "absolute", end: t.space.xl, bottom: t.space.xl },
	box: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	boxOn: { backgroundColor: t.color.hover },
	boxLabel: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	swatch: { width: 10, height: 10, borderRadius: 5 },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const MailList = Native.component({
	name: "MailList",
	props: MailListProps,
	model: MailListModel,
	message: MailListMessage,
	reads: { theme: themeSource },
	queries: {
		threads: { query: ListThreads, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
	},
}).make({
	init: ($) => ({ split: "important", mailboxes: false, search: $.props.query ?? "", composing: null, seq: 0 }),
	update: {
		PickedSplit: ($, { split }) => $.evolve({ split }),
		PressedRow: ($, { id }) => $.run(go(threadRoute($.props.box, id, $.props.query))),
		PressedMailboxes: ($) => $.evolve({ mailboxes: true }),
		ClosedMailboxes: ($) => $.evolve({ mailboxes: false }),
		PickedBox: ($, { box }) => $.evolve({ mailboxes: false, split: "important" }).run(swap(boxRoute(box))),
		PressedSearch: ($) => $.run(go(MailRoute.Search({ search: { q: "" } }))),
		TypedSearch: ($, { text }) => $.evolve({ search: text }),
		SubmittedSearch: ($) => $.run(swap(MailRoute.Search({ search: { q: $.model.search.trim() } }))),
		PressedCompose: ($) => $.evolve({ composing: newDraft(`d-${$.props.now}-${$.model.seq}`, $.props.now, null), seq: (n) => n + 1 }),
		SentMessage: ($, { outgoing }) =>
			$.evolve({ composing: null }).send(ToastProvider, showToast({ id: `send:${outgoing.id}`, title: "Sending…", variant: "success" })),
		ClosedCompose: ($) => $.evolve({ composing: null }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { box, query, now } = h.props
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		const threads = h.queries.threads
		const all = AsyncResult.getOrElse(threads, () => [])
		const { groups } = listMail(all, { box, query: query === "" ? null : query, split: model.split, now, labels })
		const searching = query !== null
		const unread = (important: boolean) => all.filter((t) => t.unread && t.inbox && !t.trash && !t.spam && isImportant(t) === important).length
		const title = searching ? "Search" : boxName(box, labels)

		const row = (t: ThreadSummary) =>
			Pressable(h, { onPress: MailListMessage.PressedRow({ id: t.id }), props: { pressedStyle: s.rowPressed } })
				.key(t.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", [t.unread ? "Unread" : undefined, senderLine(t), t.subject, t.snippet, listTime(t.at, now)].filter((x) => x !== undefined && x !== "").join(". "))
				.prop("testID", `mail-row-${t.id}`)
				.children(
					h.view.style({ ...s.dot, ...(t.unread ? s.dotOn : {}) }),
					h.view.style(s.text).children(
						h.view.style(s.top).children(
							h.text.style({ ...s.from, ...(t.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(senderLine(t)),
							t.starred && Icon(h, "star", { size: 13, color: themeOf(h).color.warning }),
							h.text.style(s.time).children(listTime(t.at, now)),
						),
						h.text.style({ ...s.subject, ...(t.unread ? s.strong : {}) }).prop("numberOfLines", 1).children(t.subject),
						h.text.style(s.snippet).prop("numberOfLines", 2).children(t.snippet),
					),
				)

		const body = AsyncResult.isInitial(threads)
			? h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 56 }))))
			: groups.length === 0
				? EmptyState(h, searching
					? { title: query === "" ? "Search your mail" : "Nothing found", hint: query === "" ? "Words, people, or from: and has:attachment." : "Try fewer words, or search all mail." }
					: box === "inbox" ? { title: "You're all caught up", hint: "New mail shows here." } : { title: "Nothing here" })
				: h.scroll.style(s.list).contentContainerStyle(s.content).children(
					groups.flatMap((g) => [
						h.text.key(`g-${g.key}`).style(s.group).prop("role", "heading").children(g.label),
						...g.rows.map(row),
					]),
				)

		const boxRow = (id: string, label: string, swatch: string | null, n: number) =>
			Pressable(h, { onPress: MailListMessage.PickedBox({ box: id }), props: { pressedStyle: s.boxOn } })
				.key(id)
				.style({ ...s.box, ...(id === box && !searching ? s.boxOn : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", n > 0 ? `${label}, ${n} unread` : label)
				.prop("accessibilityState", { selected: id === box && !searching })
				.children(swatch !== null && h.view.style({ ...s.swatch, backgroundColor: swatch }), h.text.style(s.boxLabel).children(label), n > 0 && h.text.style(s.count).children(String(n)))

		return h.view.style(s.screen).children(
			PageHeader(h, {
				title,
				actions: h.view.style({ flexDirection: "row", gap: 4 }).children(
					!searching && Button(h, { label: "Search", iconOnly: true, emphasis: "ghost", icon: Icon(h, "search", 18), onPress: MailListMessage.PressedSearch() }),
					Button(h, { label: "Mailboxes", iconOnly: true, emphasis: "ghost", icon: Icon(h, "folder", 18), onPress: MailListMessage.PressedMailboxes() }),
				),
			}),
			h.view.style(s.bar).children(
				searching && TextField(h, { key: "search", label: "Search mail", value: model.search, placeholder: "from:priya has:attachment", onChange: (text) => MailListMessage.TypedSearch({ text }), onSubmit: MailListMessage.SubmittedSearch(), returnKey: "search", autoCapitalize: "none", testID: "mail-search" }),
				box === "inbox" && !searching && SegmentedControl(h, {
					value: model.split,
					label: "Inbox",
					fullWidth: true,
					options: [
						{ value: "important", label: unread(true) > 0 ? `Important ${unread(true)}` : "Important" },
						{ value: "other", label: unread(false) > 0 ? `Other ${unread(false)}` : "Other" },
					],
					onChange: (value) => MailListMessage.PickedSplit({ split: value === "other" ? "other" : "important" }),
				}),
			),
			body,
			h.view.style(s.compose).children(
				Button(h, { label: "Compose", tone: "primary", size: "lg", icon: Icon(h, "pencil", { size: 16, color: themeOf(h).color.accentFg }), onPress: MailListMessage.PressedCompose() }),
			),
			Sheet(h, {
				key: "mailboxes",
				open: model.mailboxes,
				title: "Mailboxes",
				onOpenChange: (open) => (open ? undefined : MailListMessage.ClosedMailboxes()),
				children: [
					...systemBoxes.map((b) => boxRow(b.id, b.label, null, b.id === "inbox" ? unread(true) + unread(false) : 0)),
					...labels.map((l) => boxRow(`label:${l.id}`, l.name, l.color, 0)),
				],
			}),
			model.composing !== null && Compose(h, {
				key: model.composing.id,
				props: { draft: model.composing, title: "New message" },
				onEmit: { Sent: ({ outgoing }) => MailListMessage.SentMessage({ outgoing }), Closed: () => MailListMessage.ClosedCompose() },
			}),
		)
	},
})
