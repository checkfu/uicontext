import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { RecordFile, RecordFiles } from "../../../../src/RecordFiles.ts"

const Message = UiSchema.TaggedEnum({
	Added: { request: Schema.String, files: Schema.Array(RecordFile) },
	Removed: { request: Schema.String, file: Schema.String },
})

// your app uploads and stores the files and answers each request through `outcome`
export const IssueFiles = (h: Html.H<typeof Message.Type>, files: ReadonlyArray<RecordFile>, outcome: Outcome | null) =>
	RecordFiles(h, {
		key: "files",
		props: { id: "ENG-42", files, can: ["add", "remove"], outcome },
		onEmit: {
			RequestedAdd: ({ request, files: added }) => Message.Added({ request, files: added }),
			RequestedRemove: ({ request, file }) => Message.Removed({ request, file }),
		},
	})
