# Decisions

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
