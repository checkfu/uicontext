import * as Native from "@effect/ui-native/Native"
import { only } from "../../../../Emit.ts"
import { AssistantPanel } from "../../../../native/AssistantPanel.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { askEvents, AskLogic, askPanelProps } from "../../ask.ts"

// Asking the assistant about a conversation on a phone: its own screen, pushed from the
// conversation's bar, with the composer at the bottom. What it offers to do waits for Confirm or
// Decline (../../ask.ts).

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	problem: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
} as const))

export const AskScreen = Native.component(AskLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.screen).prop("testID", `ask-${h.props.conversation}`).children(
			model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
			AssistantPanel(h, { key: "ask", props: askPanelProps(h.props, model, h.queries.thread), onEmit: only(askEvents) }),
		)
	},
})
