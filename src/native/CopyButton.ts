import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { CopyButtonLogic, CopyButtonMessage } from "../CopyButton.core.ts"
import { labels } from "../locale/labels.ts"
import { copyButtonLabels } from "../locale/en/copyButton.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { deviceClipboard } from "./Clipboard.ts"
import { themed, themeOf } from "./Theme.ts"

// The copy button on a phone. It writes to the device's clipboard (./Clipboard.ts).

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
		const theme = themeOf(h)
		const iconOnly = h.props.iconOnly === true
		const button = Button(h, {
			size: "sm",
			emphasis: h.props.emphasis ?? "outline",
			label: copied ? done : h.props.label,
			busyLabel: copied ? h.props.label : done,
			onPress: CopyButtonMessage.ClickedCopy(),
			...(iconOnly ? { iconOnly, icon: Icon(h, copied ? "check" : "copy", { size: 16, color: copied ? theme.color.success : theme.color.muted }) } : {}),
		})
		return h.view.style(s.root).children(
			copied || h.props.accessibleName === undefined ? button : button.prop("accessibilityLabel", h.props.accessibleName),
			feedback === "failed"
				? h.text.style(s.failed).prop("accessibilityLiveRegion", "polite").prop("role", "alert").children(t(h, "copyButton.couldnTCopySelect"))
				: null,
		)
	},
}).pipe(Component.provide(deviceClipboard))
