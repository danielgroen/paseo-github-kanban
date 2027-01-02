# Decisions

## 2027-01-02: go on with a build until it is merged, then write a follow-up

- A build that stopped halfway was a dead end once it was archived. Its chat is woken if the worktree is still there.
  Otherwise a new agent takes over on the branch of the pull request, as Paseo lets no plugin restore a worktree.
- Once merged, the issue is closed and the branch often gone. More work gets its own issue and pull request, so there is
  no going on with that build, only a new issue that links to the old one.
- The plugin adds the link and not the agent, so it is always there. The old issue and pull request go along with the
  first message and don't end up in the new issue.
- On a phone there is room for one button. Draft and Merged can't be pressed, so the next step takes their place.

## 2027-01-02: the pull request is a button and an icon, no longer a block

- The block with title, sizes, every job and buttons took more room than the issue. What is left is what you act on: the
  merge button where the build button was, one line of checks, and a link among the fields.
- Merging asks first in Paseo's own window, like deleting.
- Red on the board means somebody has to do something. Required checks that are still running don't, so that stays green.

## 2027-01-02: archived chats stay in the card

- Plugins can archive a build by themselves after some days. Without it the card offered to start a build, as if there
  had never been one. Paseo doesn't keep archived chats in its lists, so the card asks for them.

## 2027-01-02: no comments are written from the card

- It wasn't needed, and without comments the card says nothing about them.

## 2027-01-02: one menu for an issue, with delete in it

- Editing and opening on GitHub moved under the three dots, and a right click on the board or in the list has the same
  menu. Starting another build isn't in the latter, as its options are in the card.
- Deleting can't be undone, so it asks first in Paseo's own window, and the issue stays on the board until GitHub has
  deleted it. Archiving is still there to only hide one.
- GitHub says per issue whether you may delete it. Without that, the option isn't there.
- On a touch screen a long press lifts a card, so there it opens no menu.

## 2027-01-02: comments from GitHub are in the card, and agents read them

- Comments are shown, not copied into the description, so it stays clear who said what.
- Agents get them from the plugin with the issue, as what Paseo attaches has only the title and description.
- On a public repo a stranger could steer an agent with a comment, so those are left out for agents. In a private repo
  everyone who can comment has access.

## 2027-01-02: on a phone the title scrolls and the tabs are pages

- A long title above the tabs took room for good. It scrolls with the description now, and the bar at the top has it on
  one line from then on.
- The build button is beside the tabs, in view on each of them. With a build there is a Build tab next to it, so the
  button goes and starting another is in the menu.

## 2027-01-01: on a phone an issue is a screen, and the board one column wide

- Paseo's back button leaves the screen it is on, and a window drawn over the board isn't one. So a phone opens an issue,
  and the window for a new one, as a screen of its own with the issue in its link. A desktop keeps the window over the board.
- Going back can't ask whether to keep an edit, so what you typed is kept instead.
- Columns are side by side and you swipe between them. In a browser a finger that moves scrolls, so a card is lifted by a
  long press there too.
- The Build button isn't beside the chat field any more, nor below the chat: it took the room the keyboard leaves.
- The keyboard is measured against the screen. A browser lays it over the page and does nothing else; in the phone apps
  Paseo's own chat moves up by itself, so there the plugin must not do it a second time.
- Filters, sorting, fields and the choice of view are under two buttons, Filter and View. Only filters that are on show.
- The phone apps have no blur for plugins, so menus are solid there.
- No count of issues and no tile for a new one: each took a line from the cards, and + is always in view.
- A git project is called a project and a GitHub project a board, as both being "project" was confusing.

## 2027-01-01: who builds ticks off the tasks

Cards reached review with open tasks, and you couldn't tell whether the work or only the tick was missing.

- The builder has one tool, which ticks items by their text. With a tool that saves the whole description, it could
  overwrite a change made during the build.
- An item that isn't done stays open and is explained in the pull request. Nothing stops a card with open tasks from going
  to review: the count turns orange there instead.

## 2027-01-01: you can have an issue changed without leaving it

- The message field is always below the issue, and sending keeps you there: often you only want to add something, not follow
  the chat. A line above the field shows the start of the answer, so a question isn't missed.
- A new issue opens on its details, as you first want to see what was made of it.
- It's called Chat, not Discussion: that sounded like the comments on a GitHub issue.
- Messages wait for the running answer. Paseo's default would stop it, and with it the write-up of a new issue.
- The Chat tab keeps Paseo's own field, which can also stop the agent.
- Close issue is gone, as the status Done does the same. Archive is under the three dots: it is rarely needed, but the only
  way on the board to close an issue as not planned.

## 2027-01-01: you discuss by default, and building is one green button

Choosing between Build and Discuss came before you knew which one you needed, and how to get from one to the other wasn't clear.

- Details, Discussion and Build are tabs. The fields and the build button stay in view beside them.
- The agent saves what you decide in the issue without being asked. The builder only sees the issue, so an agreement that
  stays in the chat would be lost. Its own ideas only go in once you agree.
- The issue is read again when a build starts, as the discussion may have changed it a moment before.
- A new issue is written up by its discussion instead of by a hidden agent that answered with JSON. That agent then
  already knows the code when you answer its questions. It replaces part of the decision on new issues below.
- The window you type a new issue in becomes its card. Typing several ideas in a row in one window is gone for that.
- What the agent is told goes in its system prompt, so the chat starts with your own words.

## 2027-01-01: the chat about an issue is in its card, and a discussion can only change the issue

Talking about an issue meant leaving it, and what you agreed on had to be copied back by hand.

- The card shows Paseo's own chat (`AgentChat`) instead of one of our own, so messages, tools and questions look the same.
- A discussion gets two plugin tools, to read and to update its own issue. Everything else that writes is refused, so it
  needs no worktree. Building is always a separate chat.
- An update is refused when the issue isn't what the agent last read. That is checked by the plugin, not asked of the agent.
- A discussion has a plain text field: Paseo's full one can switch the agent to a mode that is allowed to write.
- Escape is a Paseo shortcut with a scope. With a key listener of our own, Escape in the chat also stopped the agent.

## 2027-01-01: a new issue is a chat message, saved first and written up after

One field instead of a form, because noting an idea should take seconds and the agent can work out the title, type,
priority and labels from the code. The note is saved as an issue before the agent starts, so it can't get lost, and the
agent never asks anything up front: its questions go in the issue.

- You always pick the project yourself. With one filled in, an issue easily ends up in the wrong repo.
- A type, priority or label you pick wins; the agent only fills in what is empty.
- The agent answers with JSON and the plugin saves it. The agent needs no write access, and made-up labels are dropped.
- It runs as a hidden agent in the project's checkout. A worktree per note would be slow and is never used.
- "Create and start agent" is gone: start building from the card.
- Images go to the agent only, as GitHub has no API to upload them to an issue.
- Progress is kept in memory. After a restart the issue simply stays as it was typed.

## 2027-01-02: planned issues live on the daemon, and one plan covers many projects

Periodic work, such as updating packages, needed a hand-made issue in every project.

- Plans are in a file on the daemon, next to the scheduled builds. GitHub has no repeating issues, and a workflow in
  every repo would be a setup step in every repo.
- A plan is one card, left of To do. The board still opens at To do, as you rarely need the plans.
- A form instead of a chat: the text is the same for every project, so there is no code to read.
- A project is taken off the list before its issue is created. A crash then costs one issue rather than making two.
- The time is kept as a wall clock with a time zone, counted from the first time. So 9:00 survives summer time, and the
  31st comes back after February.
- Builders start one after the other, as ten at once is too much for a small server. After two hours the next one starts
  anyway.

## 2027-01-02: one queue for all builds that aren't started by hand

**Run all** and planned issues both start many builds, and two queues would run side by side.

- The queue is a file on the daemon and builds one issue at a time. What is being built is in it too, so after a restart
  it waits for that builder instead of starting the next beside it.
- An issue is marked as started before its builder is. A crash then costs one build rather than starting it twice.
- An issue that left To do by the time it has its turn is skipped: you were first.
- A build doesn't wait for the pull request before it to be merged. That would stop the queue until you review.

## 2027-01-02: your own columns are statuses on GitHub, each with one of four roles

The board knew four columns, and everything it does hangs on them: where a new issue lands, when a builder starts, what
waits for review and what closes an issue.

- A column of your own is a status of the GitHub project. The plugin doesn't create or rename statuses: GitHub and the
  board would have to be kept in step, and a mistake there loses the status of every issue.
- Each column has a role, one of the old four. So all the code keeps working with roles, and only the drawing knows columns.
- The choice is a setting per board. The daemon reads it too, for scheduled builds and the queue.
- To do, In progress and Done have to exist. Without them new issues, builds or finished issues have nowhere to go.
- Columns have no coloured dot any more. With your own columns the colour said nothing the name doesn't.

## 2027-01-02: one idea for several projects becomes an issue in each

- Each project gets its own issue, and its own agent to write it up. One shared issue could not be built or closed per project.
- A tap on a tile still goes on with that one project, as that is what you do most. Only the circle selects, until something is selected.
- The issues are not linked to each other. Each is built, reviewed and closed by itself.

## 2027-01-02: a card is in progress while an agent builds it

An open pull request always meant In review. So an issue could not go back to In progress to be worked on, and dragging it
there made it jump back.

- A draft no longer counts as In review. It follows its status, as its builder isn't done.
- While a builder is at work, the card shows in progress, whatever GitHub says. Only the app knows that, so GitHub's own
  board shows the status. When the builder stops, the card goes back to where GitHub has it.
- Dragging to In progress goes on with a build that stopped instead of starting a second one. It falls under the same setting.
- Moving a card away from a builder at work always asks, without remembering: a slip would cost a running turn.
- Plugins have no plain stop for an agent. Opening its chat again does it, and keeps what was said.
- Run all leaves out issues with an open pull request, as a draft can now be in To do.

## 2027-01-02: a card says what its builder is doing

- The state comes from the app's live list of agents, not from GitHub, so it is right at once and costs no requests.
- **Needs you** comes from the status of the workspace. The agent itself never says it waits for permission, though the SDK has a field for it.
- **Starting…** is only known where you pressed the button. Builds the daemon starts go straight to **Building**.
- An issue opens at **Build** only while its builder works. After that you more likely come for the issue or its pull request.

## 2027-01-02: one Chat tab, and green means do

Chat and Build were two tabs, and the green button led to the second once there was a build.

- You talk to an agent about the issue. Whether that is a build is a detail, so it is a label on the chat, not a tab.
- Only the tabs are merged. A chat still can't change files, and a build still has a worktree of its own.
- A green button always does something. Where you are is for the tabs, and that an agent is at work is for a dot on one.
- **Stop build** is gray: it is rarely what you want next.
- Blue is at work and orange waits for you, on the card, the tab and the chats, as in Paseo's own sidebar.
