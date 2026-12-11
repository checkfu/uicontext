import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PageBar } from "../../../AppFrame.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, tracking, weight } from "../../../tokens.stylex.ts"
import { HomeList } from "../components/HomeList.ts"
import { NewWorkspace } from "../components/NewWorkspace.ts"
import { SIDEBAR, StudioRoute, workspaceRoute } from "../routes.ts"
import { only } from "../../../Emit.ts"

// `/`: start a workspace; every workspace, grouped by status, folds away under it. The agent starts as soon as
// the workspace is created, and the page opens it.

export const HomePageMessage = UiSchema.TaggedEnum({ CreatedWorkspace: { id: Schema.String } })

const HomePageProps = Schema.Struct({ now: Schema.String })

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	scroll: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	// the drawer's button on a phone; a wide frame has the sidebar beside it, so no header at all
	bar: { display: { default: "none", "@container (max-width: 639px)": "contents" } },
	body: { display: "flex", flexDirection: "column", gap: space.xl, inlineSize: "100%", maxInlineSize: 720, marginInline: "auto", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: { default: "22svh", "@container (max-width: 639px)": space.xl } },
	title: { margin: 0, fontSize: font.xl, lineHeight: leading.body, fontWeight: weight.semibold, letterSpacing: tracking.title, textAlign: "center" },
	// every workspace, filters and archive included: folded away under the composer
	all: { fontSize: font.sm, color: color.muted },
	allSummary: { inlineSize: "fit-content", marginInline: "auto", paddingInline: space.sm, borderRadius: corner.control, cursor: "pointer", listStyle: "none", lineHeight: density.control, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	allBody: { paddingBlockStart: space.lg },
})

export const HomePage = Html.component({
	name: "HomePage",
	props: HomePageProps,
	model: Schema.Struct({}),
	message: HomePageMessage,
}).make({
	init: () => ({}),
	update: {
		CreatedWorkspace: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id)).pipe(Command.asNoop)),
	},
	view: (h) => h.div.attrs(sx(styles.page)).children(
		// the question below is the page's heading; on a phone this row holds the sidebar's button
		h.div.attrs(sx(styles.bar)).children(PageBar(h, { trail: [{ label: "Home" }], heading: false, sidebarId: SIDEBAR })),
		h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.h1.attrs(sx(styles.title)).children("What should an agent work on?"),
			NewWorkspace(h, { key: "home", props: { autoFocus: true }, onEmit: only({ RequestedCreate: ({ id }) => HomePageMessage.CreatedWorkspace({ id }) }) }),
			h.details.attrs(sx(styles.all)).children(
				h.summary.attrs(sx(styles.allSummary)).children("All workspaces"),
				h.div.attrs(sx(styles.allBody)).children(HomeList(h, { key: "list", props: { now: h.props.now } })),
			),
		)),
	),
})
