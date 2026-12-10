import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../../../Button.ts"
import { Popover, PopoverTrigger } from "../../../Popover.ts"
import { SearchList } from "../../../SearchList.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, family, font, space } from "../../../tokens.stylex.ts"
import { ListBranches } from "../queries/ListBranches.ts"
import { WorkspacesLive } from "../services/Workspaces.ts"

// The branch an open pull request merges into, changed from a branch search. The host answers on its
// own time: until it does, the old branch stays and the new one is named as on its way. A branch the
// host refuses is said in its words until the person tries another.

const Message = UiSchema.TaggedEnum({
	ToggledSearch: { open: Schema.Boolean },
	SearchedBranches: { query: Schema.String },
	PickedBranch: { name: Schema.String },
})

export const TargetBranchEvents = UiSchema.TaggedEnum({
	/** the person picked a branch for the pull request to merge into */
	RequestedChange: { base: Schema.String },
})

const styles = stylex.create({
	root: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0, fontSize: font.sm },
	label: { color: color.muted },
	branch: { fontFamily: family.mono, fontSize: font.xs, overflowWrap: "anywhere" },
	moving: { color: color.muted },
	refused: { flexBasis: "100%", margin: 0, color: color.danger, fontSize: font.sm },
	list: { display: "flex", flexDirection: "column", gap: space.xs, inlineSize: "min(88vw, 340px)" },
	hint: { margin: 0, paddingInline: space.md, paddingBlockEnd: space.xs, fontSize: font.xs, color: color.faint },
})

export const TargetBranchNoDeps = Html.component({
	name: "TargetBranch",
	props: Schema.Struct({
		repo: Schema.String,
		/** where the pull request merges now */
		base: Schema.String,
		/** the pull request's own branch: it can't merge into itself */
		branch: Schema.String,
		/** the base the host is being asked to move it onto, until it answers */
		movingTo: Schema.NullOr(Schema.String),
		/** why the last move was refused, or null */
		refused: Schema.NullOr(Schema.String),
		/** the person may change it, and the pull request is open */
		canChange: Schema.Boolean,
		/** the request is on its way */
		pending: Schema.Boolean,
	}),
	model: Schema.Struct({ open: Schema.Boolean, query: Schema.String }),
	message: Message,
	events: TargetBranchEvents,
	queries: {
		// read as the person types, while the list is open
		branches: { query: ListBranches, args: ({ model, props }) => (model.open ? { repo: props.repo, query: model.query } : undefined) },
	},
	restore: false,
}).make({
	init: () => ({ open: false, query: "" }),
	update: {
		ToggledSearch: ($, { open }) => $.evolve({ open, query: open ? $.model.query : "" }),
		SearchedBranches: ($, { query }) => $.evolve({ query }),
		PickedBranch: ($, { name }) => name === $.props.base || name === $.props.branch
			? $.evolve({ open: false, query: "" })
			: $.evolve({ open: false, query: "" }).emit(TargetBranchEvents.RequestedChange({ base: name })),
	},
	view: (h, model) => {
		const popover = h.id("target-branches")
		const found = AsyncResult.isSuccess(h.queries.branches) ? h.queries.branches.value : null
		const rows = (found?.branches ?? []).filter((b) => b.name !== h.props.branch)
		const moving = h.props.movingTo
		const searching = AsyncResult.isInitial(h.queries.branches) || AsyncResult.isWaiting(h.queries.branches)
		return h.div.attrs({ "aria-label": "Target branch", ...sx(styles.root) }).children(
			h.span.attrs(sx(styles.label)).children("Merges into"),
			h.code.attrs(sx(styles.branch)).children(h.props.base),
			h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.moving) }).children(moving === null ? null : `Moving to ${moving}…`),
			h.props.canChange && moving === null && [
				PopoverTrigger(h, { target: popover, style: buttonStyle({ size: "sm", emphasis: "ghost" }) })
					.attrs({ "aria-label": "Change target branch", "aria-expanded": model.open ? "true" : "false", ...(h.props.pending ? { "aria-disabled": "true" } : {}) })
					.children("Change"),
				Popover(h, {
					id: popover, open: model.open, label: "Target branches", side: "bottom", align: "start",
					onOpenChange: (open) => Message.ToggledSearch({ open }),
					children: [h.div.attrs(sx(styles.list)).children(
						SearchList(h, {
							key: `target:${h.props.repo}`,
							props: {
								label: "Find a branch", placeholder: "Search branches", filter: "none", selected: h.props.base, agentId: "agent-studio-target-branch",
								empty: searching ? "Searching…" : model.query === "" ? "No branches" : `No branch matches “${model.query}”`,
								items: rows.map((b) => ({
									value: b.name, label: b.name,
									detail: b.name === h.props.base ? "Where it merges now" : b.default ? "Default branch" : "Merge into this branch",
									disabled: b.name === h.props.base,
								})),
							},
							onEmit: {
								Searched: ({ query }) => Message.SearchedBranches({ query }),
								Picked: ({ value }) => Message.PickedBranch({ name: value }),
							},
						}),
						found?.truncated === true && h.p.attrs(sx(styles.hint)).children("Showing the first matches. Type more to narrow them."),
					)],
				}),
			],
			h.props.refused !== null && h.props.refused !== "" && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(h.props.refused),
		)
	},
})

export const TargetBranch = TargetBranchNoDeps.pipe(Component.provide(ListBranches.layer.pipe(Layer.provide(WorkspacesLive))))
