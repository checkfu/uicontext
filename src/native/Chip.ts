import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { Router } from "effect/ui"
import { labels } from "../locale/labels.ts"
import { chipLabels } from "../locale/en/chip.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(chipLabels)

// Chip on a phone: a small rounded label you can act on: a filter that's on ("Status: Open ×"), a link
// to a collection, a choice among several ("Remote"). With `onPress` it's a button, and with
// `selected` too a toggle that says whether it's on; with `href` it's a link the Router follows; with
// `onRemove` it has a × button named for what it removes. ChipList wraps chips in rows.
//
//   ChipList(h, { label: "Filters" }, [
//     Chip(h, { label: "Status: Open", onRemove: Msg.Cleared({ id: "status" }) }),
//     Chip(h, { label: "Remote", selected: model.remote, onPress: Msg.ToggledRemote() }),
//   ])

export interface ChipOptions<M, R = never> {
	readonly label: string
	/** A small icon or a dot before the label. */
	readonly icon?: Native.NoTextInput<M, R> | undefined
	/** Makes the chip a button; with `selected`, a toggle that says whether it's on. */
	readonly onPress?: M | undefined
	readonly selected?: boolean | undefined
	/** A choice you can see but not change, dimmed and said as unavailable; it ignores `onPress`. */
	readonly disabled?: boolean | undefined
	/** Makes the chip a link. */
	readonly href?: string | undefined
	/** Adds a × button that removes it, named "Remove <label>". */
	readonly onRemove?: M | undefined
	/** What the × says, when "Remove <label>" isn't right: "Clear the status filter". */
	readonly removeLabel?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	list: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	chip: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: t.space.xs,
		minWidth: 0,
		maxWidth: "100%",
		height: t.density.control - 8,
		paddingHorizontal: t.space.md,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.pill,
		backgroundColor: t.color.panel,
	},
	// a chip you press is a whole touch target tall, with the room either side of its words that
	// height asks for, so a short one ("is:") still reads as a pill, not a circle
	pressable: { height: t.density.control, minWidth: t.density.control + t.space.lg, paddingHorizontal: t.space.lg, justifyContent: "center" },
	pressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
	selected: { borderColor: t.color.fg, backgroundColor: t.color.fg },
	disabled: { opacity: t.state.disabled },
	removable: { paddingEnd: 0, gap: 0 },
	label: { ...t.type.control, fontWeight: t.weight.regular, fontSize: t.font.sm, flexShrink: 1, color: t.color.fg },
	labelSelected: { color: t.color.panel },
	icon: { opacity: 0.8 },
	// the × is as tall as a touch target, and hangs past the chip rather than growing it
	remove: { width: t.density.control - 4, height: t.density.control, marginVertical: -t.space.xs, alignItems: "center", justifyContent: "center", borderRadius: t.corner.pill },
	removePressed: { backgroundColor: t.color.hover },
} as const))

const chip = <M, R = never>(h: Native.H<M>, options: ChipOptions<M, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const toggle = (options.onPress !== undefined || options.disabled === true) && options.selected === true
	const ink = toggle ? theme.color.panel : theme.color.fg
	const inner = [
		// a chip with its own icon says it's on by its fill alone, not with a second mark
		toggle && options.icon === undefined ? Icon(h, "check", { size: 12, color: ink }) : null,
		options.icon === undefined ? null : h.view.style(s.icon).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(options.icon),
		h.text.style({ ...s.label, ...(toggle ? s.labelSelected : {}) }).prop("numberOfLines", 1).children(options.label),
	]
	if (options.onRemove !== undefined) {
		const removeLabel = options.removeLabel ?? t(h, "chip.removeLabel", { label: options.label })
		return h.view.style({ ...s.chip, ...s.removable }).prop("testID", options.testID).children(
			...inner,
			Pressable(h, { onPress: options.onRemove, props: { ...pressFeedback(s.removePressed) } })
				.style(s.remove)
				.prop("role", "button")
				.prop("accessibilityLabel", removeLabel)
				.children(Icon(h, "close", { size: 12, color: theme.color.muted })),
		)
	}
	if (options.href !== undefined) {
		return Link(h, { href: options.href, props: { ...pressFeedback(s.pressed) } })
			.style({ ...s.chip, ...s.pressable })
			.prop("role", "link")
			.prop("accessibilityLabel", options.label)
			.prop("testID", options.testID)
			.children(...inner)
	}
	if (options.disabled === true) {
		return h.view
			.style({ ...s.chip, ...s.pressable, ...(toggle ? s.selected : {}), ...s.disabled })
			.prop("accessible", true)
			.prop("role", "button")
			.prop("accessibilityLabel", options.label)
			.prop("accessibilityState", a11yState({ disabled: true, ...(options.selected === undefined ? {} : { selected: options.selected }) }))
			.prop("testID", options.testID)
			.children(...inner)
	}
	if (options.onPress !== undefined) {
		return Pressable(h, { onPress: options.onPress, props: { ...pressFeedback(options.selected === true ? { transform: s.pressed.transform } : s.pressed) } })
			.style({ ...s.chip, ...s.pressable, ...(options.selected === true ? s.selected : {}) })
			.prop("role", "button")
			.prop("accessibilityLabel", options.label)
			.prop("accessibilityState", options.selected === undefined ? undefined : { selected: options.selected })
			.prop("testID", options.testID)
			.children(...inner)
	}
	return h.view.style(s.chip).prop("accessible", true).prop("accessibilityLabel", options.label).prop("testID", options.testID).children(...inner)
}

type ChipElement<M, R> = Native.ViewElement<M, R, Native.ViewEvents, "view">

/** A small rounded label: a toggle with `onPress`, a link with `href`, removable with `onRemove`. */
export const Chip = chip as {
	/** with `href`, a link: it needs the app's Router */
	<M, R = never>(h: Native.H<M>, options: ChipOptions<M, R> & { readonly href: string }): ChipElement<M, R | Router.Router>
	<M, R = never>(h: Native.H<M>, options: ChipOptions<M, R> & { readonly href?: undefined }): ChipElement<M, R>
	<M, R = never>(h: Native.H<M>, options: ChipOptions<M, R>): ChipElement<M, R | Router.Router>
}
// one body serves every overload; only a chip with `href` renders a Link, so only it needs the Router

export interface ChipListOptions {
	/** What the chips are: "Active filters", "Collections". */
	readonly label: string
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** Chips in wrapping rows, as a list a screen reader can name. */
export const ChipList = <M, R = never>(h: Native.H<M>, options: ChipListOptions, chips: ReadonlyArray<Native.NoTextInput<M, R>>) =>
	h.view.style(styles(themeOf(h)).list).prop("role", "list").prop("accessibilityLabel", options.label).prop("testID", options.testID).children(...chips)
