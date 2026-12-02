# UiContext design domain

Every piece uses the same words and data, so pieces fit together. A record in a table is the same
record on a board or in a form. The actor who wrote a comment is the actor in the activity feed.
A run's status means the same on a canvas, a timeline and a list.

## Layers

Each layer builds only on the layers below it.

| Layer | What it is | Takes | Examples |
| --- | --- | --- | --- |
| **Tokens** | Color, type, space, radius, shadow and motion, as themes | — | `color.fg`, `space.md`, the status, priority and choice palettes |
| **Primitives** | One job, no domain knowledge | values and callbacks | Button, Input, Switch, Badge, Avatar, Tooltip |
| **Overlays** | Surfaces above the page | open state and content | Dialog, Sheet, Popover, Menu, Command Menu, Toast |
| **Components** | One domain concept, fully interactive | domain data (records, messages, runs) and outcomes | Data Grid, Board, Thread, Composer, Run History |
| **Blocks** | A screen or panel composed from components | domain data and app callbacks | Issue Detail, Assistant Panel, Channel, Run Inspector |
| **Templates** | A complete app scaffold | a backend behind typed services | Issue Tracker, Doc Workspace, Database, Coding Agent |

A component never fetches or writes. It shows the data it's given and emits requests; the app
decides. Blocks wire components together; templates add routes, sign-in, the app shell, the agent
layer and service interfaces the app implements. A template starts from `app-setup` (the build and page
setup) and `app-bootstrap` (`createApp`: routes, sign-in, the shell, the theme and the agent layer).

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

