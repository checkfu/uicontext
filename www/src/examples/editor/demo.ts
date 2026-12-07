import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Block, insertDatabase, makeBlock, mentionRef, Range } from "../../../../src/Blocks.ts"
import { Editor, EditorComment, type MentionOption } from "../../../../src/Editor.ts"
import { InlineDatabase } from "../../../../src/InlineDatabase.ts"
import { PageTitle } from "../../../../src/PageTitle.ts"
import { Item, Value, type Property } from "../../../../src/Property.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

// A product spec: a title with an icon, a cover and its properties, then blocks with handles, a
// database of tasks inside the page, mentions and comments on the text. Hover a block for its
// handle, press Escape to choose blocks, and type `/` to insert anything.

const styles = stylex.create({
	page: { inlineSize: "100%", paddingBlockEnd: `calc(2 * ${space.xxl})` },
	column: { boxSizing: "border-box", maxInlineSize: 832, marginInline: "auto", paddingInline: { default: 56, "@media (max-width: 639px)": 16 } },
	grid: (height: string) => ({ blockSize: height }),
})

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "review", label: "In review", tone: "orange" }, { value: "approved", label: "Approved", tone: "green" }] },
	{ key: "owner", label: "Owner", kind: "person", options: [{ value: "maya", label: "Maya Chen" }, { value: "ana", label: "Ana Ruiz" }] },
	{ key: "target", label: "Target date", kind: "date" },
]
const taskFields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Not started", tone: "gray" }, { value: "doing", label: "In progress", tone: "blue" }, { value: "done", label: "Done", tone: "green" }] },
	{ key: "owner", label: "Owner", kind: "person", options: [{ value: "maya", label: "Maya Chen" }, { value: "ana", label: "Ana Ruiz" }, { value: "theo", label: "Theo Robinson" }] },
]

const people: ReadonlyArray<MentionOption> = [
	{ kind: "person", id: "ana", label: "Ana Ruiz", detail: "ana@example.com" },
	{ kind: "person", id: "theo", label: "Theo Robinson", detail: "theo@example.com" },
	{ kind: "page", id: "research", label: "Research notes", icon: "🧪", detail: "Product / Research notes" },
	{ kind: "page", id: "roadmap", label: "Roadmap 2027", icon: "🧭", detail: "Product / Roadmap 2027" },
]

const text = (value: string) => ({ text: value })
const blocks: ReadonlyArray<Block> = [
	makeBlock("intro", "callout", [text("Comments are open until Friday. Hover a block for its handle, or press Esc to choose blocks.")], { color: "yellow" }),
	makeBlock("h1", "heading1", [text("Problem")]),
	makeBlock("p1", "paragraph", [text("Teams write a spec in one place and track the work in another, so the two drift apart within a week.")]),
	makeBlock("h2", "heading1", [text("Goals")]),
	makeBlock("g1", "bulleted", [text("One page holds the why, the plan and the live task list.")]),
	makeBlock("g2", "bulleted", [text("Comments sit on the sentence they're about.")]),
	makeBlock("tasks", "database", [], { embed: { kind: "database", id: "tasks", title: "Launch tasks" } }),
	makeBlock("q1", "todo", [text("Confirm search rules with "), { text: "Ana Ruiz", mention: mentionRef("person", "ana", "Ana Ruiz") }, text(".")], { checked: false }),
	makeBlock("q2", "paragraph", [text("Background is in "), { text: "Research notes", mention: mentionRef("page", "research", "Research notes", "#research", "🧪") }, text(".")]),
]

const tasksSeed: ReadonlyArray<Item> = [
	{ id: "t1", title: "Block handles", values: { status: "done", owner: "theo" } },
	{ id: "t2", title: "Comments on text", values: { status: "doing", owner: "ana" } },
	{ id: "t3", title: "Inline databases", values: { status: "todo", owner: "maya" } },
]

const Message = UiSchema.TaggedEnum({
	EditedTitle: { title: Schema.String },
	PickedIcon: { icon: Schema.NullOr(Schema.String) },
	PickedCover: { cover: Schema.NullOr(Schema.String) },
	EditedBody: { blocks: Schema.Array(Block) },
	PickedCommand: { command: Schema.String, block: Schema.String },
	CommentedOn: { range: Range },
	OpenedComment: { comment: Schema.String },
	PickedView: { view: Schema.String },
	AddedTask: {},
	EditedTask: { item: Schema.String, key: Schema.String, value: Value },
})

export const SpecPage = Html.component({
	name: "SpecPage",
	model: Schema.Struct({
		title: Schema.String,
		icon: Schema.NullOr(Schema.String),
		cover: Schema.NullOr(Schema.String),
		blocks: Schema.Array(Block),
		comments: Schema.Array(EditorComment),
		active: Schema.NullOr(Schema.String),
		view: Schema.String,
		tasks: Schema.Array(Item),
	}),
	message: Message,
}).make({
	init: () => ({
		title: "Shared docs spec",
		icon: "📝",
		cover: "gradient:dusk",
		blocks,
		comments: [{ id: "c1", range: { anchor: { block: "p1", offset: 74 }, focus: { block: "p1", offset: 99 } }, count: 2 }],
		active: null,
		view: "all",
		tasks: tasksSeed,
	}),
	update: {
		EditedTitle: ($, { title }) => $.evolve({ title }),
		PickedIcon: ($, { icon }) => $.evolve({ icon }),
		PickedCover: ($, { cover }) => $.evolve({ cover }),
		EditedBody: ($, { blocks }) => $.evolve({ blocks }),
		// "/database" puts a database where the `/` was; the app makes the collection
		PickedCommand: ($, { command, block }) =>
			command === "database" ? $.evolve({ blocks: (b) => insertDatabase(b, block, { kind: "database", id: "tasks", title: "Launch tasks" }).blocks }) : $.model,
		CommentedOn: ($, { range }) => {
			const id = `c${$.model.comments.length + 1}`
			return $.evolve({ comments: (c) => [...c, { id, range, count: 1 }], active: id })
		},
		OpenedComment: ($, { comment }) => $.evolve({ active: $.model.active === comment ? null : comment }),
		PickedView: ($, { view }) => $.evolve({ view }),
		AddedTask: ($) => $.evolve({ tasks: (t) => [...t, { id: `t${t.length + 1}`, title: "New task", values: { status: "todo" } }] }),
		EditedTask: ($, { item, key, value }) =>
			$.evolve({
				tasks: (t) => t.map((i) => (i.id !== item ? i : key === "title" ? { ...i, title: String(value) } : { ...i, values: { ...i.values, [key]: value } })),
			}),
	},
	view: (h, model) => {
		const tasks = model.view === "mine" ? model.tasks.filter((t) => t.values["owner"] === "maya") : model.tasks
		return h.article.attrs(sx(styles.page)).children(
			PageTitle(h, {
				props: {
					id: "spec",
					title: model.title,
					icon: model.icon,
					cover: model.cover,
					body: "spec-body",
					record: { fields, item: { id: "spec", title: model.title, values: { status: "review", owner: "maya", target: "2027-01-14" } } },
				},
				onEmit: {
					RequestedTitle: ({ title }) => Message.EditedTitle({ title }),
					RequestedIcon: ({ icon }) => Message.PickedIcon({ icon }),
					RequestedCover: ({ cover }) => Message.PickedCover({ cover }),
				},
			}),
			h.div.attrs(sx(styles.column)).children(
				Editor(h, {
					props: {
						id: "spec-body",
						pageTitle: "spec",
						label: "Spec",
						blocks: model.blocks,
						mentions: true,
						mentionOptions: people,
						commands: [{ id: "database", label: "Database", description: "Records inside the page.", group: "Databases", glyph: "▦" }],
						actions: [{ id: "comment", label: "Comment" }],
						comments: model.comments,
						activeComment: model.active,
						blockLink: "https://example.com/spec",
					},
					onEmit: only({
						RequestedChange: ({ blocks }) => Message.EditedBody({ blocks }),
						RequestedPickCommand: ({ command, block }) => Message.PickedCommand({ command, block }),
						RequestedAction: ({ action, range }) => (action === "comment" ? Message.CommentedOn({ range }) : undefined),
						RequestedOpenComment: ({ comment }) => Message.OpenedComment({ comment }),
					}),
					slots: {
						databases: model.blocks
							.filter((b) => b.type === "database")
							.map((b) =>
								InlineDatabase(h, {
									key: b.id,
									props: {
										block: b.id,
										title: "Launch tasks",
										views: [{ id: "all", label: "All tasks", layout: "table" }, { id: "mine", label: "My tasks", layout: "list" }],
										view: model.view,
										count: tasks.length,
										create: "New task",
									},
									onEmit: only({
										RequestedView: ({ view }) => Message.PickedView({ view }),
										RequestedCreate: () => Message.AddedTask(),
									}),
									slots: {
										view: h.div
											.attrs(sx(styles.grid(`${(tasks.length + 1) * 37 + 46}px`)))
											.children(
												DataGrid(h, {
													key: `${b.id}:${model.view}`,
													props: { label: "Launch tasks", records: tasks, fields: taskFields, title: { label: "Task", width: 260 }, selectable: false, rowHeight: 37 },
													onEmit: only({
														RequestedEdit: ({ item, key, value }) => Message.EditedTask({ item, key, value }),
														RequestedCreate: () => Message.AddedTask(),
													}),
												}),
											),
									},
								}),
							),
					},
				}),
			),
		)
	},
})

export const example = { title: "A spec page", uses: "inline-database page-title fields data-grid" }
