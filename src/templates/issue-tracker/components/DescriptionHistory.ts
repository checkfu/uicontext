import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block } from "../../../Blocks.ts"
import { Button } from "../../../Button.ts"
import { VersionHistory } from "../../../canvas/VersionHistory.ts"
import { versionItems } from "../../../canvas/VersionHistory.core.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { localeSource } from "../../../Locale.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, space, stroke } from "../../../tokens.stylex.ts"
import { issueKeysOf } from "../rich-text.ts"
import { type DescriptionVersion, members } from "../domain/Issue.ts"
import { personName } from "../domain/Workspace.ts"
import { GetDescriptionHistory } from "../queries/GetDescriptionHistory.ts"
import { ReloadIssues } from "../queries/ReloadIssues.ts"
import { IssuesLive } from "../services/Issues.ts"
import { RichEditor } from "./RichEditor.ts"

// An issue's description as it was: each version with who left it and when, newest first, and the
// one picked read beside the list. Restore puts it back as the newest version, so nothing is lost.

const DescriptionHistoryMessage = UiSchema.TaggedEnum({
	PickedVersion: { id: Schema.String },
	Ignored: {},
	ClickedRestore: { id: Schema.String },
	ClickedClose: {},
	ClickedRetry: {},
})

export const DescriptionHistoryEvents = UiSchema.TaggedEnum({
	RequestedClose: {},
	/** put the description back as it was */
	RequestedRestore: { blocks: Schema.Array(Block) },
})

const styles = stylex.create({
	split: {
		display: "grid", gap: space.lg, minHeight: 0,
		gridTemplateColumns: { default: "minmax(200px, 240px) minmax(0, 1fr)", "@container (max-width: 559px)": "minmax(0, 1fr)" },
	},
	list: { minWidth: 0, overflowY: "auto", overscrollBehavior: "contain", maxHeight: { default: 420, "@container (max-width: 559px)": 200 } },
	preview: {
		minWidth: 0, maxHeight: 420, overflowY: "auto", overscrollBehavior: "contain", padding: space.md,
		borderRadius: corner.card, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, backgroundColor: color.panel,
	},
	frame: { containerType: "inline-size" },
})

/** The versions as the kit's list reads them: each named by who left it, none folded away. */
const asFiles = (versions: ReadonlyArray<DescriptionVersion>) => versions.map((v) => ({ id: v.id, name: null, author: personName(v.author), at: v.at }))

export const DescriptionHistoryNoDeps = Html.component({
	name: "TrackerDescriptionHistory",
	props: Schema.Struct({ issue: Schema.String, now: Schema.String }),
	model: Schema.Struct({ picked: Schema.NullOr(Schema.String) }),
	message: DescriptionHistoryMessage,
	events: DescriptionHistoryEvents,
	reads: { locale: localeSource },
	queries: { history: { query: GetDescriptionHistory, args: ({ props }) => ({ id: props.issue }) } },
}).make({
	init: () => ({ picked: null }),
	update: {
		PickedVersion: ($, { id }) => $.evolve({ picked: id }),
		Ignored: ($) => $.model,
		ClickedRestore: ($, { id }) => {
			const version = AsyncResult.getOrElse($.queries.history, () => []).find((v) => v.id === id)
			return version === undefined ? $.model : $.evolve({ picked: null }).emit(DescriptionHistoryEvents.RequestedRestore({ blocks: version.blocks }))
		},
		ClickedClose: ($) => $.emit(DescriptionHistoryEvents.RequestedClose()),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => Dialog(h, {
		open: true,
		title: "Description history",
		size: "lg",
		onOpenChange: () => DescriptionHistoryMessage.ClickedClose(),
		children: [DialogBody(h, [QueryView(h, h.queries.history, {
			label: "Loading the description's history",
			loading: () => SkeletonList(h, { label: "Loading the description's history", shape: "rows", count: 3 }),
			copy: { Unreachable: "Couldn’t load the description’s history.", IssueNotFound: "This issue no longer exists." },
			retry: DescriptionHistoryMessage.ClickedRetry(),
			ready: (versions) => {
				const files = asFiles(versions)
				const shown = versions.find((v) => v.id === model.picked) ?? versions[0]
				return h.div.attrs(sx(styles.frame)).children(h.div.attrs(sx(styles.split)).children(
					h.div.attrs(sx(styles.list)).children(VersionHistory(h, {
						versions: files,
						current: model.picked,
						// every run shows open, so there's nothing to fold
						open: versionItems(files).flatMap((item) => (item._tag === "run" ? [item.first] : [])),
						now: h.props.now,
						onCurrentChange: (id) => DescriptionHistoryMessage.PickedVersion({ id }),
						onToggleRun: () => DescriptionHistoryMessage.Ignored(),
						onRestore: (id) => DescriptionHistoryMessage.ClickedRestore({ id }),
					})),
					shown !== undefined && h.div.attrs(sx(styles.preview)).children(RichEditor(h, {
						key: `version:${shown.id}`,
						id: `description-version-${shown.id}`,
						label: `Description as ${personName(shown.author)} left it`,
						blocks: shown.blocks,
						people: members,
						teamKeys: issueKeysOf([]),
						readOnly: true,
						density: "compact",
						onChange: () => DescriptionHistoryMessage.Ignored(),
					})),
				))
			},
		})])],
		footer: [Button(h, { emphasis: "ghost" }).attrs({ type: "button" }).on("click", DescriptionHistoryMessage.ClickedClose()).children("Close")],
	}),
})

export const DescriptionHistory = DescriptionHistoryNoDeps.pipe(Component.provide(GetDescriptionHistory.layer.pipe(Layer.provide(IssuesLive))))
