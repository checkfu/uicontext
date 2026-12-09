import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Block, fromMarkdown, toMarkdown } from "../../../src/Blocks.ts"
import { Editor, EditorChangeToken, type MentionOption } from "../../../src/Editor.ts"
import { BlocksView } from "../../../src/EditorBlocks.ts"
import { sx } from "../../../src/Sx.ts"
import { color, corner, font, space, family } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { only } from "../../../src/Emit.ts"

// A document with every block type, mentions, the app's own `/` commands and a toolbar action; a
// compact editor as a description field would use it; and the same blocks read-only.

const people: ReadonlyArray<MentionOption> = [
	{ kind: "person", id: "u1", label: "Ana Ruiz", detail: "ana@example.com" },
	{ kind: "person", id: "u2", label: "Ben Ito", detail: "ben@example.com" },
	{ kind: "agent", id: "a1", label: "Research agent", detail: "Agent" },
	{ kind: "page", id: "p1", label: "Launch plan", detail: "Projects / Launch plan", href: "#launch-plan" },
	{ kind: "page", id: "p2", label: "Pricing notes", detail: "Projects / Pricing notes", href: "#pricing" },
]

const seed = fromMarkdown(
	[
		"# Launch plan",
		"",
		"We ship the **new editor** on _Thursday_. Type `/` for blocks, or select text for the toolbar.",
		"",
		"## This week",
		"",
		"- [x] Draft the announcement",
		"- [ ] Review the pricing page",
		"- Rollout",
		"  - Internal first",
		"  - Then everyone",
		"1. Freeze",
		"2. Ship",
		"",
		"> Good writing is calm writing.",
		"",
		"```ts",
		"const ready = checks.every((c) => c.passed)",
		"```",
		"",
		"---",
		"",
		"Questions go to the [launch channel](https://example.com).",
	].join("\n"),
)

const Message = UiSchema.TaggedEnum({
	EditedDoc: { blocks: Schema.Array(Block), change: Schema.optional(EditorChangeToken) },
	SettledDoc: { blocks: Schema.Array(Block), change: EditorChangeToken },
	EditedNote: { blocks: Schema.Array(Block) },
	QueriedMention: { query: Schema.String },
	ClickedReset: {},
})

const SaveDoc = Command.make("EditorGallery.SaveDoc", {
	args: { blocks: Schema.Array(Block), change: EditorChangeToken },
}, ({ blocks, change }) => Effect.sleep("250 millis").pipe(Effect.as(Message.SettledDoc({ blocks, change }))))

const styles = stylex.create({
	page: {
		maxWidth: 720,
		paddingBlock: space.xxl,
		paddingInline: "48px",
		borderRadius: corner.card,
		backgroundColor: color.panel,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
	},
	field: {
		maxWidth: 560,
		padding: space.lg,
		borderRadius: corner.control,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		backgroundColor: color.panel,
	},
	markdown: {
		margin: 0,
		maxHeight: 160,
		overflow: "auto",
		overscrollBehavior: "contain",
		padding: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		fontFamily: family.mono,
		fontSize: font.xs,
		color: color.muted,
		whiteSpace: "pre-wrap",
	},
})

export const EditorSection = Html.component({
	name: "EditorSection",
	model: Schema.Struct({
		doc: Schema.Array(Block),
		note: Schema.Array(Block),
		query: Schema.String,
		revision: Schema.Int,
		acknowledged: Schema.NullOr(EditorChangeToken),
	}),
	message: Message,
}).make({
	init: () => ({ doc: seed, note: [], query: "", revision: 0, acknowledged: null }),
	update: {
		EditedDoc: ($, { blocks, change }) => {
			if (change === undefined) return $.evolve({ doc: blocks, revision: (previous) => previous + 1, acknowledged: null })
			if (change.revision !== $.model.revision) return $.model
			return $.evolve({ doc: blocks, acknowledged: change }).run(SaveDoc.make({ blocks, change }))
		},
		SettledDoc: ($, { blocks, change }) => {
			const current = $.model.acknowledged
			return current?.revision === change.revision && current.session === change.session && current.sequence === change.sequence
				? $.evolve({ doc: blocks })
				: $.model
		},
		EditedNote: ($, { blocks }) => $.evolve({ note: blocks }),
		QueriedMention: ($, { query }) => $.evolve({ query }),
		ClickedReset: ($) => $.evolve({ doc: seed, note: [], revision: (previous) => previous + 1, acknowledged: null }),
	},
	view: (h, model) => {
		const q = model.query.toLowerCase()
		const options = people.filter((p) => p.label.toLowerCase().includes(q))
		const silent = {
			RequestedPickCommand: () => undefined,
			RequestedAction: () => undefined,
			RequestedOpenLink: () => undefined,
			RequestedOpenMention: () => undefined,
			RequestedOpenComment: () => undefined,
			Blurred: () => undefined,
			RequestedUpload: () => undefined,
			RequestedPressButton: () => undefined,
			RequestedMoveBlocks: () => undefined,
			RequestedCancelUpload: () => undefined,
			RequestedRetryUpload: () => undefined,
		}
		return Section(h, {
			title: "Block editor",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					h.div.attrs(sx(styles.page)).children(
						Editor(h, {
							key: "doc",
							props: {
								id: "gallery-doc",
								label: "Page content",
								blocks: model.doc,
								sync: { revision: model.revision, acknowledged: model.acknowledged ?? undefined },
								mentions: true,
								mentionOptions: options,
								commands: [
									{
										id: "ai-continue",
										label: "Continue writing",
										description: "AI writes the next paragraph.",
										group: "AI",
										agent: true,
										keywords: ["ai", "write"],
									},
									{
										id: "ai-summary",
										label: "Summarize",
										description: "AI sums up the page so far.",
										group: "AI",
										agent: true,
										keywords: ["ai", "tldr"],
									},
								],
								actions: [
									{ id: "ask-ai", label: "Ask AI", agent: true, icon: "spark" },
									{ id: "comment", label: "Comment", icon: "chat" },
									{ id: "share", label: "Share quote", consequential: true },
								],
							},
							onEmit: {
								...silent,
								RequestedChange: ({ blocks, change }) => Message.EditedDoc({ blocks, change }),
								RequestedQueryMention: ({ query }) => Message.QueriedMention({ query }),
							},
						}),
					),
					h.span.attrs(sx(gallery.label)).children("Compact"),
					h.div.attrs(sx(styles.field)).children(
						Editor(h, {
							key: "note",
							props: {
								id: "gallery-note",
								label: "Description",
								blocks: model.note,
								density: "compact",
								emptyPlaceholder: "Add a description…",
								blockTypes: ["paragraph", "heading2", "heading3", "bulleted", "numbered", "todo", "quote", "code"],
							},
							onEmit: only({
								...silent,
								RequestedChange: ({ blocks }) => Message.EditedNote({ blocks }),
							}),
						}),
					),
					h.span.attrs(sx(gallery.label)).children("Read-only"),
					h.div.attrs(sx(styles.field)).children(BlocksView(h, { blocks: model.doc.slice(0, 4), density: "compact" })),
					h.span.attrs(sx(gallery.label)).children("Markdown"),
					h.pre.attrs(sx(styles.markdown)).children(toMarkdown(model.doc)),
					h.div
						.attrs(sx(gallery.row))
						.children(h.button.attrs({ type: "button" }).on("click", Message.ClickedReset()).children("Reset")),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
