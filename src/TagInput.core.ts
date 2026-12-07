import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatCount } from "./domain/Format.ts"

// What a tag input is, on any host: its props, the change it asks for, and the rules a new tag
// meets (no duplicates, the most allowed, an address's shape). The browser's view is TagInput.ts,
// the phone's native/TagInput.ts.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/** The tags a typed or pasted text asks for: split on commas, semicolons and new lines, trimmed. */
export const splitTags = (text: string): ReadonlyArray<string> =>
	text.split(/[,;\n\r\t]+/u).map((t) => t.trim()).filter((t) => t !== "")

export const TagInputProps = /* @__PURE__ */ Schema.Struct({
	/** What the tags are: "Labels", "Invite by email". */
	label: Schema.String,
	/** The tags so far. The caller keeps them and stores what `RequestedChange` asks for. */
	tags: Schema.Array(Schema.String),
	/** Tags to offer as you type: the labels a workspace already has, the people you work with. */
	suggestions: Schema.optional(Schema.Array(Schema.String)),
	/** Only suggestions can be added, not new text: a fixed set of labels. */
	suggestionsOnly: Schema.optional(Schema.Boolean),
	/** `email` checks each tag is an address and opens the email keyboard on a phone. */
	kind: Schema.optional(Schema.Literals(["text", "email"])),
	/** The most tags allowed. */
	max: Schema.optional(Schema.Number),
	placeholder: Schema.optional(Schema.String),
	/** A line under the field. */
	description: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
	/** Submits each tag under this form field name. */
	name: Schema.optional(Schema.String),
})
export type TagInputProps = typeof TagInputProps.Type

export const TagInputEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The tags asked for, all of them: store them and pass them back as `tags`. */
	RequestedChange: { tags: Schema.Array(Schema.String) },
})

export const CREATE = "\u0000create:"

/** The rows the list shows for `text`: what you typed first, so Enter adds it; an exact suggestion takes its place. */
export const shownOf = (props: TagInputProps, text: string) => {
	const typed = text.trim()
	const suggestions = (props.suggestions ?? []).filter((s) => !props.tags.some((t) => t.toLowerCase() === s.toLowerCase()))
	const matches = typed === "" ? suggestions : suggestions.filter((s) => s.toLowerCase().includes(typed.toLowerCase()))
	const exact = matches.find((s) => s.toLowerCase() === typed.toLowerCase())
	const canCreate = typed !== "" && exact === undefined && props.suggestionsOnly !== true && !props.tags.some((t) => t.toLowerCase() === typed.toLowerCase())
	const createItem = canCreate ? [{ value: CREATE + typed, label: typed }] : []
	return [...createItem, ...(exact === undefined ? matches : [exact, ...matches.filter((s) => s !== exact)]).map((s) => ({ value: s, label: s }))]
}

/** The tags `candidates` add to `tags`, and why any were refused. */
export const admit = (props: TagInputProps, tags: ReadonlyArray<string>, candidates: ReadonlyArray<string>) => {
	const next = [...tags]
	const refused: Array<string> = []
	let full = false
	for (const candidate of candidates) {
		const tag = candidate.trim()
		if (tag === "") continue
		if (next.some((t) => t.toLowerCase() === tag.toLowerCase())) {
			refused.push(`“${tag}” is already added.`)
			continue
		}
		if (props.kind === "email" && !EMAIL.test(tag)) {
			refused.push(`“${tag}” isn't an email address.`)
			continue
		}
		if (props.suggestionsOnly === true && !(props.suggestions ?? []).includes(tag)) {
			refused.push(`“${tag}” isn't one of the choices.`)
			continue
		}
		if (props.max !== undefined && next.length >= props.max) {
			full = true
			continue
		}
		next.push(tag)
	}
	const error = full ? `Up to ${formatCount(props.max ?? 0, "tag")}.` : refused.length === 1 ? refused[0]! : refused.length > 1 ? `${refused.length} weren't added: ${refused[0]!}` : null
	return { tags: next, error }
}


/**
 * Adding `candidates`, typed, pasted or picked: the change to ask for, or undefined when none was
 * added, and why any were refused. Each host clears its text when there's a change.
 */
export const adding = (props: TagInputProps, candidates: ReadonlyArray<string>) => {
	const { tags, error } = admit(props, props.tags, candidates)
	return { error, change: tags.length === props.tags.length ? undefined : TagInputEvents.RequestedChange({ tags }) }
}

/** The text up to the last comma, semicolon or new line goes in as tags; typing goes on after it. */
export const splitTyped = (text: string) => {
	const parts = text.split(/[,;\n]/u)
	return { done: splitTags(parts.slice(0, -1).join(",")), rest: (parts.at(-1) ?? "").trimStart() }
}

/** A picked row: a suggestion, or the "Add" row for the typed text. */
export const pickedTag = (value: string) => (value.startsWith(CREATE) ? value.slice(CREATE.length) : value)
