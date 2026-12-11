import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { pressThumb, type Thumb } from "../domain/Thumb.ts"
import { labels } from "../locale/labels.ts"
import { thumbsLabels } from "../locale/en/thumbs.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Icon } from "./Icon.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { pressThumb, Thumb } from "../domain/Thumb.ts"

const { t } = labels(thumbsLabels)

// Thumbs on a phone: helpful or not, each a 44pt toggle; pressing the one given takes it back. The
// browser's is ../Thumbs.ts.

const styles = themed((t) => ({
	group: { flexDirection: "row", alignItems: "center" },
	thumb: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, borderCurve: "continuous" },
	on: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	off: { opacity: 0.5 },
} as const))

export interface ThumbsOptions<M> {
	/** the thumb given, or null */
	readonly rating: Thumb | null | undefined
	/** the new thumb: null when the one given was pressed again */
	readonly onRate: (rating: Thumb | null) => M
	/** names the group for screen readers; "Rate this" by default */
	readonly label?: string | undefined
	readonly disabled?: boolean | undefined
	readonly testID?: string | undefined
}

/** A thumb up and a thumb down, each a toggle; the one given is lit. */
export const Thumbs = <M>(h: Native.H<M>, options: ThumbsOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const disabled = options.disabled === true
	const thumb = (kind: Thumb) => {
		const on = options.rating === kind
		return Pressable(h, { onPress: options.onRate(pressThumb(options.rating, kind)), props: { ...pressFeedback(s.pressed), disabled } })
			.key(kind)
			.style({ ...s.thumb, ...(on ? s.on : {}), ...(disabled ? s.off : {}) })
			.prop("role", "button")
			.prop("accessibilityLabel", t(h, kind === "up" ? "thumbs.helpful" : "thumbs.notHelpful"))
			.prop("accessibilityState", a11yState({ selected: on, disabled }))
			.prop("testID", options.testID === undefined ? undefined : `${options.testID}-${kind}`)
			.children(Icon(h, kind === "up" ? "thumbUp" : "thumbDown", { size: 18, color: on ? theme.color.fg : theme.color.faint }))
	}
	return h.view.style(s.group).prop("accessibilityLabel", options.label ?? t(h, "thumbs.rate")).children(thumb("up"), thumb("down"))
}
