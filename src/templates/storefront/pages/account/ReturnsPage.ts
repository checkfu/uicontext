import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { Stepper } from "../../../../Stepper.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { AccountFrame, day } from "../../components/Account.ts"
import { linkButton } from "../../components/Bits.ts"
import { returnReasons, type ReturnRequest } from "../../domain/Store.ts"
import { ListReturns } from "../../queries/ListReturns.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { accountOrderHref, href, StoreRoute } from "../../routes.ts"
import { StoreLive } from "../../services/Store.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/account/returns`: each return with what's going back, why, and where it stands, from the label
// to the refund. A return starts from a delivered order's page.

const styles = stylex.create({
	head: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.md, flexWrap: "wrap" },
	subtitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.lg },
	card: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1.4fr)", "@container (max-width: 640px)": "minmax(0, 1fr)" }, gap: space.xl, padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	info: { display: "grid", gap: space.sm, alignContent: "start", minInlineSize: 0 },
	title: { margin: 0, fontWeight: weight.semibold },
	meta: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	items: { margin: 0, paddingInlineStart: space.xl, fontSize: font.sm, display: "grid", gap: space.xs },
	link: { color: color.fg, fontSize: font.sm, justifySelf: "start" },
	loading: { display: "grid", gap: space.lg },
	box: { blockSize: 160, borderRadius: `calc(${corner.card} + 4px)` },
})

const stages = [
	{ id: "requested", title: "Requested" },
	{ id: "label_sent", title: "Label emailed", description: "Drop it off within 14 days" },
	{ id: "received", title: "Received" },
	{ id: "refunded", title: "Refunded", description: "5 to 10 days to show on your statement" },
]

export const ReturnsPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

export const ReturnsPageNoDeps = Html.component({
	name: "ReturnsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({}),
	message: ReturnsPageMessage,
	reads: { locale: localeSource },
	queries: { returns: { query: ListReturns, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadStore.make()) },
	view: (h) => AccountFrame(h, "returns",
		h.div.key("head").attrs(sx(styles.head)).children(
			h.h2.attrs(sx(styles.subtitle)).children("Returns"),
			h.p.attrs(sx(styles.hint)).children("Free within 60 days of delivery. Start one from the order."),
		),
		QueryView(h, h.queries.returns, {
			label: "Loading returns",
			fill: true,
			loading: () => SkeletonGroup(h, { label: "Loading returns" }).children(h.div.attrs(sx(styles.loading)).children(Skeleton(h, { style: styles.box }))),
			isEmpty: (returns) => returns.length === 0,
			empty: () => EmptyState(h, { headingLevel: 3, title: "No returns", hint: "If something isn’t right, start a return from its order.", actions: [h.a.attrs({ href: href(StoreRoute.Account()), ...linkButton({}) }).children("Your orders")] }),
			copy: { Unreachable: "Couldn’t load your returns." },
			retry: ReturnsPageMessage.ClickedRetry(),
			ready: (returns) => h.ul.attrs({ "aria-label": "Your returns", ...sx(styles.list) }).children(returns.map((r) => ReturnCard(h, r))),
		}),
	),
})

const ReturnCard = <M>(h: Html.H<M>, r: ReturnRequest) =>
	h.li.key(r.id).attrs(sx(styles.card)).children(
		h.div.attrs(sx(styles.info)).children(
			h.p.attrs(sx(styles.title)).children(`Return for order ${r.number}`),
			h.p.attrs(sx(styles.meta)).children(`Started ${day(r.createdAt, localeOf(h, undefined) ?? "en-US")} · ${returnReasons.find((x) => x.value === r.reason)?.label ?? ""}`),
			h.ul.attrs(sx(styles.items)).children(r.lines.map((l) => h.li.key(l.variant).children(`${l.quantity} × ${l.title}`))),
			h.a.attrs({ href: accountOrderHref(r.order), ...sx(styles.link) }).children("View the order"),
		),
		Stepper(h, {
			steps: stages, orientation: "vertical", label: `Return for order ${r.number}`,
			current: r.status === "refunded" ? "__done" : stages[stages.findIndex((s) => s.id === r.status) + 1]?.id ?? r.status,
			completed: r.status === "refunded" ? stages.map((s) => s.id) : [],
		}),
	)

export const ReturnsPage = ReturnsPageNoDeps.pipe(Component.provide(ListReturns.layer.pipe(Layer.provide(StoreLive))))
