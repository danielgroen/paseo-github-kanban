# Decisions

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
