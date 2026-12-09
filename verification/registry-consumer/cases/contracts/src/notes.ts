import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button } from "./ui/uicontext/components/Button.ts"
import { Block, paragraph, plainText } from "./ui/uicontext/components/Blocks.ts"
import { Editor, EditorChangeToken } from "./ui/uicontext/components/Editor.ts"

const Save = Schema.Struct({ blocks: Schema.Array(Block), change: EditorChangeToken })
const Message = UiSchema.TaggedEnum({
	Edited: { blocks: Schema.Array(Block), change: Schema.optional(EditorChangeToken) },
	Restored: {},
	DeliveredSave: {},
})

const sameEdit = (a: typeof EditorChangeToken.Type | null, b: typeof EditorChangeToken.Type) =>
	a?.revision === b.revision && a.session === b.session && a.sequence === b.sequence

export const Notes = Html.component({
	name: "ControlledNotes",
	model: Schema.Struct({
		blocks: Schema.Array(Block),
		revision: Schema.Int,
		acknowledged: Schema.NullOr(EditorChangeToken),
		pending: Schema.NullOr(Save),
		status: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({
		blocks: [paragraph("note", "Starting note")],
		revision: 0,
		acknowledged: null,
		pending: null,
		status: "",
	}),
	update: {
		Edited: ($, { blocks, change }) => {
			if (change === undefined) {
				return $.evolve({
					blocks,
					revision: (revision) => revision + 1,
					acknowledged: null,
					pending: null,
				})
			}
			if (change.revision !== $.model.revision) return $.model
			return $.evolve({ blocks, acknowledged: change, pending: { blocks, change }, status: "Draft ready to save." })
		},
		Restored: ($) => $.evolve({
			blocks: [paragraph("note", "Restored note")],
			revision: (revision) => revision + 1,
			acknowledged: null,
			status: "Revision restored.",
		}),
		DeliveredSave: ($) => {
			const { pending, acknowledged } = $.model
			if (pending === null) return $.model
			return sameEdit(acknowledged, pending.change)
				? $.evolve({ blocks: pending.blocks, pending: null, status: "Draft saved." })
				: $.evolve({ pending: null, status: "Earlier save ignored." })
		},
	},
	view: (h, { blocks, revision, acknowledged, pending, status }) =>
		h.section.attrs({ "aria-labelledby": "notes-heading", class: "contract-notes" }).children(
			h.h2.attr("id", "notes-heading").children("Editable notes"),
			Editor(h, {
				key: "notes",
				props: {
					id: "notes",
					label: "Notes",
					blocks,
					sync: { revision, acknowledged: acknowledged ?? undefined },
				},
				onEmit: {
					RequestedChange: ({ blocks, change }) => Message.Edited({ blocks, change }),
					RequestedPickCommand: () => undefined,
					RequestedQueryMention: () => undefined,
					RequestedAction: () => undefined,
					RequestedOpenLink: () => undefined,
					RequestedOpenMention: () => undefined,
					RequestedOpenComment: () => undefined,
					RequestedMoveBlocks: () => undefined,
					RequestedCancelUpload: () => undefined,
					RequestedRetryUpload: () => undefined,
					RequestedPressButton: () => undefined,
					RequestedUpload: () => undefined,
					Blurred: () => undefined,
				},
			}),
			h.div.attr("class", "contract-actions").children(
				Button(h, { emphasis: "outline" }).on("click", Message.Restored()).children("Restore revision"),
				Button(h, { emphasis: "outline" }).disabled(pending === null)
					.on("click", Message.DeliveredSave()).children("Deliver save response"),
			),
			h.output.attr("aria-label", "App-owned note").children(blocks.map((block) => plainText(block.content)).join("\n")),
			h.p.attr("role", "status").children(status),
		),
})
