import * as Native from "@effect/ui-native/Native"
import { Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block } from "../../../../Blocks.ts"
import { versionItems } from "../../../../canvas/VersionHistory.core.ts"
import { VersionHistory } from "../../../../native/canvas/VersionHistory.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type DescriptionVersion, members } from "../../domain/Issue.ts"
import { personName } from "../../domain/Workspace.ts"
import { GetDescriptionHistory } from "../../queries/GetDescriptionHistory.ts"
import { issueKeysOf } from "../../rich-text.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { RichEditor } from "../RichEditor.ts"

// An issue's description as it was, in a sheet: each version with who left it and when, newest
// first, and the one picked read below. Restore puts it back as the newest version.

const DescriptionHistoryMessage = UiSchema.TaggedEnum({
	PickedVersion: { id: Schema.String },
	PressedRestore: { id: Schema.String },
	Closed: {},
	Ignored: {},
})

export const DescriptionHistoryEvents = UiSchema.TaggedEnum({
	RequestedClose: {},
	RequestedRestore: { blocks: Schema.Array(Block) },
})

const styles = themed((t) => ({
	body: { gap: t.space.lg },
	preview: { padding: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

const asFiles = (versions: ReadonlyArray<DescriptionVersion>) => versions.map((v) => ({ id: v.id, name: null, author: personName(v.author), at: v.at }))

export const DescriptionHistoryNoDeps = Native.component({
	name: "TrackerDescriptionHistory",
	props: Schema.Struct({ issue: Schema.String, now: Schema.String }),
	model: Schema.Struct({ picked: Schema.NullOr(Schema.String) }),
	message: DescriptionHistoryMessage,
	events: DescriptionHistoryEvents,
	reads: { theme: themeSource },
	queries: { history: { query: GetDescriptionHistory, args: ({ props }) => ({ id: props.issue }) } },
}).make({
	init: () => ({ picked: null }),
	update: {
		PickedVersion: ($, { id }) => $.evolve({ picked: id }),
		PressedRestore: ($, { id }) => {
			const version = AsyncResult.getOrElse($.queries.history, () => []).find((v) => v.id === id)
			return version === undefined ? $.model : $.emit(DescriptionHistoryEvents.RequestedRestore({ blocks: version.blocks }))
		},
		Closed: ($) => $.emit(DescriptionHistoryEvents.RequestedClose()),
		Ignored: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.history
		const versions = AsyncResult.getOrElse(result, () => [])
		const files = asFiles(versions)
		const shown = versions.find((v) => v.id === model.picked) ?? versions[0]
		const body = AsyncResult.isFailure(result)
			? h.text.style(s.problem).prop("role", "alert").children("Couldn't load the description's history.")
			: !AsyncResult.isSuccess(result) ? SkeletonList(h, { label: "Loading the description's history", count: 3 })
			: h.view.style(s.body).children(
				VersionHistory(h, {
					versions: files,
					current: model.picked,
					// every run shows open, so there's nothing to fold
					open: versionItems(files).flatMap((item) => (item._tag === "run" ? [item.first] : [])),
					now: h.props.now,
					onCurrentChange: (id) => DescriptionHistoryMessage.PickedVersion({ id }),
					onToggleRun: () => DescriptionHistoryMessage.Ignored(),
					onRestore: (id) => DescriptionHistoryMessage.PressedRestore({ id }),
				}),
				shown !== undefined && h.view.style(s.preview).children(RichEditor(h, {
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
			)
		return h.view.children(Sheet(h, {
			key: "description-history",
			open: true,
			title: "Description history",
			onOpenChange: (open) => (open ? undefined : DescriptionHistoryMessage.Closed()),
			children: [body],
		}))
	},
})

export const DescriptionHistory = DescriptionHistoryNoDeps.pipe(Component.provide(GetDescriptionHistory.layer.pipe(Layer.provide(IssuesLive))))
