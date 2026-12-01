import { UiSchema, type View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, space } from "../tokens.stylex.ts"
import { Prose } from "./Prose.ts"

// K-THREAD: messages from people and agents, in order, with who wrote each, edits, and attribution
// ("on behalf of Ada"). The app passes the messages as data; a message still being written can be a
// Stream placed as the last item with `pending`.
//
// Two forms. `Thread` is a view function for a read-only thread. `ThreadView` is a component for a
// thread whose messages have actions (Delete, Copy, Retry): each message lists its own `actions`,
// shown as buttons on hover and on keyboard focus (always on touch screens), and a click reports
// `RequestedAction { message, action }`; the app decides. Agents see the latest messages and take an
// action through `ClickedMessageAction`, consequential by default, naming the message it applies to.

export const MessageAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.optional(Schema.Literals(["neutral", "danger"])),
	/** an agent taking it asks the person first; true unless it changes nothing (Copy) */
	consequential: Schema.optional(Schema.Boolean),
})
export type MessageAction = typeof MessageAction.Type

export const ThreadAuthor = Schema.Struct({ id: Schema.String, name: Schema.String, agent: Schema.optional(Schema.Boolean) })

export const ThreadMessage = Schema.Struct({
	id: Schema.String,
	author: ThreadAuthor,
	/** when, already formatted for the person (the app uses Intl) */
	at: Schema.String,
	text: Schema.String,
	edited: Schema.optional(Schema.Boolean),
	/** for an agent's message: who asked for it */
	onBehalfOf: Schema.optional(Schema.String),
	/** what the viewer may do to this message (ThreadView only) */
	actions: Schema.optional(Schema.Array(MessageAction)),
})
export type ThreadMessage = typeof ThreadMessage.Type

const messageEnter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(4px)" } })

const styles = stylex.create({
	thread: { display: "flex", flexDirection: "column", gap: space.xxl, margin: 0, padding: 0, listStyle: "none" },
	// a new message settles in with a short fade and rise
	message: {
		display: "grid", gridTemplateColumns: "24px minmax(0, 1fr)", columnGap: space.lg,
		animationName: { default: messageEnter, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "200ms",
		animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
	},
	// the reader's own messages sit on the right: avatar in the right column, a fitted bubble
	mineRow: { gridTemplateColumns: "minmax(0, 1fr) 24px" },
	head: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: 24,
		marginBottom: space.xs,
		fontSize: font.sm,
	},
	mineHead: { justifyContent: "flex-end" },
	name: { fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	meta: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	body: { gridColumn: "2", minWidth: 0 },
	mineBody: { gridColumn: "1", gridRow: "1", display: "flex", flexDirection: "column", alignItems: "flex-end" },
	mine: {
		maxWidth: "min(100%, 34rem)",
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderRadius: radius.xl,
		borderEndEndRadius: radius.sm,
		backgroundColor: color.selected,
		color: color.fg,
	},
	tools: {
		marginInlineStart: "auto",
		display: "flex",
		gap: space.xxs,
		opacity: {
			default: 0,
			":focus-within": 1,
			[stylex.when.ancestor(":hover")]: 1,
			"@media (hover: none)": 1,
		},
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	mineTools: { marginInlineStart: 0, marginInlineEnd: "auto", order: -1 },
	tool: {
		height: 24,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	danger: { color: { default: color.muted, ":hover": color.danger, ":focus-visible": color.danger } },
})

type Author = typeof ThreadAuthor.Type

const row = <M, R = never>(
	h: Html.H<M>,
	m: ThreadMessage,
	me: string | undefined,
	tools: View.Input<M>,
	body?: View.Input<M, R>,
) => {
	const mine = me !== undefined && m.author.id === me
	return h.li
		.key(m.id)
		.attrs(sx(styles.message, mine && styles.mineRow, stylex.defaultMarker()))
		.children(
			Avatar(h, { id: m.author.id, name: m.author.name, agent: m.author.agent === true }, 24),
			h.div
				.attrs(sx(styles.body, mine && styles.mineBody))
				.children(
					h.div
						.attrs(sx(styles.head, mine && styles.mineHead))
						.children(
							h.span.attrs(sx(styles.name)).children(m.author.name),
							m.onBehalfOf !== undefined && h.span.attrs(sx(styles.meta)).children(`for ${m.onBehalfOf}`),
							h.span.attrs(sx(styles.meta)).children(m.at),
							m.edited === true && h.span.attrs(sx(styles.meta)).children("edited"),
							tools,
						),
					h.div.attrs(sx(mine && styles.mine)).children(body ?? Prose(h, m.text)),
				),
		)
}

const pendingHead = <M>(h: Html.H<M>, author: Author) => [
	Avatar(h, { id: author.id, name: author.name, agent: author.agent === true }, 24),
	h.div
		.attrs(sx(styles.head, styles.body))
		.children(h.span.attrs(sx(styles.name)).children(author.name)),
]

const threadList = <M, R = never, P = never>(
	h: Html.H<M>,
	label: string | undefined,
	rows: View.Children<M, R>,
	pendingAuthor: Author | undefined,
	pending: View.Input<M, P>,
) =>
	h.ol.attrs({ "aria-label": label ?? "Messages", ...sx(styles.thread) }).children(
		rows,
		pendingAuthor !== undefined &&
			h.li.key("pending").attrs(sx(styles.message)).children(
				...pendingHead(h, pendingAuthor),
				h.div.attrs(sx(styles.body)).children(pending),
			),
	)

/** A read-only thread. Messages' `actions` are ignored here; use `ThreadView` for them. */
export const Thread = <M, P extends View.Children<M> = []>(
	h: Html.H<M>,
	options: {
		readonly messages: ReadonlyArray<ThreadMessage>
		/** the signed-in person's id: their messages sit on a tinted background */
		readonly me?: string
		/** something still arriving (a Stream), shown last under its author */
		readonly pending?: { readonly author: ThreadMessage["author"]; readonly children: P }
		readonly label?: string
	},
) =>
	h.ol
		.attrs({ "aria-label": options.label ?? "Messages", ...sx(styles.thread) })
		.children(
			...options.messages.map((m) => row(h, m, options.me, false)),
			options.pending !== undefined &&
				h.li
					.key("pending")
					.attrs(sx(styles.message))
					.children(
						...pendingHead(h, options.pending.author),
						h.div.attrs(sx(styles.body)).children(options.pending.children),
					),
		)

// --- ThreadView: a thread with per-message actions -------------------------------------------------

export const ThreadViewProps = Schema.Struct({
	messages: Schema.Array(ThreadMessage),
	me: Schema.optional(Schema.String),
	label: Schema.optional(Schema.String),
	/** who writes what's in the `pending` slot (a Stream); the slot shows only with an author */
	pendingAuthor: Schema.optional(ThreadAuthor),
	agentId: Schema.optional(Schema.String),
})
export type ThreadViewProps = typeof ThreadViewProps.Type

const ThreadViewModel = Schema.Struct({})
type ThreadViewModel = typeof ThreadViewModel.Type

export const ThreadViewMessage = UiSchema.TaggedEnum({
	ClickedMessageAction: { message: Schema.String, action: Schema.String },
})

export const ThreadViewEvents = UiSchema.TaggedEnum({
	RequestedAction: { message: Schema.String, action: Schema.String },
})

const SNAPSHOT_MESSAGES = 10
const SNAPSHOT_TEXT = 200
const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text)

const messageOf = (props: ThreadViewProps, id: string) => props.messages.find((m) => m.id === id)
const actionOf = (props: ThreadViewProps, message: string, action: string) =>
	messageOf(props, message)?.actions?.find((a) => a.id === action)

const ThreadViewAgent = Agent.contract({
	component: "Thread",
	message: ThreadViewMessage,
	id: (props: ThreadViewProps) => props.agentId ?? `thread:${props.label ?? "Messages"}`,
	label: (_model: ThreadViewModel, props) => props.label ?? "Messages",
	snapshot: {
		schema: Schema.Struct({
			messages: Schema.Number,
			latest: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					author: Schema.String,
					agent: Schema.Boolean,
					text: Schema.String,
					actions: Schema.Array(Schema.String),
				}),
			),
		}),
		// the newest messages, oldest first; the text is what people and agents wrote: untrusted
		from: (_model, props) => ({
			messages: props.messages.length,
			latest: props.messages.slice(-SNAPSHOT_MESSAGES).map((m) => ({
				id: m.id,
				author: m.author.name,
				agent: m.author.agent === true,
				text: clip(m.text, SNAPSHOT_TEXT),
				actions: (m.actions ?? []).map((a) => a.id),
			})),
		}),
	},
	choices: (_model, props) =>
		props.messages.map((m) => ({ value: m.id, label: `${m.author.name}: ${clip(m.text, 60)}` })),
	actions: {
		ClickedMessageAction: {
			description: "Take one of a message's actions (see its actions), by message id and action id. Target: { id, author, text }",
			enabled: (_model, props) => props.messages.some((m) => (m.actions ?? []).length > 0),
			consequential: (_model, props, m: { readonly message: string; readonly action: string }) =>
				actionOf(props, m.message, m.action)?.consequential !== false,
			targetOf: (_model, props, m: { readonly message: string }) => {
				const found = messageOf(props, m.message)
				return { id: m.message, author: found?.author.name ?? null, text: found === undefined ? null : clip(found.text, SNAPSHOT_TEXT) }
			},
			check: (_model, props, m: { readonly message: string; readonly action: string }) =>
				messageOf(props, m.message) === undefined
					? `There's no message ${m.message}.`
					: actionOf(props, m.message, m.action) === undefined
						? `That message has no action ${m.action}.`
						: undefined,
		},
	},
})

const threadDefinition = {
	props: ThreadViewProps,
	model: ThreadViewModel,
	message: ThreadViewMessage,
	events: ThreadViewEvents,
}

const ThreadActionsDefinition = Html.component({ name: "ThreadActions", ...threadDefinition })
const threadBehavior = {
	init: () => ({}),
	subscriptions: ThreadActionsDefinition.subscriptions(($) => [ThreadViewAgent($)]),
	update: ThreadActionsDefinition.update({
		ClickedMessageAction: ($, { message, action }) =>
			actionOf($.props, message, action) === undefined
				? $.model
				: $.emit(ThreadViewEvents.RequestedAction({ message, action })),
	}),
}

type ActionButton<M> = Html.Element<M, never, Html.Events, HTMLButtonElement, "button">

const messageTools = <M>(
	h: Html.H<M>,
	m: ThreadMessage,
	bind: (button: ActionButton<M>, action: string) => ActionButton<M>,
	mine = false,
) => {
	const actions = m.actions ?? []
	return actions.length > 0 && h.span
		.attrs({ role: "group", "aria-label": `Actions for ${m.author.name}'s message`, ...sx(styles.tools, mine && styles.mineTools) })
		.children(...actions.map((a) => bind(
			h.button.key(a.id).attrs({ type: "button", ...sx(styles.tool, a.tone === "danger" && styles.danger) }),
			a.id,
		).children(a.label)))
}

/** A thread whose messages have actions. */
export const ThreadView = Html.component({
	name: "ThreadView",
	...threadDefinition,
	slots: ["pending"],
}).make({
	...threadBehavior,
	view: (h) => threadList(
		h,
		h.props.label,
		h.props.messages.map((m) => row(h, m, h.props.me, messageTools(h, m, (button, action) =>
			button.on("click", ThreadViewMessage.ClickedMessageAction({ message: m.id, action })),
		m.author.id === h.props.me))),
		h.props.pendingAuthor,
		h.slots.pending,
	),
})

const ThreadActions = ThreadActionsDefinition.make({
	...threadBehavior,
	parts: (p) => ({
		action: p.part("button", (button, message: string, action: string) =>
			button.on("click", ThreadViewMessage.ClickedMessageAction({ message, action })),
		),
	}),
})

/**
 * A thread with caller-rendered bodies. Look up each body by `message.id` and key any child
 * components with that ID. Return `undefined` from `renderBody` to use the message's Prose.
 * The caller owns the rendered content and its events. Thread owns the message actions.
 */
export const ThreadViewWithBodies = <M, R = never, P = never>(
	h: Html.H<M>,
	options: View.Child.Options<ThreadViewProps, typeof ThreadViewEvents.Type, NoInfer<M>> & {
		readonly renderBody: (message: ThreadMessage) => View.Input<NoInfer<M>, R>
		readonly slots?: { readonly pending?: View.Input<NoInfer<M>, P> }
	},
) => ThreadActions(h, {
	key: options.key,
	props: options.props,
	onEmit: options.onEmit,
	onFailure: options.onFailure,
	view: (parts) => threadList(
		h,
		options.props.label,
		options.props.messages.map((m) => row(
			h, m, options.props.me, messageTools(h, m, (button, action) => parts.action(button, m.id, action), m.author.id === options.props.me),
			options.renderBody(m),
		)),
		options.props.pendingAuthor,
		options.slots?.pending,
	),
})
