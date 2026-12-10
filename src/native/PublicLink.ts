import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { publicLinkLabels } from "../locale/en/publicLink.ts"
import { changeable, PublicLinkLogic, PublicLinkMessage } from "../PublicLink.core.ts"
import { Button } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { Icon } from "./Icon.ts"
import { Switch } from "./Switch.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(publicLinkLabels)

// A public link on a phone: the same rules as the browser's (../PublicLink.core.ts). Off, Make a
// link; on, the address to select or copy and Turn off link, which asks first. The app brings the
// clipboard for Copy, as for CopyButton.

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	head: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	mark: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, backgroundColor: t.color.raised },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	line: { ...t.type.meta, color: t.color.muted },
	url: { ...t.type.code, color: t.color.fg, paddingVertical: t.space.xs, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	confirm: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	refusal: { ...t.type.meta, color: t.color.danger },
} as const))

export const PublicLink = Native.component(PublicLinkLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const pending = props.pending ?? null
		const on = props.url !== null
		const title = props.title ?? t(h, "publicLink.title")
		return h.view.style(s.card).prop("testID", `public-link-${props.id}`).prop("accessibilityLabel", title).children(
			h.view.style(s.head).children(
				h.view.style(s.mark).children(Icon(h, "globe", { size: 16, color: on ? theme.color.accent : theme.color.muted })),
				h.view.style(s.text).children(
					h.text.style(s.title).prop("role", "heading").children(title),
					h.text.style(s.line).prop("accessibilityLiveRegion", "polite").children(on ? (props.scope ?? t(h, "publicLink.anyone"))
						: (props.via ?? null) !== null ? t(h, "publicLink.via", { name: props.via ?? "" }) : t(h, "publicLink.private")),
				),
			),
			// the whole link, wrapping: Android draws no ellipsis on selectable text, so a line cap cut it off
			props.url !== null && h.text.style(s.url).prop("selectable", true).prop("testID", `link-${props.id}`).prop("accessibilityLabel", `${t(h, "publicLink.link")}: ${props.url}`).children(props.url),
			on && props.indexing !== undefined && Switch(h, {
				checked: props.indexing, label: t(h, "publicLink.indexing"), testID: `public-link-indexing-${props.id}`,
				disabled: !props.can.includes("share") || !changeable(props), onToggle: (indexing) => PublicLinkMessage.ToggledIndexing({ indexing }),
			}),
			h.view.style(s.row).children(
				props.url !== null && CopyButton(h, { key: `copy:${props.id}`, props: { value: props.url, label: t(h, "publicLink.copy") } }),
				props.can.includes("share") && !model.confirming && (on
					? Button(h, { label: t(h, "publicLink.stop"), size: "sm", emphasis: "ghost", tone: "danger", busy: pending === "stop", busyLabel: t(h, "publicLink.stopping"), disabled: !changeable(props), onPress: PublicLinkMessage.PressedStop() })
					: Button(h, { label: t(h, "publicLink.make"), size: "sm", tone: "primary", busy: pending === "make", busyLabel: t(h, "publicLink.making"), disabled: !changeable(props), onPress: PublicLinkMessage.PressedMake() })),
			),
			model.confirming && h.view.style(s.confirm).prop("role", "alert").children(
				h.text.style(s.line).children(t(h, "publicLink.confirmStop")),
				h.view.style(s.row).children(
					Button(h, { label: t(h, "publicLink.stop"), size: "sm", tone: "danger", onPress: PublicLinkMessage.ConfirmedStop() }),
					Button(h, { label: t(h, "publicLink.keep"), size: "sm", emphasis: "ghost", onPress: PublicLinkMessage.CancelledStop() }),
				),
			),
			(props.refusal ?? null) !== null && h.text.style(s.refusal).prop("role", "alert").children(props.refusal ?? ""),
		)
	},
})
