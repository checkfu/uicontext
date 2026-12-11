import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { CopyActionsLogic, CopyActionsMessage } from "../CopyActions.core.ts"
import { labels } from "../locale/labels.ts"
import { copyActionsLabels } from "../locale/en/copyActions.ts"
import { Button } from "./Button.ts"
import { deviceClipboard } from "./Clipboard.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf } from "./Theme.ts"

// A record's copy actions on a phone: the same logic (../CopyActions.core.ts) as icon buttons in a
// row. A phone has no keyboard for the shortcuts. It writes to the device's clipboard.

export { CopyActionsEvents, CopyActionsMessage, type CopyAction, type CopyActionsProps } from "../CopyActions.core.ts"

const { t } = labels(copyActionsLabels)

const styles = themed((t) => ({
	root: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	// read out, never shown: the app toasts the result
	failed: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
} as const))

export const CopyActions = Native.component(CopyActionsLogic).make({
	view: (h, { copied, failed }) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const emphasis = h.props.emphasis ?? "ghost"
		return h.view.style(s.root).prop("role", "group").prop("accessibilityLabel", h.props.label).children(
			...h.props.items.map((item) => {
				const done = copied === item.id
				return Button(h, {
					size: "sm",
					emphasis,
					iconOnly: true,
					label: done ? t(h, "copyActions.copied") : item.label,
					icon: Icon(h, done ? "check" : (item.icon ?? "copy"), { size: 16, color: done ? theme.color.success : theme.color.muted }),
					onPress: CopyActionsMessage.PressedCopy({ id: item.id }),
					testID: `copy-${item.id}`,
				}).key(item.id)
			}),
			failed !== null
				? h.text.style(s.failed).prop("accessibilityLiveRegion", "polite").prop("role", "alert").children(t(h, "copyActions.couldnTCopy"))
				: null,
		)
	},
}).pipe(Component.provide(deviceClipboard))
