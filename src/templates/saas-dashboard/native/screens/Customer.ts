import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatNumber } from "../../../../domain/Format.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Badge } from "../../../../native/Badge.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Button } from "../../../../native/Button.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Meter } from "../../../../native/Meter.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { count, dateOf, money, perMonth, signedMoney } from "../../components/format.ts"
import { activityIcon, statusLabel, statusTone } from "../../domain/Dashboard.ts"
import { GetCustomer } from "../../queries/GetCustomer.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { AddNote } from "../../writes.ts"

// One account on a phone: who they are, what they pay and how healthy they are, their plan and
// invoices, what happened to them, and the team's notes, with a field to add one.

const CustomerMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ChangedNote: { value: Schema.String },
	PressedSaveNote: {},
	SavedNote: {},
	FailedNote: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	headText: { flex: 1, minWidth: 0, gap: t.space.xs },
	name: { ...t.type.pageTitle, color: t.color.fg },
	badges: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	section: { gap: t.space.md },
	title: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	item: { flexDirection: "row", gap: t.space.md, alignItems: "flex-start" },
	itemText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	body: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	amount: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
} as const))

export const CustomerScreen = Native.component({
	name: "CustomerScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ note: Schema.String, saving: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: CustomerMessage,
	reads: { theme: themeSource },
	queries: { detail: { query: GetCustomer, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ note: "", saving: false, error: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadDashboard.make()),
		ChangedNote: ($, { value }) => $.evolve({ note: value, error: null }),
		PressedSaveNote: ($) => {
			const body = $.model.note.trim()
			if ($.model.saving) return $.model
			if (body === "") return $.evolve({ error: "Write a note first." })
			return $.evolve({ saving: true, error: null }).run(AddNote.make({ customer: $.props.id, body }).pipe(Command.match({
				onSuccess: () => CustomerMessage.SavedNote(),
				onFailure: (e) => CustomerMessage.FailedNote({ reason: e.reason }),
			})))
		},
		SavedNote: ($) => $.evolve({ note: "", saving: false }),
		FailedNote: ($, { reason }) => $.evolve({ saving: false, error: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now } = h.props
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the account", fill: true, retry: CustomerMessage.PressedRetry(), copy: { DashboardNotFound: { sentence: "Couldn't find this account.", nextStep: "It may have been removed." } }, ready: () => null }),
			)
		}
		const { customer: c, activity, notes, plan, invoices } = result.value
		const heading = (text: string) => h.text.style(s.title).prop("role", "heading").children(text)
		return h.view.style(s.screen).children(
			h.scroll.style({ flex: 1 }).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					Avatar(h, { id: c.id, name: c.name, size: "lg", decorative: true }),
					h.view.style(s.headText).children(
						h.text.style(s.name).prop("role", "heading").prop("accessibilityLabel", c.name).children(c.name),
						h.view.style(s.badges).children(Badge(h, { label: statusLabel[c.status], tone: statusTone[c.status], dot: true }), Badge(h, { label: c.plan })),
					),
				),
				DescriptionList(h, {
					label: "Account",
					items: [
						{ term: "Revenue", value: c.status === "trial" ? "Trial" : `${perMonth(c.mrr)} (${signedMoney(c.mrr - c.mrrBefore)} in 30 days)` },
						{ term: "Seats", value: `${count(c.seatsUsed, "seat")} used of ${formatNumber(c.seats, "en-US")}` },
						{ term: "Health", value: Meter(h, { label: "Health", hideLabel: true, value: c.health, valueText: `${c.health} of 100`, low: true, warn: 0.7, critical: 0.5, thin: true }) },
						{ term: "Owner", value: c.owner },
						{ term: "Contact", value: `${c.contact.name}, ${c.contact.email}`, copy: c.contact.email },
						{ term: "Customer since", value: dateOf(c.signedUp) },
						{ term: "Last active", value: since(c.lastActive, now) },
					],
				}),
				h.view.style(s.section).children(
					heading("Billing"),
					h.text.style(s.body).children(`${plan.name}, ${money(plan.amount)} ${plan.period === "yearly" ? "a year" : "a month"}, ${count(plan.seats, "seat")}`),
					h.text.style(s.meta).children(plan.cancelsOn === undefined ? `Renews ${plan.renews}` : `Cancels ${plan.cancelsOn}`),
					...invoices.slice(0, 6).map((invoice) =>
						h.view.key(invoice.id).style(s.item).prop("accessible", true).children(
							h.view.style(s.itemText).children(
								h.text.style(s.body).children(invoice.number),
								h.text.style(s.meta).children(`${invoice.date} · ${invoice.status === "paid" ? "Paid" : invoice.status === "due" ? "Due" : invoice.status === "failed" ? "Failed" : "Refunded"}`),
							),
							h.text.style({ ...s.amount, ...(invoice.status === "failed" ? { color: theme.color.danger } : {}) }).children(money(invoice.amount)),
						)),
				),
				h.view.style(s.section).children(
					heading("Activity"),
					...activity.slice(0, 8).map((item) =>
						h.view.key(item.id).style(s.item).prop("accessible", true).children(
							Icon(h, activityIcon[item.kind], { size: 14, color: item.kind === "failed" ? theme.color.danger : theme.color.muted }),
							h.view.style(s.itemText).children(h.text.style(s.body).children(item.text), h.text.style(s.meta).children(since(item.at, now))),
						)),
				),
				h.view.style(s.section).children(
					heading(notes.length === 0 ? "Notes" : `Notes (${notes.length})`),
					TextField(h, {
						key: "note",
						label: "Add a note",
						value: model.note,
						multiline: true,
						placeholder: "What the team should know",
						onChange: (value) => CustomerMessage.ChangedNote({ value }),
						testID: "note-field",
						...(model.error === null ? {} : { error: model.error }),
					}),
					Button(h, { label: "Save note", size: "sm", busy: model.saving, busyLabel: "Saving…", onPress: CustomerMessage.PressedSaveNote() }),
					...notes.map((note) =>
						h.view.key(note.id).style(s.itemText).prop("accessible", true).children(h.text.style(s.body).children(note.body), h.text.style(s.meta).children(`${note.author} · ${since(note.at, now)}`))),
				),
			),
		)
	},
})
