import type * as Native from "@effect/ui-native/Native"
import type { Block } from "../../../Blocks.ts"
import { Editor } from "../../../native/Editor.ts"
import { only } from "../../../Emit.ts"
import { issueOfHref, linkIssueRefs, mentionOptionsOf, richBlockTypes } from "../rich-text.ts"

// The tracker's editor on a phone: the kit's Editor with what every place that holds rich text here
// shares (../rich-text.ts). A page gives the blocks it keeps, who and which issues `@` offers, and
// the messages for a change, a blur and an issue opened from the text. ../components/RichEditor.ts is the
// browser's.

export interface RichEditorOptions<M> {
	readonly key: string
	/** unique on the page */
	readonly id: string
	readonly label: string
	readonly blocks: ReadonlyArray<Block>
	readonly people: ReadonlyArray<{ readonly id: string; readonly name: string }>
	readonly issues?: ReadonlyArray<{ readonly id: string; readonly title: string }>
	/** the teams' keys: a key typed into the text ("WEB-12") links to its issue */
	readonly teamKeys: ReadonlyArray<string>
	readonly onChange: (blocks: ReadonlyArray<Block>) => M
	readonly onBlur?: () => M
	/** an issue's key was opened from the text */
	readonly onOpenIssue?: (id: string) => M
	readonly readOnly?: boolean
	readonly density?: "comfortable" | "compact"
	readonly placeholder?: string
	readonly emptyPlaceholder?: string
}

export const RichEditor = <M>(h: Native.H<M>, options: RichEditorOptions<M>) => {
	const open = (href: string | undefined) => {
		const id = href === undefined ? null : issueOfHref(href)
		return id === null || options.onOpenIssue === undefined ? undefined : options.onOpenIssue(id)
	}
	return Editor(h, {
		key: options.key,
		props: {
			id: options.id,
			label: options.label,
			blocks: options.blocks,
			blockTypes: [...richBlockTypes],
			mentions: true,
			mentionOptions: [...mentionOptionsOf(options.people, options.issues)],
			...(options.readOnly === undefined ? {} : { readOnly: options.readOnly }),
			...(options.density === undefined ? {} : { density: options.density }),
			...(options.placeholder === undefined ? {} : { placeholder: options.placeholder }),
			...(options.emptyPlaceholder === undefined ? {} : { emptyPlaceholder: options.emptyPlaceholder }),
		},
		onEmit: only({
			RequestedChange: ({ blocks }) => options.onChange(linkIssueRefs(blocks, options.teamKeys)),
			Blurred: () => options.onBlur?.(),
			RequestedOpenLink: ({ href }) => open(href),
			RequestedOpenMention: ({ mention }) => (mention.kind === "issue" ? open(mention.href) : undefined),
		}),
	})
}
