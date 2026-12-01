# UiContext design domain

UiContext is source code for building whole apps with Effect UI and StyleX: issue trackers, doc
workspaces, workflow builders, databases, coding agents and team assistants. Every piece speaks
the same domain language, so pieces snap together: the records a table shows are the records a
board, a calendar or a form shows; the actor who wrote a comment is the actor in the activity feed
and the audit log; a run's status means the same thing on a canvas, in a timeline and in a list.

This document defines the layers, the words, and the contracts that make that true. New items
and renames follow it.

## Layers

Each layer builds only on the layers below it.

| Layer | What it is | Takes | Examples |
| --- | --- | --- | --- |
| **Tokens** | Color, type, space, radius, shadow and motion, as themes | — | `color.fg`, `space.md`, the status and choice palettes |
| **Primitives** | One job, no domain knowledge | values and callbacks | Button, Input, Switch, Badge, Avatar, Tooltip |
| **Overlays** | Surfaces above the page | open state and content | Dialog, Sheet, Popover, Menu, Command Menu, Toast |
| **Components** | One domain concept, fully interactive | domain data (records, messages, runs) and outcomes | Data Grid, Board, Thread, Composer, Run History |
| **Blocks** | A screen or panel composed from components | domain data and app callbacks | Issue Detail, Assistant Panel, Channel, Run Inspector |
| **Templates** | A complete app scaffold | a backend behind typed services | Issue Tracker, Doc Workspace, Database, Coding Agent |

A component never fetches or writes. It shows the data it's given and emits requests; the app
decides. Blocks wire components together; templates add routes, sign-in, the app shell, the agent
layer and service interfaces the app implements.

## Glossary

One meaning per word, everywhere: in names, props, events, docs and agent contracts.

**People and agents**

- **Workspace**: the shared space people and agents work in, with its members, settings and plan.
- **Member**: a person who belongs to a workspace, with a role.
- **Actor**: whoever did something: a person, an agent, a routine, an integration or the system.
  An agent can act on behalf of a person; the actor records both.
- **Agent**: an actor that works through tools, within permissions people set.
- **Permission**: what an actor may do. Components receive what's allowed as `can`.

**Structured data**

- **Record**: one item of structured data: an issue, a row, a page's properties, a contact.
- **Field**: a typed attribute records share: text, number, date, select, multi-select, person,
  checkbox, URL, email, phone, rating, attachment, relation, rollup, formula.
- **Value**: one field's value on one record.
- **View**: how records are shown: a layout (table, list, board, calendar, gallery, timeline or
  form) with its filter, sort, grouping and hidden fields. A **saved view** is a named view.
- **Collection**: the set of records a view shows.

**Documents**

- **Document**: rich content made of blocks.
- **Block**: one unit of a document: paragraph, heading, list, to-do, toggle, callout, quote, code,
  image, embed, or an inline database view.
- **Page**: a document with a place in a tree of pages, a title and properties.

**Conversation and collaboration**

- **Thread**: an ordered conversation between actors.
- **Message**: one entry in a thread, by an actor, with a body and parts (text, reasoning, tool
  calls, approvals, questions, artifacts, citations).
- **Channel**: a place where threads start, shared by members and agents.
- **Comment**: a message anchored to a record or to part of a document.
- **Mention**: a reference to an actor, record or page inside text.
- **Activity**: a record that something happened: an actor, a verb, a target and a time.

**Work agents do**

- **Action**: something an actor can do to a target: approve, run, archive, delete.
- **Tool**: an action an agent can call, with an input schema and a permission.
- **Run**: one execution of an automation, routine or agent task, made of **steps**.
- **Run status**: `queued`, `running`, `waiting`, `succeeded`, `failed`, `stopped`, `skipped`,
  `refused`. One vocabulary for runs, steps and tool calls.
- **Approval**: a decision a person makes before an action goes ahead.
- **Question**: information an agent needs from a person to continue.
- **Artifact**: a durable output of agent work: a file, a document, code, an image.
- **Automation**: a trigger and steps that run on events or records.
- **Routine**: a schedule or trigger that starts an agent or automation.
- **Connection**: an authorized link to an outside service. **Secret**: a stored credential.

## Composition contracts

These are what make pieces interchangeable.

1. **One schema per noun.** `Actor`, `Record`, `Field`, `View`, `Message`, `RunStatus`,
   `Outcome` and the rest live in one `domain` item. Components import them and never redefine
   them.
2. **Every record view takes the same input.** `records`, `fields` and `view`, and emits the same
   events: selected, opened, requested create, requested edit, requested move. Switching a table
   to a board is changing `view.layout`.
3. **One actor.** Anything authored or performed carries `actor: Actor`, including `onBehalfOf`
   when an agent acts for a person.
4. **Time is data.** Timestamps are ISO strings; components format them with `locale` and
   `timeZone`.
5. **Requests and outcomes.** Components never perform writes. They emit `Requested…` events with
   a request id, show the change optimistically, and settle from an `outcome` prop:
   pending, accepted, or refused with a reason.
6. **Permissions as data.** `can: ReadonlyArray<Capability>`, never one boolean prop per action.
7. **Slots for composition.** Containers take `header`, `actions`, `empty`, `footer` and `detail`
   slots, so a block can place its own pieces.
8. **Agents see what people see.** Every interactive component publishes an agent contract, a
   snapshot and tools, named after its events.
9. **Event names.** Facts in the past tense (`Selected`, `Opened`); requests as `Requested` plus the
   change (`RequestedDelete`).
10. **Record status is data.** An issue's status is a select field with choices and colors the app
    defines. Only runs have a fixed status vocabulary.

## Catalog

Public names use the words people search for. Install names keep their current slugs as aliases,
so existing installs keep working.

**Foundations**: Themes, Tokens.

**Primitives**: Button (with Button Group), Toggle, Input, Textarea, Select, Checkbox *(new)*,
Switch *(new)*, Radio Group *(new)*, Segmented Control *(new)*, Field (label, description and
error), Badge, Avatar, Kbd *(new)*, Tooltip, Alert (was Callout), Skeleton and Empty State (was
System States), Copy Button.

**Overlays**: Dialog, Sheet *(new)*, Popover, Menu, Combobox (was Picker), Command Menu, Toast
*(new)*.

**Navigation**: App Shell, Sidebar (was Navigation), Page Header, Breadcrumbs, Tabs, Route Tabs
(was Route Navigation), Account Menu, Search.

**Records**: Data Grid (was Table), Table (was Data Table), List, Board, Calendar, Gallery,
Timeline, Record Detail (was Detail Panel), Fields (was Properties), View Toolbar (was Filters),
Form View *(new)*, Field Editor *(new)*, Peek *(new)*.

**Documents**: Editor, Document Blocks (was Blocks), Markdown (was Prose), Page Tree *(new)*, Diff,
Citations.

**Collaboration**: Comments, Activity Feed, Attribution, Sharing, Presence *(new)*.

**Conversation**: Thread, Message, Composer, Conversation (was Conversation Viewport), Streaming
Text (was Stream), Steps and Tool Calls (was Steps), Approval, Question (was Questions),
Suggestions, Artifact, Channel *(new)*, Thread Pane *(new)*, Reactions *(new)*.

**Agents**: Agent Tools (was WebMCP Tools), Tool Confirmation (was Agent Confirmation), Agent
Settings (was Agent Editor), Computer, Terminal and Files (was Workspace Chrome), Memory, Skills,
Inline AI, AI Summary (was Summary), Inbox, Agent Permissions (was Rules).

**Automation**: Workflow Canvas (was Canvas), Step Configurator (was Mapping), Run History,
Routines.

**Workspace**: Sign-in (was Sign-in & Session), Settings (with Setting List), Inherited Settings
(was Scopes), Members, Connections (was Connectors), Secrets, Audit Log, Usage, Upgrade Prompt
(was Plan Gate).

**Dashboard kit** (dense admin screens): Compact Dashboard, Compact Page Header.

**Blocks**: Issue Detail, Issue List, Run Inspector, Agent Session, Assistant Panel *(new)*,
Channel *(new)*, Record Expand *(new)*.

**Templates**: Issue Tracker, Doc Workspace *(new)*, Workflow Builder (was Automation Builder),
Database (was Tables), Coding Agent (was Coding Workspace), Team Assistant *(new)*, Bot Console
*(new)*, Personal Assistant.

## Product kinds and their essentials

Each template is judged against what makes that kind of product feel right, not only against a
feature list.

- **Issue tracker**: keyboard-first triage (`j`/`k`, single-key property changes), command menu,
  inline property pickers, peek previews, saved views, cycles and projects, instant optimistic
  edits.
- **Doc workspace**: page tree with breadcrumbs, slash menu, block drag handles, inline database
  views, mentions, comments on a range, sharing.
- **Workflow builder**: trigger and step picker, field mapping with sample data, test a step, run
  history with replay, an assistant that proposes changes.
- **Database**: a typed grid with every field kind, linked records, multiple views over one
  table, record expand, a form view, field editor.
- **Coding agent**: session timeline with plan and tool calls, terminal, files and browser panes,
  diffs, pull request, approvals.
- **Team assistant**: channels and threads, mentioning the agent, streaming replies, approvals in
  the thread, replies only you can see, reactions.

## Documentation standard

Every item's page has: a one-sentence description in plain words; a live preview staged on a
clean canvas with its variants as tabs; the code that renders that preview; installation; usage;
an API reference (props, events, slots, agent contract); accessibility notes; and related items.
Docs describe what a piece is for, never how it was built or tested.
