import type * as Native from "@effect/ui-native/Native"
import { themed, themeOf } from "./Theme.ts"

// Separator on a phone: a hairline between things: sections of a settings screen, groups in a list.
// With words it says how the two sides relate: "or" between two ways in, "Today" in a message list,
// "New" above unread replies. A bare line says nothing to a screen reader; its words are read.
//
//   Separator(h)
//   Separator(h, { label: "New", tone: "accent" })

export interface SeparatorOptions {
	readonly orientation?: "horizontal" | "vertical"
	/** Words on the line: "or", "Today", "New". */
	readonly label?: string
	/** Where the words sit; `center` by default. */
	readonly align?: "center" | "start"
	/** The line in the danger color, for "New" above unread messages. */
	readonly tone?: "accent"
	/** Room above and below (or beside, when vertical). */
	readonly spaced?: boolean
	/** Only draws a line: no role for a screen reader. */
	readonly decorative?: boolean
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string
}

const styles = themed((t) => ({
	horizontal: { height: t.stroke.hairline, alignSelf: "stretch", flexShrink: 0, backgroundColor: t.color.line },
	vertical: { width: t.stroke.hairline, alignSelf: "stretch", minHeight: t.font.base, flexShrink: 0, backgroundColor: t.color.line },
	spaced: { marginVertical: t.space.lg },
	spacedVertical: { marginHorizontal: t.space.md },
	labelled: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: t.space.md },
	rule: { flex: 1, height: t.stroke.hairline, backgroundColor: t.color.line },
	lead: { width: t.space.lg, height: t.stroke.hairline, backgroundColor: t.color.line },
	words: { ...t.type.meta, fontSize: t.font.xs, letterSpacing: 0.2, color: t.color.muted },
	accent: { backgroundColor: t.color.danger },
	accentWords: { color: t.color.danger },
} as const))

export const Separator = <M>(h: Native.H<M>, options: SeparatorOptions = {}) => {
	const s = styles(themeOf(h))
	const vertical = options.orientation === "vertical"
	const accent = options.tone === "accent"
	const spaced = options.spaced === true ? (vertical ? s.spacedVertical : s.spaced) : {}
	if (options.label !== undefined && !vertical) {
		const rule = (style: object) => h.view.style({ ...style, ...(accent ? s.accent : {}) })
		return h.view
			.style({ ...s.labelled, ...spaced })
			.prop("role", options.decorative === true ? undefined : "separator")
			.prop("accessible", options.decorative !== true)
			.prop("accessibilityLabel", options.label)
			.prop("testID", options.testID)
			.children(
				rule(options.align === "start" ? s.lead : s.rule),
				h.text.style({ ...s.words, ...(accent ? s.accentWords : {}) }).prop("numberOfLines", 1).children(options.label),
				rule(s.rule),
			)
	}
	// a line alone is drawn, not read: a screen reader moves past it
	return h.view
		.style({ ...(vertical ? s.vertical : s.horizontal), ...(accent ? s.accent : {}), ...spaced })
		.prop("importantForAccessibility", "no")
		.prop("accessibilityElementsHidden", true)
		.prop("testID", options.testID)
}
