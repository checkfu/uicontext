import type * as Native from "@effect/ui-native/Native"
import { themed, themeOf } from "./Theme.ts"

// ScrollArea on a phone: a box that scrolls, with the platform's own thin scroll bar, which shows
// while it moves. Taps on its controls go through while the keyboard is up. Each way it can scroll
// is one box; `both` nests a sideways one in a downward one.
//
//   ScrollArea(h, { label: "Members", children: members.map((m) => MemberRow(h, m)) })

export interface ScrollAreaOptions<M, R = never> {
	/** Names the area among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the area holds, for screen readers: "Members". */
	readonly label?: string | undefined
	/** Which way it scrolls; `vertical` by default. */
	readonly orientation?: "vertical" | "horizontal" | "both" | undefined
	/** Fade the end, where there's more to scroll to; on by default. Android fades it; iOS shows its scroll bar. */
	readonly fade?: boolean | undefined
	readonly children: Native.NoTextInput<M, R>
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed(() => ({
	root: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
} as const))

/** The width of the fade at the end, in points. */
const FADE = 24

/** A box that scrolls, with the platform's scroll bar and faded edges. */
export const ScrollArea = <M, R = never>(h: Native.H<M>, options: ScrollAreaOptions<M, R>) => {
	const s = styles(themeOf(h))
	const orientation = options.orientation ?? "vertical"
	// Android draws a length at its edge whether or not there's more there: the start would fade at rest
	const fade = options.fade === false ? 0 : { start: 0, end: FADE }
	const box = (horizontal: boolean) =>
		h.scroll
			.horizontal(horizontal)
			.style(s.root)
			.keyboardShouldPersistTaps("handled")
			.prop("fadingEdgeLength", fade)
			.prop(horizontal ? "showsVerticalScrollIndicator" : "showsHorizontalScrollIndicator", false)
	// `both`: a sideways box inside the downward one
	const content = orientation === "both" ? box(true).children(options.children) : options.children
	const named = box(orientation === "horizontal")
		.prop("role", options.label === undefined ? undefined : "region")
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.children(content)
	return options.key === undefined ? named : named.key(options.key)
}
