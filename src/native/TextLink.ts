import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { themed, themeOf } from "./Theme.ts"

// A link inside a run of text: a page mention in a doc, a URL in prose, a citation marker.
//
// Text nested in text never lays out on its own, so native reports its box as 0,0 with no size. A
// press checks that the finger is still on the box when it lifts, and on that empty box it never
// is: the tap was dropped. A link run takes the lift anywhere instead. A drag still scrolls and
// cancels it, and it dims while held.
//
//   TextLink(h, h.text.key("r0").style(s.link).children("Travel"), Msg.OpenedPage({ id }))
//
// A long press can open the link's actions, such as a page's Open, Copy link and Move, in a
// ContextMenu the caller keeps: pass `onLongPress`.

// past any screen: the run's own box is empty, so how far the finger moves can't be told
const ANYWHERE = 100_000

const styles = themed((t) => ({ held: { opacity: t.state.pressed } }))

export const TextLink = <M>(
	h: Native.H<M>,
	run: Native.TextElement<M, never, Native.TextEvents, "text">,
	onPress: View.Handler<M, Native.PressPayload>,
	onLongPress?: View.Handler<M, Native.PressPayload>,
) => Pressable(h, { element: run.prop("role", "link"), onPress, ...(onLongPress === undefined ? {} : { onLongPress }), props: { pressRetentionOffset: ANYWHERE, pressedStyle: styles(themeOf(h)).held } })
