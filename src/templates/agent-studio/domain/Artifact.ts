import { Schema } from "effect"
import { formatNumber } from "../../../domain/Format.ts"
import type { MadeArtifact } from "../../../ArtifactTabs.core.ts"

// Pages an agent made in a workspace: HTML it writes with the work (a report, a prototype, a
// checklist), kept as numbered versions. Only people in the workspace see one until a person
// publishes it as a read-only link, which serves one version: the agent keeps revising, and the link
// moves only when a person updates it. Stopping sharing ends that link for good; publishing again
// makes a new one. A version that looks like it holds a secret never goes live. Anyone who can read
// the workspace comments on a version, and the comment reaches the workspace's agent once, as data.

/** Pages one workspace may hold. */
export const MAX_PAGES = 40
/** Versions one page may have: every revision is kept. */
export const MAX_VERSIONS = 40
/** Characters a comment may hold. */
export const MAX_COMMENT = 4_000

export const PageVersion = /* @__PURE__ */ Schema.Struct({
	version: Schema.Number,
	title: Schema.String,
	html: Schema.String,
	at: Schema.String,
	/** the scan found what looks like a secret: this version is never published */
	flagged: Schema.Boolean,
})
export type PageVersion = typeof PageVersion.Type

export const PageComment = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the version the person was looking at */
	version: Schema.Number,
	author: Schema.String,
	body: Schema.String,
	at: Schema.String,
	/** on its way to the agent, or with it */
	relay: Schema.Literals(["sending", "sent"]),
})
export type PageComment = typeof PageComment.Type

export const Artifact = /* @__PURE__ */ Schema.Struct({
	/** what `@name` calls it by: a lower-case slug of the first title */
	name: Schema.String,
	/** who made it first: the agent, or a person */
	author: Schema.String,
	/** oldest first; the last is the latest */
	versions: Schema.Array(PageVersion),
	/** the link while one serves a version; the version it serves */
	link: Schema.NullOr(Schema.Struct({ id: Schema.String, live: Schema.Number, by: Schema.String })),
	/** the last link a person ended: it never opens again */
	ended: Schema.optional(Schema.String),
	comments: Schema.Array(PageComment),
})
export type Artifact = typeof Artifact.Type

export type ArtifactStatus = "draft" | "published" | "unpublished"

export const latestOf = (a: Artifact): PageVersion => a.versions[a.versions.length - 1]!
export const titleOf = (a: Artifact) => latestOf(a).title
export const statusOf = (a: Artifact): ArtifactStatus => (a.link !== null ? "published" : a.ended !== undefined ? "unpublished" : "draft")
export const STATUS_WORDS: Readonly<Record<ArtifactStatus, string>> = { draft: "Draft", published: "Published", unpublished: "Not shared" }

/** A workspace's pages as the kit's Artifact Tabs list them: latest title, version and sharing, newest change first. */
export const pageTabs = (pages: ReadonlyArray<Artifact>): ReadonlyArray<MadeArtifact> =>
	pages.map((a) => {
		const latest = latestOf(a)
		return { id: a.name, title: latest.title, kind: "page", detail: `Version ${formatNumber(latest.version)} · ${STATUS_WORDS[statusOf(a)]}`, at: latest.at }
	})

/** Where the page stands, in a sentence for its Share section. */
export const shareWords = (a: Artifact): string => {
	const status = statusOf(a)
	if (status === "unpublished") return "Sharing stopped; the old link never opens again. Publishing makes a new link."
	if (status === "draft") return "Only people in this workspace see this page. Publish it to make a read-only link."
	const live = a.link!.live
	return live === latestOf(a).version
		? `The link shows version ${live}, the latest.`
		: `The link shows version ${live}. The agent has made version ${latestOf(a).version} since.`
}

/** Why the latest version can't go live, or null. */
export const publishProblem = (a: Artifact, canWrite: boolean): string | null =>
	!canWrite
		? "Only someone who can change this repository publishes it."
		: latestOf(a).flagged
			? "This version looks like it holds a secret, so it can't be published. Ask the agent to remove it."
			: null

/** Why a comment can't be sent, or null. */
export const commentProblem = (body: string): string | null =>
	body.trim() === "" ? "Write what should change." : body.length > MAX_COMMENT ? `Keep it under ${formatNumber(MAX_COMMENT, "en-US")} characters.` : null

// Shapes that are almost always a key: provider tokens, private key blocks, and `name = long value`
// for names that say secret. A page the agent wrote should never carry one; the scan errs toward
// flagging, and the agent removes it in the next version.
const SECRET_SHAPES: ReadonlyArray<RegExp> = [
	/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/u,
	/\bgh[pousr]_[A-Za-z0-9]{30,}/u,
	/\bAKIA[0-9A-Z]{16}\b/u,
	/\bxox[abposr]-[A-Za-z0-9-]{10,}/u,
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/u,
	/\b[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|API_KEY)[A-Z0-9_]*\s*[:=]\s*["']?[A-Za-z0-9/+_.-]{16,}/u,
]

/** Whether a page's text looks like it holds a secret, or names one of the workspace's own secrets' values. */
export const looksSecret = (html: string, secrets: ReadonlyArray<string> = []): boolean =>
	SECRET_SHAPES.some((shape) => shape.test(html)) || secrets.some((value) => value.length >= 8 && html.includes(value))

/** The slug `@name` calls a page by: "Launch checklist" -> "launch-checklist". */
export const pageName = (title: string): string =>
	title.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 48) || "page"

/** Where a published page's link serves it. Your host serves the live version there, read-only. */
export const linkUrl = (link: string) => `https://pages.fieldwork.dev/${link}`

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " }

/** A page's words as Markdown, for a screen that can't draw HTML: headings, list items and paragraphs. */
export const pageText = (html: string): string =>
	html
		.replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/giu, "")
		.replace(/<h[1-3]\b[^>]*>/giu, "\n\n## ")
		.replace(/<li\b[^>]*>/giu, "\n- ")
		.replace(/<(?:\/p|br|\/div|\/h[1-6]|\/ul|\/ol|\/table|\/tr)\s*\/?>/giu, "\n")
		.replace(/<\/t[dh]>/giu, " · ")
		.replace(/<[^>]+>/gu, "")
		.replace(/&(amp|lt|gt|quot|#39|nbsp);/gu, (_, name: string) => ENTITIES[name] ?? "")
		.replace(/[ \t]+/gu, " ")
		.replace(/ ?· ?\n/gu, "\n")
		.replace(/\n[ \t]+/gu, "\n")
		.replace(/\n{3,}/gu, "\n\n")
		.trim()

/** What a person does to a page: publish it, move its link to the latest version, end the link, or comment on a version (0: the latest). */
export const ArtifactAct = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Publish", {}),
	Schema.TaggedStruct("UpdateLink", {}),
	Schema.TaggedStruct("Unpublish", {}),
	Schema.TaggedStruct("Comment", { version: Schema.Number, body: Schema.String }),
])
export type ArtifactAct = typeof ArtifactAct.Type

const escaped = (text: string) => text.replace(/[&<>"]/gu, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"))

/** The sample agent's revision: the page as it was, with the comment it answered noted at the end. */
export const revisedPage = (html: string, comment: string, version: number): string => {
	const note = `<aside class="revision"><strong>Version ${version}:</strong> ${escaped(comment.split("\n")[0]!.slice(0, 200))}</aside>`
	return html.includes("</body>") ? html.replace("</body>", `${note}\n</body>`) : `${html}\n${note}`
}
