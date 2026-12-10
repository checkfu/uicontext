import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PageBar } from "../../../AppFrame.ts"
import { sx } from "../../../Sx.ts"
import { font, space, typography } from "../../../tokens.stylex.ts"
import { HomeList } from "../components/HomeList.ts"
import { NewWorkspace } from "../components/NewWorkspace.ts"
import { SIDEBAR, StudioRoute, workspaceRoute } from "../routes.ts"
import { only } from "../../../Emit.ts"

// `/`: start a workspace, and every workspace below it, grouped by status. The agent starts as soon as
// the workspace is created, and the page opens it.

export const HomePageMessage = UiSchema.TaggedEnum({ CreatedWorkspace: { id: Schema.String } })

const HomePageProps = Schema.Struct({ now: Schema.String })

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	scroll: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xxl, inlineSize: "100%", maxInlineSize: 760, marginInline: "auto", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: { default: "12svh", "@container (max-width: 639px)": space.xl } },
	title: { margin: 0, fontSize: { default: typography.pageTitleSize, "@container (max-width: 639px)": font.xl }, lineHeight: typography.pageTitleLineHeight, fontFamily: typography.pageTitleFamily, fontWeight: typography.pageTitleWeight, letterSpacing: typography.pageTitleTracking, textAlign: "center" },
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
		PageBar(h, { trail: [{ label: "Home" }], heading: false, sidebarId: SIDEBAR }),
		h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.h1.attrs(sx(styles.title)).children("What should an agent work on?"),
			NewWorkspace(h, { key: "home", props: { autoFocus: true }, onEmit: only({ RequestedCreate: ({ id }) => HomePageMessage.CreatedWorkspace({ id }) }) }),
			HomeList(h, { key: "list", props: { now: h.props.now } }),
		)),
	),
})
