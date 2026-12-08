import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "../../../agent/Agent.ts"
import { Button } from "../../../Button.ts"
import { relativeTime } from "../../../domain/Time.ts"
import { Block, plainText } from "../../../Blocks.ts"
import { Editor } from "../../../Editor.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { CanvasDoc } from "../domain/ChannelTools.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"
import { Viewer } from "../../../domain/Viewers.ts"
import { ViewingNow } from "../../../ViewingNow.ts"
import { Chat } from "../services/Chat.ts"

// A channel's Canvas tab: one doc the channel writes together, in the kit's block editor, with who
// edited it last, who else has it open now, and a Share button. Edits come back as
// `RequestedChange`; the app keeps the blocks.

export const ChannelCanvasProps = Schema.Struct({
	canvas: CanvasDoc,
	/** who `@` offers */
	people: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	now: Schema.String,
	agentId: Schema.optional(Schema.String),
})
export type ChannelCanvasProps = typeof ChannelCanvasProps.Type

const ChannelCanvasMessage = UiSchema.TaggedEnum({
	EditedBody: { blocks: Schema.Array(Block) },
	ChangedViewers: { viewers: Schema.Array(Viewer) },
	ClickedShare: {},
})

export const ChannelCanvasEvents = UiSchema.TaggedEnum({
	/** the person edited the canvas: keep these blocks */
	RequestedChange: { blocks: Schema.Array(Block) },
	/** copy the canvas's link */
	RequestedShare: {},
})

const narrow = "@container (max-width: 560px)"

const styles = stylex.create({
	root: { containerType: "inline-size", flexGrow: 1, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	column: {
		boxSizing: "border-box",
		maxInlineSize: 720,
		marginInline: "auto",
		paddingBlock: { default: space.xl, [narrow]: space.lg },
		paddingInline: { default: space.xl, [narrow]: space.lg },
	},
	head: { display: "flex", alignItems: "center", gap: space.md, marginBlockEnd: space.lg, minWidth: 0 },
	titles: { display: "grid", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontSize: font.xl, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.01em", lineHeight: 1.25, overflowWrap: "anywhere" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	share: { flexShrink: 0 },
})

const ChannelCanvasModel = Schema.Struct({
	/** everyone else with this canvas open */
	viewers: Schema.Array(Viewer),
})
type ChannelCanvasModel = typeof ChannelCanvasModel.Type

const CanvasAgent = Agent.contract({
	component: "ChannelCanvas",
	message: ChannelCanvasMessage,
	id: (props: ChannelCanvasProps) => props.agentId ?? `channel-canvas:${props.canvas.conversation}`,
	label: (_model: ChannelCanvasModel, props) => props.canvas.title,
	snapshot: {
		schema: Schema.Struct({ title: Schema.String, text: Schema.String, updatedBy: Schema.String }),
		from: (_model, props) => ({ title: props.canvas.title, text: props.canvas.blocks.map((b) => plainText(b.content)).join("\n"), updatedBy: props.canvas.updatedBy }),
	},
	actions: {
		ClickedShare: { description: "Copy the canvas's link", consequential: false },
	},
})

export const ChannelCanvas = Html.component({
	name: "ChannelCanvas",
	props: ChannelCanvasProps,
	model: ChannelCanvasModel,
	message: ChannelCanvasMessage,
	events: ChannelCanvasEvents,
	reads: { locale: localeSource },
	restore: () => ({ viewers: [] }),
}).make({
	init: () => ({ viewers: [] }),
	subscriptions: ($) => [
		CanvasAgent($),
		// who else is here, as they come, start or stop writing, and go
		Subscription.make("ChannelCanvas/viewers", $.props.canvas.conversation, (conversation) =>
			Stream.unwrap(Effect.map(Effect.service(Chat), (chat) => chat.canvasViewers(conversation))).pipe(Stream.map((viewers) => ChannelCanvasMessage.ChangedViewers({ viewers })))),
	],
	update: {
		ChangedViewers: ($, { viewers }) => $.evolve({ viewers }),
		EditedBody: ($, { blocks }) => $.emit(ChannelCanvasEvents.RequestedChange({ blocks })),
		ClickedShare: ($) => $.emit(ChannelCanvasEvents.RequestedShare()),
	},
	view: (h, model) => {
		const { canvas, people, now } = h.props
		const id = `canvas-${canvas.conversation}`
		return h.div.attrs(sx(styles.root)).children(
			h.article.attrs({ "aria-label": canvas.title, ...sx(styles.column) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.div.attrs(sx(styles.titles)).children(
						h.h2.attrs(sx(styles.title)).children(canvas.title),
						h.p.attrs(sx(styles.meta)).children(`Edited ${relativeTime(canvas.updatedAt, now)} by ${canvas.updatedBy}`),
						ViewingNow(h, { viewers: model.viewers }),
					),
					Button(h, { size: "sm", style: styles.share }).on("click", ChannelCanvasMessage.ClickedShare()).children("Share"),
				),
				Editor(h, {
					key: id,
					props: {
						id,
						label: `${canvas.title} content`,
						blocks: canvas.blocks,
						mentions: true,
						mentionOptions: people.map((p) => ({ kind: "person", id: p.id, label: p.name })),
						placeholder: "Type '/' for blocks, '@' to mention",
						emptyPlaceholder: "Write the plan, notes or decisions this channel keeps coming back to…",
					},
					onEmit: only({
						RequestedChange: ({ blocks }) => ChannelCanvasMessage.EditedBody({ blocks }),
					}),
				}),
			),
		)
	},
})
