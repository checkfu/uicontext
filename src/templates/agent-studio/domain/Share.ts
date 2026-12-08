import { Schema } from "effect"
import { changedFiles, chatsOf, type Workspace } from "./Workspace.ts"

// A workspace shared by link, read-only: what was asked and answered in each chat, and the change.
// Tool calls, terminal output, the environment and review drafts stay private.

export const SharedTurn = /* @__PURE__ */ Schema.Struct({ id: Schema.String, prompt: Schema.String, answers: Schema.Array(Schema.String), at: Schema.String })
export const SharedChat = /* @__PURE__ */ Schema.Struct({ id: Schema.String, title: Schema.String, turns: Schema.Array(SharedTurn) })
export const SharedFile = /* @__PURE__ */ Schema.Struct({ path: Schema.String, before: Schema.String, after: Schema.String })

export const SharedWorkspace = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	repo: Schema.String,
	branch: Schema.String,
	/** who shared it */
	by: Schema.String,
	chats: Schema.Array(SharedChat),
	files: Schema.Array(SharedFile),
})
export type SharedWorkspace = typeof SharedWorkspace.Type

/** The workspace as a reader of its link sees it. */
export const sharedOf = (w: Workspace, by: string): SharedWorkspace => ({
	title: w.title,
	repo: w.repo,
	branch: w.branch,
	by,
	chats: chatsOf(w).filter((c) => c.turns.length > 0).map((c) => ({
		id: c.id,
		title: c.title,
		turns: c.turns.map((t) => ({ id: t.id, prompt: t.prompt, at: t.startedAt, answers: t.items.flatMap((i) => (i._tag === "Text" ? [i.body] : [])) })),
	})),
	files: changedFiles(w).map((f) => ({ path: f.path, before: f.before ?? "", after: f.after })),
})
