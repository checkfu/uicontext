import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import type { Item } from "../domain/Record.ts"
import { formatValue } from "../domain/RecordQuery.ts"
import { GalleryLogic, GalleryMessage, shownFields, shownRecords, titleOf } from "../Gallery.core.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { galleryLabels } from "../locale/en/gallery.ts"
import { themed, themeOf, pressFeedback, trackOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(galleryLabels)

// The gallery on a phone: the same cards, order and fields as the browser's (../Gallery.core.ts),
// in rows of two (one when large, three when small). A press anywhere on a card asks to open its
// record; a cover that fails to load gives way to the record's initial, so cards still line up.

const COLUMNS = { small: 3, medium: 2, large: 1 } as const

type Cell = Native.NoTextInput<typeof GalleryMessage.Type>

const styles = themed((t) => ({
	scroll: { flex: 1 },
	body: { gap: t.space.md, padding: t.space.md },
	bodyCompact: { gap: t.space.sm, padding: t.space.sm },
	row: { flexDirection: "row", gap: t.space.md },
	rowCompact: { gap: t.space.sm },
	cell: { flex: 1, minWidth: 0 },
	card: {
		flex: 1,
		gap: t.space.sm,
		padding: t.space.md,
		paddingBottom: t.space.lg,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.overlay,
		...t.shadow.card,
	},
	cardCompact: { gap: t.space.xs, padding: t.space.sm, paddingBottom: t.space.md },
	// a card is wide: half the button's press reads the same
	pressed: { transform: [{ scale: (1 + t.motion.press) / 2 }] },
	coverBox: {
		aspectRatio: 16 / 9,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		borderRadius: Math.max(0, t.corner.card - 4),
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.raised,
	},
	cover: { width: "100%", height: "100%" },
	contain: { margin: t.space.md, width: "auto", height: "auto", alignSelf: "stretch", flex: 1 },
	initial: { fontSize: 28, fontWeight: t.weight.semibold, color: t.color.faint, letterSpacing: trackOf(t, "display", 28) },
	title: { ...t.type.body, marginHorizontal: t.space.xs, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	prefix: { color: t.color.muted, fontWeight: t.weight.regular },
	field: { gap: t.space.xxs, marginHorizontal: t.space.xs },
	fieldLabel: { fontSize: t.font.xs, color: t.color.muted },
	fieldValue: { fontSize: t.font.sm, color: t.color.fg },
	create: {
		flex: 1,
		minHeight: t.density.control * 3,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.sm,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		borderWidth: t.stroke.control,
		borderStyle: "dashed",
		borderColor: t.color.lineStrong,
	},
	createPressed: { backgroundColor: t.color.hover },
	createText: { ...t.type.control, color: t.color.muted },
	plus: { fontSize: t.font.lg, color: t.color.muted },
	placeholder: { flex: 1, aspectRatio: 4 / 3, borderRadius: t.corner.card, backgroundColor: t.color.hover },
	empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: t.space.xs, padding: t.space.xxl },
	emptyTitle: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg, textAlign: "center" },
	emptyHint: { ...t.type.body, color: t.color.muted, textAlign: "center" },
}) as const)

/** Records as cards, each opening its record. */
export const Gallery = Native.component(GalleryLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const props = h.props
		const locale = props.locale ?? localeRead(h)?.locale
		const records = shownRecords({ ...props, ...(locale === undefined ? {} : { locale }) })
		const columns = COLUMNS[props.size ?? "medium"]
		const compact = props.density === "compact"
		// rows of equal cells; the last row is padded so its cards keep their width
		const rows = (drawn: ReadonlyArray<Cell>) =>
			Array.from({ length: Math.ceil(drawn.length / columns) }, (_, r) =>
				h.view
					.key(`row-${r}`)
					.style({ ...s.row, ...(compact ? s.rowCompact : {}) })
					.children(
						Array.from({ length: columns }, (_, c) => {
							const at = r * columns + c
							const cell = drawn[at]
							return cell === undefined ? h.view.key(`pad-${at}`).style(s.cell) : h.view.key(`cell-${at}`).style(s.cell).children(cell)
						}),
					),
			)

		if (props.loading === true && records.length === 0) {
			return h.view
				.style({ ...s.body, ...(compact ? s.bodyCompact : {}) })
				.prop("accessibilityLabel", t(h, "gallery.loadingLabel", { label: props.label }))
				.prop("accessibilityState", a11yState({ busy: true }))
				.children(rows(Array.from({ length: columns * 2 }, () => h.view.style(s.placeholder))))
		}
		if (records.length === 0 && props.create === undefined) {
			return h.view.style(s.empty).children(
				h.text.style(s.emptyTitle).prop("role", "heading").children(props.empty?.title ?? t(h, "gallery.noRecordsYet")),
				props.empty?.hint !== undefined && h.text.style(s.emptyHint).children(props.empty.hint),
			)
		}

		const fields = shownFields(props)
		const coverKey = props.view?.cover
		const cover = coverKey === undefined ? undefined : props.fields.find((p) => p.key === coverKey)
		const card = (item: Item) => {
			const raw = cover === undefined ? undefined : item.values[cover.key]
			const first = Array.isArray(raw) ? raw[0] : raw
			const src = typeof first === "string" && first !== "" && !model.broken.includes(item.id) ? first : undefined
			return Pressable(h, { onPress: GalleryMessage.ActivatedRecord({ item: item.id }), props: { ...pressFeedback(s.pressed) } })
				.style({ ...s.card, ...(compact ? s.cardCompact : {}) })
				.prop("role", "button")
				// the card's words in the order it shows them: title, then each field and its value
				.prop("accessibilityLabel", [titleOf(item), ...fields.map((p) => {
					const value = item.values[p.key]
					const text = p.kind === "url" && typeof value === "string" ? value.replace(/^https?:\/\//u, "") : formatValue(p, value, locale)
					return `${p.label} ${text === "" ? "–" : text}`
				})].join(", "))
				.prop("testID", `gallery-card-${item.id}`)
				.children(
					cover !== undefined &&
						h.view.style(s.coverBox).prop("importantForAccessibility", "no-hide-descendants").children(
							src === undefined
								? h.text.style(s.initial).children((item.title.trim()[0] ?? "?").toUpperCase())
								: Image(h, { source: { uri: src }, resizeMode: props.fit === "contain" ? "contain" : "cover" })
										.style({ ...s.cover, ...(props.fit === "contain" ? s.contain : {}) })
										.on("error", () => GalleryMessage.FailedCover({ item: item.id })),
						),
					h.text
						.style(s.title)
						.prop("numberOfLines", 2)
						.children(item.prefix !== undefined && h.text.style(s.prefix).children(`${item.prefix} `), item.title === "" ? "Unnamed record" : item.title),
					...fields.map((p) => {
						const value = item.values[p.key]
						const text = p.kind === "url" && typeof value === "string" ? value.replace(/^https?:\/\//u, "") : formatValue(p, value, locale)
						return h.view
							.key(p.key)
							.style(s.field)
							.children(
								h.text.style(s.fieldLabel).prop("numberOfLines", 1).children(p.label),
								h.text.style(s.fieldValue).prop("numberOfLines", 1).children(text === "" ? "–" : text),
							)
					}),
				)
		}
		const create =
			props.create === undefined
				? []
				: [
						Pressable(h, { onPress: GalleryMessage.ClickedCreate(), props: { ...pressFeedback(s.createPressed) } })
							.style(s.create)
							.prop("role", "button")
							.prop("accessibilityLabel", props.create)
							.children(h.text.style(s.plus).prop("importantForAccessibility", "no").children("+"), h.text.style(s.createText).children(props.create)),
					]
		// only the rows near the screen are drawn; each keeps its gap below it, which the list measures
		const lines = rows([...records.map(card), ...create])
		const gap = (compact ? s.bodyCompact : s.body).gap
		const keys = lines.map((_, r) => records[r * columns]?.id ?? "create")
		return VirtualList(h, {
			props: { keys, itemSize: 220 },
			view: (list) =>
				list
					.list(
						h.scroll
							.style(s.scroll)
							.contentContainerStyle({ padding: (compact ? s.bodyCompact : s.body).padding, paddingBottom: 0 })
							.prop("accessibilityLabel", props.label),
					)
					.children(list.items.map((index) => list.item({ element: h.view.key(keys[index]!).style({ paddingBottom: gap }).children(lines[index]!), index }))),
		})
	},
})
