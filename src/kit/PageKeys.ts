import type { Subscription } from "effect/ui"
import { type Html, HtmlSubscription } from "effect/ui/html"

// Page keys: the single-key shortcuts an app answers from anywhere (c for compose, j and k to move,
// g then i to go to the inbox). Every template and kit piece registers them here, so they share
// one rule: a key someone types into something never runs a shortcut. A page key is left alone when
// focus is in a text field, an editor or a role=textbox; inside a dialog, menu, listbox or popover;
// inside a region that owns its keys (a compose window, a composer: spread `ownKeys` on it); while
// a modal is open anywhere; mid-composition; or once an element has taken the key.
//
//   subscriptions: () => [pageKeys("Mail", [{ key: "c", message: Msg.PressedCompose() }])]
//
// Keys with Ctrl, Cmd or Alt aren't page keys; a raw document listener that answers one of those
// still checks `takesPageKey` before it answers a plain key.

/** One page shortcut: a key, or keys pressed in turn ("g" then "i"), and what it asks for. */
export type PageKey<M> = {
	readonly message: M
	/** when set, the key matches only with Shift down (true) or up (false); unset, either */
	readonly shift?: boolean
	/** whether a held key repeats it; off by default */
	readonly repeat?: boolean
} & ({ readonly key: string; readonly keys?: never } | { readonly keys: readonly [string, ...Array<string>]; readonly key?: never })

/** Spread on a region whose keys are its own, such as a compose window: page keys stay off inside it. */
export const ownKeys = { "data-own-keys": "" } as const

const textInputs = new Set(["", "text", "search", "email", "url", "tel", "password", "number", "date", "datetime-local", "month", "time", "week"])

/** Whether `target` takes typed text: a text field, a select, an editor or a role=textbox. */
export const isTypingTarget = (target: EventTarget | null): boolean => {
	if (!(target instanceof Element)) return false
	if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
	if (target instanceof HTMLInputElement) return textInputs.has(target.type)
	if (target instanceof HTMLElement && target.isContentEditable) return true
	return target.closest("[role=textbox], [role=searchbox], [role=spinbutton]") !== null
}

// A surface that's leaving (its exit animation runs) no longer holds the keyboard.
const leaving = (element: Element) => element.closest("[data-ending-style]") !== null

const layer = "dialog[open], [role=dialog], [role=alertdialog], [role=menu], [role=listbox], [popover]"
const modal = "dialog:modal, [aria-modal=true]"

/**
 * Whether a keydown is free to run a page shortcut: nothing took it, it isn't typed into anything,
 * and no dialog, popover or region that owns its keys stands between it and the page.
 */
export const takesPageKey = (event: KeyboardEvent): boolean => {
	if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return false
	const target = event.target instanceof Element ? event.target : null
	if (isTypingTarget(target)) return false
	if (target?.closest("[data-own-keys]") != null) return false
	const surface = target?.closest(layer)
	// a toast is a dialog in the top layer, but it never takes typing
	if (surface != null && !leaving(surface) && surface.closest("[data-toast-viewport]") === null) return false
	const document = target?.ownerDocument ?? globalThis.document
	return ![...document.querySelectorAll(modal)].some((open) => !leaving(open) && open.checkVisibility())
}

// How long a key sequence waits for its next key.
const SEQUENCE_MS = 1000

/** A document keydown as page keys and their `otherwise` handler hear it. */
export type PagePress = HtmlSubscription.GlobalPayload<Html.KeyPayload>

type Press = Pick<PagePress, "key" | "shift" | "repeat">

const keysOf = (row: PageKey<unknown>): ReadonlyArray<string> => (row.keys === undefined ? [row.key] : row.keys)

const fits = (row: PageKey<unknown>, press: Press, at: number) =>
	keysOf(row)[at] === press.key && (row.shift === undefined || row.shift === press.shift) && (!press.repeat || row.repeat === true)

// The document's latest keydown, noted before any element hears it, so a page key can ask where it
// was typed: the host's payload carries the key, not its target.
let latest: KeyboardEvent | undefined
if (typeof window !== "undefined") {
	window.addEventListener("keydown", (event) => {
		latest = event
	}, { capture: true })
}

// The presses of a sequence still open, per table.
const sequences = new Map<string, { readonly presses: ReadonlyArray<Press>; readonly at: number }>()

/**
 * The page's single-key shortcuts and key sequences, as a Subscription. A row fires only when
 * `takesPageKey` says the key is free, and the key's default is cancelled when a row takes it.
 * Rows match in order; a sequence waits a second for its next key. `otherwise` hears the presses no
 * row takes, such as Mod+Z, since a component has one document keydown listener.
 */
export const pageKeys = <Rows extends ReadonlyArray<PageKey<unknown>>, Other = never>(
	name: string,
	table: Rows,
	otherwise?: (press: PagePress) => Other | undefined,
): Subscription.Subscription<Rows[number]["message"] | Other> =>
	HtmlSubscription.onDocument<"keydown", Rows[number]["message"] | Other>(
		"keydown",
		(press) => {
			const event = latest
			const free = event !== undefined && event.timeStamp === press.timeStamp && takesPageKey(event)
			if (!free || ["Shift", "Control", "Alt", "Meta", "AltGraph"].includes(press.key)) return otherwise?.(press)
			const rows: ReadonlyArray<Rows[number]> = table
			const open = sequences.get(name)
			const runs = open !== undefined && press.timeStamp - open.at <= SEQUENCE_MS ? [[...open.presses, press], [press]] : [[press]]
			for (const presses of runs) {
				const fitting = rows.filter((row) => keysOf(row).length >= presses.length && presses.every((p, i) => fits(row, p, i)))
				const done = fitting.find((row) => keysOf(row).length === presses.length)
				if (done !== undefined) {
					sequences.delete(name)
					return done.message
				}
				if (fitting.length > 0) {
					sequences.set(name, { presses, at: press.timeStamp })
					return undefined
				}
			}
			sequences.delete(name)
			return otherwise?.(press)
		},
		{ preventDefault: true },
	)
