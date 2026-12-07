import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import type { MemoryEntry, Skill } from "../../domain/Bot.ts"
import { ListMemory } from "../../queries/ListMemory.ts"
import { ReloadBots } from "../../queries/ReloadBots.ts"
import { ListSkills } from "../../queries/ListSkills.ts"

// What a bot has learned, on a phone: its memory grouped as the browser groups it, or its skills.
// Both read here; correcting, forgetting and editing stay in the browser for now.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.sm },
	row: { gap: t.space.xs, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg, flex: 1 },
	text: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	desc: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
} as const))

const groupsOf = <A>(items: ReadonlyArray<A>, key: (a: A) => string) => {
	const out = new Map<string, Array<A>>()
	for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item])
	return [...out]
}

const LearnedMessage = UiSchema.TaggedEnum({ PressedRetry: {} })

export const Learned = Native.component({
	name: "Learned",
	props: Schema.Struct({ bot: Schema.String, show: Schema.Literals(["memory", "skills"]) }),
	model: Schema.Struct({}),
	message: LearnedMessage,
	reads: { theme: themeSource },
	queries: {
		memory: { query: ListMemory, args: ({ props }) => ({ bot: props.bot }) },
		skills: { query: ListSkills, args: ({ props }) => ({ bot: props.bot }) },
	},
}).make({
	init: () => ({}),
	update: { PressedRetry: ($) => $.run(ReloadBots.make()) },
	view: (h) => {
		const s = styles(themeOf(h))
		const memory = h.props.show === "memory"
		const result: AsyncResult.AsyncResult<unknown, unknown> = memory ? h.queries.memory : h.queries.skills
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: memory ? "Loading its memory" : "Loading its skills", fill: true, retry: LearnedMessage.PressedRetry(), ready: () => null }))

		const memoryRow = (e: MemoryEntry) => h.view.key(e.id).style(s.row).prop("accessible", true).prop("accessibilityLabel", [e.state === "proposed" ? "Proposed" : undefined, e.text, e.author].filter((x) => x !== undefined).join(". ")).children(
			h.view.style(s.top).children(
				h.text.style({ ...s.text, flex: 1 }).children(e.text),
				e.state === "proposed" && Badge(h, { label: "Proposed", tone: "warning", size: "sm" }),
			),
			(e.author !== undefined || e.source !== undefined) && h.text.style(s.meta).children([e.author, e.source?.label].filter((x) => x !== undefined).join(" · ")),
		)
		const skillRow = (k: Skill) => h.view.key(k.id).style(s.row).prop("accessible", true).prop("accessibilityLabel", [k.name, k.enabled === false ? "Off" : undefined, k.description].filter((x) => x !== undefined).join(". ")).children(
			h.view.style(s.top).children(
				h.text.style(s.name).children(k.name),
				k.draft === true && Badge(h, { label: "Draft", tone: "warning", size: "sm" }),
				k.enabled === false && Badge(h, { label: "Off", size: "sm" }),
			),
			h.text.style(s.desc).children(k.description),
			(k.origin !== undefined || k.usage !== undefined) && h.text.style(s.meta).children([k.origin, k.usage].filter((x) => x !== undefined).join(" · ")),
		)

		if (memory) {
			const entries = AsyncResult.getOrElse(h.queries.memory, () => [])
			if (entries.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "Nothing remembered yet", hint: "Tell it something to keep, in its conversation." }))
			return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
				groupsOf(entries, (e) => e.group ?? "Notes").flatMap(([group, rows]) => [
					h.text.key(`h-${group}`).style(s.heading).prop("role", "heading").children(group),
					...rows.map(memoryRow),
				]),
			)
		}
		const skills = AsyncResult.getOrElse(h.queries.skills, () => [])
		if (skills.length === 0) return h.view.style(s.screen).children(EmptyState(h, { title: "No skills yet", hint: "Skills it learns show here." }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(skills.map(skillRow))
	},
})
