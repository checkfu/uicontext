// One name for each concept, so sibling pieces agree and agents can guess a name they haven't seen.
// The names follow Effect UI's own: its kit's Select, Menu and Calendar report `Picked`, its naming
// guide writes typing as `UpdatedTitle` and rules out `Set*`, and its view functions take
// `onChange` and `onPress`.
//
// test/naming.test.ts rejects every `not` in the kit, templates, examples, docs and tests, and
// test/agent-names.test.ts rejects them in every agent action. A line marked `@deprecated`, the
// alias kept for one release, is skipped.

export interface Naming {
	/** what the name is for */
	readonly concept: string
	/** the one name to use */
	readonly name: string
	/** where the sweep looks: source lines, or the agent actions every contract declares */
	readonly in: "source" | "actions"
	/** names that mean the same thing, each matched against a line or an action name */
	readonly not: ReadonlyArray<RegExp>
}

export const naming: ReadonlyArray<Naming> = [
	{
		concept: "a choice from a set of options: a message, an event or an agent action",
		name: "Picked<Thing>, and RequestedPick<Thing> for an event that asks",
		in: "source",
		not: [/\bChose(?:[A-Z]\w*)?\b/u, /\bRequestedChoose\w*/u],
	},
	{
		concept: "an event asking the parent to store a new value for the piece's value prop",
		name: "RequestedChange, carrying that prop: RequestedChange({ value }), RequestedChange({ tags })",
		in: "source",
		not: [/^\s+(RequestedSelected|RequestedTags|RequestedValue): [{(]/u],
	},
	{
		concept: "a view function's callback for a controlled prop",
		name: "onChange for its value, on<Prop>Change for another (onOpenChange, onStateChange, onToolChange)",
		in: "source",
		not: [/\breadonly onState\??:/u, /\breadonly onPick\??:/u],
	},
	{
		concept: "a view function's callback for an item chosen from a list, which isn't a value it holds",
		name: "onSelect",
		in: "source",
		not: [/\breadonly onPick\??:/u],
	},
	{
		concept: "a view function's callback for a button",
		name: "onPress, as Effect UI's Button takes",
		in: "source",
		not: [/\breadonly onClick\??:/u],
	},
	{
		concept: "a message: a fact about what happened, never an instruction",
		name: "<Verb><Thing> in the past tense: UpdatedFilter, PickedPriority, ToggledAway",
		in: "source",
		not: [/^\s+Set[A-Z]\w*: [{(S]/u],
	},
	{
		concept: "how tightly rows, cards, steps or text sit",
		name: `density: "comfortable" | "compact"`,
		in: "source",
		not: [/\breadonly dense\??:/u, /\bvariant\??: "page" \| "compact"/u],
	},
	{
		concept: "showing only an icon or glyph, its label kept as the accessible name",
		name: "iconOnly",
		in: "source",
		not: [/\breadonly compact\??: boolean/u, /^\s*compact: Schema\.optional\(Schema\.Boolean\)/u],
	},
	{
		concept: "leaving out a region a piece draws by default",
		name: "the region's prop set to false: sidebar: false, panelHeader: false",
		in: "source",
		not: [/\bwithout[A-Z]\w*\??:/u],
	},
	{
		concept: "the heading level of a piece's title",
		name: "headingLevel",
		in: "source",
		not: [/\breadonly level\?: [1-6] \|/u, /^\s*level: Schema\.optional\(Schema\.Literals\(\[[1-6]/u, /\breadonly heading\??: "h[1-6]"/u],
	},
	{
		concept: "the values a piece's switch offers for one of its props",
		name: "the prop's plural: views for view",
		in: "source",
		not: [/\b(?:allowed|available)Views\??:/u, /\bviewOptions\??:/u],
	},
	{
		concept: "an agent action",
		name: "Updated<Field> for typing, Picked<Thing> for a choice, Toggled<Thing> for on or off",
		in: "actions",
		not: [/^Chose/u, /^Changed/u, /^Set[A-Z]/u],
	},
]
