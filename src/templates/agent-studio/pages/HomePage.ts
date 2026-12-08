import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DiffStat } from "../../../DiffStat.ts"
import { statusWords, WorkspaceGlyph } from "../../../WorkspaceList.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight, typography } from "../../../tokens.stylex.ts"
import { since } from "../../shared/clock.ts"
import { NewWorkspace } from "../components/NewWorkspace.ts"
import { diffSize, statusOf, Workspace } from "../domain/Workspace.ts"
import { StudioRoute, workspaceHref, workspaceRoute } from "../routes.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`: start a workspace, and see what needs you across every one. The agent starts as soon as the
// workspace is created, and the page opens it.

export const HomePageMessage = UiSchema.TaggedEnum({ CreatedWorkspace: { id: Schema.String } })

const HomePageProps = Schema.Struct({ now: Schema.String, workspaces: Schema.Array(Workspace) })

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xxl, inlineSize: "100%", maxInlineSize: 720, marginInline: "auto", paddingInline: space.xl, paddingBlock: { default: "12svh", "@container (max-width: 639px)": space.xl } },
	title: { margin: 0, fontSize: { default: 28, "@container (max-width: 639px)": font.xl }, fontFamily: typography.pageTitleFamily, fontWeight: typography.pageTitleWeight, letterSpacing: typography.pageTitleTracking, textAlign: "center" },
	section: { display: "flex", flexDirection: "column", gap: space.sm },
	label: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.faint, letterSpacing: "0.04em", textTransform: "uppercase" },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden", backgroundColor: color.panel },
	row: {
		display: "grid",
		gridTemplateColumns: "16px minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.md,
		paddingInline: space.lg,
		paddingBlock: space.md,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	divider: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	text: { display: "flex", flexDirection: "column", minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	sub: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	end: { display: "flex", alignItems: "center", gap: space.md, fontSize: font.xs, color: color.faint, whiteSpace: "nowrap" },
})

const needsYou = (w: Workspace) => {
	const s = statusOf(w)
	return !w.archived && (s === "waiting" || s === "failed" || s === "conflicts" || s === "ready" || w.unread)
}

export const HomePage = Html.component({
	name: "HomePage",
	props: HomePageProps,
	model: Schema.Struct({}),
	message: HomePageMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({}),
	update: {
		CreatedWorkspace: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
	},
	view: (h) => h.div.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.body)).children(
		h.h1.attrs(sx(styles.title)).children("What should an agent work on?"),
		NewWorkspace(h, { key: "home", props: { autoFocus: true }, onEmit: only({ RequestedCreate: ({ id }) => HomePageMessage.CreatedWorkspace({ id }) }) }),
		NeedsYou(h, { workspaces: h.props.workspaces, now: h.props.now }),
	)),
})

/** The workspaces that want a look, for the home screen: needs an answer, a failed check, ready to merge, unread. */
export const NeedsYou = <M>(h: Html.H<M>, o: { readonly workspaces: ReadonlyArray<Workspace>; readonly now: string }) => {
	const rows = o.workspaces.filter(needsYou)
	if (rows.length === 0) return null
	return h.section.attrs({ "aria-labelledby": "needs-you", ...sx(styles.section) }).children(
		h.h2.attrs({ id: "needs-you", ...sx(styles.label) }).children("Needs a look"),
		h.ul.attrs(sx(styles.list)).children(rows.map((w, i) => {
			const status = statusOf(w)
			// a change the sample clock hasn't reached yet still reads as just now, never "in 2 minutes"
			return h.li.key(w.id).attrs(sx(i > 0 && styles.divider)).children(h.a.attrs({ href: workspaceHref(w.id), ...sx(styles.row) }).children(
				WorkspaceGlyph(h, status),
				h.span.attrs(sx(styles.text)).children(
					h.span.attrs(sx(styles.name)).children(w.title),
					h.span.attrs(sx(styles.sub)).children(`${statusWords[status] || (w.unread ? "New reply" : "")} · ${w.repo}`),
				),
				h.span.attrs(sx(styles.end)).children(diffSize(w).additions + diffSize(w).deletions > 0 && DiffStat(h, diffSize(w)), since(Date.parse(w.updatedAt) > Date.parse(o.now) ? o.now : w.updatedAt, o.now, localeOf(h, undefined) ?? "en-US")),
			))
		})),
	)
}
