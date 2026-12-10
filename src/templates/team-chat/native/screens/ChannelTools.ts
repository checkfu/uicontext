import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Duration, Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block } from "../../../../Blocks.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { Editor } from "../../../../native/Editor.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { ViewingNow } from "../../../../native/ViewingNow.ts"
import { Viewer } from "../../../../domain/Viewers.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import {
	dayOf, formatDue, groupByStatus, isOverdue, ListItem, newListItem, priorities, priorityLabel, statuses, statusLabel,
} from "../../domain/ChannelTools.ts"
import { ToolsTag } from "../../domain/Chat.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { GetTools } from "../../queries/GetTools.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"
import { CanvasAi } from "../CanvasAi.ts"
import { ListFill } from "../ListFill.ts"

// A channel's Canvas and List tabs on a phone. The canvas is the block editor, saved once the writer
// pauses, with Ask AI over it. The list groups its items by status, with Fill with AI over it; a tap
// opens an item to change its title, status, priority, owner and due date, or remove it. A field at
// the end adds an item. The reader's changes show at once; the stored list catches up.

export const ChannelToolsMessage = UiSchema.TaggedEnum({
	PressedCreate: {},
	EditedCanvas: { blocks: Schema.Array(Block) },
	ChangedViewers: { viewers: Schema.Array(Viewer) },
	ChangedNewItem: { text: Schema.String },
	SubmittedNewItem: {},
	PressedItem: { id: Schema.String },
	ChangedItem: { item: ListItem },
	PressedSaveItem: {},
	PressedRemoveItem: {},
	ClosedItem: {},
	PressedRetry: {},
	PressedAskAi: {},
	ClosedAsk: {},
	ChangedDrafting: { on: Schema.Boolean },
	ChangedByAi: {},
	ChangedListByAi: {},
})
type ChannelToolsMessage = typeof ChannelToolsMessage.Type

/** Saves the canvas once the writer pauses; a newer edit cancels the wait. */
export class SaveCanvas extends Command.Service<SaveCanvas>()("team-chat/native/SaveCanvas", {
	args: { conversation: Schema.String, blocks: Schema.Array(Block), at: Schema.String }, mode: "switch",
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (canvas) => Effect.andThen(Effect.sleep(Duration.millis(500)), chat.saveCanvas(canvas))))
}

export class CreateTool extends Command.Service<CreateTool>()("team-chat/native/CreateTool", {
	args: { conversation: Schema.String, tool: Schema.Literals(["canvas", "list"]), at: Schema.String }, invalidates: () => [ToolsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (create) => chat.createTool(create)))
}

const Edit = Schema.Union([
	Schema.TaggedStruct("Add", { item: ListItem }),
	Schema.TaggedStruct("Change", { item: ListItem }),
	Schema.TaggedStruct("Remove", { id: Schema.String }),
])

export class EditList extends Command.Service<EditList>()("team-chat/native/EditList", {
	args: { conversation: Schema.String, at: Schema.String, edit: Edit }, mode: "queue", invalidates: () => [ToolsTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, at, edit }) =>
		edit._tag === "Add" ? chat.addListItem({ conversation, item: edit.item, at })
			: edit._tag === "Change" ? chat.changeListItem({ conversation, item: edit.item, at })
			: chat.removeListItem({ conversation, id: edit.id, at })))
}

const statusTone = { todo: "neutral", doing: "info", blocked: "danger", done: "success" } as const
const priorityTone = { p0: "danger", p1: "warning", p2: "neutral" } as const

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	scroll: { flex: 1 },
	content: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl * 2 },
	head: { gap: t.space.xxs, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.sm },
	headRow: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	headText: { flex: 1, gap: t.space.xxs },
	title: { ...t.type.section, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	group: { gap: t.space.xs },
	groupHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingBottom: t.space.xs },
	groupCount: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	item: { minHeight: t.density.row, justifyContent: "center", gap: t.space.xs, paddingVertical: t.space.md, paddingHorizontal: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	itemTitle: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	itemDone: { color: t.color.muted, textDecorationLine: "line-through" },
	itemMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	owner: { ...t.type.meta, color: t.color.muted },
	overdue: { ...t.type.meta, color: t.color.danger },
	pressed: { opacity: t.state.pressed },
	empty: { ...t.type.meta, color: t.color.faint, paddingVertical: t.space.xs },
	add: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	addField: { flex: 1 },
	sheet: { gap: t.space.lg },
	field: { gap: t.space.xs },
	fieldLabel: { ...t.type.control, color: t.color.fg },
	actions: { flexDirection: "row", justifyContent: "space-between", gap: t.space.sm },
	end: { flexDirection: "row", gap: t.space.sm },
	center: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const ChannelTools = Native.component({
	name: "ChannelTools",
	props: Schema.Struct({ id: Schema.String, tool: Schema.Literals(["canvas", "list"]), now: Schema.String }),
	model: Schema.Struct({
		/** the canvas as the reader last edited it here */
		canvas: Schema.NullOr(Schema.Array(Block)),
		/** the list with the reader's changes, until the refetch has them */
		list: Schema.NullOr(Schema.Array(ListItem)),
		adding: Schema.String,
		/** the item open in the sheet, as changed so far */
		editing: Schema.NullOr(ListItem),
		creating: Schema.Boolean,
		sent: Schema.Number,
		/** everyone else with the canvas open */
		viewers: Schema.Array(Viewer),
		/** Ask AI's prompt is open */
		asking: Schema.Boolean,
		/** an AI draft is open on the canvas */
		drafting: Schema.Boolean,
		/** drafts put on the canvas: the editor starts over from the saved text after each */
		applied: Schema.Number,
	}),
	message: ChannelToolsMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		tools: { query: GetTools, args: ($) => ({ conversation: $.props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		me: { query: GetMe, args: () => ({}) },
	},
}).make({
	init: () => ({ canvas: null, list: null, adding: "", editing: null, creating: false, sent: 0, viewers: [], asking: false, drafting: false, applied: 0 }),
	// who else has the canvas open, as they come, start or stop writing, and go
	subscriptions: ($) => [
		$.props.tool === "canvas" && Subscription.make("ChannelTools/viewers", $.props.id, (conversation) =>
			Stream.unwrap(Effect.map(Effect.service(Chat), (chat) => chat.canvasViewers(conversation))).pipe(Stream.map((viewers) => ChannelToolsMessage.ChangedViewers({ viewers })))),
	],
	update: {
		ChangedViewers: ($, { viewers }) => $.evolve({ viewers }),
		PressedCreate: ($) => ($.model.creating ? $.model : $.evolve({ creating: true }).run(CreateTool.make({ conversation: $.props.id, tool: $.props.tool, at: $.props.now }))),
		EditedCanvas: ($, { blocks }) => $.evolve({ canvas: blocks }).run(SaveCanvas.make({ conversation: $.props.id, blocks, at: $.props.now })),
		ChangedNewItem: ($, { text }) => $.evolve({ adding: text }),
		SubmittedNewItem: ($) => {
			const title = $.model.adding.trim()
			if (title === "") return $.model
			const items = itemsOf($.model.list, $.queries.tools)
			const me = AsyncResult.isSuccess($.queries.me) ? $.queries.me.value.person.id : null
			const item = newListItem($.props.id, items, $.model.sent, title, "todo", me)
			return $.evolve({ list: [...items, item], adding: "", sent: (n) => n + 1 })
				.run(EditList.make({ conversation: $.props.id, at: $.props.now, edit: { _tag: "Add", item } }))
		},
		PressedItem: ($, { id }) => $.evolve({ editing: itemsOf($.model.list, $.queries.tools).find((i) => i.id === id) ?? null }),
		ChangedItem: ($, { item }) => $.evolve({ editing: item }),
		ClosedItem: ($) => $.evolve({ editing: null }),
		PressedSaveItem: ($) => {
			const item = $.model.editing
			if (item === null) return $.model
			// a title left empty keeps the one it had
			const before = itemsOf($.model.list, $.queries.tools).find((i) => i.id === item.id)
			const saved = item.title.trim() === "" ? { ...item, title: before?.title ?? item.title } : { ...item, title: item.title.trim() }
			return $.evolve({ editing: null, list: itemsOf($.model.list, $.queries.tools).map((i) => (i.id === saved.id ? saved : i)) })
				.run(EditList.make({ conversation: $.props.id, at: $.props.now, edit: { _tag: "Change", item: saved } }))
		},
		PressedRemoveItem: ($) => {
			const item = $.model.editing
			if (item === null) return $.model
			return $.evolve({ editing: null, list: itemsOf($.model.list, $.queries.tools).filter((i) => i.id !== item.id) })
				.run(EditList.make({ conversation: $.props.id, at: $.props.now, edit: { _tag: "Remove", id: item.id } }))
		},
		PressedRetry: ($) => $.run(ReloadChat.make()),
		PressedAskAi: ($) => ($.model.drafting ? $.model : $.evolve({ asking: true })),
		ClosedAsk: ($) => $.evolve({ asking: false }),
		ChangedDrafting: ($, { on }) => $.evolve({ drafting: on }),
		ChangedByAi: ($) => $.evolve({ canvas: null, applied: (n) => n + 1 }),
		ChangedListByAi: ($) => $.evolve({ list: null }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { tool, now } = h.props
		const people = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.people.filter((p) => p.kind === "person") : []
		const nameOf = (id: string | null) => (id === null ? null : people.find((p) => p.id === id)?.name ?? null)
		const create = (title: string, hint: string, label: string) => h.view.style(s.center).children(EmptyState(h, {
			title, hint, testID: `${tool}-empty`,
			actions: Button(h, { label, tone: "primary", busy: model.creating, onPress: ChannelToolsMessage.PressedCreate(), testID: `create-${tool}` }),
		}))
		const e = model.editing
		const labeled = (label: string, control: ReturnType<typeof SegmentedControl<ChannelToolsMessage>>) =>
			h.view.style(s.field).children(h.text.style(s.fieldLabel).prop("importantForAccessibility", "no").children(label), control)
		const itemSheet = Sheet(h, {
			key: "item",
			open: e !== null,
			title: "Item",
			onOpenChange: (open) => (open ? undefined : ChannelToolsMessage.ClosedItem()),
			children: e === null ? [] : [h.view.style(s.sheet).children(
				TextField(h, { label: "Task", value: e.title, onChange: (title) => ChannelToolsMessage.ChangedItem({ item: { ...e, title } }), onSubmit: ChannelToolsMessage.PressedSaveItem(), returnKey: "done", testID: "item-title" }),
				labeled("Status", SegmentedControl(h, {
					key: "status", label: "Status", value: e.status, fullWidth: true, size: "sm", testID: "item-status",
					options: statuses.map((v) => ({ value: v, label: statusLabel[v] })),
					onChange: (v) => ChannelToolsMessage.ChangedItem({ item: { ...e, status: statuses.find((x) => x === v) ?? e.status } }),
				})),
				labeled("Priority", SegmentedControl(h, {
					key: "priority", label: "Priority", value: e.priority, fullWidth: true, size: "sm", testID: "item-priority",
					options: priorities.map((v) => ({ value: v, label: priorityLabel[v] })),
					onChange: (v) => ChannelToolsMessage.ChangedItem({ item: { ...e, priority: priorities.find((x) => x === v) ?? e.priority } }),
				})),
				DatePicker(h, {
					key: `due-${e.id}`,
					props: { label: "Due", value: e.due, today: dayOf(now) },
					onEmit: only({ RequestedChange: ({ value }) => ChannelToolsMessage.ChangedItem({ item: { ...e, due: value } }) }),
				}),
				RadioGroup(h, {
					label: "Owner", value: e.owner ?? "", testID: "item-owner",
					options: [{ value: "", label: "Nobody" }, ...people.map((p) => ({ value: p.id, label: p.name }))],
					onChange: (v) => ChannelToolsMessage.ChangedItem({ item: { ...e, owner: v === "" ? null : v } }),
				}),
			)],
			footer: h.view.style(s.actions).children(
				Button(h, { label: "Remove", tone: "danger", emphasis: "ghost", onPress: ChannelToolsMessage.PressedRemoveItem(), testID: "item-remove" }),
				h.view.style(s.end).children(
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: ChannelToolsMessage.ClosedItem() }),
					Button(h, { label: "Save", tone: "primary", onPress: ChannelToolsMessage.PressedSaveItem(), testID: "item-save" }),
				),
			),
		})
		return h.view.style(s.screen).prop("testID", `channel-${tool}`).children(
			itemSheet,
			Loaded(h, h.queries.tools, {
				label: tool === "canvas" ? "Loading the canvas" : "Loading the list",
				failed: tool === "canvas" ? "Couldn't load the canvas." : "Couldn't load the list.",
				retry: ChannelToolsMessage.PressedRetry(),
				ready: (tools) => {
					if (tool === "canvas") {
						const canvas = tools.canvas
						if (canvas === null) return create("No canvas yet", "A canvas is a doc that lives with this channel: plans, notes, decisions.", "Create a canvas")
						return h.view.style(s.screen).children(
							h.view.style(s.head).children(h.view.style(s.headRow).children(
								h.view.style(s.headText).children(
									h.text.style(s.title).prop("role", "heading").children(canvas.title),
									h.text.style(s.meta).children(`Edited ${relativeTime(canvas.updatedAt, now)} by ${canvas.updatedBy}`),
									ViewingNow(h, { viewers: model.viewers }),
								),
								Button(h, { label: "Ask AI", size: "sm", emphasis: "outline", disabled: model.drafting, onPress: ChannelToolsMessage.PressedAskAi(), testID: "canvas-ask-ai" }),
							)),
							CanvasAi(h, {
								key: `ai-${h.props.id}`,
								props: { conversation: h.props.id, title: canvas.title, asking: model.asking },
								onEmit: {
									RequestedCloseAsk: () => ChannelToolsMessage.ClosedAsk(),
									ChangedDrafting: ({ on }) => ChannelToolsMessage.ChangedDrafting({ on }),
									ChangedCanvas: () => ChannelToolsMessage.ChangedByAi(),
								},
							}),
							Editor(h, {
								key: `canvas-${h.props.id}-${model.applied}`,
								props: {
									id: `canvas-${h.props.id}`, label: `${canvas.title} content`, blocks: model.canvas ?? canvas.blocks, mentions: true,
									mentionOptions: people.map((p) => ({ kind: "person" as const, id: p.id, label: p.name })),
									emptyPlaceholder: "Write the plan, notes or decisions this channel keeps coming back to",
								},
								onEmit: only({ RequestedChange: ({ blocks }) => ChannelToolsMessage.EditedCanvas({ blocks }) }),
							}),
						)
					}
					const list = tools.list
					if (list === null) return create("No list yet", "A list tracks work with this channel: tasks, owners, status and dates.", "Create a list")
					const items = model.list ?? list.items
					const row = (item: ListItem) => {
						const owner = nameOf(item.owner)
						const late = isOverdue(item, now)
						return Pressable(h, { onPress: ChannelToolsMessage.PressedItem({ id: item.id }), props: { ...pressFeedback(s.pressed) } })
							.key(item.id).style(s.item).prop("role", "button").prop("testID", `item-${item.id}`)
							.prop("aria-label", [item.title, statusLabel[item.status], priorityLabel[item.priority], owner, item.due === null ? null : `${late ? "Overdue, due" : "Due"} ${formatDue(item.due)}`].filter((x) => x !== null).join(", "))
							.children(
								h.text.style({ ...s.itemTitle, ...(item.status === "done" ? s.itemDone : {}) }).children(item.title),
								h.view.style(s.itemMeta).children(
									Badge(h, { label: priorityLabel[item.priority], tone: priorityTone[item.priority], size: "sm" }),
									owner !== null && h.text.style(s.owner).children(owner),
									item.due !== null && h.text.style(late ? s.overdue : s.owner).children(`${late ? "Overdue · " : "Due "}${formatDue(item.due)}`),
								),
							)
					}
					return h.scroll.style(s.scroll).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						h.view.style(s.group).children(
							h.text.style(s.title).prop("role", "heading").children(list.title),
							h.text.style(s.meta).children(`${items.filter((i) => i.status === "done").length} of ${items.length} done`),
						),
						ListFill(h, {
							key: `fill-${h.props.id}`,
							props: { conversation: h.props.id, items, people: people.map((p) => ({ id: p.id, name: p.name })) },
							onEmit: { ChangedList: () => ChannelToolsMessage.ChangedListByAi() },
						}),
						...groupByStatus(items).map(({ status, items: group }) => h.view.key(status).style(s.group).children(
							h.view.style(s.groupHead).children(
								Badge(h, { label: statusLabel[status], tone: statusTone[status], size: "sm" }),
								h.text.style(s.groupCount).children(String(group.length)),
							),
							group.length === 0 ? h.text.style(s.empty).children("Nothing here") : null,
							...group.map(row),
						)),
						h.view.style(s.add).children(
							h.view.style(s.addField).children(TextField(h, {
								label: "Add an item", placeholder: "What needs doing?", value: model.adding, returnKey: "done", testID: "new-item",
								onChange: (text) => ChannelToolsMessage.ChangedNewItem({ text }), onSubmit: ChannelToolsMessage.SubmittedNewItem(),
							})),
							Button(h, { label: "Add", disabled: model.adding.trim() === "", onPress: ChannelToolsMessage.SubmittedNewItem(), testID: "add-item" }),
						),
					)
				},
			}),
		)
	},
})

const itemsOf = (mine: ReadonlyArray<ListItem> | null, tools: AsyncResult.AsyncResult<{ readonly list: { readonly items: ReadonlyArray<ListItem> } | null }, unknown>): ReadonlyArray<ListItem> =>
	mine ?? (AsyncResult.isSuccess(tools) ? tools.value.list?.items ?? [] : [])
