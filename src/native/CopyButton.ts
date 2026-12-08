import * as Native from "@effect/ui-native/Native"
import { CopyButtonLogic, CopyButtonMessage } from "../CopyButton.core.ts"
import { labels } from "../locale/labels.ts"
import { copyButtonLabels } from "../locale/en/copyButton.ts"
import { Button } from "./Button.ts"
import { themed, themeOf } from "./Theme.ts"

// The copy button on a phone. The app brings the clipboard:
//   CopyButton.pipe(Component.provide(clipboardLayer(Clipboard.setStringAsync)))
// with `clipboardLayer` from CopyButton.core.ts and the clipboard module the app already uses.

const { t } = labels(copyButtonLabels)

const styles = themed((t) => ({
	root: { alignItems: "flex-start", gap: t.space.xs },
	failed: { ...t.type.meta, color: t.color.danger },
} as const))

export const CopyButton = Native.component(CopyButtonLogic).make({
	view: (h, { feedback }) => {
		const s = styles(themeOf(h))
		const copied = feedback === "copied"
		const done = t(h, "copyButton.copied")
		// both labels share the button, so it keeps the wider one's width and nothing moves
		const button = Button(h, {
			size: "sm",
			emphasis: h.props.emphasis ?? "outline",
			label: copied ? done : h.props.label,
			busyLabel: copied ? h.props.label : done,
			onPress: CopyButtonMessage.ClickedCopy(),
		})
		return h.view.style(s.root).children(
			copied || h.props.accessibleName === undefined ? button : button.prop("accessibilityLabel", h.props.accessibleName),
			feedback === "failed"
				? h.text.style(s.failed).prop("accessibilityLiveRegion", "polite").prop("role", "alert").children(t(h, "copyButton.couldnTCopySelect"))
				: null,
		)
	},
})
