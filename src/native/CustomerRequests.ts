import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatMoney, formatNumber } from "../domain/Format.ts"
import { type RequestProblem, requestLimit } from "../domain/CustomerRequests.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { customerRequestsLabels } from "../locale/en/customerRequests.ts"
import type { RequestRow } from "../CustomerRequests.ts"
import { Button } from "./Button.ts"
import { Combobox } from "./Picker.ts"
import { RowSeparator } from "./Separator.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export type { RequestRow } from "../CustomerRequests.ts"

const { t: say } = labels(customerRequestsLabels)

// Customer Requests on a phone: who asked for a record and what they said, newest first, with how
// many customers want it and what they pay a year. With `onAdd`, a form logs another; with
// `onRemove`, each request can be taken back; with `onOpen`, a customer's name opens their page. The
// rules are src/domain/CustomerRequests.ts; the app keeps the book and the open form.
//
//   CustomerRequests(h, { requests: rows, demand: demandFor(id, book), onAdd: Msg.PressedAdd(), form, onRemove: (id) => Msg.Removed({ id }) })

export interface RequestForm<M> {
	readonly customers: ReadonlyArray<{ readonly id: string; readonly name: string; readonly plan?: string | undefined }>
	readonly customer: string | null
	readonly body: string
	readonly busy?: boolean | undefined
	readonly onPick: (customer: string) => M
	readonly onEdit: (body: string) => M
	readonly onSubmit: M
	readonly onCancel: M
}

export interface CustomerRequestsOptions<M> {
	readonly requests: ReadonlyArray<RequestRow>
	readonly demand?: { readonly customers: number; readonly revenue: number } | undefined
	/** "USD" by default */
	readonly currency?: string | undefined
	/** "Customer requests" by default */
	readonly heading?: string | undefined
	readonly onAdd?: M | undefined
	readonly form?: RequestForm<M> | null | undefined
	readonly onRemove?: ((id: string) => M) | undefined
	/** a request's customer was pressed: the row's id */
	readonly onOpen?: ((id: string) => M) | undefined
	readonly problem?: RequestProblem | string | null | undefined
	readonly testID?: string | undefined
}

const noGlyph = { _tag: "Text", text: "" } as const

const styles = themed((t) => ({
	section: { gap: t.space.sm },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, minHeight: t.density.control },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { gap: 2, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	line: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium, flexShrink: 1 },
	body: { ...t.type.body, color: t.color.fg },
	empty: { ...t.type.body, color: t.color.muted },
	problem: { ...t.type.body, color: t.color.danger },
	form: { gap: t.space.sm },
	actions: { flexDirection: "row", gap: t.space.sm, justifyContent: "flex-end" },
} as const))

const problems: ReadonlySet<string> = new Set<RequestProblem>(["noCustomer", "noBody", "tooLong"])

const problemText = (h: object, problem: string, locale: string | undefined) =>
	!problems.has(problem) ? problem
		: problem === "noCustomer" ? say(h, "customerRequests.problem.noCustomer")
		: problem === "noBody" ? say(h, "customerRequests.problem.noBody")
		: say(h, "customerRequests.problem.tooLong", { limit: formatNumber(requestLimit, locale) })

export const CustomerRequests = <M>(h: Native.H<M>, options: CustomerRequestsOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = localeRead(h)?.locale
	const form = options.form ?? null
	const demand = options.demand
	const onOpen = options.onOpen
	const onRemove = options.onRemove
	return h.view.style(s.section).prop("testID", options.testID).children(
		h.view.style(s.head).children(
			h.text.style(s.heading).prop("role", "heading").children(options.heading ?? say(h, "customerRequests.heading")),
			form === null && options.onAdd !== undefined && Button(h, { label: say(h, "customerRequests.add"), size: "sm", emphasis: "ghost", onPress: options.onAdd, testID: "add-request" }),
		),
		demand !== undefined && demand.customers > 0 && h.text.style(s.meta).children(
			say(h, "customerRequests.demand", { customers: countLabel(h, demand.customers, "customer"), revenue: formatMoney(demand.revenue, options.currency ?? "USD", { maximumFractionDigits: 0 }, locale) }),
		),
		form !== null && h.view.style(s.form).prop("accessibilityLabel", say(h, "customerRequests.form")).children(
			Combobox(h, {
				key: "customer",
				props: {
					name: say(h, "customerRequests.customer"),
					options: form.customers.map((c) => ({ value: c.id, label: c.plan === undefined || c.plan === "" ? c.name : `${c.name} · ${c.plan}`, glyph: noGlyph })),
					selected: form.customer ?? "",
					empty: { value: "", label: say(h, "customerRequests.pickCustomer"), glyph: noGlyph },
				},
				onEmit: { RequestedChange: ({ value }) => form.onPick(value) },
			}),
			TextField(h, { key: "body", label: say(h, "customerRequests.body"), value: form.body, placeholder: say(h, "customerRequests.bodyPlaceholder"), multiline: true, onChange: form.onEdit, testID: "request-body" }),
			h.view.style(s.actions).children(
				Button(h, { label: say(h, "customerRequests.cancel"), size: "sm", emphasis: "outline", onPress: form.onCancel }),
				Button(h, { label: say(h, "customerRequests.add"), size: "sm", tone: "primary", busy: form.busy === true, busyLabel: say(h, "customerRequests.adding"), onPress: form.onSubmit, testID: "submit-request" }),
			),
		),
		options.problem !== undefined && options.problem !== null && h.text.style(s.problem).prop("role", "alert").children(problemText(h, options.problem, locale)),
		options.requests.length === 0
			? form === null && h.text.style(s.empty).children(say(h, "customerRequests.empty"))
			: h.view.style(s.list).children(...options.requests.map((request, i) =>
				h.view.key(request.id).children(
					h.view.style(s.row).children(
						h.view.style(s.line).children(
							onOpen === undefined
								? h.text.style(s.name).prop("numberOfLines", 1).children(request.customer)
								: Pressable(h, { onPress: onOpen(request.id) }).prop("role", "link").prop("accessibilityLabel", say(h, "customerRequests.open", { name: request.customer })).prop("testID", `request-customer-${request.id}`)
									.children(h.text.style(s.name).prop("numberOfLines", 1).children(request.customer)),
							request.meta !== undefined && h.text.style(s.meta).prop("numberOfLines", 1).children(request.meta),
						),
						h.text.style(s.body).children(request.body),
						onRemove !== undefined && h.view.style(s.actions).children(
							Button(h, { label: say(h, "customerRequests.remove"), accessibilityLabel: say(h, "customerRequests.removeFrom", { name: request.customer }), size: "sm", emphasis: "ghost", onPress: onRemove(request.id), testID: `remove-${request.id}` }),
						),
					),
					i < options.requests.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
				))),
	)
}
