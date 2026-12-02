import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import {
	FileEditor,
	FileTree,
	type FileNode,
	PaneSwitcher,
	Terminal,
	type TerminalEntry,
} from "../../../src/kit/Shell.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

// K-SHELL-PANE: a session's workspace: the shell, the files and one file, behind a pane switcher.

const Message = UiSchema.TaggedEnum({
	ChosePane: { pane: Schema.String },
	Opened: { path: Schema.String },
	Saved: { path: Schema.String, value: Schema.String },
})

const styles = stylex.create({
	panes: { display: "flex", flexDirection: "column", gap: space.md, maxWidth: 880 },
	split: { display: "grid", gridTemplateColumns: "220px minmax(0, 1fr)", gap: space.md, alignItems: "start" },
	terminal: { height: 300, display: "flex", flexDirection: "column" },
})

const nodes: ReadonlyArray<FileNode> = [
	{
		path: "src",
		name: "src",
		kind: "dir",
		children: [
			{ path: "src/leads.ts", name: "leads.ts", kind: "file", status: "modified" },
			{ path: "src/enrich.ts", name: "enrich.ts", kind: "file", status: "added" },
			{ path: "src/legacy.ts", name: "legacy.ts", kind: "file", status: "deleted" },
			{
				path: "src/util",
				name: "util",
				kind: "dir",
				children: [{ path: "src/util/http.ts", name: "http.ts", kind: "file" }],
			},
		],
	},
	{
		path: "test",
		name: "test",
		kind: "dir",
		children: [{ path: "test/enrich.test.ts", name: "enrich.test.ts", kind: "file" }],
	},
	{ path: "package.json", name: "package.json", kind: "file" },
	{ path: "README.md", name: "README.md", kind: "file" },
]

const initialFiles = {
	"src/leads.ts": `import { enrich } from "./enrich.ts"\n\nexport const onLead = async (lead: Lead) => {\n\tconst company = await enrich(lead.email)\n\treturn { ...lead, company }\n}\n`,
	"src/enrich.ts": `export const enrich = async (email: string) => {\n\tconst domain = email.split("@")[1]\n\treturn lookup(domain)\n}\n`,
	"README.md": "# Leads\n\nEnriches each new lead with its company.\n",
}

const entries: ReadonlyArray<TerminalEntry> = [
	{
		id: "1",
		cwd: "~/leads",
		command: "bun install",
		output: [{ text: "Resolved, downloaded and extracted [12]\n42 packages installed [1.1s]" }],
		exitCode: 0,
	},
	{
		id: "2",
		cwd: "~/leads",
		command: "bun test",
		output: [
			{ text: "test/enrich.test.ts:\n✓ finds the company from the email [3.2ms]\n" },
			{
				text: "✗ handles a missing domain\n  TypeError: Cannot read properties of undefined (reading 'split')\n",
				error: true,
			},
			{ text: "\n 1 pass\n 1 fail" },
		],
		exitCode: 1,
	},
	{ id: "3", cwd: "~/leads", command: "bun test --watch", output: [{ text: "Watching for changes…" }], exitCode: null },
]

export const ShellSection = Html.component({
	name: "ShellSection",
	model: Schema.Struct({
		pane: Schema.String,
		open: Schema.String,
		files: Schema.Record(Schema.String, Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ pane: "shell", open: "src/leads.ts", files: initialFiles }),
	update: {
		ChosePane: ($, { pane }) => $.evolve({ pane }),
		Opened: ($, { path }) => $.evolve({ open: path, pane: "editor" }),
		Saved: ($, { path, value }) => $.evolve({ files: (f) => ({ ...f, [path]: value }) }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Shell and file panes",
			children: [
				h.div.attrs(sx(styles.panes)).children(
					PaneSwitcher(h, {
						label: "Workspace pane",
						panes: [
							{ id: "shell", label: "Shell", badge: "1" },
							{ id: "editor", label: "Editor" },
							{ id: "readonly", label: "Read-only file" },
						],
						selected: model.pane,
						onSelect: (pane) => Message.ChosePane({ pane }),
					}),
					model.pane === "shell"
						? h.div
								.key("shell")
								.attrs(sx(styles.terminal))
								.children(Terminal(h, { label: "Shell", entries, streaming: true }))
						: h.div
								.key("files")
								.attrs(sx(styles.split))
								.children(
									FileTree(h, {
										props: { id: "leads", label: "Files", nodes, selected: model.open, agentId: "gallery-files" },
										onEmit: { RequestedOpenFile: ({ path }) => Message.Opened({ path }) },
									}),
									FileEditor(h, {
										key: `${model.pane}:${model.open}`,
										props: {
											id: model.open,
											agentId: "gallery-file",
											path: model.open,
											value: model.files[model.open] ?? "",
											language: model.open.endsWith(".md") ? "Markdown" : "TypeScript",
											can: ["save"],
											readOnly: model.pane === "readonly" ? "The agent is working in this file." : undefined,
										},
										onEmit: { RequestedSave: ({ path, value }) => Message.Saved({ path, value }) },
									}),
								),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
