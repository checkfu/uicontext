import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../../agent/Agent.ts"
import { Button } from "../../../../../Button.ts"
import { Dialog } from "../../../../../Dialog.ts"
import { FormField, Input, InputGroup } from "../../../../../FormControls.ts"
import { FieldGrid, fullRow } from "../../../../../forms/FormLayout.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"
import { RadioGroup } from "../../../../../RadioGroup.ts"
import { sx } from "../../../../../Sx.ts"
import { Switch } from "../../../../../Switch.ts"
import { showToast, ToastProvider } from "../../../../../Toast.ts"
import { color, font, space, weight, family } from "../../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { day, Pill } from "../../../components/Account.ts"
import { admin } from "../../../components/admin.ts"
import { discountLabel, money, localDay } from "../../../domain/Shop.ts"
import type { Discount } from "../../../domain/Store.ts"
import { ListDiscounts } from "../../../queries/ListDiscounts.ts"
import { createOf, type DiscountChange, DiscountDraft, draftProblems, emptyDraft, generatedCode, standing } from "../../../domain/Discounts.ts"
import { ChangeDiscount } from "../../../writes.ts"
import { ReloadStore } from "../../../queries/ReloadStore.ts"
import { StoreLive } from "../../../services/Store.ts"
import { timeZone } from "../../../../shared/clock.ts"
import { formatNumber } from "../../../../../domain/Format.ts"
import { RowMenu } from "../../../../shared/RowMenu.ts"
import { SIDEBAR } from "../../../routes.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"

// `/admin/discounts`: the codes shoppers type at the bag. Each one is a percentage, an amount or
// free shipping, with an optional minimum, a limit on uses and an end date; the shop checks all of
// them when a code is applied. Switch a code off without losing it, or delete it.

export const DiscountsPageMessage = UiSchema.TaggedEnum({
	ClickedCreate: {},
	RequestedCloseCreate: {},
	UpdatedField: { field: Schema.Literals(["code", "value", "min", "limit", "ends"]), value: Schema.String },
	PickedKind: { kind: Schema.String },
	ClickedGenerate: {},
	SubmittedDiscount: {},
	ToggledActive: { id: Schema.String, active: Schema.Boolean },
	ClickedDelete: { id: Schema.String },
	RequestedCloseDelete: {},
	ClickedConfirmDelete: {},
	SucceededDiscount: { message: Schema.String },
	FailedDiscount: { reason: Schema.String },
	ClickedRetry: {},
})

const DiscountsModel = Schema.Struct({ draft: Schema.NullOr(DiscountDraft), busy: Schema.Boolean, error: Schema.NullOr(Schema.String), deleting: Schema.NullOr(Schema.String), generated: Schema.Number })
type DiscountsModel = typeof DiscountsModel.Type

/** Runs a change, and answers with the message that says how it went. */
const change = (c: DiscountChange) => ChangeDiscount.make({ change: c }).pipe(Command.match({
	onSuccess: (message) => DiscountsPageMessage.SucceededDiscount({ message }),
	onFailure: (e) => DiscountsPageMessage.FailedDiscount({ reason: e._tag === "StoreRefused" ? e.reason : "That code no longer exists." }),
}), Command.afterRefetch("3 seconds"))

const DiscountsAgent = Agent.contract({
	component: "DiscountsPage",
	message: DiscountsPageMessage,
	id: () => "storefront-discounts",
	label: () => "Discounts",
	snapshot: { schema: Schema.Struct({ creating: Schema.Boolean }), from: (model: DiscountsModel) => ({ creating: model.draft !== null }) },
	actions: {
		ClickedCreate: { description: "Open the new discount form" },
		UpdatedField: { description: "Fill a field of the new discount: code, value, min (dollars), limit (uses) or ends (an ISO date)" },
		PickedKind: { description: "Pick percent, fixed or shipping" },
		SubmittedDiscount: { description: "Create the discount" },
		ToggledActive: { description: "Switch a code on or off by id" },
	},
})

const styles = stylex.create({
	code: { fontFamily: family.mono, fontWeight: weight.semibold, letterSpacing: "0.02em", textAlign: "start" },
	usage: { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	body: { display: "grid", gap: space.lg, paddingInline: space.xxl, paddingBlock: space.lg },
	codeRow: { display: "flex", gap: space.sm, alignItems: "start" },
	grow: { flexGrow: 1, minInlineSize: 0 },
	generate: { marginBlockStart: 26 },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	hideNarrow: { display: { default: "table-cell", "@container (max-width: 760px)": "none" } },
	actions: { display: "flex", justifyContent: "flex-end", alignItems: "center", gap: space.sm },
})

export const DiscountsPageNoDeps = Html.component({
	name: "DiscountsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: DiscountsModel,
	message: DiscountsPageMessage,
	reads: { locale: localeSource },
	queries: { discounts: { query: ListDiscounts, args: () => ({}) } },
	restore: (model) => ({ ...model, busy: false, deleting: null }),
}).make({
	init: () => ({ draft: null, busy: false, error: null, deleting: null, generated: 0 }),
	subscriptions: ($) => [DiscountsAgent($)],
	update: {
		ClickedCreate: ($) => $.evolve({ draft: emptyDraft, error: null }),
		RequestedCloseCreate: ($) => ($.model.busy ? $.model : $.evolve({ draft: null, error: null })),
		UpdatedField: ($, { field, value }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, [field]: field === "code" ? value.toUpperCase() : value }), error: null }),
		PickedKind: ($, { kind }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, kind, value: kind === "shipping" ? "" : d.value }) }),
		// a code from a word and a number, not random: the same press gives the same code in a test
		ClickedGenerate: ($) => $.evolve({ draft: (d) => (d === null ? d : { ...d, code: generatedCode($.model.generated) }), generated: (n) => n + 1 }),
		SubmittedDiscount: ($) => {
			const d = $.model.draft
			if (d === null || $.model.busy) return $.model
			if (Object.keys(draftProblems(d)).length > 0) return $.evolve({ draft: { ...d, tried: true } })
			return $.evolve({ busy: true, error: null }).run(change(createOf(d)))
		},
		ToggledActive: ($, { id, active }) => $.run(change({ _tag: "Active", id, active })),
		ClickedDelete: ($, { id }) => $.evolve({ deleting: id }),
		RequestedCloseDelete: ($) => $.evolve({ deleting: null }),
		ClickedConfirmDelete: ($) => {
			const d = AsyncResult.getOrElse($.queries.discounts, () => []).find((x) => x.id === $.model.deleting)
			return d === undefined ? $.evolve({ deleting: null }) : $.evolve({ deleting: null }).run(change({ _tag: "Delete", id: d.id, code: d.code }))
		},
		SucceededDiscount: ($, { message }) => $.evolve({ busy: false, draft: null }).send(ToastProvider, showToast({ id: `discount:${message}`, title: message, variant: "success" })),
		FailedDiscount: ($, { reason }) => ($.model.draft !== null ? $.evolve({ busy: false, error: reason }) : $.send(ToastProvider, showToast({ id: "discount-failed", title: "Couldn’t change the code", description: reason, variant: "danger" }))),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const today = localDay(h.props.now, timeZone)
		const all = AsyncResult.getOrElse(h.queries.discounts, () => [] as ReadonlyArray<Discount>)
		const deleting = all.find((d) => d.id === model.deleting)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Discounts" }], actions: Button(h, { tone: "primary", size: "sm" }).attrs({ "data-create-discount": "" }).on("click", DiscountsPageMessage.ClickedCreate()).children("Create discount") }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(admin.body)).children(
				QueryView(h, h.queries.discounts, {
					label: "Loading discounts",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading discounts", shape: "text", count: 6 }),
					isEmpty: (list) => list.length === 0,
					empty: () => h.div.attrs(sx(admin.empty)).children(EmptyState(h, { headingLevel: 2, title: "No discount codes", hint: "Create one to give shoppers a reason to come back.", actions: [Button(h, { tone: "primary" }).on("click", DiscountsPageMessage.ClickedCreate()).children("Create discount")] })),
					copy: { Unreachable: "Couldn’t load discount codes." },
					retry: DiscountsPageMessage.ClickedRetry(),
					ready: () => h.div.attrs(sx(admin.tableWrap)).children(h.table.attrs({ "aria-label": "Discount codes", ...sx(admin.table) }).children(
								h.thead.children(h.tr.children(
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Code"),
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Discount"),
									h.th.attrs({ scope: "col", ...sx(admin.th) }).children("Status"),
									h.th.attrs({ scope: "col", ...sx(admin.th, admin.end, styles.hideNarrow) }).children("Used"),
									h.th.attrs({ scope: "col", ...sx(admin.th, styles.hideNarrow) }).children("Ends"),
									h.th.attrs({ scope: "col", ...sx(admin.th, admin.end) }).children(h.span.attrs({ "aria-label": "Actions" }).children("")),
								)),
								h.tbody.children(all.map((d) => {
									const s = standing(d, today)
									return h.tr.key(d.id).attrs(sx(admin.row)).children(
										h.th.attrs({ scope: "row", ...sx(admin.td, styles.code) }).children(d.code),
										h.td.attrs(sx(admin.td)).children(`${discountLabel(d, localeOf(h, undefined) ?? "en-US")}${d.minSubtotal > 0 ? ` over ${money(d.minSubtotal, localeOf(h, undefined) ?? "en-US")}` : ""}`),
										h.td.attrs(sx(admin.td)).children(Pill(h, s.label, s.tone)),
										h.td.attrs(sx(admin.td, admin.end, styles.usage, styles.hideNarrow)).children(d.usageLimit === null ? formatNumber(d.used, localeOf(h, undefined) ?? "en-US") : `${formatNumber(d.used, localeOf(h, undefined) ?? "en-US")} of ${formatNumber(d.usageLimit, localeOf(h, undefined) ?? "en-US")}`),
										h.td.attrs(sx(admin.td, admin.nowrap, styles.hideNarrow)).children(d.endsAt === null ? "No end" : day(`${d.endsAt.slice(0, 10)}T12:00:00Z`, localeOf(h, undefined) ?? "en-US")),
										h.td.attrs(sx(admin.td)).children(h.div.attrs(sx(styles.actions)).children(
											Switch(h, { key: `active-${d.id}`, checked: d.active, ariaLabel: `${d.code} on`, onToggle: (active) => DiscountsPageMessage.ToggledActive({ id: d.id, active }) }),
											RowMenu(h, { key: `menu-${d.id}`, label: `More for ${d.code}`, items: [{ value: "delete", label: "Delete", tone: "danger" }], picked: () => DiscountsPageMessage.ClickedDelete({ id: d.id }) }),
										)),
									)
								})),
							)),
				}),
			)),
			CreateDialog(h, model),
			Dialog(h, {
				key: "delete", open: deleting !== undefined, alert: true, size: "sm", title: `Delete ${deleting?.code ?? "this code"}?`, description: "Shoppers can’t use it anymore. Orders that used it keep their discount.", onOpenChange: () => DiscountsPageMessage.RequestedCloseDelete(),
				children: [], footer: [Button(h, {}).on("click", DiscountsPageMessage.RequestedCloseDelete()).children("Keep it"), Button(h, { tone: "danger" }).on("click", DiscountsPageMessage.ClickedConfirmDelete()).children("Delete")],
			}),
		)
	},
})

type H = Html.H<typeof DiscountsPageMessage.Type>

const CreateDialog = (h: H, model: DiscountsModel) => {
	const d = model.draft
	const problems = d === null ? {} : draftProblems(d)
	const err = (f: keyof typeof problems) => (d?.tried === true ? problems[f] : undefined)
	const field = (f: "code" | "value" | "min" | "limit" | "ends") => (value: string) => DiscountsPageMessage.UpdatedField({ field: f, value })
	return Dialog(h, {
		key: "create", open: d !== null, onOpenChange: () => DiscountsPageMessage.RequestedCloseCreate(),
		title: "Create a discount", onSubmit: DiscountsPageMessage.SubmittedDiscount(), children: d === null ? [] : [h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.codeRow)).children(
					h.div.attrs(sx(styles.grow)).children(FormField(h, { id: "discount-code", label: "Code", required: true, description: "What shoppers type at the bag.", ...(err("code") === undefined ? {} : { error: err("code")! }) }, (attrs) =>
						Input(h, { invalid: err("code") !== undefined }).attrs({ ...attrs, autocomplete: "off", spellcheck: "false", autocapitalize: "characters", placeholder: "WINTER20" }).value(d.code).on("input", ({ value }) => field("code")(value)))),
					Button(h, { style: styles.generate }).on("click", DiscountsPageMessage.ClickedGenerate()).children("Suggest"),
				),
				RadioGroup(h, {
					id: "discount-kind", label: "Type", value: d.kind, orientation: "horizontal",
					options: [{ value: "percent", label: "Percentage" }, { value: "fixed", label: "Amount off" }, { value: "shipping", label: "Free shipping" }],
					onChange: (kind) => DiscountsPageMessage.PickedKind({ kind }),
				}),
				FieldGrid(h, [
					d.kind !== "shipping" && FormField(h, { id: "discount-value", label: d.kind === "percent" ? "Percent off" : "Amount off", required: true, ...(err("value") === undefined ? {} : { error: err("value")! }) }, (attrs) =>
						InputGroup(h, d.kind === "percent" ? { end: "%" } : { start: "$" }, Input(h, { invalid: err("value") !== undefined }).attrs({ ...attrs, inputmode: "decimal", autocomplete: "off" }).value(d.value).on("input", ({ value }) => field("value")(value)))),
					FormField(h, { id: "discount-min", label: "Minimum subtotal", optional: true, ...(err("min") === undefined ? {} : { error: err("min")! }) }, (attrs) =>
						InputGroup(h, { start: "$" }, Input(h, { invalid: err("min") !== undefined }).attrs({ ...attrs, inputmode: "decimal", autocomplete: "off" }).value(d.min).on("input", ({ value }) => field("min")(value)))),
					FormField(h, { id: "discount-limit", label: "Limit on uses", optional: true, ...(err("limit") === undefined ? {} : { error: err("limit")! }) }, (attrs) =>
						Input(h, { invalid: err("limit") !== undefined }).attrs({ ...attrs, inputmode: "numeric", autocomplete: "off", placeholder: "No limit" }).value(d.limit).on("input", ({ value }) => field("limit")(value))),
					FormField(h, { id: "discount-ends", label: "Ends", optional: true, style: fullRow }, (attrs) =>
						Input(h).attrs({ ...attrs, type: "date" }).value(d.ends).on("input", ({ value }) => field("ends")(value))),
				]),
				model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
			)], footer: [Button(h, {}).on("click", DiscountsPageMessage.RequestedCloseCreate()).children("Cancel"), Button(h, { tone: "primary", type: "submit" }).attrs({ "aria-disabled": model.busy ? "true" : undefined }).children(model.busy ? "Creating…" : "Create discount")],
	})
}

export const DiscountsPage = DiscountsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListDiscounts.layer, ChangeDiscount.layer).pipe(Layer.provide(StoreLive))))
