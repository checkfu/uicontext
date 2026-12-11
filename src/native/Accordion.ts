import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { PathIcon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Accordion on a phone: sections under headings, each opened and closed by a tap on its heading, such
// as the questions of a help page. One open at a time by default, or any number with `multiple`.
// Disclosure is the single one: "Show advanced options". It takes the browser's options; a phone has
// no heading levels, so each heading is a button that says whether it's open.
//
//   Accordion(h, { items, open: model.open, onOpenChange: (open) => Msg.Toggled({ open }),
//     panel: (item) => h.text.children(answers[item.value]) })

const DOWN = "M6 9l6 6 6-6"
const UP = "M6 15l6-6 6 6"

const styles = themed((t) => ({
	root: { minWidth: 0 },
	boxed: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, backgroundColor: t.color.panel, paddingHorizontal: t.space.lg },
	item: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	last: { borderBottomWidth: 0 },
	trigger: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.listRow, paddingVertical: t.space.md },
	pressed: { opacity: t.state.pressed },
	disabled: { opacity: t.state.disabled },
	title: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	panel: { paddingBottom: t.space.lg },
	disclosure: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: t.space.sm, minHeight: t.density.control },
	disclosureTitle: { ...t.type.control, color: t.color.muted },
	disclosurePanel: { paddingVertical: t.space.sm },
} as const))

export interface AccordionItemData {
	/** A stable id: what `open` holds. */
	readonly value: string
	/** The heading: the question, the group's name. */
	readonly title: string
	/** A short note at the end of the heading: a count, a status, "Optional". */
	readonly meta?: string | undefined
	/** Can't be opened or closed. */
	readonly disabled?: boolean | undefined
}

export interface AccordionOptions<M, I extends AccordionItemData, R = never> {
	/** Names the accordion among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	readonly items: ReadonlyArray<I>
	/** The values of the open items. The caller keeps them and stores what `onOpenChange` asks for. */
	readonly open: ReadonlyArray<string>
	/** Several items open at once; one at a time by default, so opening one closes the others. */
	readonly multiple?: boolean | undefined
	/** The values to keep: store them and pass them back as `open`. */
	readonly onOpenChange: (open: ReadonlyArray<string>) => M
	/** What an open item shows. */
	readonly panel: (item: I) => Native.NoTextInput<M, R>
	/** A bordered box around the items; bare rows with dividers by default. */
	readonly boxed?: boolean | undefined
	readonly testID?: string | undefined
}

/** What `open` becomes when `value` is tapped. */
export const toggled = (open: ReadonlyArray<string>, value: string, multiple: boolean): ReadonlyArray<string> =>
	open.includes(value) ? open.filter((v) => v !== value) : multiple ? [...open, value] : [value]

export const Accordion = <M, I extends AccordionItemData, R = never>(h: Native.H<M>, options: AccordionOptions<M, I, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const last = options.items.length - 1
	return h.view
		.key(options.key ?? "accordion")
		.style(options.boxed === true ? { ...s.root, ...s.boxed } : s.root)
		.prop("testID", options.testID)
		.children(...options.items.map((item, index) => {
			const open = options.open.includes(item.value)
			const disabled = item.disabled === true
			const label = item.meta === undefined ? item.title : `${item.title}, ${item.meta}`
			return h.view.key(item.value).style(index === last ? { ...s.item, ...s.last } : s.item).children(
				Pressable(h, disabled ? {} : { onPress: options.onOpenChange(toggled(options.open, item.value, options.multiple === true)), props: { ...pressFeedback(s.pressed) } })
					.style(disabled ? { ...s.trigger, ...s.disabled } : s.trigger)
					.prop("role", "button")
					.prop("accessibilityLabel", label)
					.prop("accessibilityState", a11yState({ expanded: open, disabled }))
					.children(
						h.text.style(s.title).children(item.title),
						item.meta === undefined ? null : h.text.style(s.meta).children(item.meta),
						PathIcon(h, open ? UP : DOWN, { size: 16, color: theme.color.muted }),
					),
				open ? h.view.style(s.panel).children(options.panel(item)) : null,
			)
		}))
}

export interface DisclosureOptions<M, R = never> {
	/** Names the disclosure among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** The button's words: "Advanced options", "Show 3 earlier steps". */
	readonly title: string
	/** Whether it's open. The caller keeps it and stores what `onOpenChange` asks for. */
	readonly open: boolean
	readonly onOpenChange: (open: boolean) => M
	readonly disabled?: boolean | undefined
	/** What it shows when open. */
	readonly children: Native.NoTextInput<M, R>
	readonly testID?: string | undefined
}

/** One section behind a small button, for detail most people skip. */
export const Disclosure = <M, R = never>(h: Native.H<M>, options: DisclosureOptions<M, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const disabled = options.disabled === true
	return h.view.key(options.key ?? "disclosure").style(s.root).children(
		Pressable(h, disabled ? {} : { onPress: options.onOpenChange(!options.open), props: { ...pressFeedback(s.pressed) } })
			.style(disabled ? { ...s.disclosure, ...s.disabled } : s.disclosure)
			.prop("role", "button")
			.prop("accessibilityLabel", options.title)
			.prop("accessibilityState", a11yState({ expanded: options.open, disabled }))
			.prop("testID", options.testID)
			.children(
				PathIcon(h, options.open ? UP : DOWN, { size: 14, color: theme.color.muted }),
				h.text.style(s.disclosureTitle).children(options.title),
			),
		options.open ? h.view.style(s.disclosurePanel).children(options.children) : null,
	)
}
