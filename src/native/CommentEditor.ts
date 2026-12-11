import * as Native from "@effect/ui-native/Native"
import { CommentEditorLogic, CommentEditorMessage, commentBlockTypes, mentionOptionsOf } from "../CommentEditor.core.ts"
import { only } from "../Emit.ts"
import { Editor } from "./Editor.ts"
import { themed, themeOf } from "./Theme.ts"

// The box a comment is written in, on a phone: the kit's Editor, compact, inside a field's frame.
// Comments loads this module with its first box (Component.lazy), so a screen with comments doesn't
// wait for the editor; ../CommentEditor.core.ts has the rules.

export { CommentEditorEvents, CommentEditorProps } from "../CommentEditor.core.ts"

// the plain box's frame (Comments' field), so nothing moves when this one takes its place
const styles = themed((t) => ({
	field: {
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.xs,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
	},
	bare: { backgroundColor: "transparent", minHeight: 96, paddingHorizontal: 0, paddingVertical: 0, borderWidth: 0 },
} as const))

export const CommentEditor = Native.component(CommentEditorLogic).make({
	view: (h, model) =>
		h.view.style(h.props.bare === true ? { ...styles(themeOf(h)).field, ...styles(themeOf(h)).bare } : styles(themeOf(h)).field).children(
			Editor(h, {
				key: "editor",
				props: {
					id: h.props.id,
					label: h.props.label,
					blocks: model.blocks,
					density: "compact",
					blockTypes: [...commentBlockTypes],
					mentions: true,
					mentionOptions: [...mentionOptionsOf(h.props.mentionables ?? [])],
					...(h.props.placeholder === undefined ? {} : { placeholder: h.props.placeholder, emptyPlaceholder: h.props.placeholder }),
				},
				onEmit: only({ RequestedChange: ({ blocks }) => CommentEditorMessage.EditedBlocks({ blocks }) }),
			}),
		),
})
