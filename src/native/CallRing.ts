import * as Native from "@effect/ui-native/Native"
import { CallRingLogic, CallRingMessage, isWaiting, type RingAction, ringActionLabel, ringActions, ringLine } from "../CallRing.core.ts"
import { labels } from "../locale/labels.ts"
import { callRingLabels } from "../locale/en/callRing.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { themed, themeOf } from "./Theme.ts"

export { CallRingEvents, CallRingProps } from "../CallRing.core.ts"

// A one-to-one call before it starts, on a phone: the person large in the middle, where it stands
// under their name, and the buttons a thumb reaches at the bottom (../CallRing.core.ts). An incoming
// ring is announced at once; Decline sits on the left and Accept on the right, as phones place them.
//
//   CallRing(h, { key: "ring", props: { direction: "incoming", person, video: false, status: "ringing" },
//     onEmit: { RequestedAccept, RequestedDecline } })

const { t } = labels(callRingLabels)

const styles = themed((t) => ({
	root: { flex: 1, alignItems: "center", justifyContent: "space-between", paddingHorizontal: t.space.xl, paddingTop: t.space.xxl * 2, paddingBottom: t.space.xxl, backgroundColor: t.color.app },
	who: { alignItems: "center", gap: t.space.md },
	name: { ...t.type.section, fontSize: 28, lineHeight: 34, color: t.color.fg, textAlign: "center" },
	line: { ...t.type.body, color: t.color.muted, textAlign: "center", fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: t.space.lg, alignSelf: "stretch" },
	action: { flexGrow: 1, flexBasis: 0, minWidth: 120 },
} as const))

const toneOf = (action: RingAction) =>
	action === "decline" || action === "cancel" ? { tone: "danger" as const } : action === "accept" || action === "accept-video" || action === "call-again" || action === "call-audio" ? { tone: "success" as const } : { emphasis: "outline" as const }

export const CallRing = Native.component(CallRingLogic).make({
	view: (h) => {
		const s = styles(themeOf(h))
		const props = h.props
		const say = (key: Parameters<typeof t>[1]) => t(h, key)
		const line = ringLine(props, say)
		return h.view.style(s.root).prop("testID", "call-ring").children(
			h.view
				.style(s.who)
				.prop("accessible", true)
				.prop("accessibilityLabel", `${props.person.name}, ${line}`)
				.prop("accessibilityLiveRegion", isWaiting(props) && props.direction === "incoming" ? "assertive" : "polite")
				.children(
					Avatar(h, { id: props.person.id, name: props.person.name, size: "xl", decorative: true, ...(props.person.image === undefined ? {} : { image: props.person.image }) }),
					h.text.style(s.name).prop("numberOfLines", 2).children(props.person.name),
					h.text.style(s.line).children(line),
				),
			h.view.style(s.actions).children(
				...ringActions(props).map((action) =>
					h.view.key(action).style(s.action).children(
						Button(h, { label: ringActionLabel(action, say), size: "lg", ...toneOf(action), onPress: CallRingMessage.Pressed({ action }), testID: `ring-${action}` }),
					),
				),
			),
		)
	},
})
