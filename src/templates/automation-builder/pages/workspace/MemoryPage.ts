import { Command, Component, UiSchema } from "effect/ui"
import { EmptyState } from "../../../../States.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { MemoryViewer } from "../../../../Memory.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { memoryEntries } from "../../domain/Memory.ts"
import { ForgetNotes, GetMemory } from "../../queries/Memory.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR, workflowHref } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/memory`: what agent steps remember. An agent step with "Remember across runs" on keeps short
// notes for its workflow and reads them at the start of each run. Here anyone sees every workflow's
// notes, with the step and run each came from, and deletes the ones that are wrong or old.

export const MemoryPageMessage = UiSchema.TaggedEnum({
	RequestedForget: { workflow: Schema.String, note: Schema.optional(Schema.String) },
	Settled: {},
	Refused: { reason: Schema.String },
	ClickedRetry: {},
})

const Pending = Schema.NullOr(Schema.Struct({ workflow: Schema.String, action: Schema.String, entry: Schema.optional(Schema.String) }))

export const MemoryPageNoDeps = Html.component({
	name: "MemoryPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ pending: Pending, refusal: Schema.NullOr(Schema.Struct({ workflow: Schema.String, reason: Schema.String })) }),
	message: MemoryPageMessage,
	reads: { locale: localeSource },
	queries: { memory: { query: GetMemory, args: () => ({}) } },
	restore: () => ({ pending: null, refusal: null }),
}).make({
	init: () => ({ pending: null, refusal: null }),
	update: {
		RequestedForget: ($, { workflow, note }) =>
			$.evolve({ pending: { workflow, action: note === undefined ? "reset" : "forget", ...(note === undefined ? {} : { entry: note }) }, refusal: null })
				.run(ForgetNotes.make({ workflow, ...(note === undefined ? {} : { note }) }).pipe(Command.match({
					onSuccess: () => MemoryPageMessage.Settled(),
					onFailure: ({ reason }) => MemoryPageMessage.Refused({ reason }),
				}))),
		Settled: ($) => $.evolve({ pending: null }),
		Refused: ($, { reason }) => $.evolve({ pending: null, refusal: $.model.pending === null ? null : { workflow: $.model.pending.workflow, reason } }),
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
	},
	view: (h, model) =>
		h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Memory" }] }),
			// the title and what the page is for show at once; the notes load under them
			h.div.attrs(sx(styles.scroll)).children(SettingsBody(h, {
				title: "Memory",
				lead: "Agent steps with “Remember across runs” on keep short notes here, one set per workflow. They read them at the start of each run. Delete any note that’s wrong or no longer true.",
				children: QueryView(h, h.queries.memory, {
					label: "Loading memory",
					loading: () => SkeletonList(h, { label: "Loading memory", shape: "rows", count: 4 }),
					copy: { Unreachable: "Couldn’t load what the agents remember." },
					retry: MemoryPageMessage.ClickedRetry(),
					ready: (all) => all.length === 0
						? EmptyState(h, { title: "Nothing remembered yet", hint: "Turn on “Remember across runs” on an agent step.", density: "compact" })
						: all.map((memory) =>
							SettingsSection(h, {
								title: memory.title,
								description: memory.notes.length === 0 ? "Nothing remembered yet." : `${formatCount(memory.notes.length, "note", "notes", localeOf(h, undefined) ?? "en-US")} from ${memory.steps.map((s) => s.title).join(", ")}`,
								card: false,
								aside: h.a.attrs({ href: workflowHref(memory.workflow), ...sx(styles.open) }).children("Open workflow"),
								children: MemoryViewer(h, {
									key: memory.workflow,
									props: {
										id: memory.workflow, label: `What ${memory.title} remembers`, hideLabel: true,
										entries: memoryEntries(memory),
										can: ["forget", "reset"],
										empty: { title: "Nothing remembered yet", hint: "Notes show up after the agent step’s next run." },
										resetText: `Every note agent steps in ${memory.title} keep. They start fresh on the next run.`,
										timeZone, locale: localeOf(h, undefined) ?? "en-US",
										pending: model.pending?.workflow === memory.workflow ? { action: model.pending.action, ...(model.pending.entry === undefined ? {} : { entry: model.pending.entry }) } : null,
										refusal: model.refusal?.workflow === memory.workflow ? model.refusal.reason : null,
										agentId: `workflow-memory:${memory.workflow}`,
									},
									onEmit: only({
										RequestedForget: ({ entry }) => MemoryPageMessage.RequestedForget({ workflow: memory.workflow, note: entry }),
										RequestedReset: () => MemoryPageMessage.RequestedForget({ workflow: memory.workflow }),
									}),
								}),
							})),
				}),
			})),
		),
})

const styles = stylex.create({
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	open: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontSize: font.sm, textUnderlineOffset: 3, whiteSpace: "nowrap" },
})

export const MemoryPage = MemoryPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetMemory.layer, ForgetNotes.layer).pipe(Layer.provide(WorkflowsLive))))
