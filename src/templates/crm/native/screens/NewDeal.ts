import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays } from "../../../../dates/DateMath.ts"
import { Button } from "../../../../native/Button.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { Chip } from "../../../../native/Chip.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { me, Stage, stages, team } from "../../domain/Crm.ts"
import { ListCompanies } from "../../queries/ListCompanies.ts"
import { CreateDeal } from "../../writes.ts"

// A new deal, in a sheet over any screen: its name, the company (one on file by name, or a new one),
// an open stage and an amount. It closes a month out and is yours; change either on its screen.

const NewDealMessage = UiSchema.TaggedEnum({
	ChangedName: { value: Schema.String },
	ChangedCompany: { value: Schema.String },
	ChangedAmount: { value: Schema.String },
	PickedStage: { stage: Stage },
	PickedOwner: { owner: Schema.String },
	PickedCloseDate: { date: Schema.String },
	PressedCreate: {},
	RequestedClose: {},
	SucceededCreate: { id: Schema.String, name: Schema.String },
	FailedCreate: { reason: Schema.String },
})

export const NewDealEvents = UiSchema.TaggedEnum({
	/** created; the toast offers to open it */
	Created: { id: Schema.String },
	Closed: {},
})

const NewDealModel = Schema.Struct({
	name: Schema.String,
	company: Schema.String,
	amount: Schema.String,
	stage: Stage,
	owner: Schema.String,
	/** empty until picked: a month from today */
	closeDate: Schema.String,
	errors: Schema.Struct({ name: Schema.NullOr(Schema.String), company: Schema.NullOr(Schema.String), amount: Schema.NullOr(Schema.String) }),
	/** what the service refused, if it did */
	refused: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
})

const styles = themed((t) => ({
	group: { gap: t.space.sm },
	label: { ...t.type.control, color: t.color.fg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

const clean = { name: null, company: null, amount: null }

/** "12,500" or "$12500" as dollars; null when blank, NaN when it isn't a number */
const dollars = (text: string) => {
	const plain = text.replace(/[$,\s]/g, "")
	return plain === "" ? null : Number(plain)
}

export const NewDeal = Native.component({
	name: "NewDeal",
	props: Schema.Struct({ today: Schema.String }),
	model: NewDealModel,
	message: NewDealMessage,
	events: NewDealEvents,
	reads: { theme: themeSource },
	queries: { companies: { query: ListCompanies, args: () => ({}) } },
}).make({
	init: () => ({ name: "", company: "", amount: "", stage: "lead", owner: me.id, closeDate: "", errors: clean, refused: null, busy: false }),
	update: {
		ChangedName: ($, { value }) => $.evolve({ name: value, errors: (e) => ({ ...e, name: null }) }),
		ChangedCompany: ($, { value }) => $.evolve({ company: value, errors: (e) => ({ ...e, company: null }) }),
		ChangedAmount: ($, { value }) => $.evolve({ amount: value, errors: (e) => ({ ...e, amount: null }) }),
		PickedStage: ($, { stage }) => $.evolve({ stage }),
		PickedOwner: ($, { owner }) => $.evolve({ owner }),
		PickedCloseDate: ($, { date }) => $.evolve({ closeDate: date }),
		PressedCreate: ($) => {
			if ($.model.busy) return $.model
			const name = $.model.name.trim()
			const companyName = $.model.company.trim()
			const amount = dollars($.model.amount)
			const errors = {
				name: name === "" ? "Give the deal a name." : null,
				company: companyName === "" ? "Name the company." : null,
				amount: amount !== null && !(amount >= 0) ? "Enter an amount in dollars." : null,
			}
			if (errors.name !== null || errors.company !== null || errors.amount !== null) return $.evolve({ errors })
			const existing = AsyncResult.getOrElse($.queries.companies, () => []).find((c) => c.name.toLowerCase() === companyName.toLowerCase())
			return $.evolve({ busy: true, refused: null }).run(
				CreateDeal.make({
					deal: {
						name,
						company: existing === undefined ? { _tag: "New", name: companyName } : { _tag: "Existing", id: existing.id },
						stage: $.model.stage,
						amount,
						closeDate: $.model.closeDate === "" ? addDays($.props.today.slice(0, 10), 30) : $.model.closeDate,
						owner: $.model.owner,
					},
				}).pipe(Command.match({
					onSuccess: (deal) => NewDealMessage.SucceededCreate({ id: deal.id, name: deal.name }),
					onFailure: (e) => NewDealMessage.FailedCreate({ reason: e.reason }),
				})),
			)
		},
		RequestedClose: ($) => $.emit(NewDealEvents.Closed()),
		SucceededCreate: ($, { id, name }) =>
			$.evolve({ busy: false }).send(ToastProvider, showToast({ id: `created:${id}`, title: `Created ${name}`, variant: "success" })).emit(NewDealEvents.Created({ id })),
		FailedCreate: ($, { reason }) => $.evolve({ busy: false, refused: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.children(Sheet(h, {
			open: true,
			title: "New deal",
			onOpenChange: (open) => (open ? undefined : NewDealMessage.RequestedClose()),
			children: [
				TextField(h, {
					key: "name", label: "Deal", value: model.name, placeholder: "Acme platform renewal", returnKey: "next", testID: "new-deal-name",
					onChange: (value) => NewDealMessage.ChangedName({ value }), ...((model.errors.name ?? model.refused) === null ? {} : { error: (model.errors.name ?? model.refused)! }),
				}),
				TextField(h, {
					key: "company", label: "Company", value: model.company, placeholder: "A company on file, or a new one", autoCapitalize: "words", returnKey: "next", testID: "new-deal-company",
					onChange: (value) => NewDealMessage.ChangedCompany({ value }), ...(model.errors.company === null ? {} : { error: model.errors.company }),
				}),
				TextField(h, {
					key: "amount", label: "Amount", value: model.amount, placeholder: "$0", optional: true, keyboard: "numeric", testID: "new-deal-amount",
					onChange: (value) => NewDealMessage.ChangedAmount({ value }), ...(model.errors.amount === null ? {} : { error: model.errors.amount }),
				}),
				SegmentedControl(h, {
					key: "stage",
					label: "Stage",
					value: model.stage,
					fullWidth: true,
					options: stages.filter((s) => s.open).map((s) => ({ value: s.value, label: s.label })),
					onChange: (stage) => NewDealMessage.PickedStage({ stage: stage as Stage }),
				}),
				h.view.key("owner").style(s.group).prop("role", "radiogroup").prop("accessibilityLabel", "Owner").children(
					h.text.style(s.label).children("Owner"),
					h.view.style(s.chips).children(team.map((p) => h.view.key(p.id).children(Chip(h, {
						label: p.id === me.id ? `${p.name.split(" ")[0]} (you)` : p.name.split(" ")[0]!, selected: model.owner === p.id,
						onPress: NewDealMessage.PickedOwner({ owner: p.id }), testID: `new-deal-owner-${p.id}`,
					})))),
				),
				DatePicker(h, {
					key: "close", props: { label: "Close date", clearable: false, value: model.closeDate === "" ? addDays(h.props.today.slice(0, 10), 30) : model.closeDate, today: h.props.today.slice(0, 10) },
					onEmit: { RequestedChange: ({ value }) => (value === null ? undefined : NewDealMessage.PickedCloseDate({ date: value })) },
				}),
			],
			footer: [
				Button(h, { label: "Create deal", tone: "accent", busy: model.busy, busyLabel: "Creating…", onPress: NewDealMessage.PressedCreate(), testID: "new-deal-create" }),
			],
		}))
	},
})
