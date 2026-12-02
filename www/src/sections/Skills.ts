import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Schema } from "effect"
import { Skill, SkillLibrary } from "../../../src/kit/Skills.ts"
import { Section } from "../Section.ts"

// K-SKILLS: a library with scopes, a draft the agent wrote, a published skill with unsynced edits,
// and a read-only repository skill. The section plays the app.

const Message = UiSchema.TaggedEnum({
	Scope: { scope: Schema.String },
	Saved: { skill: Schema.NullOr(Schema.String), name: Schema.String, description: Schema.String, body: Schema.String },
	Enabled: { skill: Schema.String, on: Schema.Boolean },
	Published: { skill: Schema.String, publish: Schema.Boolean },
	Synced: { skill: Schema.String },
	Defaulted: { skill: Schema.String, on: Schema.Boolean },
	Accepted: { skill: Schema.String },
	Declined: { skill: Schema.String },
	Deleted: { skill: Schema.String },
	PickedSkillFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	Imported: { skills: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String, body: Schema.String })) },
})

// Reads each Markdown file: `name:` and `description:` from its front matter, the rest as the body.
const ReadSkills = Command.make("ReadSkillFiles", { args: { files: Schema.Array(Schema.instanceOf(File)) } }, ({ files }) =>
	Effect.forEach(files, (file) =>
		Effect.promise(() => file.text()).pipe(
			Effect.map((text) => {
				const front = /^---\n([\s\S]*?)\n---\n?/u.exec(text)
				const field = (key: string) => new RegExp(`^${key}:\\s*(.+)$`, "mu").exec(front?.[1] ?? "")?.[1]?.trim()
				return {
					name: field("name") ?? file.name.replace(/\.md$/u, ""),
					description: field("description") ?? "Imported skill",
					body: front === null ? text : text.slice(front[0].length),
				}
			}),
		),
	).pipe(Effect.map((skills) => Message.Imported({ skills }))),
)

const seed: ReadonlyArray<Skill> = [
	{
		id: "draft",
		name: "File expense reports",
		description: "Use when someone asks to submit receipts from the month.",
		body: "1. Collect the receipts from the thread.\n2. Fill the expense form.\n3. Ask before submitting.",
		draft: true,
		origin: "Written by the agent from your recording",
	},
	{
		id: "triage",
		name: "Triage new tickets",
		description: "Use when a ticket arrives without a priority or owner.",
		body: "Read the ticket, set a priority from the rubric, and assign the on-call engineer.",
		published: true,
		unsynced: true,
		enabled: true,
		version: "v4",
		usage: "Used in 12 runs this week",
	},
	{
		id: "summary",
		name: "Weekly summary",
		description: "Use on Mondays to summarize last week's closed work.",
		published: false,
		enabled: false,
		isDefault: true,
	},
	{
		id: "deploy",
		name: "Deploy checklist",
		description: "Use before any production deploy.",
		origin: "From acme/web/.agents/skills/deploy.md",
		enabled: true,
		readOnly: {
			tone: "neutral",
			text: "Repository skills change by pull request.",
			href: "#repo-file",
			linkLabel: "Open the file",
		},
	},
]

export const SkillsSection = Html.component({
	name: "SkillsSection",
	model: Schema.Struct({ skills: Schema.Array(Skill), scope: Schema.String, count: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ skills: seed, scope: "personal", count: 0 }),
	update: {
		Scope: ($, { scope }) => $.evolve({ scope }),
		Saved: ($, s) =>
			s.skill === null
				? $.evolve({
						skills: (all) => [
							...all,
							{
								id: `new-${$.model.count}`,
								name: s.name,
								description: s.description,
								body: s.body,
								enabled: true,
								published: false,
							},
						],
						count: $.model.count + 1,
					})
				: $.evolve({
						skills: (all) =>
							all.map((x) =>
								x.id === s.skill
									? {
											...x,
											name: s.name,
											description: s.description,
											body: s.body,
											unsynced: x.published === true ? true : x.unsynced,
										}
									: x,
							),
					}),
		Enabled: ($, { skill, on }) =>
			$.evolve({ skills: (all) => all.map((x) => (x.id === skill ? { ...x, enabled: on } : x)) }),
		Published: ($, { skill, publish }) =>
			$.evolve({
				skills: (all) => all.map((x) => (x.id === skill ? { ...x, published: publish, unsynced: false } : x)),
			}),
		Synced: ($, { skill }) =>
			$.evolve({ skills: (all) => all.map((x) => (x.id === skill ? { ...x, unsynced: false } : x)) }),
		Defaulted: ($, { skill, on }) =>
			$.evolve({ skills: (all) => all.map((x) => (x.id === skill ? { ...x, isDefault: on } : x)) }),
		Accepted: ($, { skill }) =>
			$.evolve({
				skills: (all) =>
					all.map((x) =>
						x.id === skill ? { ...x, draft: false, enabled: true, published: false, origin: "Taught by you" } : x,
					),
			}),
		Declined: ($, { skill }) => $.evolve({ skills: (all) => all.filter((x) => x.id !== skill) }),
		Deleted: ($, { skill }) => $.evolve({ skills: (all) => all.filter((x) => x.id !== skill) }),
		PickedSkillFiles: ($, { files }) => $.evolve({}).run(ReadSkills.make({ files })),
		// imported skills arrive as drafts, for a person to accept
		Imported: ($, { skills }) =>
			$.evolve({
				skills: (all) => [
					...skills.map((s, i) => ({ id: `imported-${all.length + i}`, ...s, draft: true, origin: "Imported" })),
					...all,
				],
			}),
	},
	view: (h, model) =>
		Section(h, {
			title: "Skill library",
			children: [
				SkillLibrary(h, {
					props: {
						id: "bot",
						agentId: "gallery-skills",
						label: "Skills",
						skills: model.scope === "personal" ? model.skills : [],
						scopes: [
							{ id: "personal", label: "Personal" },
							{ id: "team", label: "Team" },
						],
						scope: model.scope,
						can: ["create", "edit", "delete", "publish", "sync", "enable", "default", "accept", "import"],
						limit: { used: model.skills.length, max: 50 },
						empty: { title: "No team skills yet", hint: "Publish a personal skill to share it with the team." },
					},
					onEmit: {
						RequestedScope: ({ scope }) => Message.Scope({ scope }),
						RequestedSave: ({ skill, name, description, body }) => Message.Saved({ skill, name, description, body }),
						RequestedEnable: ({ skill, on }) => Message.Enabled({ skill, on }),
						RequestedPublish: ({ skill, publish }) => Message.Published({ skill, publish }),
						RequestedSync: ({ skill }) => Message.Synced({ skill }),
						RequestedDefault: ({ skill, on }) => Message.Defaulted({ skill, on }),
						RequestedAccept: ({ skill }) => Message.Accepted({ skill }),
						RequestedDecline: ({ skill }) => Message.Declined({ skill }),
						RequestedDelete: ({ skill }) => Message.Deleted({ skill }),
						RequestedImport: ({ files }) => Message.PickedSkillFiles({ files }),
					},
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
