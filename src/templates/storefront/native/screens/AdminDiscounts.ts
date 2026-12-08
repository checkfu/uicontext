import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { IsoDate } from "../../../../dates/DateMath.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { timeZone } from "../../../shared/clock.ts"
import { createOf, type DiscountChange, DiscountDraft, draftProblems, emptyDraft, generatedCode, standing } from "../../domain/Discounts.ts"
import { count, day, discountLabel, localDay, money } from "../../domain/Shop.ts"
import type { Discount } from "../../domain/Store.ts"
import { ListDiscounts } from "../../queries/ListDiscounts.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { ChangeDiscount } from "../../writes.ts"

// The codes shoppers type at the bag, on a phone: where each stands, how often it's been used, and a
// switch to turn it off without losing it. Create takes the browser's fields and checks them the
// same way; Delete asks first.

const Field = Schema.Literals(["code", "value", "min", "limit", "ends"])

const DiscountsMessage = UiSchema.TaggedEnum({
	PressedCreate: {},
	ClosedCreate: {},
	TypedField: { field: Field, value: Schema.String },
	PickedKind: { kind: Schema.String },
	PressedSuggest: {},
	PressedSubmit: {},
	ToggledActive: { id: Schema.String, active: Schema.Boolean },
	PressedDelete: { id: Schema.String },
	ClosedDelete: {},
	PressedConfirmDelete: {},
	Changed: { message: Schema.String },
	Refused: { reason: Schema.String },
	PressedRetry: {},
})
type DiscountsMessage = typeof DiscountsMessage.Type

const kinds = [{ value: "percent", label: "Percentage" }, { value: "fixed", label: "Amount off" }, { value: "shipping", label: "Free shipping" }]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	column: { padding: t.space.lg, gap: t.space.md, paddingBottom: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	// the large title sits right under the bar, with no padding over it
	under: { paddingTop: 0 },
	bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	meta: { ...t.type.meta, color: t.color.muted },
	card: { flexDirection: "row", alignItems: "center", gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, flexWrap: "wrap" },
	code: { ...t.type.code, color: t.color.fg, fontWeight: t.weight.semibold },
	body: { ...t.type.body, color: t.color.fg },
	end: { alignItems: "flex-end", gap: t.space.xs },
	sheet: { gap: t.space.lg },
	codeRow: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1, minWidth: 0 },
	error: { ...t.type.meta, color: t.color.danger },
	footer: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
} as const))

export const AdminDiscountsScreen = Native.component({
	name: "AdminDiscountsScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ draft: Schema.NullOr(DiscountDraft), busy: Schema.Boolean, error: Schema.NullOr(Schema.String), deleting: Schema.NullOr(Schema.String), suggested: Schema.Number }),
	message: DiscountsMessage,
	reads: { theme: themeSource },
	queries: { discounts: { query: ListDiscounts, args: () => ({}) } },
}).make({
	init: () => ({ draft: null, busy: false, error: null, deleting: null, suggested: 0 }),
	update: ($, message) => {
		const d = $.model.draft
		const run = (change: DiscountChange) => ChangeDiscount.make({ change }).pipe(Command.match({
			onSuccess: (text) => DiscountsMessage.Changed({ message: text }),
			onFailure: (e) => DiscountsMessage.Refused({ reason: e._tag === "StoreRefused" ? e.reason : "That code no longer exists." }),
		}), Command.afterRefetch("3 seconds"))
		return DiscountsMessage.match(message, {
			PressedCreate: () => $.evolve({ draft: emptyDraft, error: null }),
			ClosedCreate: () => ($.model.busy ? $.model : $.evolve({ draft: null, error: null })),
			TypedField: ({ field, value }) => $.evolve({ draft: d === null ? d : { ...d, [field]: field === "code" ? value.toUpperCase() : value }, error: null }),
			PickedKind: ({ kind }) => $.evolve({ draft: d === null ? d : { ...d, kind, value: kind === "shipping" ? "" : d.value } }),
			PressedSuggest: () => $.evolve({ draft: d === null ? d : { ...d, code: generatedCode($.model.suggested) }, suggested: (n) => n + 1 }),
			PressedSubmit: () => {
				if (d === null || $.model.busy) return $.model
				if (Object.keys(draftProblems(d)).length > 0) return $.evolve({ draft: { ...d, tried: true } })
				return $.evolve({ busy: true, error: null }).run(run(createOf(d)))
			},
			ToggledActive: ({ id, active }) => $.run(run({ _tag: "Active", id, active })),
			PressedDelete: ({ id }) => $.evolve({ deleting: id }),
			ClosedDelete: () => $.evolve({ deleting: null }),
			PressedConfirmDelete: () => {
				const found = AsyncResult.getOrElse($.queries.discounts, () => []).find((x) => x.id === $.model.deleting)
				return found === undefined ? $.evolve({ deleting: null }) : $.evolve({ deleting: null }).run(run({ _tag: "Delete", id: found.id, code: found.code }))
			},
			Changed: ({ message: text }) => $.evolve({ busy: false, draft: null }).send(ToastProvider, showToast({ id: `discount:${text}`, title: text, variant: "success" })),
			Refused: ({ reason }) => (d !== null ? $.evolve({ busy: false, error: reason })
				: $.send(ToastProvider, showToast({ id: "discount-failed", title: "Couldn’t change the code", description: reason, variant: "danger" }))),
			PressedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const today = localDay(h.props.now, timeZone)
		const result = h.queries.discounts
		const all = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<Discount>)
		const deleting = all.find((x) => x.id === model.deleting)
		const create = Button(h, { label: "Create discount", tone: "primary", size: "sm", onPress: DiscountsMessage.PressedCreate(), testID: "discount-create" })

		const row = (x: Discount) => {
			const st = standing(x, today)
			const what = `${discountLabel(x, locale)}${x.minSubtotal > 0 ? ` over ${money(x.minSubtotal, locale)}` : ""}`
			const used = x.usageLimit === null ? `Used ${formatNumber(x.used, locale)}` : `Used ${formatNumber(x.used, locale)} of ${formatNumber(x.usageLimit, locale)}`
			const ends = x.endsAt === null ? "No end" : `Ends ${day(`${x.endsAt.slice(0, 10)}T12:00:00Z`, locale)}`
			return h.view.key(x.id).style(s.card).prop("testID", `discount-${x.code}`).children(
				h.view.style(s.text).prop("accessible", true).prop("accessibilityLabel", `${x.code}, ${what}, ${st.label}, ${used}, ${ends}`).children(
					h.view.style(s.head).children(h.text.style(s.code).children(x.code), Badge(h, { label: st.label, tone: st.tone, size: "sm" })),
					h.text.style(s.body).children(what),
					h.text.style(s.meta).children(`${used} · ${ends}`),
				),
				h.view.style(s.end).children(
					Switch(h, { checked: x.active, ariaLabel: `${x.code} on`, onToggle: (active) => DiscountsMessage.ToggledActive({ id: x.id, active }), testID: `discount-active-${x.code}` }),
					Button(h, { label: "Delete", size: "sm", tone: "danger", emphasis: "ghost", onPress: DiscountsMessage.PressedDelete({ id: x.id }), testID: `discount-delete-${x.code}` }),
				),
			)
		}

		const list = () => {
			if (!AsyncResult.isSuccess(result)) return [QueryView(h, result, { label: "Loading discounts", retry: DiscountsMessage.PressedRetry(), ready: () => null })]
			if (all.length === 0) return [EmptyState(h, { title: "No discount codes", hint: "Create one to give shoppers a reason to come back." })]
			return all.map(row)
		}

		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "discounts").pipe(pageScroll(h, h.props.page)).children(
				LargeTitle(h, h.props.page),
				h.view.style(drawsLargeTitle(h, h.props.page) ? { ...s.column, ...s.under } : s.column).children(
					h.view.key("bar").style(s.bar).children(h.text.style(s.meta).children(AsyncResult.isSuccess(result) ? count(all.length, "code", "codes", locale) : ""), create),
					...list(),
				),
			),
			CreateSheet(h, model, h.props.now),
			Sheet<DiscountsMessage>(h, {
				key: "delete", open: deleting !== undefined, title: `Delete ${deleting?.code ?? "this code"}?`,
				description: "Shoppers can’t use it anymore. Orders that used it keep their discount.",
				onOpenChange: (open) => (open ? undefined : DiscountsMessage.ClosedDelete()),
				children: h.view,
				footer: h.view.style(s.footer).children(
					Button(h, { label: "Keep it", onPress: DiscountsMessage.ClosedDelete() }),
					Button(h, { label: "Delete", tone: "danger", onPress: DiscountsMessage.PressedConfirmDelete(), testID: "sheet-confirm" }),
				),
			}),
		)
	},
})

type H = Native.H<DiscountsMessage>
type Model = { readonly draft: DiscountDraft | null; readonly busy: boolean; readonly error: string | null }

const CreateSheet = (h: H, model: Model, now: string) => {
	const s = styles(themeOf(h))
	const d = model.draft
	const problems = d === null ? {} : draftProblems(d)
	const err = (f: keyof typeof problems) => (d?.tried === true && problems[f] !== undefined ? { error: problems[f] } : {})
	const typed = (field: typeof Field.Type) => (value: string) => DiscountsMessage.TypedField({ field, value })
	const today = localDay(now, timeZone) as IsoDate
	return Sheet<DiscountsMessage>(h, {
		key: "create", open: d !== null, title: "Create a discount",
		onOpenChange: (open) => (open ? undefined : DiscountsMessage.ClosedCreate()),
		children: d === null ? h.view : h.view.style(s.sheet).children(
			h.view.style(s.codeRow).children(
				h.view.style(s.grow).children(TextField(h, { key: "code", label: "Code", required: true, description: "What shoppers type at the bag.", value: d.code, placeholder: "WINTER20", autoCapitalize: "characters", onChange: typed("code"), ...err("code"), testID: "discount-code" })),
				Button(h, { label: "Suggest", onPress: DiscountsMessage.PressedSuggest(), testID: "discount-suggest" }),
			),
			RadioGroup(h, { label: "Type", value: d.kind, options: kinds, onChange: (kind) => DiscountsMessage.PickedKind({ kind }) }),
			d.kind !== "shipping" && TextField(h, { key: "value", label: d.kind === "percent" ? "Percent off" : "Amount off, $", required: true, value: d.value, keyboard: "decimal-pad", onChange: typed("value"), ...err("value"), testID: "discount-value" }),
			TextField(h, { key: "min", label: "Minimum subtotal, $", optional: true, value: d.min, keyboard: "decimal-pad", onChange: typed("min"), ...err("min"), testID: "discount-min" }),
			TextField(h, { key: "limit", label: "Limit on uses", optional: true, value: d.limit, placeholder: "No limit", keyboard: "numeric", onChange: typed("limit"), ...err("limit"), testID: "discount-limit" }),
			DatePicker(h, {
				key: "ends",
				props: { label: "Ends", value: Schema.is(IsoDate)(d.ends) ? d.ends : null, today, min: today },
				onEmit: { RequestedChange: ({ value }) => DiscountsMessage.TypedField({ field: "ends", value: value ?? "" }) },
			}),
			model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
		),
		footer: h.view.style(s.footer).children(
			Button(h, { label: "Cancel", disabled: model.busy, onPress: DiscountsMessage.ClosedCreate() }),
			Button(h, { label: "Create discount", tone: "primary", busy: model.busy, busyLabel: "Creating…", onPress: DiscountsMessage.PressedSubmit(), testID: "sheet-confirm" }),
		),
	})
}
