import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Glyph } from "./domain/Glyph.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The command menu's core: what it lists, how a query finds commands, and what each key or pick
// does. It runs on any host. The browser draws it in a modal dialog (./CommandMenu.ts), the terminal
// in a box (../tui/CommandMenu.ts) and a phone in a sheet (../native/CommandMenu.ts); each host maps its own keys onto these messages and
// adds what only it can do, such as moving focus or scrolling a row into view.

export const CommandItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** the heading it's listed under: "Issue", "Navigation" */
	group: Schema.optional(Schema.String),
	/** the command whose page it's on: "change-status" for each status */
	parent: Schema.optional(Schema.String),
	/** other words that find it: ["assign", "owner"] */
	keywords: Schema.optional(Schema.Array(Schema.String)),
	/** its shortcut, key by key: ["G", "I"] or ["⌘", "⇧", "C"]. The menu shows it; bind the keys with `pageKeys` (PageKeys.ts) */
	shortcut: Schema.optional(Schema.Array(Schema.String)),
	glyph: Schema.optional(Glyph),
	/** a quiet detail on the right: the current value, a count */
	hint: Schema.optional(Schema.String),
	/** why it can't run now: listed, dimmed, with the reason */
	disabled: Schema.optional(Schema.String),
	/** destructive: agents name it and the context, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
})
export type CommandItem = typeof CommandItem.Type

export const CommandMenuProps = /* @__PURE__ */ Schema.Struct({
	/** every command the menu can run or open, flat; a command with a `parent` lives on that command's page */
	commands: Schema.Array(CommandItem),
	/** the menu's accessible name */
	label: Schema.optional(Schema.String),
	/** the search field's placeholder */
	placeholder: Schema.optional(Schema.String),
	/** what the commands act on, shown above the input: "ENG-12 Fix sign-in" */
	context: Schema.optional(Schema.NullOr(Schema.String)),
	/** the app is fetching more results for the query */
	loading: Schema.optional(Schema.Boolean),
	/** Mod+K opens it (true unless set false, as when the app opens it itself) */
	shortcut: Schema.optional(Schema.Boolean),
	/** a button that opens it, with this label ("Search"), for people who don't know Mod+K */
	trigger: Schema.optional(Schema.String),
	/** this menu's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
	/**
	 * the ids of commands the person ran lately, latest first: listed under "Recent" when the menu
	 * opens. The app keeps them, from `RequestedCommand`.
	 */
	recent: Schema.optional(Schema.Array(Schema.String)),
	/**
	 * the group of commands that act on what's focused (a row, the open record, a selection): listed
	 * first, above Recent, and first while searching too, so the menu opens on them. Name the group
	 * for the thing: "WEB-12 Fix sign-in", "3 issues".
	 */
	focusGroup: Schema.optional(Schema.String),
})
export type CommandMenuProps = typeof CommandMenuProps.Type

export const CommandMenuModel = /* @__PURE__ */ Schema.Struct({
	open: Schema.Boolean,
	query: Schema.String,
	/** the pages opened, outermost first */
	page: Schema.Array(Schema.String),
	active: Schema.NullOr(Schema.String),
})
export type CommandMenuModel = typeof CommandMenuModel.Type

export const CommandMenuMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedOpenShortcut: {},
	CancelledDialog: {},
	UpdatedQuery: { query: Schema.String },
	PressedKey: { key: Schema.String },
	HoveredCommand: { id: Schema.String },
	/** a click, or an agent */
	ClickedCommand: { id: Schema.String },
	ClickedBack: {},
})
export type CommandMenuMessage = typeof CommandMenuMessage.Type

export const CommandMenuEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a command was run, by Enter, a click or an agent: the app does it */
	RequestedCommand: { id: Schema.String },
	/** the query changed: the app may add results for it (people, issues, pages) */
	RequestedSearch: { query: Schema.String },
	/** the menu opened */
	RequestedOpen: {},
	/** the menu closed, after a command ran or on Escape */
	RequestedClose: {},
})

// --- filtering ---------------------------------------------------------------------------------------

const byId = (commands: ReadonlyArray<CommandItem>) => new Map(commands.map((c) => [c.id, c]))

/** "Change status › Done": a command with the pages above it. */
export const commandPath = (commands: ReadonlyArray<CommandItem>, command: CommandItem) => {
	const index = byId(commands)
	const names: Array<string> = [command.label]
	let parent = command.parent
	while (parent !== undefined && names.length < 6) {
		const up = index.get(parent)
		if (up === undefined) break
		names.unshift(up.label.replace(/…$/u, ""))
		parent = up.parent
	}
	return names.join(" › ")
}

/** A command's group, or the group of the page it's on. */
const groupOf = (commands: ReadonlyArray<CommandItem>, command: CommandItem): string | null => {
	const index = byId(commands)
	let current: CommandItem | undefined = command
	for (let depth = 0; current !== undefined && depth < 6; depth++) {
		if (current.group !== undefined) return current.group
		current = current.parent === undefined ? undefined : index.get(current.parent)
	}
	return null
}

export const hasChildren = (commands: ReadonlyArray<CommandItem>, id: string) => commands.some((c) => c.parent === id)

// --- matching ----------------------------------------------------------------------------------------

/** Where a query matched in a text: how well (higher is better) and which characters, to highlight. */
export interface FuzzyMatch {
	readonly score: number
	/** [start, end) ranges of the matched characters, in order */
	readonly ranges: ReadonlyArray<readonly [number, number]>
}

// a word starts after a space or a separator, or at a capital after a lowercase letter
const startsWord = (text: string, i: number) =>
	i === 0 || /[\s›/_.:-]/u.test(text[i - 1]!) || (/\p{Ll}/u.test(text[i - 1]!) && /\p{Lu}/u.test(text[i]!))

const rangesOf = (positions: ReadonlyArray<number>) =>
	positions.reduce<Array<[number, number]>>((ranges, p) => {
		const last = ranges.at(-1)
		if (last !== undefined && last[1] === p) last[1] = p + 1
		else ranges.push([p, p + 1])
		return ranges
	}, [])

/**
 * Places the letters of `word` from index `i` in `lower`, from `from` on: each one right after the
 * previous (at `prev + 1`) or at the start of a word. The first placement that works, preferring to
 * continue a run; null when none does.
 */
const align = (
	text: string,
	lower: string,
	word: string,
	i: number,
	from: number,
	prev: number,
	// placements already tried and failed, as "letter:previous", so repeated letters stay cheap
	failed: Set<string> = new Set(),
): Array<number> | null => {
	if (i === word.length) return []
	if (failed.has(`${i}:${prev}`)) return null
	const char = word[i]!
	if (lower[prev + 1] === char && prev + 1 >= from) {
		const rest = align(text, lower, word, i + 1, prev + 2, prev + 1, failed)
		if (rest !== null) return [prev + 1, ...rest]
	}
	for (let at = lower.indexOf(char, from); at >= 0; at = lower.indexOf(char, at + 1)) {
		if (at === prev + 1 || !startsWord(text, at)) continue
		const rest = align(text, lower, word, i + 1, at + 1, at, failed)
		if (rest !== null) return [at, ...rest]
	}
	failed.add(`${i}:${prev}`)
	return null
}

/** One word against the text: as a whole word, a prefix, a substring, or its letters in order. */
const matchWord = (text: string, lower: string, word: string): FuzzyMatch | null => {
	// whole substrings first, preferring one that starts a word
	let best: FuzzyMatch | null = null
	for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
		// a word anywhere counts the same, so ties keep the app's order; inside a word, earlier is better
		const score = at === 0 ? 100 : startsWord(text, at) ? 85 : 60 - Math.min(at, 20) * 0.2
		if (best === null || score > best.score) best = { score, ranges: [[at, at + word.length]] }
	}
	if (best !== null) return best
	// then the letters in order, each starting a word or following the letter before it: "chst"
	// finds Change status and "gtr" Go to roadmap; failing that, `loose` below
	const positions = align(text, lower, word, 0, 0, -2)
	if (positions === null) return loose(text, lower, word)
	const starts = positions.filter((p) => startsWord(text, p)).length
	const runs = positions.filter((p, i) => i > 0 && positions[i - 1] === p - 1).length
	const spread = positions.at(-1)! - positions[0]! + 1 - positions.length
	const score = 20 + starts * 6 + runs * 3 - Math.min(spread, 30) * 0.5
	// never below 15, so a match at word starts outranks any loose one
	return { score: Math.max(15, Math.min(score, 55)), ranges: rangesOf(positions) }
}

/**
 * Last, the letters in order inside one word, from its start: "asgn" finds Assign. Each letter takes
 * its earliest place after the one before; it ranks below every match at word starts, and a
 * spread-out match ranks lowest. Letters strewn across words ("lau" in "Mira Patel, Dana Ruiz")
 * aren't a match: that reads as noise, not as what was meant.
 */
const loose = (text: string, lower: string, word: string): FuzzyMatch | null => {
	for (let start = lower.indexOf(word[0]!); start >= 0; start = lower.indexOf(word[0]!, start + 1)) {
		if (!startsWord(text, start)) continue
		const positions: Array<number> = [start]
		let from = start + 1
		for (const char of word.slice(1)) {
			const at = lower.indexOf(char, from)
			if (at < 0) break
			positions.push(at)
			from = at + 1
		}
		if (positions.length < word.length || /[\s›/_.:,;-]/u.test(text.slice(start, positions.at(-1)! + 1))) continue
		return scoreLoose(text, positions, word)
	}
	return null
}

const scoreLoose = (text: string, positions: ReadonlyArray<number>, word: string): FuzzyMatch | null => {
	const spread = positions.at(-1)! - positions[0]! + 1 - positions.length
	if (spread > word.length * 3) return null
	const runs = positions.filter((p, i) => i > 0 && positions[i - 1] === p - 1).length
	const starts = positions.filter((p) => startsWord(text, p)).length
	return { score: Math.max(1, Math.min(14, 6 + starts * 2 + runs - spread * 0.5)), ranges: rangesOf(positions) }
}

/**
 * How well `query` matches `text`, ignoring case: every word of the query must match, as a substring
 * or as its letters in order. Null when one doesn't.
 */
export const fuzzyMatch = (text: string, query: string): FuzzyMatch | null => {
	const words = query.toLowerCase().split(/\s+/u).filter((w) => w !== "")
	if (words.length === 0) return { score: 0, ranges: [] }
	const lower = text.toLowerCase()
	let score = 0
	const ranges: Array<readonly [number, number]> = []
	for (const word of words) {
		const match = matchWord(text, lower, word)
		if (match === null) return null
		score += match.score
		ranges.push(...match.ranges)
	}
	return { score: score / words.length, ranges: ranges.toSorted((a, b) => a[0] - b[0]) }
}

/**
 * A command against the query: the label counts most, a keyword or the group less. Each word of the
 * query may match any of them ("status done" finds "Change status › Done"), and only the label's
 * characters are highlighted.
 */
const matchCommand = (label: string, keywords: ReadonlyArray<string>, group: string | null, query: string) => {
	const words = query.toLowerCase().split(/\s+/u).filter((w) => w !== "")
	if (words.length === 0) return { score: 0, ranges: [] }
	const whole = fuzzyMatch(label, query)
	let score = 0
	const ranges: Array<readonly [number, number]> = []
	for (const word of words) {
		const inLabel = fuzzyMatch(label, word)
		const inKeyword = keywords.reduce<number | null>((best, keyword) => {
			const m = fuzzyMatch(keyword, word)
			return m === null ? best : Math.max(best ?? 0, m.score - 15)
		}, null)
		const inGroup = group === null ? null : fuzzyMatch(group, word)
		const options = [inLabel?.score ?? null, inKeyword, inGroup === null ? null : inGroup.score - 30].filter((s) => s !== null)
		if (options.length === 0) return null
		score += Math.max(...options)
		if (inLabel !== null && inLabel.score >= Math.max(...options)) ranges.push(...inLabel.ranges)
	}
	// the whole query matching the label's start outranks words matched apart
	const bonus = whole !== null && whole.ranges[0]?.[0] === 0 && whole.score >= 85 ? 10 : 0
	return { score: score / words.length + bonus, ranges: ranges.toSorted((a, b) => a[0] - b[0]) }
}

export interface ShownCommand {
	readonly command: CommandItem
	/** its label with its pages, when found from above them */
	readonly label: string
	readonly group: string | null
	/** the characters of `label` the query matched, to highlight */
	readonly ranges?: ReadonlyArray<readonly [number, number]> | undefined
}

/** The group recent commands are listed under, above the rest. */
export const RECENT_GROUP = "Recent"
const RECENT_LIMIT = 5

/**
 * The commands the menu lists now: the page's, or every match from the top level. With no query at
 * the top level, the `recent` commands (ids, latest first) come first under "Recent", and aren't
 * listed again below. While searching, the group with the best match comes first, and within a
 * group the best match leads. The `focusGroup`, what acts on the focused thing, leads them all.
 */
export const shownCommands = (
	commands: ReadonlyArray<CommandItem>,
	page: ReadonlyArray<string>,
	query: string,
	recent: ReadonlyArray<string> = [],
	focusGroup?: string,
): ReadonlyArray<ShownCommand> => {
	if (focusGroup === undefined) return listed(commands, page, query, recent)
	// a focused command isn't listed again under Recent
	const focused = new Set(commands.filter((c) => c.group === focusGroup).map((c) => c.id))
	const shown = listed(commands, page, query, recent.filter((id) => !focused.has(id)))
	return [...shown.filter((s) => s.group === focusGroup), ...shown.filter((s) => s.group !== focusGroup)]
}

const listed = (
	commands: ReadonlyArray<CommandItem>,
	page: ReadonlyArray<string>,
	query: string,
	recent: ReadonlyArray<string>,
): ReadonlyArray<ShownCommand> => {
	const here = page.at(-1)
	const searching = query.trim() !== ""
	const searchAll = here === undefined && searching
	if (here === undefined && !searching && recent.length > 0) {
		const index = byId(commands)
		const recentShown = [...new Set(recent)]
			.flatMap((id) => {
				const command = index.get(id)
				return command === undefined || command.disabled !== undefined || hasChildren(commands, id)
					? []
					: [{ command, label: commandPath(commands, command), group: RECENT_GROUP }]
			})
			.slice(0, RECENT_LIMIT)
		const taken = new Set(recentShown.map((s) => s.command.id))
		const rest = listed(commands, page, query, []).filter((s) => !taken.has(s.command.id))
		return [...recentShown, ...rest]
	}
	const candidates = searchAll ? commands : commands.filter((c) => c.parent === here)
	const scored = candidates.flatMap((command, order) => {
		const label = searchAll && command.parent !== undefined ? commandPath(commands, command) : command.label
		const group = searchAll ? groupOf(commands, command) : (command.group ?? null)
		const match = matchCommand(label, command.keywords ?? [], group, query)
		return match === null ? [] : [{ command, label, group, ranges: match.ranges, s: match.score, order }]
	})
	// with no query, groups keep the order they first appear in; while searching, the group with the
	// best match leads
	const best = new Map<string | null, number>()
	for (const c of scored) best.set(c.group, Math.max(best.get(c.group) ?? -Infinity, c.s))
	const groups = [...new Set(scored.map((c) => c.group))]
	const ordered = searching ? groups.toSorted((a, b) => best.get(b)! - best.get(a)!) : groups
	return ordered.flatMap((group) =>
		scored
			.filter((c) => c.group === group)
			.toSorted((a, b) => b.s - a.s || a.order - b.order)
			.map(({ command, label, ranges }) => ({ command, label, group, ...(searching ? { ranges } : {}) })),
	)
}

export const enabledShown = (shown: ReadonlyArray<ShownCommand>) => shown.filter((s) => s.command.disabled === undefined)

// --- the logic ---------------------------------------------------------------------------------------

const closed = { open: false, query: "", page: [], active: null }

/** What running a command does: a command with children opens their page; any other is run. */
type Plan =
	| { readonly _tag: "Skip" }
	| { readonly _tag: "Page"; readonly page: ReadonlyArray<string>; readonly active: string | null }
	| { readonly _tag: "Run" }

const planRun = (props: CommandMenuProps, page: ReadonlyArray<string>, id: string): Plan => {
	const commands = props.commands
	const command = commands.find((c) => c.id === id)
	if (command === undefined || command.disabled !== undefined) return { _tag: "Skip" }
	if (!hasChildren(commands, id)) return { _tag: "Run" }
	const next = [...page, id]
	return { _tag: "Page", page: next, active: enabledShown(shownFor(props, next, ""))[0]?.command.id ?? null }
}

/** What the menu lists for its props on a page and a query. */
export const shownFor = (props: CommandMenuProps, page: ReadonlyArray<string>, query: string) =>
	shownCommands(props.commands, page, query, props.recent, props.focusGroup)

/**
 * The highlighted command: the one the person moved to while it's still listed, else the first that
 * can run. Results the app adds while someone types can push the old one out of the list.
 */
export const activeIn = (shown: ReadonlyArray<ShownCommand>, active: string | null) => {
	const enabled = enabledShown(shown)
	return enabled.some((s) => s.command.id === active) ? active : (enabled[0]?.command.id ?? null)
}

/** How far PageUp and PageDown move. */
const PAGE_STEP = 8

/** The keys that move the highlight; a host scrolls the highlighted row into view after them. */
export const MOVE_KEYS: ReadonlySet<string> = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp"])

const CommandMenuDefinition = /* @__PURE__ */ Component.define({
	name: "CommandMenu",
	props: CommandMenuProps,
	model: CommandMenuModel,
	message: CommandMenuMessage,
	events: CommandMenuEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
})

/**
 * The command menu with no view. Hosts finish it with their own (`Html.component(CommandMenuLogic)`,
 * `OpenTui.component(CommandMenuLogic)`, `Native.component(CommandMenuLogic)`), and a `Story` tests every rule here with no host at all.
 * Keys arrive by name ("ArrowDown", "Enter", "Backspace"), whatever the host calls them.
 */
export const CommandMenuLogic = CommandMenuDefinition.logic({
	init: () => closed,
	update: {
		PressedOpenShortcut: ($) => {
			if ($.model.open) return $.evolve(closed).emit(CommandMenuEvents.RequestedClose())
			const first = enabledShown(shownFor($.props, [], ""))[0]
			return $.evolve({ ...closed, open: true, active: first?.command.id ?? null }).emit(CommandMenuEvents.RequestedOpen())
		},
		CancelledDialog: ($) => {
			if ($.model.page.length > 0) {
				const page = $.model.page.slice(0, -1)
				const first = enabledShown(shownFor($.props, page, ""))[0]
				return $.evolve({ page, query: "", active: first?.command.id ?? null })
			}
			return $.evolve(closed).emit(CommandMenuEvents.RequestedClose())
		},
		ClickedBack: ($) => {
			const page = $.model.page.slice(0, -1)
			const first = enabledShown(shownFor($.props, page, ""))[0]
			return $.evolve({ page, query: "", active: first?.command.id ?? null })
		},
		UpdatedQuery: ($, { query }) => {
			const first = enabledShown(shownFor($.props, $.model.page, query))[0]
			return $.evolve({ query, active: first?.command.id ?? null }).emit(CommandMenuEvents.RequestedSearch({ query }))
		},
		HoveredCommand: ($, { id }) => ($.model.active === id ? $.model : $.evolve({ active: id })),
		PressedKey: ($, { key }) => {
			const listed = shownFor($.props, $.model.page, $.model.query)
			const shown = enabledShown(listed)
			const active = activeIn(listed, $.model.active)
			const index = shown.findIndex((s) => s.command.id === active)
			const move = (to: ShownCommand | undefined) => (to === undefined ? $.model : $.evolve({ active: to.command.id }))
			switch (key) {
				case "ArrowDown":
					return move(shown[(index + 1) % shown.length])
				case "ArrowUp":
					return move(shown[(index - 1 + shown.length) % shown.length])
				// a page at a time, stopping at the ends rather than wrapping
				case "PageDown":
					return move(shown[Math.min(shown.length - 1, index + PAGE_STEP)])
				case "PageUp":
					return move(shown[Math.max(0, index - PAGE_STEP)])
				case "Enter": {
					if (active === null) return $.model
					const plan = planRun($.props, $.model.page, active)
					if (plan._tag === "Skip") return $.model
					return plan._tag === "Page"
						? $.evolve({ page: plan.page, query: "", active: plan.active })
						: $.evolve(closed)
								.emit(CommandMenuEvents.RequestedCommand({ id: active }))
								.emit(CommandMenuEvents.RequestedClose())
				}
				case "Backspace":
					return $.model.query === "" && $.model.page.length > 0
						? $.evolve({
								page: $.model.page.slice(0, -1),
								active:
									enabledShown(shownFor($.props, $.model.page.slice(0, -1), ""))[0]?.command.id ?? null,
							})
						: $.model
				default:
					return $.model
			}
		},
		ClickedCommand: ($, { id }) => {
			const plan = planRun($.props, $.model.page, id)
			if (plan._tag === "Skip") return $.model
			if (plan._tag === "Page") return $.evolve({ page: plan.page, query: "", active: plan.active })
			// an agent runs a command with the menu closed: nothing to close
			const ran = $.evolve(closed).emit(CommandMenuEvents.RequestedCommand({ id }))
			return $.model.open ? ran.emit(CommandMenuEvents.RequestedClose()) : ran
		},
	},
})
