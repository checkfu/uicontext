import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The code block's state with no view: which tab is showing and whether a long file is open. The
// browser draws it in ./CodeBlock.ts and a phone in ./native/CodeBlock.ts.

/** One version of the code: a platform, a package manager, a language. */
export const CodeBlockTab = /* @__PURE__ */ Schema.Struct({
	/** the tab's name, which also picks it: "macOS", "Windows", "bun" */
	label: Schema.String,
	code: Schema.String,
	/** this tab's language when it differs from the block's: "sh" for one, "text" for another */
	language: Schema.optional(Schema.String),
})
export type CodeBlockTab = typeof CodeBlockTab.Type

export const CodeBlockProps = /* @__PURE__ */ Schema.Struct({
	/** the code; with `tabs`, each tab has its own and this is ignored */
	code: Schema.optional(Schema.String),
	/** "ts", "tsx", "js", "json", "sh" or "text"; "ts" by default */
	language: Schema.optional(Schema.String),
	/** a file name over the code, which also names it for screen readers and the Copy button */
	filename: Schema.optional(Schema.String),
	/** numbers in the margin, for a whole file */
	lineNumbers: Schema.optional(Schema.Boolean),
	/** lines to mark, counted from 1: the ones a step talks about */
	highlight: Schema.optional(Schema.Array(Schema.Number)),
	/** wrap long lines instead of scrolling sideways */
	wrap: Schema.optional(Schema.Boolean),
	/** lines shown before the rest folds behind "Show all"; 0 never folds, 24 by default */
	fold: Schema.optional(Schema.Number),
	/** versions of the same code, one tab each: the command for each platform. Copy takes the one showing. */
	tabs: Schema.optional(Schema.Array(CodeBlockTab)),
	/**
	 * The label of the tab to show. Given, the page keeps it: a pick only emits `PickedTab`, so every
	 * block on the page can follow one choice. Left out, the block keeps its own pick.
	 */
	tab: Schema.optional(Schema.String),
})
export type CodeBlockProps = typeof CodeBlockProps.Type

export const CodeBlockMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedShowAll: {},
	ClickedShowLess: {},
	PickedTab: { label: Schema.String },
})

export const CodeBlockEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person picked the tab `label`: a place to remember it, or to switch the page's other blocks */
	PickedTab: { label: Schema.String },
})

/** The code that shows now: the current tab's, or the block's own. */
export const shownCode = (props: CodeBlockProps, picked: string | null) => {
	const tabs = props.tabs ?? []
	const wanted = props.tab ?? picked
	const tab = tabs.find((t) => t.label === wanted) ?? tabs[0]
	return {
		code: tab?.code ?? props.code ?? "",
		language: tab?.language ?? props.language ?? "ts",
		tab: tab?.label ?? null,
	}
}

const CodeBlockDefinition = /* @__PURE__ */ Component.define({
	name: "CodeBlock",
	props: CodeBlockProps,
	model: Schema.Struct({ expanded: Schema.Boolean, tab: Schema.NullOr(Schema.String) }),
	message: CodeBlockMessage,
	events: CodeBlockEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/**
 * Shows all of a long file or folds it again, and switches tabs. Hosts finish it with
 * `Html.component(CodeBlockLogic)` or `Native.component(CodeBlockLogic)`.
 */
export const CodeBlockLogic = /* @__PURE__ */ CodeBlockDefinition.logic({
	init: () => ({ expanded: false, tab: null }),
	update: ($, message) =>
		CodeBlockMessage.match(message, {
			ClickedShowAll: () => $.evolve({ expanded: true }),
			ClickedShowLess: () => $.evolve({ expanded: false }),
			PickedTab: ({ label }) =>
				label === shownCode($.props, $.model.tab).tab ? $.model
					: $.props.tab !== undefined ? $.emit(CodeBlockEvents.PickedTab({ label }))
						: $.evolve({ tab: label }).emit(CodeBlockEvents.PickedTab({ label })),
		}),
})
