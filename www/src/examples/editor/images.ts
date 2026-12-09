import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Block, makeBlock, storedImage } from "../../../../src/Blocks.ts"
import { Editor } from "../../../../src/Editor.ts"
import { sx } from "../../../../src/Sx.ts"
import { only } from "../../../../src/Emit.ts"

// Paste a screenshot, drop a picture, or type `/image`. The block shows the picture at once from a
// local preview; the app stores the file and sends the block back with its address. Type under the
// picture for its caption. A code block's language is in its corner.

const styles = stylex.create({ frame: { inlineSize: "min(680px, 100%)" } })

const text = (value: string) => ({ text: value })
const chart =
	"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 640 280'><rect width='640' height='280' fill='%23f4f4f5'/><g fill='%236366f1'><rect x='60' y='170' width='60' height='80' rx='6'/><rect x='160' y='130' width='60' height='120' rx='6'/><rect x='260' y='110' width='60' height='140' rx='6'/><rect x='360' y='70' width='60' height='180' rx='6'/><rect x='460' y='40' width='60' height='210' rx='6'/></g></svg>"

const Message = UiSchema.TaggedEnum({
	EditedNotes: { blocks: Schema.Array(Block) },
	RequestedUpload: { block: Schema.String, preview: Schema.String },
	SucceededUpload: { block: Schema.String, src: Schema.String },
})

// stands in for the app's upload: it would fetch the file from `preview` and store it
const Upload = Command.make("Example.Upload", { args: { block: Schema.String, preview: Schema.String } }, ({ block, preview }) =>
	Effect.sleep("1200 millis").pipe(Effect.as(Message.SucceededUpload({ block, src: preview }))),
)

export const ReleaseNotes = Html.component({
	name: "ReleaseNotesEditor",
	model: Schema.Struct({ blocks: Schema.Array(Block) }),
	message: Message,
}).make({
	init: () => ({
		blocks: [
			makeBlock("i1", "heading2", [text("Weekly signups")]),
			makeBlock("i2", "paragraph", [text("Signups grew every week after the new onboarding shipped.")]),
			makeBlock("i3", "image", [text("Signups per week, March")], { image: { src: chart, alt: "Bar chart rising each week", width: 640, height: 280 } }),
			makeBlock("i4", "code", [text("select week, count(*) from signups group by week")], { language: "sql" }),
			makeBlock("i5", "paragraph", []),
		],
	}),
	update: {
		EditedNotes: ($, { blocks }) => $.evolve({ blocks }),
		RequestedUpload: ($, { block, preview }) => $.run(Upload.make({ block, preview })),
		// the stored picture replaces the preview; `uploading` comes off
		SucceededUpload: ($, { block, src }) =>
			$.evolve({ blocks: (blocks) => storedImage(blocks, block, src) }),
	},
	view: (h, { blocks }) =>
		h.div.attrs(sx(styles.frame)).children(
			Editor(h, {
				props: { id: "release-notes", agentId: "editor:release-notes", label: "Release notes", blocks },
				onEmit: only({
					RequestedChange: ({ blocks }) => Message.EditedNotes({ blocks }),
					RequestedUpload: ({ block, preview }) => Message.RequestedUpload({ block, preview }),
				}),
			}),
		),
})

export const example = {
	title: "Images and code",
	description: "Paste or drop a picture and the app uploads it through `RequestedUpload`; captions sit under pictures, and code blocks pick a language.",
	order: 2,
}
