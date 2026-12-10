import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { inlineKey } from "./Direction.ts"
import { GalleryEvents, GalleryLogic, GalleryMessage, type GalleryModel, GalleryProps, shownFields, shownRecords, titleOf } from "./Gallery.core.ts"
import { galleryVars } from "./gallery.stylex.ts"
import { slot } from "./Slot.ts"
import { sx } from "./Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { formatValue, ValueView } from "./Property.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { labels, localeOf, withLocale } from "./Locale.ts"
import { galleryLabels } from "./locale/en/gallery.ts"

const { t } = labels(galleryLabels)

// Gallery: records as cards (a database's gallery view). Each card is the record's title, an
// optional cover image (`view.cover`: an image URL, or the first of a files field), and its first
// few visible fields, every kind as it reads in a cell; an empty one shows a dash, so fields line up.
// `view.filter`, `view.sort` and `view.hidden` choose, order and trim the cards. The whole card
// opens the record: its title is a link to the record or a button that asks to open it, stretched
// over the card, while a link field inside stays its own link. A card without a cover, or whose
// image fails to load, shows its initial on a tint, so every card in a row lines up. The card is
// read-only here; the record's page is where it's edited. Agents see the cards and open one by id.

export { GalleryEvents, GalleryMessage, GalleryProps, titleOf }

const SNAPSHOT_CARDS = 12

/**
 * Arrow keys between cards, by where they sit: Left and Right go to the card before and after, Up
 * and Down to the nearest card in the row above or below (however many columns the width allows),
 * Home and End to the first and last. Each card's title is the one it moves to.
 */
const CardArrows = /* @__PURE__ */ Mount.makeStream("Gallery.CardArrows", {}, (list: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
					const cards = [...list.querySelectorAll<HTMLElement>("[data-card-stop]")]
					const at = cards.findIndex((c) => c === document.activeElement)
					if (at < 0) return
					const box = (c: HTMLElement) => c.closest("li")!.getBoundingClientRect()
					const here = box(cards[at]!)
					let next: HTMLElement | undefined
					// cards flow in reading order, so Left is the next card in right-to-left text
					const key = inlineKey(event.key, { direction: getComputedStyle(list).direction === "rtl" ? "rtl" : "ltr" })
					if (key === "ArrowRight") next = cards[at + 1]
					else if (key === "ArrowLeft") next = cards[at - 1]
					else if (event.key === "Home") next = cards[0]
					else if (event.key === "End") next = cards.at(-1)
					else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						const down = event.key === "ArrowDown"
						const rows = cards.filter((c) => (down ? box(c).top > here.top + 1 : box(c).top < here.top - 1))
						const rowTop = down ? Math.min(...rows.map((c) => box(c).top)) : Math.max(...rows.map((c) => box(c).top))
						const centre = (r: DOMRect) => r.left + r.width / 2
						next = rows
							.filter((c) => Math.abs(box(c).top - rowTop) < 1)
							.sort((a, b) => Math.abs(centre(box(a)) - centre(here)) - Math.abs(centre(box(b)) - centre(here)))[0]
					} else return
					event.preventDefault()
					next?.focus()
				}
				list.addEventListener("keydown", keydown)
				return () => list.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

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
		from: (_model, props) => {
			const records = shownRecords(props)
			return {
				records: records.length,
				shown: records.slice(0, SNAPSHOT_CARDS).map((item) => ({
					id: item.id,
					title: titleOf(item),
					values: Object.fromEntries(
						shownFields(props).map((p) => [p.key, formatValue(p, item.values[p.key], props.locale)]),
					),
				})),
				more: Math.max(0, records.length - SNAPSHOT_CARDS),
			}
		},
	},
	// every card, for page_query, which pages them
	choices: (_model, props) => props.records.map((i) => ({ value: i.id, label: titleOf(i) })),
	actions: {
		ActivatedRecord: {
			description: "Open a record by id (see page_query for every card)",
			check: (_model, props, m: { readonly item: string }) =>
				props.records.some((i) => i.id === m.item) ? undefined : `There's no record ${m.item}.`,
		},
		ClickedCreate: {
			description: "Start a new record",
			enabled: (_model, props) => props.create !== undefined,
		},
	},
})

const COARSE = "@media (pointer: coarse)"

const styles = stylex.create({
	grid: {
		display: "grid",
		// a card never overflows a narrow container: below its width it takes the whole row
		gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 240px), 1fr))",
		gap: { default: space.lg, "@container (max-width: 480px)": space.md },
		margin: 0,
		padding: { default: space.lg, "@container (max-width: 480px)": space.md },
		listStyle: "none",
		alignContent: "start",
	},
	gridCompact: { gap: space.md, padding: { default: space.md, "@container (max-width: 480px)": space.sm } },
	small: { gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 180px), 1fr))" },
	large: { gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))" },
	// nothing to scroll, so no scroll box a keyboard can't reach
	emptyRoot: { display: "flex", flexDirection: "column", minHeight: 0 },
	scroller: { overflowY: "auto", overscrollBehavior: "contain", minHeight: 0, containerType: "inline-size" },
	cell: { display: "flex", minWidth: 0 },
	card: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		flexGrow: 1,
		minWidth: 0,
		padding: space.md,
		paddingBottom: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: stylex.firstThatWorks(galleryVars.cardBackground, color.overlay),
		color: color.fg,
		boxShadow: { default: elevation.card, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": elevation.raised } },
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transitionProperty: "box-shadow, border-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		// a card is wide: half the button press reads the same
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
	},
	cardCompact: { gap: space.xs, padding: space.sm, paddingBottom: space.md },
	coverBox: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		aspectRatio: "16 / 9",
		overflow: "hidden",
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: stylex.firstThatWorks(galleryVars.coverBackground, color.raised),
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	cover: { display: "block", width: "100%", height: "100%", objectFit: "cover" },
	contain: { objectFit: "contain", padding: space.md, boxSizing: "border-box" },
	// a card without an image: its initial on a soft tint, so a row of cards still lines up
	initial: {
		fontSize: 28,
		fontWeight: weight.semibold,
		color: color.faint,
		letterSpacing: tracking.display,
		userSelect: "none",
	},
	title: {
		alignSelf: "stretch",
		display: "-webkit-box",
		WebkitBoxOrient: "vertical",
		WebkitLineClamp: 2,
		overflow: "hidden",
		maxWidth: "100%",
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: color.fg,
		cursor: "pointer",
		fontFamily: "inherit",
		marginInline: space.xs,
		fontWeight: weight.semibold,
		fontSize: font.base,
		lineHeight: leading.label,
		letterSpacing: tracking.title,
		textAlign: "start",
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		overflowWrap: "anywhere",
		outline: "none",
		// the title's hit area covers the whole card, so a press anywhere opens the record
		"::after": { content: "''", position: "absolute", inset: 0, borderRadius: corner.card },
	},
	prefix: { color: color.faint, fontWeight: weight.medium, marginInlineEnd: space.xs, fontVariantNumeric: "tabular-nums" },
	field: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, marginInline: space.xs, fontSize: font.sm },
	fieldLabel: { fontSize: font.xs, color: color.muted },
	fieldValue: { display: "flex", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// a link field stays its own target above the card's
	link: {
		position: "relative",
		zIndex: 1,
		color: color.fg,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	create: {
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		flexGrow: 1,
		minHeight: { default: 160, [COARSE]: 120 },
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	plus: { fontSize: font.lg, lineHeight: leading.solid },
})

/** Records as cards, each opening its record. */
export const Gallery = /* @__PURE__ */ Html.component(GalleryLogic).make({
	subscriptions: ($) => [GalleryAgent($)],
	view: (h, model) => {
		const props = h.props
		const records = shownRecords(withLocale(h, props))
		if (props.loading === true && records.length === 0) {
			return SkeletonList(h, { label: t(h, "gallery.loadingLabel", { label: props.label }), shape: "block" })
		}
		if (records.length === 0 && props.create === undefined) {
			return h.div.attrs(sx(styles.emptyRoot)).children(
				// the caller's own empty state, when it passes `slots.empty`, replaces this one
				h.div.attrs(sx(slot.box)).children(h.slots.empty),
				h.div.attrs(sx(slot.fallback)).children(
					EmptyState(
						h,
						props.empty?.hint === undefined
							? { title: props.empty?.title ?? t(h, "gallery.noRecordsYet") }
							: { title: props.empty.title, hint: props.empty.hint },
					),
				),
			)
		}
		const fields = shownFields(props)
		const coverKey = props.view?.cover
		const cover = coverKey === undefined ? undefined : props.fields.find((p) => p.key === coverKey)
		const size = props.size ?? "medium"
		const compact = props.density === "compact"
		return h.div.attrs(sx(styles.scroller)).children(
			h.ul
				.attrs({ "aria-label": props.label, "aria-keyshortcuts": "ArrowLeft ArrowRight ArrowUp ArrowDown Home End", ...sx(styles.grid, compact && styles.gridCompact, size === "small" && styles.small, size === "large" && styles.large) })
				.onMount(CardArrows({}).pipe(Mount.map(() => Component.noop)))
				.children(
					...records.map((item) => {
						const raw = cover === undefined ? undefined : item.values[cover.key]
						const first = Array.isArray(raw) ? raw[0] : raw
						const src = typeof first === "string" && first !== "" && !model.broken.includes(item.id) ? first : undefined
						const title = titleOf(item)
						const label = [
							item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
							item.title === "" ? "Unnamed record" : item.title,
						]
						const action =
							item.href === undefined
								? h.button
										.attrs({ type: "button", "aria-label": title, "data-card-stop": "", ...sx(styles.title) })
										.on("click", GalleryMessage.ActivatedRecord({ item: item.id }))
										.children(...label)
								: h.a.attrs({ href: item.href, "aria-label": title, "data-card-stop": "", ...sx(styles.title) }).children(...label)
						const initial = (item.title.trim()[0] ?? "?").toUpperCase()
						const body = [
							cover !== undefined &&
								h.div
									.attrs(sx(styles.coverBox))
									.children(
										src === undefined
											? h.span.attrs({ "aria-hidden": "true", ...sx(styles.initial) }).children(initial)
											: h.img
													.attrs({
														src,
														alt: "",
														loading: "lazy",
														decoding: "async",
														...sx(styles.cover, props.fit === "contain" && styles.contain),
													})
													.on("error", GalleryMessage.FailedCover({ item: item.id })),
									),
							action,
							...fields
								.map((p) => {
									const value = item.values[p.key]
									return h.span
										.key(p.key)
										.attrs(sx(styles.field))
										.children(
											h.span.attrs(sx(styles.fieldLabel)).children(p.label),
											h.span.attrs(sx(styles.fieldValue)).children(
												p.kind === "url" && typeof value === "string" && value !== ""
													? h.a
															.attrs({
																href: value,
																target: "_blank",
																rel: "noopener noreferrer",
																"aria-label": t(h, "gallery.valueLabelForTitle", { value, label: p.label, title }),
																...sx(styles.link),
															})
															.children(value.replace(/^https?:\/\//u, ""))
													: ValueView(h, { property: p, value, locale: localeOf(h, props.locale) }),
											),
										)
								}),
						]
						return h.li
							.key(item.id)
							.attrs(sx(styles.cell))
							.children(h.div.attrs(sx(styles.card, compact && styles.cardCompact)).children(...body))
					}),
					props.create !== undefined &&
						h.li
							.key(":create")
							.attrs(sx(styles.cell))
							.children(
								h.button
									.attrs({ type: "button", "data-card-stop": "", ...sx(styles.create) })
									.on("click", GalleryMessage.ClickedCreate())
									.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.plus) }).children("+"), props.create),
							),
				),
		)
	},
})
