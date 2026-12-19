import type { Block, Range } from "../Blocks.ts"
import type { EditorArgs } from "../EditorMount.ts"

// Undo and redo hold whole pages. What a document handed to the editor does to them is decided here:
// `documentChange` tells how it came (the reader's own words coming back, or someone else's change)
// and `historyOnArrival` whether that keeps the history or clears it. `EditorMount.ts` asks of every
// document it's handed; `test/editor-history.test.ts` covers `historyOnArrival`.

/**
 * How a document handed to the editor came: the reader's own words coming back (`echo`, `acknowledge`),
 * or someone else's change (`replace`).
 */
export type Arrival = "echo" | "acknowledge" | "replace"

/** One step of undo or redo: the whole page as it was, and where the caret was. */
export type Snapshot = { readonly blocks: ReadonlyArray<Block>; readonly selection: Range | null }

/** What a session has sent and heard, which tells one arriving document from another. */
export interface Sent {
	/** the session's id, on each change it reports once the app syncs */
	readonly session: string
	/** the revision the editor is on, once the app syncs */
	readonly revision: number | undefined
	/** how many changes the session has reported */
	readonly sequence: number
	/** the blocks the editor was handed last, as JSON */
	readonly lastJson: string
	/** without `sync`, the edits reported and not yet back as args, oldest first */
	readonly echoes: ReadonlyArray<string>
}

/**
 * How the blocks in `next` came, as far as the session can tell: the same blocks it was handed last
 * are no change. Without `sync`, its own edit coming back is an echo, and anything else replaces the
 * page. With it, a newer revision that acknowledges no change replaces the page, and a token naming
 * the session's latest change is the app acknowledging that change.
 */
export const documentChange = (next: EditorArgs, json: string, sent: Sent): Arrival | undefined => {
	if (sent.revision === undefined) return json === sent.lastJson ? undefined : sent.echoes.includes(json) ? "echo" : "replace"
	const state = next.sync
	if (state === undefined) return undefined
	const token = state.acknowledged
	if (state.revision > sent.revision) return token === undefined ? "replace" : undefined
	return token?.session === sent.session && token.revision === sent.revision && token.sequence === sent.sequence && sent.sequence > 0
		? "acknowledge"
		: undefined
}

/**
 * What a document handed to the editor does to its undo and redo, which hold whole pages. Someone
 * else's change that alters the words clears them: every page they hold lacks those words, so an undo
 * past the change would draw a page without them and save it as the reader's own edit, taking the
 * other person's saved words out of the document for everyone. The reader's own words coming back
 * keep both, so undo goes on undoing their typing across saves.
 */
export const historyOnArrival = (arrival: Arrival, wordsChanged: boolean): "Keep" | "Clear" => (arrival === "replace" && wordsChanged ? "Clear" : "Keep")
