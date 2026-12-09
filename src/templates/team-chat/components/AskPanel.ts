import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AssistantPanel } from "../../../blocks/AssistantPanel.ts"
import { Callout } from "../../../Callout.ts"
import { only } from "../../../Emit.ts"
import { sx } from "../../../Sx.ts"
import { space } from "../../../tokens.stylex.ts"
import { askEvents, AskLogic, askPanelProps } from "../ask.ts"
import { AnswerAsk, AskAbout, GetAsk } from "../queries/Ask.ts"
import { ChatLive } from "../services/Chat.ts"

// The side panel where the reader asks the assistant about the conversation open beside it. What it
// offers to do waits for Confirm or Decline (../ask.ts).

const styles = stylex.create({
	panel: { display: "flex", flexDirection: "column", minBlockSize: "100%", minInlineSize: 0 },
	problem: { padding: space.md },
})

export const AskPanelNoDeps = Html.component(AskLogic).make({
	view: (h, model) =>
		h.div.attrs(sx(styles.panel)).children(
			model.problem !== null && h.div.attrs(sx(styles.problem)).children(Callout(h, { tone: "danger" }, model.problem)),
			AssistantPanel(h, { key: "ask", props: askPanelProps(h.props, model, h.queries.thread), onEmit: only(askEvents) }),
		),
})

export const AskPanel = AskPanelNoDeps.pipe(Component.provide(Layer.mergeAll(GetAsk.layer, AskAbout.layer, AnswerAsk.layer).pipe(Layer.provide(ChatLive))))
