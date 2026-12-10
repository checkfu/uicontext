import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { ArtifactCard } from "../../../../Artifact.ts"
import { Badge } from "../../../../Badge.ts"
import { buttonStyle } from "../../../../Button.ts"
import { Textarea } from "../../../../FormControls.ts"
import { PublicLink } from "../../../../PublicLink.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { EmptyState } from "../../../../States.ts"
import { PageBar } from "../../../../AppFrame.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { localeSource } from "../../../../Locale.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { type Artifact, ArtifactAct, commentProblem, latestOf, linkUrl, MAX_COMMENT, publishProblem, shareWords, STATUS_WORDS, statusOf, titleOf } from "../../domain/Artifact.ts"
import { Workspace } from "../../domain/Workspace.ts"
import { artifactHref, artifactsHref, homeHref, SIDEBAR, StudioRoute, workspaceHref } from "../../routes.ts"
import { Workspaces, WorkspacesLive } from "../../services/Workspaces.ts"
import { only } from "../../../../Emit.ts"

// `/artifacts`: pages the agents made, in one workspace or all of them. Open one to read it in a
// sandboxed frame (no scripts reach the app), publish it as a read-only link, move the link to the
// latest version, or stop sharing for good. A comment on a version goes to the workspace's agent,
// which revises the page.

const ArtifactsPageMessage = UiSchema.TaggedEnum({
	PickedScope: { all: Schema.Boolean },
	PickedVersion: { version: Schema.Number },
	EditedComment: { text: Schema.String },
	SubmittedComment: {},
	RequestedAct: { act: ArtifactAct },
	Settled: { done: Schema.String },
	Refused: { reason: Schema.String },
})

/** Publish, update, unpublish or comment on one page, through `Workspaces`. */
export class ActOnArtifact extends Command.Service<ActOnArtifact>()("agent-studio/ActOnArtifact", {
	args: { workspace: Schema.String, name: Schema.String, act: ArtifactAct },
	success: ArtifactsPageMessage,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ workspace, name, act }) => {
		const run = (): Effect.Effect<unknown, { readonly _tag: string; readonly reason?: string }> =>
			ws.artifact === undefined ? Effect.fail({ _tag: "WorkspaceRefused", reason: "This runner can’t do that." } as const) : ws.artifact({ id: workspace, name, act })
		const done = act._tag === "Publish" ? "Published." : act._tag === "UpdateLink" ? "The link shows the latest version." : act._tag === "Unpublish" ? "Sharing stopped." : "Sent to the agent."
		return run().pipe(Effect.match({
			onSuccess: () => ArtifactsPageMessage.Settled({ done }),
			onFailure: (error) => ArtifactsPageMessage.Refused({ reason: error._tag === "WorkspaceNotFound" ? "This workspace no longer exists." : (error.reason ?? "That didn’t work.") }),
		}))
	}))
}

const hover = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xl, inlineSize: "100%", maxInlineSize: 960, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 639px)": space.lg } },
	// the page's header row stays over its scrolling body
	bar: { position: "sticky", insetBlockStart: 0, zIndex: 1, flexShrink: 0, backgroundColor: color.panel },
	barMeta: { display: { default: "block", "@container (max-width: 639px)": "none" }, flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// on a phone the row's back link already goes to every artifact
	wideOnly: { display: { default: "inline-flex", "@container (max-width: 639px)": "none" } },
	copy: { margin: 0, fontSize: font.sm, color: color.muted, maxInlineSize: "60ch" },
	list: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 18rem), 1fr))", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	open: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 20rem", "@container (max-width: 879px)": "minmax(0, 1fr)" }, gap: space.xl, alignItems: "start" },
	frame: { inlineSize: "100%", blockSize: { default: "min(72svh, 52rem)", "@container (max-width: 879px)": "60svh" }, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: "white" },
	panel: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	section: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	row: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	versions: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", gap: space.xxs },
	version: {
		display: "flex", alignItems: "center", gap: space.sm, inlineSize: "100%", minBlockSize: density.menuRow, paddingInline: space.sm, borderWidth: 0, borderRadius: corner.control,
		// the highlight arrives at once and lingers as it leaves
		backgroundColor: { default: "transparent", ":active": color.pressed, [hover]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		color: color.fg, fontSize: font.sm, textAlign: "start", cursor: "pointer",
		transitionProperty: "background-color", transitionDuration: { default: motion.hover, [hover]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
	},
	versionShown: { backgroundColor: color.selected, fontWeight: weight.medium },
	versionLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	when: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	comments: { display: "flex", flexDirection: "column", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	comment: { display: "flex", flexDirection: "column", gap: space.xxs, fontSize: font.sm, minWidth: 0 },
	commentBody: { margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	meta: { margin: 0, fontSize: font.meta, color: color.faint },
	notice: { margin: 0, fontSize: font.sm, color: color.danger },
	status: { margin: 0, fontSize: font.sm, color: color.muted },
	form: { display: "flex", flexDirection: "column", gap: space.sm },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.sm },
})

const ArtifactsPageProps = Schema.Struct({
	workspaces: Schema.Array(Workspace),
	/** the workspace to list; all of them when left out */
	workspace: Schema.optional(Schema.String),
	/** `<workspace>/<name>`: the page open */
	artifact: Schema.optional(Schema.String),
	now: Schema.String,
})

/** Every page in the workspaces, newest change first. */
const pagesIn = (workspaces: ReadonlyArray<Workspace>) =>
	workspaces
		.flatMap((w) => (w.artifacts ?? []).map((a) => ({ w, a })))
		.sort((x, y) => latestOf(y.a).at.localeCompare(latestOf(x.a).at))

const ArtifactsPageNoDeps = Html.component({
	name: "ArtifactsPage",
	props: ArtifactsPageProps,
	model: Schema.Struct({ shown: Schema.NullOr(Schema.Number), comment: Schema.String, notice: Schema.NullOr(Schema.String), pending: Schema.Boolean }),
	message: ArtifactsPageMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({ shown: null, comment: "", notice: null, pending: false }),
	update: {
		PickedScope: ($, { all }) => $.run(Router.push(StudioRoute, StudioRoute.Artifacts({ search: all || $.props.workspace === undefined ? {} : { workspace: $.props.workspace } })).pipe(Command.asNoop)),
		PickedVersion: ($, { version }) => $.evolve({ shown: version }),
		EditedComment: ($, { text }) => $.evolve({ comment: text, notice: null }),
		SubmittedComment: ($) => {
			const open = openOf($.props)
			if (open === null) return $.model
			const problem = commentProblem($.model.comment)
			if (problem !== null) return $.evolve({ notice: problem })
			const version = $.model.shown ?? latestOf(open.a).version
			return $.evolve({ pending: true, notice: null }).run(ActOnArtifact.make({ workspace: open.w.id, name: open.a.name, act: { _tag: "Comment", version, body: $.model.comment } }))
		},
		RequestedAct: ($, { act }) => {
			const open = openOf($.props)
			return open === null ? $.model : $.evolve({ pending: true, notice: null }).run(ActOnArtifact.make({ workspace: open.w.id, name: open.a.name, act }))
		},
		Settled: ($, { done }) => $.evolve({ pending: false, notice: done, comment: done === "Sent to the agent." ? "" : $.model.comment }),
		Refused: ($, { reason }) => $.evolve({ pending: false, notice: reason }),
	},
	view: (h, model) => {
		const props = h.props
		const open = openOf(props)
		if (props.artifact !== undefined) return h.div.attrs(sx(styles.page)).children(open === null ? gone(h) : opened(h, open.w, open.a, model, props.now))
		const scoped = props.workspace === undefined ? props.workspaces : props.workspaces.filter((w) => w.id === props.workspace)
		const pages = pagesIn(scoped)
		const here = props.workspace === undefined ? undefined : props.workspaces.find((w) => w.id === props.workspace)
		return h.div.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.bar)).children(PageBar(h, {
				trail: here === undefined ? [{ label: "Artifacts" }] : [{ label: "Artifacts", href: artifactsHref() }, { label: here.title }],
				sidebarId: SIDEBAR,
				back: here === undefined ? { href: homeHref(), label: "All workspaces" } : { href: workspaceHref(here.id), label: here.title },
				actions: here !== undefined && SegmentedControl(h, {
					label: "Show pages from",
					size: "sm",
					value: "here",
					options: [{ value: "here", label: "This workspace" }, { value: "all", label: "All workspaces" }],
					onChange: (value) => ArtifactsPageMessage.PickedScope({ all: value === "all" }),
				}),
			})), h.div.attrs(sx(styles.body)).children(
			h.p.attrs(sx(styles.copy)).children("Pages your agents made. Open one to read it, publish it as a read-only link, or comment so the agent revises it."),
			pages.length === 0
				? EmptyState(h, { headingLevel: 2, title: "No pages yet", hint: "Ask an agent for a report, a checklist or a prototype page, and it shows here." })
				: h.ul.attrs({ "aria-label": "Pages", ...sx(styles.list) }).children(pages.map(({ w, a }) => h.li.key(`${w.id}/${a.name}`).children(ArtifactCard(h, {
					key: `${w.id}/${a.name}`,
					props: {
						id: `${w.id}/${a.name}`,
						agentId: `agent-studio-artifact:${w.id}/${a.name}`,
						kind: "page",
						title: titleOf(a),
						href: artifactHref(w.id, a.name),
						// a flagged page still opens: its earlier versions read and publish as before
						status: statusOf(a) === "draft" ? "draft" : "ready",
						detail: [STATUS_WORDS[statusOf(a)], `version ${latestOf(a).version}`, latestOf(a).flagged ? "secret found" : null, a.comments.length > 0 ? formatCount(a.comments.length, "comment") : null, relativeTime(latestOf(a).at, props.now)].filter((x) => x !== null).join(" · "),
						origin: { label: w.title, href: workspaceHref(w.id) },
					},
				})))),
		))
	},
})

const openOf = (props: { readonly workspaces: ReadonlyArray<Workspace>; readonly artifact?: string | undefined }) => {
	if (props.artifact === undefined) return null
	const slash = props.artifact.indexOf("/")
	const w = props.workspaces.find((x) => x.id === props.artifact!.slice(0, slash))
	const a = w?.artifacts?.find((x) => x.name === props.artifact!.slice(slash + 1))
	return w === undefined || a === undefined ? null : { w, a }
}

const gone = <M>(h: Html.H<M>) => h.div.attrs(sx(styles.body)).children(EmptyState(h, {
	headingLevel: 2,
	title: "Page not found",
	hint: "Its workspace may be gone. Every page the agents made is under Artifacts.",
	actions: [h.a.attrs({ href: artifactsHref(), ...sx(...buttonStyle({ size: "sm" })) }).children("All artifacts")],
}))

type Msg = typeof ArtifactsPageMessage.Type

const opened = (h: Html.H<Msg>, w: Workspace, a: Artifact, model: { readonly shown: number | null; readonly comment: string; readonly notice: string | null; readonly pending: boolean }, now: string) => {
	const latest = latestOf(a)
	const shown = a.versions.find((v) => v.version === model.shown) ?? latest
	const status = statusOf(a)
	const canWrite = w.locked === undefined
	const problem = publishProblem(a, canWrite)
	const behind = a.link !== null && a.link.live !== latest.version
	return [h.div.key("bar").attrs(sx(styles.bar)).children(PageBar(h, {
		trail: [{ label: "Artifacts", href: artifactsHref(w.id) }, { label: shown.title }],
		sidebarId: SIDEBAR,
		back: { href: artifactsHref(w.id), label: "All artifacts" },
		actions: [
			h.p.key("meta").attrs(sx(styles.meta, styles.barMeta)).children(`@${a.name} · `, h.a.attrs({ href: workspaceHref(w.id) }).children(w.title)),
			h.a.key("all").attrs({ href: artifactsHref(w.id), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.wideOnly) }).children("All artifacts"),
		],
	})), h.div.key("body").attrs(sx(styles.body)).children(
		h.div.attrs(sx(styles.open)).children(
			// an opaque origin: the page's scripts run, but reach nothing of the app's
			h.iframe.attrs({ title: `${shown.title}, version ${shown.version}`, srcdoc: shown.html, sandbox: "allow-scripts", referrerpolicy: "no-referrer", ...sx(styles.frame) }),
			h.aside.attrs({ "aria-label": "Page details", ...sx(styles.panel) }).children(
				h.section.attrs({ "aria-label": "Share", ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.row)).children(h.h2.attrs(sx(styles.heading)).children("Share"), Badge(h, { size: "sm", tone: status === "published" ? "accent" : "neutral" }).children(STATUS_WORDS[status])),
					h.p.attrs(sx(styles.status)).children(shareWords(a)),
					problem !== null && status !== "published" && h.p.attrs(sx(canWrite ? styles.notice : styles.status)).children(problem),
					// a page that can't be published shows why above, not a link nobody can make
					(problem === null || status === "published") && PublicLink(h, {
						key: `link:${w.id}/${a.name}`,
						props: {
							id: `${w.id}/${a.name}`,
							title: "Read-only link",
							url: a.link === null ? null : linkUrl(a.link.id),
							scope: `Anyone with the link reads version ${a.link?.live ?? latest.version} and can change nothing.`,
							can: canWrite ? ["share"] : [],
							pending: model.pending ? "make" : null,
						},
						onEmit: only({
							RequestedLink: () => ArtifactsPageMessage.RequestedAct({ act: { _tag: "Publish" } }),
							RequestedStop: () => ArtifactsPageMessage.RequestedAct({ act: { _tag: "Unpublish" } }),
						}),
					}),
					behind && canWrite && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) }).disabled(model.pending || latest.flagged)
						.on("click", ArtifactsPageMessage.RequestedAct({ act: { _tag: "UpdateLink" } }))
						.children(`Show version ${latest.version} at the link`),
					behind && latest.flagged && h.p.attrs(sx(styles.notice)).children("Version " + latest.version + " looks like it holds a secret, so the link stays on version " + a.link!.live + "."),
				),
				h.section.attrs({ "aria-label": "Versions", ...sx(styles.section) }).children(
					h.h2.attrs(sx(styles.heading)).children(`Versions · ${a.versions.length}`),
					h.ul.attrs(sx(styles.versions)).children([...a.versions].reverse().map((v) => h.li.key(`${v.version}`).children(
						h.button.attrs({ type: "button", "aria-pressed": v.version === shown.version ? "true" : "false", ...sx(styles.version, v.version === shown.version && styles.versionShown) })
							.on("click", ArtifactsPageMessage.PickedVersion({ version: v.version }))
							.children(
								h.span.attrs(sx(styles.versionLabel)).children(`Version ${v.version}`),
								a.link?.live === v.version && Badge(h, { tone: "accent", size: "sm" }).children("Live"),
								v.flagged && Badge(h, { tone: "danger", size: "sm" }).children("Secret found"),
								h.span.attrs(sx(styles.when)).children(relativeTime(v.at, now)),
							),
					))),
				),
				h.section.attrs({ "aria-label": "Comments", ...sx(styles.section) }).children(
					h.h2.attrs(sx(styles.heading)).children(a.comments.length === 0 ? "Comments" : `Comments · ${a.comments.length}`),
					a.comments.length === 0
						? h.p.attrs(sx(styles.status)).children("No comments yet. Say what to change; the agent reads it and revises.")
						: h.ul.attrs({ "aria-label": "Comments on this page", ...sx(styles.comments) }).children(a.comments.map((c) => h.li.key(c.id).attrs(sx(styles.comment)).children(
							h.p.attrs(sx(styles.commentBody)).children(c.body),
							h.p.attrs(sx(styles.meta)).children(`${c.author} on version ${c.version} · ${relativeTime(c.at, now)} · ${c.relay === "sent" ? "the agent has it" : "sending to the agent…"}`),
						))),
					h.form.attrs({ "aria-label": "Comment on this page", ...sx(styles.form) }).on("submit", ArtifactsPageMessage.SubmittedComment(), { preventDefault: true }).children(
						Textarea(h).attrs({ "aria-label": "Your comment", placeholder: `What should change in version ${shown.version}?`, rows: "3", maxlength: String(MAX_COMMENT) }).value(model.comment).on("input", ({ value }) => ArtifactsPageMessage.EditedComment({ text: value })),
						h.div.attrs(sx(styles.actions)).children(h.button.attrs({ type: "submit", ...sx(...buttonStyle({ size: "sm", emphasis: "solid" })) }).disabled(model.pending).children("Send to the agent")),
					),
				),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status) }).children(model.notice),
			),
		),
	)]
}

/** The artifacts page, writing through `Workspaces`. */
export const ArtifactsPage = ArtifactsPageNoDeps.pipe(Component.provide(ActOnArtifact.layer.pipe(Layer.provide(WorkspacesLive))))
