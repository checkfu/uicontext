import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { formatValue, Item, Property, ValueView } from "./Property.ts"
import { Empty, Skeleton } from "./States.ts"

// K-GALLERY: records as cards (a database's gallery view). Each card is the record's title, an
// optional cover image, and its first few fields with values. The title links to the record
// or is a button that asks to open it. The card is read-only here; the record's
// page is where it's edited. Agents see the cards and open one by id.

export const GalleryProps = Schema.Struct({
	/** what these records are, for screen readers and agents: "Projects" */
	label: Schema.String,
	items: Schema.Array(Item),
	/** the fields a card may show, in order; the title is the item's own */
	properties: Schema.Array(Property),
	/** how many fields a card shows (with or without a value); 4 by default */
	fields: Schema.optional(Schema.Number),
	/** a property whose value is an image URL, shown as the card's cover */
	cover: Schema.optional(Schema.String),
	loading: Schema.optional(Schema.Boolean),
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.optional(Schema.String) })),
	locale: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type GalleryProps = typeof GalleryProps.Type

// the cards come from props: nothing of its own to keep
const GalleryModel = Schema.Struct({})
type GalleryModel = typeof GalleryModel.Type

export const GalleryMessage =UiSchema.TaggedEnum({
	ActivatedRecord: { item: Schema.String },
})

export const GalleryEvents = UiSchema.TaggedEnum({
	/** a card without an href was clicked, or an agent opened a record */
	RequestedOpen: { item: Schema.String },
})

const SNAPSHOT_CARDS = 12

const shownFields = (props: GalleryProps) =>
	props.properties.filter((p) => p.key !== props.cover).slice(0, Math.max(0, props.fields ?? 4))

export const titleOf = (item: Item) => {
	const title = item.title === "" ? "Unnamed record" : item.title
	return item.prefix === undefined ? title : `${item.prefix} ${title}`
}

const GalleryAgent = Agent.contract({
	component: "Gallery",
	message: GalleryMessage,
	id: (props: GalleryProps) => props.agentId ?? `gallery:${props.label}`,
	label: (_model: GalleryModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			records: Schema.Number,
			shown: Schema.Array(
				Schema.Struct({ id: Schema.String, title: Schema.String, values: Schema.Record(Schema.String, Schema.String) }),
			),
			more: Schema.Number,
		}),
		from: (_model, props) => ({
			records: props.items.length,
			shown: props.items.slice(0, SNAPSHOT_CARDS).map((item) => ({
				id: item.id,
				title: titleOf(item),
				values: Object.fromEntries(
					shownFields(props).map((p) => [p.key, formatValue(p, item.values[p.key], props.locale)]),
				),
			})),
			more: Math.max(0, props.items.length - SNAPSHOT_CARDS),
		}),
	},
	// every card, for page_query, which pages them
	choices: (_model, props) => props.items.map((i) => ({ value: i.id, label: titleOf(i) })),
	actions: {
		ActivatedRecord: {
			description: "Open a record by id (see page_query for every card)",
			check: (_model, props, m: { readonly item: string }) =>
				props.items.some((i) => i.id === m.item) ? undefined : `There's no record ${m.item}.`,
		},
	},
})

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
		gap: space.lg,
		margin: 0,
		padding: space.lg,
		listStyle: "none",
		overflowY: "auto",
		alignContent: "start",
		minHeight: 0,
	},
	cell: { display: "flex", minWidth: 0 },
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		flexGrow: 1,
		minWidth: 0,
		padding: space.md,
		paddingBottom: space.lg,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": color.lineStrong },
		backgroundColor: color.overlay,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: "inherit",
		textAlign: "start",
		textDecoration: "none",
		boxShadow: { default: shadow.sm, ":hover": shadow.md },
		transitionProperty: "box-shadow, border-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	cover: {
		display: "block",
		width: "100%",
		aspectRatio: "16 / 9",
		objectFit: "cover",
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	title: {
		alignSelf: "start",
		maxWidth: "100%",
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: color.fg,
		cursor: "pointer",
		fontFamily: "inherit",
		marginInline: space.xs,
		fontWeight: 600,
		fontSize: font.base,
		letterSpacing: "-0.01em",
		textAlign: "start",
		textDecoration: { default: "none", ":hover": "underline" },
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	field: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, marginInline: space.xs, fontSize: font.sm },
	fieldLabel: { fontSize: font.xs, color: color.muted },
})

/** Records as cards, each a link to its record. */
export const Gallery = Html.component({
	name: "Gallery",
	props: GalleryProps,
	model: GalleryModel,
	message: GalleryMessage,
	events: GalleryEvents,
}).make({
	init: () => ({}),
	subscriptions: ($) => [GalleryAgent($)],
	update: {
		ActivatedRecord: ($, { item }) =>
			$.props.items.some((i) => i.id === item) ? $.emit(GalleryEvents.RequestedOpen({ item })) : $.model,
	},
	view: (h) => {
		const props = h.props
		if (props.loading === true && props.items.length === 0) {
			return Skeleton(h, { label: `Loading ${props.label}`, shape: "block" })
		}
		if (props.items.length === 0) {
			return Empty(h, props.empty?.hint === undefined
				? { title: props.empty?.title ?? "No records yet" }
				: { title: props.empty.title, hint: props.empty.hint })
		}
		const fields = shownFields(props)
		const cover = props.cover === undefined ? undefined : props.properties.find((p) => p.key === props.cover)
		return h.ul.attrs({ "aria-label": props.label, ...sx(styles.grid) }).children(
			...props.items.map((item) => {
				const src = cover === undefined ? undefined : item.values[cover.key]
				const title = titleOf(item)
				const action = item.href === undefined
					? h.button.attrs({ type: "button", ...sx(styles.title) })
						.on("click", GalleryMessage.ActivatedRecord({ item: item.id })).children(title)
					: h.a.attrs({ href: item.href, ...sx(styles.title) }).children(title)
				const body = [
					typeof src === "string" &&
						src !== "" &&
						h.img.attrs({ src, alt: "", loading: "lazy", decoding: "async", ...sx(styles.cover) }),
					action,
					...fields.map((p) => {
						const value = item.values[p.key]
						return h.span
							.key(p.key)
							.attrs(sx(styles.field))
							.children(
								h.span.attrs(sx(styles.fieldLabel)).children(p.label),
								p.kind === "url" && typeof value === "string" && value !== ""
									? h.a.attrs({ href: value, target: "_blank", rel: "noopener noreferrer", "aria-label": `${value} (${p.label} for ${title})` })
										.children(value.replace(/^https?:\/\//u, ""))
									: ValueView(h, { property: p, value, locale: props.locale }),
							)
					}),
				]
				return h.li
					.key(item.id)
					.attrs(sx(styles.cell))
					.children(h.div.attrs(sx(styles.card)).children(...body))
			}),
		)
	},
})
