import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { descriptionListLabels } from "../locale/en/descriptionList.ts"
import { Button } from "./Button.ts"
import { PathIcon } from "./Icon.ts"
import { themed, themeOf, lineOf } from "./Theme.ts"

const { t } = labels(descriptionListLabels)

// two sheets, one over the other
const COPY = "M9 9h11v11H9zM5 15V4h11"

// Description List on a phone: a record's facts as label and value pairs. `rows` stacks each label
// over its value, ruled between pairs, as a phone has no room beside; `columns` sets them two by two.
// A value with `copy` can be selected with a long press; with `onCopy` it also gets a Copy button,
// and the app puts the text on the clipboard.
//
//   DescriptionList(h, { label: "Order", items: [{ term: "Order", value: "#10482", copy: "10482" }], onCopy: (text) => Msg.Copied({ text }) })

export interface DescriptionItem<M, R = never> {
	/** The label: "Status", "Billing email". */
	readonly term: string
	/** What it is: text, a badge, a link, a person. */
	readonly value: string | Native.NoTextInput<M, R>
	/** The text a long press selects, and the Copy button copies. */
	readonly copy?: string | undefined
	/** A quieter line under the value: "Renews on 4 March". */
	readonly hint?: string | undefined
}

export interface DescriptionListOptions<M, R = never> {
	readonly items: ReadonlyArray<DescriptionItem<M, R>>
	/** Label over value (the default), or pairs in two columns. */
	readonly layout?: "rows" | "columns" | undefined
	/** A border around the list, as a card. */
	readonly boxed?: boolean | undefined
	/** Names the list for screen readers when the heading above doesn't: "Order details". */
	readonly label?: string | undefined
	/** A press on an item's Copy button, with its `copy` text; none leaves only the long press. */
	readonly onCopy?: ((text: string) => M) | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { minWidth: 0 },
	boxed: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.panel, paddingHorizontal: t.space.lg },
	boxedColumns: { paddingVertical: t.space.lg },
	columns: { flexDirection: "row", flexWrap: "wrap", rowGap: t.space.lg },
	pair: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingVertical: t.space.md },
	ruled: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	column: { width: "50%", paddingEnd: t.space.lg, gap: t.space.xs },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	term: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	value: { ...t.type.body, fontSize: t.font.lg, lineHeight: lineOf(t, "label", t.font.lg), color: t.color.fg, fontVariant: ["tabular-nums"] },
	hint: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
} as const))

export const DescriptionList = <M, R = never>(h: Native.H<M>, options: DescriptionListOptions<M, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const columns = options.layout === "columns"
	return h.view
		.style({ ...s.root, ...(options.boxed === true ? s.boxed : {}), ...(options.boxed === true && columns ? s.boxedColumns : {}), ...(columns ? s.columns : {}) })
		.prop("role", "list")
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.children(
			options.items.map((item, index) => {
				const text = typeof item.value === "string"
				const body = h.view.style(s.text).children(
					h.text.style(s.term).children(item.term),
					text
						? h.text.style(s.value).prop("selectable", item.copy !== undefined).children(item.value as string)
						: (item.value as Native.NoTextInput<M, R>),
					item.hint !== undefined && h.text.style(s.hint).children(item.hint),
				)
				const copy = item.copy !== undefined && options.onCopy !== undefined
					? Button(h, {
							label: `${t(h, "descriptionList.copy")} ${item.term.toLowerCase()}`,
							iconOnly: true,
							emphasis: "ghost",
							size: "sm",
							icon: PathIcon(h, COPY, { size: 16, color: theme.color.muted }),
							onPress: options.onCopy(item.copy),
						})
					: null
				return h.view
					.key(`${index}:${item.term}`)
					.style(columns ? s.column : { ...s.pair, ...(index > 0 ? s.ruled : {}) })
					.prop("role", "listitem")
					// a text value reads as one stop: the term, then the value
					.prop("accessible", text && copy === null ? true : undefined)
					.prop("accessibilityLabel", text && copy === null ? `${item.term}: ${item.value as string}${item.hint === undefined ? "" : `, ${item.hint}`}` : undefined)
					.children(body, copy)
			}),
		)
}
