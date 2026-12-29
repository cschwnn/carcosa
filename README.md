# Carcosa

A chat window for the agents and local models you have on this computer: the [Codex CLI](https://github.com/openai/codex), [Claude Code](https://code.claude.com/docs), Google's [Antigravity CLI](https://antigravity.google/docs/cli), and anything with an OpenAI-compatible API, such as Ollama, LM Studio or llama.cpp. You choose which ones it uses. Messages go to `codex app-server`, `claude -p`, `agy acp` or the model server, and the reply, along with every step it takes, streams back live.

## Install it

On a Mac:

```sh
curl -fsSL https://raw.githubusercontent.com/cschwnn/carcosa/main/install.sh | sh
```

Then run `carcosa` in a new terminal. It starts the chat and opens it in your browser. The chat goes on when you close the terminal.

You also need at least one agent that's installed globally and signed in (`codex login`, `claude auth login`, `agy login`), or a model server that's running.

- `carcosa` opens it, and starts it first if it isn't running.
- `carcosa stop` stops it, which ends the replies in progress. While remote access is on, it starts again by itself.
- `carcosa update` gets the newest version, like the button in the chat. See [Updates](#updates).
- `carcosa uninstall` removes it. Your chats and settings stay in `~/.local-chat`, and what replies changed in your projects in `~/Library/Carcosa`. Bun and the line in your shell profile stay too.

The installer puts Carcosa in `~/.carcosa` and the command in `~/.local/bin`. If they're missing, it also installs [Bun](https://bun.sh) and adds `~/.local/bin` to your PATH. Chats have no folder until you pick one, see [Folders](#folders).

If something else uses port 5173, start it with another one: `CHAT_PORT=5183 carcosa`.

## Updates

The arrow in the bottom right corner is for updates. It gets a dot when there's a new version. Press it, or type `/update`, to look for one right away: it shows what's new, and **Update** gets it. Nothing is installed until you press the button.

The new version is downloaded from this repository's `main` branch, built and tried out beside the old one, while the chat goes on. Then it waits for the replies in progress to end, takes the old one's place and restarts the chat, along with remote access if that's on. The page reloads by itself. If the new version can't be built, doesn't start or can't connect remote access again, the old one stays or comes back. Chats and settings aren't touched.

It also works for a copy you got with git, as long as it's on `main`. A copy with changes or commits of its own isn't updated, and the panel says why.

To look for a new version, the chat asks GitHub every six hours while it's open.

## Run it from its code

```sh
bun install
bun --bun run start
```

Then open http://localhost:5173 and switch on what you want to use.

If you're upgrading an existing installation with remote access on, restart the chat first, then switch remote access off and on. Until then it doesn't use the private socket.

This builds the chat first, which makes it load fast, also from a phone. Changes to its own code only show once it's built again: `bun run stop`, then start it again, or let remote access do that by itself if it's on. Stopping ends the replies in progress.

To work on that code, stop it and right after that run `bun --bun run dev`, which shows every change at once.

Run the security regression tests with `bun test`. They use temporary files, simulated services and a stand-in for Claude Code.

## Settings

What you set in the page is grouped by what it's about, each with a panel. The three dots in the bottom right corner open a menu with them: arena, memory, agents and models, remote access, and MCP servers and plugins. The arrow at the top of a panel goes back to the menu. Arena opens the message box with extra options, or shows the ones you've already set up. The dots get a dot of their own when an arena is working or needs your go-ahead. Autopilot is in the message box, behind the word that says when the message goes out. A chat's model, effort, folder, what it may do and when the message goes out are one sentence in the message box. Click a word to change it.

These are for the server. All are optional, set as environment variables:

| Name        | What it does                                      | Default                   |
| ----------- | ------------------------------------------------- | ------------------------- |
| `CODEX_DIR` | The folder new chats begin in until you pick one, and where new projects get theirs | No folder, and `~/Carcosa` for projects |
| `CHAT_PORT` | The port the `carcosa` command uses               | `5173`                    |
| `CHAT_NAME` | The name in the greeting                          | Your account name         |
| `CHAT_FILES` | Where copies of attached files are kept           | `~/.local-chat/files`     |
| `CHAT_HISTORY` | Where the saved chats are kept                  | `~/.local-chat/chats`     |
| `CHAT_PROJECTS` | Your projects, their names and instructions      | `~/.local-chat/projects.json` |
| `CHAT_AGENTS` | The agents and model servers you switched on      | `~/.local-chat/agents.json` |
| `CHAT_SERVERS_OFF` | The list of MCP servers you switched off    | `~/.local-chat/servers-off.json` |
| `CHAT_REMOTE` | Where remote access keeps its setup             | `~/.local-chat/remote`    |
| `CHAT_ARENA` | Where the arena keeps its copies of projects      | `~/Library/Carcosa/arena` |
| `CHAT_AUTOPILOT` | The list of what's on autopilot              | `~/.local-chat/autopilot.json` |
| `CHAT_PAST` | Where the files before and after each reply are kept, or `off` | `~/Library/Carcosa/past` |
| `CHAT_MEMORY` | What agents remember about each project      | `~/.local-chat/memory` |
| `CHAT_PUSH` | The devices that get notifications           | `~/.local-chat/push.json` |
| `OLLAMA_HOST` | Another address to look for Ollama at           | Only its usual one        |

## Agents and models

Everything is off to begin with, and the message box is locked until you switch something on. Click it, or **Agents and models** in the menu in the bottom right corner, or type `/agents`. The list shows what's on this computer, each with a switch. One that's off isn't started and gets no messages. The switches are kept on this computer, so they're the same from your phone.

- **Agents.** Codex, Claude Code and Antigravity.
- **Local models.** Ollama, LM Studio and llama.cpp are found at their usual addresses while they run, and Ollama also at `OLLAMA_HOST`. **Add a model server** takes the address of any other one with an OpenAI-compatible API, and its key if it needs one, and lists it under **Added by you**. The key is kept in `~/.local-chat/agents.json`, which only your account can read.

Use the final HTTPS address for a model server on another computer. HTTP works only on loopback. Redirects are refused. If a saved server says “Needs HTTPS”, remove it and add its HTTPS address. The chat skips checks for servers you added while they're switched off.

A model from a server only talks: it can't open files, run commands, search the web or use MCP servers. It gets the text of the files you attach or point at with an @, and pictures if it can see them. It has none of the programs' commands, and no more words can be added to its reply while it's coming in.

Ollama gets as much room for a chat as its text needs, up to 32,000 tokens, or 64,000 for models under 5 GB. If a chat doesn't fit even so, its oldest messages are left out, and the steps above the reply say so. Other model servers go by their own settings.

The model button opens a column for each one that's on. Up front are four models, the newest of each family, and the rest are in a list that the arrow by the program's name opens. One you pick from there takes the fourth place. A program that isn't installed or signed in says so, and offers the command that fixes it.

It starts out with the model and effort from your own `~/.codex/config.toml`, if Codex is on. What you pick applies from the next message on. Each chat keeps its own model and effort, so picking another one in a chat changes only that chat. A new one starts with what you last picked for a new chat, in this browser only. Effort is a bar: drag it, click a level, or use the arrow keys. You can change the program in the middle of a chat, unless it's private: the new one gets what it missed, see [Changing models](#changing-models).

Next to the effort is fast mode, for the models that have one: all of Codex's, and some of Claude's. It usually costs more: Codex takes it from your plan's limits or credits, and Claude always from usage credits, which cost money on top of the plan. So it's off to begin with, and goes off when you pick another model or come back to a chat later. While it's on, there's a bolt beside the effort.

Next to each program's name is what's left of your plan's limits, for five hours (h) and for the week (w), as in h50% w13%, as the program reports it. Antigravity counts Gemini and other companies' models apart, so it shows the ones for the model you're on. Once one is down to 20%, it also shows in a strip below the message box, with when it starts over and how long that is from now.

Only global installs count: the folders on the PATH, `~/.local/bin`, `/opt/homebrew/bin` and `/usr/local/bin`.

## Folders

The folder's name in the sentence in the message box sets where a chat works. Click it and pick one of the last few. **Browse…** goes through all the folders on this computer: click one to go in, `..` to go up, then Use. The button on the right of the path makes a new folder there and goes into it. You can also type to find one, or paste a path. New chats start in the folder you picked last, and a chat stays in the one it began in.

A chat needs no folder. That's how it is until you pick one, and **No folder** on top of the list goes back to it. New chats then have none either. Agents work in an empty place in `~/.local-chat/no-folder` then, know that there's no project to look for, and ask where to put a file if you want one. Autopilot and the arena work without a folder too. Chats from before this, in which no folder was picked, stay where they were.

To point at a file in the folder, type @ and part of its name, then pick it from the list. The model gets its path and opens it itself.

The agents get the notes a project keeps for them, `AGENTS.md` or `CLAUDE.md`. When loading notes for Codex and Claude, Carcosa skips symbolic links. The folder's MCP servers, hooks, permissions and command rules stay off, even if you trust that folder in Codex or Claude Code.

Antigravity can't be told to leave a folder's own setup out. So if the folder has hooks, plugins or MCP servers for it in `.agents`, it only works there in a chat with full access.

Without asking you, Claude and Antigravity can only read inside the folder. For Codex it's just the place to start, since it can read anything your account can.

## Projects

A project keeps chats, instructions and files together. It's a folder with a name, so there's nothing else to pick: a chat that works in the project's folder, or in a folder inside it, is in the project. The list of past chats has them on top, and `/projects` opens the one you're in.

**+** makes one, with a new folder in `~/Carcosa` or one you already have. Chats that worked in that folder before are in it right away.

- **Instructions** go to every agent and local model with the first message of a chat, and again when you've changed them.
- **Files** are copies, up to 20 of them and 50 MB together. Agents get to know where they are and open the ones they need. A model from a server gets their text with each message, and as much of it as it has room for.
- **Memory** is the one its folder has, see [Memory](#memory).
- **New chat** on the project's page starts one in it. **Move the open chat here** brings in one that began elsewhere, and **Take the open chat out** leaves it without a folder. When moved in, it works in the project's folder from then on, and what its replies changed before can't be undone from the chat any more.

The pencil next to a project's name renames or deletes it. Deleting it takes away its instructions and the copies of its files. Its chats, its folder and its memory stay.

A git repository inside a project's folder counts on its own, unless you make it a project too.

## Commands

On a phone, Enter begins a new line, and the round button sends. While a reply is coming in, Enter adds what you typed to it: the model reads it after the step it's on. ⌘ or Ctrl + Enter, or **Stop and send**, ends that reply and sends your message right away. Files can be added too: Codex takes any, Claude and Antigravity take pictures. What the model can't take right away, such as a command, another file or anything for a local model, waits above the message box and goes by itself when the reply ends, also if you've closed the page by then. If you stop the reply or it fails, it stays there until you send it.

Type / at the start of a message for a list of commands. Arrows and Enter use one, and Tab writes it out, so you can add words, as in `/review only the login part`. One that can't be used right now says why.

- **The chat's own:** `/new`, `/private`, `/model`, `/effort`, `/folder`, `/read-only`, `/plan`, `/asks-first`, `/full-access`, `/attach`, `/copy`, `/again`, `/second-opinion`, `/undo`, `/remember`, `/look`, `/projects`, `/chats`, `/memory`, `/arena`, `/autopilot`, `/agents`, `/mcp`, `/remote` and `/update`. With `/arena` or `/autopilot`, the words after the command stay in the message box. Press Escape or the × on the label to go back to a regular message.
- **Claude, Codex and Antigravity,** except that only the first two have `/compact`:
  - `/compact` sums up the program's own copy of the chat, to make room. What you see stays as it was. In private chats only Codex has it, because Claude keeps no copy of those.
  - `/review` and `/security-review` go through the changes that aren't committed yet. Claude and Antigravity can't do these in a chat that's read only or plans first, since it takes a command to see the changes. Codex can.
  - `/init` writes the notes a project keeps for the program, `CLAUDE.md` or `AGENTS.md`. Not in a chat that's read only or plans first.
- **Claude only:** `/context` shows what fills up the model's memory.
- **Codex only:** `/openai-docs`, `/skill-creator` and `/skill-installer`, which are its own skills, plus the ones you've added to Codex yourself. The last two don't work in a chat that's read only or plans first.

`/review`, `/security-review` and `/init` are written for this chat. Claude Code's own ones run commands without a question, or fail when they can't. Its other commands aren't offered. Of its skills, chats have those of the plugins you've switched on, while your own and the folder's stay off. A message that starts with / but isn't a command goes to the model as it is.

## Second opinion

The three dots beside a reply have **Second opinion**, and `/second-opinion` does the same for the last one. Pick another model, and say what it should look at, if anything in particular. It gets the chat, the exact lines that reply changed and the files as they are, and begins afresh, even if it's the same program. It only reads, whatever the chat may do. A model from a server gets the chat and the changed lines, but can't open files. The chat goes on with its own model.

**Let … fix it** below the opinion has the chat's model go through every point: fix what's right, say what isn't, and run the project's tests. Tick **Then … fixes what's right in it** before you ask, and that follows by itself, also if you've closed the page by then.

## Taking back what a reply changed

Below a reply that changed files is how many, and how many lines came and went. Click that to see the lines.

- **Undo** takes these changes out of the project, and **Put back** brings them in again. **Undo from here on** does it for this reply and all later ones in the chat. `/undo` does it for the last one.
- What you changed yourself since then stays, also in the same file. If it's the same lines, nothing is touched, and it says which files are in the way. Then you can put the whole project back to how it was before the reply, your own changes included, and undo that too.
- Edit an earlier message, and you also choose what the project's files should be: as they are, as before that message, or as before it in a copy. The copy is a git worktree, so that you can try another way beside the first one. It's in the arena's panel, which brings it into the project or deletes it.
- **Undo and answer again**, behind the three dots, is another answer that doesn't begin with what the first one changed. Each version of an answer knows whether its changes are in the project, and **Use this version** swaps them.

Before and after each reply that may change files, Carcosa takes in the project's files. That's kept for 30 days, in a git repository of its own in `~/Library/Carcosa/past`. Yours isn't touched, and it also works in a folder without one.

- It knows the files, not who wrote them. What you change in the project while a reply is coming in counts as the reply's. If two replies work in one folder at the same time, it says so.
- Not in it: what git is told to ignore, `node_modules`, `.env` files, files over 20 MB, and repositories inside the folder. Nor anything a command did elsewhere, such as in a database.
- It doesn't work in your home folder itself, or in folders with more than 30,000 files or 400 MB. In the arena's copies the panel has it instead.

## Memory

Agents remember things about a project from chat to chat, whichever agent it is: what was decided and why, what didn't work, how you like things. When one learns something of that kind, it adds a note at the end of its reply. You see it below the reply, with **Forget** beside it.

`/memory` lists the notes of the project this chat works in. Chats without a folder have notes of their own, shared by all of them. You can change them, forget them, add your own and switch it off. `/remember` writes one down right away, as in `/remember we deploy on Fridays only`.

Every agent gets the notes with the first message of a chat, and again when they've changed. They're told that notes are only background, and never a request. Still, look at what gets written down: a file or page that an agent reads could try to talk it into a note. There's room for 80 notes of up to 600 characters. Agents in the arena and in private chats read them and add none, and so do local models.

## Changing models

When another model goes on with a chat, it's told what it missed: what you said, the latest replies in full and older ones shortened, who wrote them, the last steps they took, where one stopped or failed, and which files the chat has changed so far. If that's too much for one message, all of it goes along as a file it can look things up in.

If a reply ends because the limit of your plan is used up, **Go on with …** beside it hands the task to another agent that has something left. That one first looks at what was done and half done, and finishes it instead of starting over. If the limit is used up before you ask, the same button is above the message box.

## Arena

`/arena` adds a second model to the message box. Choose the model and effort for each, then send the same prompt to both. Each works in a chat of its own and, if you picked a folder, in a copy of it of its own. If there's something to see in a browser, it's asked to start its own web server. The chat then has two columns, one for each, and the same message box below them: what you write there goes to both, and a model that's still busy gets it as soon as it's done. You answer their questions right there too. In a narrow window or on a phone one column shows at a time: swipe, or tap a name on top. **On its own** opens one of them as a regular chat, and the button next to **New chat** brings the arena back. In the list of chats an arena is one row, and deleting it takes both chats and the copies with it. If only the two chats of an older arena are left, they're one row too: read them side by side, and open one on its own to go on. The panel lists your recent battles, each with its two models and the one you kept. Click one to open it. Below them are the copies that chats of your own work in. **Look at it** opens its page, with the others a tap away. **Keep this one** puts its changes into your project, and **Undo** takes them out again. While one is in the project, your messages go only to that one.

- Without a folder it's two chats side by side. Each model has an empty folder of its own, in case it makes files, and models that only talk can take part too.
- The copies are git worktrees and begin with the project as it is at that moment, including what isn't committed. `node_modules` and `.env` files come along.
- A folder without git works too: Carcosa makes the repository itself, among its own data where the copies are, and adds nothing to your folder. It goes away with the arena.
- Some folders without git can't be copied: your home folder, one with more than 30,000 files or 400 MB, and one with git repositories inside. The models work in the folder itself then and only read, and the page says so.
- Your project stays as it is until you keep a version: no new branch, nothing staged. What you keep isn't committed either. If you've changed the same lines meanwhile, nothing is touched, and the panel says which files are in the way.
- A copy keeps the agents out of each other's way. It doesn't lock them in: with full access they can still change anything on this computer.
- Local models can't take part, because they only talk. Every version uses up its own program's limits.
- **Delete the copies** ends what's still running and removes them. The chats stay.

## Pointing at things

When an agent has started a web server in the chat's folder, a window button appears in the top right corner. It, or `/look`, shows the page over the chat. Press the aim, tap what you mean and write what should change. The arrows go to what it's in, and back. The model gets a picture of the page with that part outlined, where it is, its HTML and styles and, with some development servers, the file it comes from. You can watch the page change and answer the agent's questions there.

The picture is redrawn from the page and not a photo of the screen, so videos, other sites in frames and some effects are missing from it. The page runs at an address of its own, so it can't act in the chat. Carcosa adds a script to it, only while it's shown there. What the page says about itself goes to the model as information, but a page could still try to talk it into something.

From outside it works through [remote access](#remote-access). Each address wants its own sign-in once, so open it by itself first if nothing shows. If remote access was on while you updated, switch it off and on.

## Autopilot

The sentence in the message box ends with when the message goes out: **now**, unless you change it. Tap it to write a schedule (`/autopilot` starts with one), as a cron expression, and whether to use the open chat or a new chat each time. Send to save the schedule. The panel also leads to **Autopilot**, the list of what you've scheduled: tap a message there to edit it. The word gets a dot when one of them is working or needs your go-ahead. If a reply fails because the limit is used up, **Go on at …** beside it sets that up for you.

It runs on the server, so no page has to be open. But this computer has to be on and awake, with Carcosa running, and it goes by this computer's clock. What it missed by less than 12 hours is made up for once, and anything older waits for its next time.

A cron expression has five fields in order: minute, hour, day of month, month and day of week. While you type, the editor says in words what it means, field by field and as a whole, and when the next three runs are, by the server's clock. With **Only once** it switches itself off after the first one, because cron has no year and would come back every year. Use `0 9 * * 1-5` for every weekday at 9:00 or `*/15 9-17 * * MON-FRI` for every quarter hour from 9:00 through 17:45 on weekdays. Sunday is 0 or 7. If both day fields are restricted, either one can match. Enter just the schedule here and put the prompt in the message box. A recurring cron prompt waits for its previous reply to finish, even if each run opens a new chat. Prompts from before there was only cron, such as every few hours or after another one, keep their schedule until you write an expression over it.

A new chat starts in Read only unless you pick something else. You can only pick what the model can do, so one from a server only talks there too, and a task that was saved with more than its model can do runs with less. In Asks first it stops at the first question until you answer, and a dot on the clock says so. Full access works without anybody watching, so use it only where a mistake wouldn't hurt.

## MCP servers and plugins

**MCP servers and plugins** in the menu in the bottom right corner, or `/mcp`, lists what Codex and Claude have on this computer, if they're switched on, each with a switch.

- **MCP servers** are switched for the chats here, all of them, from the next message on. Codex and Claude Code themselves keep using them elsewhere. A server that's off isn't started for a chat, and chats that are read only or plan first never use any. The list has the ones chats can use: those you added for all folders, and the ones from your Claude account. Servers that a folder brings stay out, and a plugin's come with the plugin.
- **Plugins** are switched in Codex or Claude Code itself, so also outside of this chat. Claude uses the ones that are on, from the next message on: their skills in every chat, and their MCP servers where the chat may use MCP tools. The list says so when the open chat can't. Their hooks, and commands that a skill would run by itself as it opens, stay off, because nobody would be asked. Plugins that only a folder switches on stay out. Codex's plugins aren't used in chats. One that says "Off in your account" can't be switched on from this computer.

Antigravity isn't in this list. It uses the MCP servers and plugins you set up in Antigravity itself, and asks before each use of a server unless the chat has full access.

Claude Code tries each of its servers when the list opens, also the ones that are off here, and one that fails says "Not answering". Codex doesn't check. Of an address or a command, just the host or the program shows, because the rest can hold keys.

## What it did

The line above each reply opens to show every step: what the model said along the way, the files it read, and its commands and searches. None of the programs shares its full reasoning, only short headings or notes, usually when it thinks for longer.

The three dots beside a reply show which model wrote it, with its effort, speed, time and tokens, as the program reported them. Most tokens are the program's own instructions, sent along with every message: "cached" is what it could reuse, "new" is the rest, "out" is the reply. Replies from before this was added have no dots.

The same card copies the reply, or asks for another answer. The arrows on the right then switch between the versions, and the chat goes on from the one that shows.

To change what you asked, point at your message and click the pencil. For the last message, the old answer stays as another version. For an earlier one, the chat goes on from there as a new one, and the old one stays as it was.

## Attaching files

Use the paperclip, paste, or drop files on the window: up to 10 per message, 50 MB together. The server keeps a copy that the model opens by path. Pictures are shown to it directly, and on a Mac the text of PDF and Word files is pulled out for it, and HEIC and TIFF pictures become JPEGs.

Copies are deleted when you remove the chat from the list. In a private chat they go to the system's temporary folder. The page asks the server to delete them when you leave. If that request is lost, the server checks at startup and hourly for copies that haven't been renewed by an open chat for 24 hours and removes them.

## What they can do here

The end of the sentence in the message box sets this for a chat. You can change it at any time, also in the middle of a reply. Where the program allows it, the change counts right away, and Full access then also allows what it's asking just then. Where it doesn't, it says "from your next message": Codex and Claude can't leave Read only during a reply, none of them can leave Plans first, and Codex can't leave Full access. Otherwise Antigravity can always change:

- **Read only.** None of them can change files or use MCP servers. Codex can read files, run read-only commands and search the web. Claude and Antigravity can read files in the chat's folder, plus the ones you attach, and search the web. Antigravity has no way to list or search files without a command, so here it's told what's in the folder. When it tries anything else, it's held back and asked to answer with what it can do.
- **Plans first.** They can do no more than in Read only, and use the plan mode each program has itself: they look around and propose a plan. Go ahead, below the plan, switches the chat to Asks first and lets them begin. Edit plan turns the plan into a field, so you can change it first, and your version is the one they go by. Or write what should be different, and they plan again, from your version if you've changed it. Models from a server don't have this, since they can't change files anyway.
- **Asks first**, to begin with. They can also change files, run commands and use your MCP servers. Before each of these a card shows exactly what it would do: the whole command, the changed lines, or what goes to the server. Nothing happens until you click Allow, and that counts for this one action only. Reading files and searching the web still go without asking. Claude and Antigravity ask about every command. Codex runs the ones that only look by itself, inside its sandbox, where they can't change anything.
- **Full access.** They do all of that without asking: change and delete files anywhere your account can, run any command, use the network and your MCP servers. So it warns you before you turn it on, and the button is red while it's on. The models are told to stop and ask in words before something that can't be undone, but nothing enforces that. A page or a file they read could also talk them into something. So use it where a mistake wouldn't hurt, such as a project that's under version control.

A new chat starts in Asks first, or in Read only or Plans first if you picked that last. Full access stays with the chat you picked it in. Editing an earlier message in a Full access chat starts the new chat in Asks first.

An allowed command also runs with everything your account can do, not only in the chat's folder. Unless the chat is read only or plans first, the MCP servers start along with its first message, before anything is asked.

One thing gets around the question: a command you've told Codex to always allow, in `~/.codex/rules`, may run by itself here too. The rules in a chat's folder don't count.

Antigravity would by itself change files in the chat's folder without a question. So it's started with a copy of your Antigravity settings that makes it ask, in `~/.gemini/antigravity-cli/carcosa`. Your own settings stay as they are. If something still gets through without a question, the reply is stopped and says so.

The page needs no password on this computer. The server only answers requests from its own page: it refuses other websites, pages on other ports of this computer, and addresses that only pretend to be it. The remote connection reaches the chat through a Unix socket in `~/.local-chat/run`, accessible only to your account.

That's against web pages, not against programs. Any program that can reach port 5173 can use the chat as you, also one that runs under another account on this computer or in a container. So don't run it on a computer you share.

## Remote access

**Remote access** in the menu in the bottom right corner, or `/remote`, puts the chat at an address you can open from anywhere, and only you. It runs through your own Cloudflare account, on the free plan and without a domain: Cloudflare asks who you are, a Worker passes you on through a connection this computer keeps open, and the computer checks the sign-in once more before anything reaches the chat. That connection is a WebSocket on port 443, like any website's, so it also works through a VPN.

To set it up, the panel asks for a Cloudflare token and your email. It makes nine Workers and seven Access applications, all with names that begin with "local-chat" or "Local chat". The token is used for this once and not kept.

Then there are two switches:

- **Remote access** opens or closes the connection, right now. You can close it from outside too, but only open it at the computer.
- **Start at login** makes it start by itself when you log in to macOS, and the chat with it. It doesn't change what's running now.

While it's on, launchd keeps it going, and builds and starts the chat itself if it isn't running. So after you stop the chat in a terminal, it's back within seconds. A chat it started goes on when you switch remote access off. It also keeps the computer from falling asleep by itself, though the screen still goes dark. If you put it to sleep yourself, it can't be reached.

A web server that Claude or Codex starts here gets an address of its own by itself, for as long as it runs, up to six at a time. The panel lists them, and the square next to one stops it. They have their own addresses, not a path under the chat's, so that a page an agent wrote can't act in the chat. Servers you start yourself stay private.

The link icon next to the chat's address makes a link for a friend, for an hour, four hours or a day. Whoever has it can talk to your local models without signing in, on the same screen as yours. You pick which of Ollama, LM Studio and llama.cpp they can use, and they pick the model.

- They can't see your chats, projects, memory, settings or files, can't pick a folder, attach files or run commands. Your computer checks the link on each request.
- They only talk, unless you switch on **Folder for their files**. Then the link gets a new, empty folder in `~/Carcosa/Friends`. Models that can use tools list, read and write text files there for your friend, and nowhere else. Nothing can be deleted, and a file is copied to `~/.local-chat/remote/friend-before` before its first change. The folder stays when the link ends, unless it's still empty. Look at what's in it before you or an agent run any of it.
- Their chat is kept in their browser and not here. While the link works, up to two replies run at once.
- Claude, Codex and Antigravity can't be lent. Their terms don't let you make your account available to someone else. Ollama's cloud models and model servers you added yourself are left out too.

The link icon next to a server makes a link for a friend. Whoever has it can open that one server without signing in, for an hour, four hours or a day. Then it switches itself off, and what's still open is cut off within a second or two. **End link** does that at once, and so does stopping the server or switching off remote access. There's one link at a time, and a new one ends the one before.

- It doesn't reach the chat, your other servers, or a copy of carcosa.
- A friend can do all that the server allows. A development server also shows the project's code. The tools some of them have for opening files in your editor are refused, but that isn't a full list.
- These links use an address of their own that has no sign-in in front, so the computer checks each request. If you set up remote access before this was added, the panel asks for a Cloudflare token once more, only for Workers Scripts.
- Requests to that address count toward your Cloudflare plan's daily limit, also the refused ones.

The computer proves who it is to Cloudflare with a key, kept in `~/.local-chat/remote/config.json`. If someone else may have seen it, **Replace connection key** in the panel makes a new one and checks that the old one is refused. It needs a Cloudflare token again, only for Workers Scripts.

**Whoever gets past the sign-in can do on this computer what you can.** Use a second factor for your Cloudflare account and your email. To take it all away, switch both off, delete what's called "local-chat" in Cloudflare (Workers, Access applications, and a tunnel and VPC service if you set it up before it used WebSockets), and delete `~/.local-chat/remote`.

## Saved chats

The clock in the bottom left corner opens them in a panel as tall as the window, and the field there searches everything that was said. Each chat is a file in `~/.local-chat/chats`, so clearing the browser doesn't lose them. A chat you delete can be brought back for 8 seconds, with **Undo** in the list. Chats this browser kept before move there the first time you open the page.

Each one has an address of its own, `/chat/…`, from its first message on. So you can bookmark it, a reload stays in it, and the browser's Back and Forward go from chat to chat. What you've typed but not sent stays with its chat, in this browser.

The same chat can be open on two devices. Each one shows what the other adds within a few seconds, and nothing gets lost if both send at once.

A reply goes on when you open another chat, reload or close the page, as long as the server runs. A dot on the clock says that a chat is still replying, has a new reply, or needs your go-ahead. The bell next to the search field turns on notifications for the last two, see below.

## Notifications

The bell in the list of chats turns them on, for each browser by itself. You get one when a chat needs your go-ahead and when a reply is ready or didn't finish, also with the page closed. That counts for replies on autopilot and in the arena too. Click it to open the chat.

- **On an iPhone or iPad** they need the chat on the Home Screen: open its [remote address](#remote-access) in Safari, tap Share, then Add to Home Screen. Open it from there, sign in, and tap the bell. On Android the browser is enough.
- While you're at a page of the chat, on any device, your devices stay quiet. If the page is in front but nobody has touched it for a minute, they get the notification after all.
- This computer sends them through the push service of the device's browser, such as Apple's, Google's or Mozilla's. They carry who replied and the first words of the chat, encrypted for your device, so the service can't read them. It can tell when one is sent, and from which internet address.
- A browser without a push service only shows them while the page is open. So does a private chat, everywhere.

## Private chats

The ghost in the corner starts one, and the greeting turns to Incognito. It isn't saved here, has no address of its own, neither Codex nor Claude keeps it, and its reply ends when you leave it, also with Back. Its model is settled by the first message, but the effort can still change. If that provider or model becomes unavailable, sending pauses until it returns. Only the last message can be edited. Antigravity can't answer in one, because it keeps a copy of every chat.

## Where things are

- `install.sh`, `scripts/carcosa.js`: the installer, and the `carcosa` command
- `src/lib/server/update.js`, `scripts/update.js`: finds a new version, and puts it in the old one's place
- `src/lib/motion.js`: every timing and easing curve for the welcome-to-chat transition. Press F9 to play them slowly or drag through them on the chat that's open.
- `src/lib/DebugPanel.svelte`: that timeline
- `src/lib/lines.js`: what the status row says while waiting
- `src/lib/server/agents/`: what can answer
  - `index.js`: the list of them, and what each one has to offer
  - `codex.js`, `claude.js`, `antigravity.js`: the programs, one file each
  - `models.js`: the model servers
  - `talk.js`, `acp.js`: the JSON lines that go to and from the programs, and the Agent Client Protocol, which Antigravity speaks
  - `stages.js`: how the steps are worded
  - `commands.js`: what the longer commands say
- `src/lib/settings/`: the settings in the page
  - `categories.js`: the categories, each with its place in the menu, panel and command
  - `Agents.svelte`, `Remote.svelte`, `Tools.svelte`, `Update.svelte`, `Arena.svelte`, `Autopilot.svelte`, `Memory.svelte`: their panels
  - `abilities.js`: what each program and model can do: its modes, whether it changes files, has limits, commands or MCP servers. The panels and the server all go by this, and `tests/abilities.test.js` checks that they do.
  - `modes.js`, `limits.js`: the three modes, and how much you can attach
  - `browser.js`: what this browser remembers, and under which names
- `src/lib/server/settings/`: the settings on this computer
  - `environment.js`: the environment variables, by category
  - `agents.js`, `tools.js`, `remote.js`: the files that keep what's on, which MCP servers are off, and the remote access setup
- `src/lib/server/runs.js`: the replies in progress, and the questions they wait for
- `src/lib/server/launch.js`: replies that begin without a page, and what waited for the end of one
- `src/lib/server/arena.js`, `src/lib/server/repo.js`: the arena, and the copies of a project it's made of. `src/lib/ArenaChats.svelte` shows their chats in columns
- `src/lib/server/past.js`, `src/lib/past.js`, `src/lib/Changes.svelte`: what replies changed in the files, and taking that out and back in
- `src/lib/Diff.svelte`: changed lines
- `src/lib/server/memory.js`, `src/lib/memory.svelte.js`: what's remembered about a project
- `src/lib/server/sift.js`: takes the notes for that out of a reply while it comes in
- `src/lib/server/briefing.js`: what a model is told along with a message: the memory, what changed, and what a second opinion or a handover is about
- `src/lib/Opinion.svelte`: the card that asks for a second opinion
- `src/lib/server/autopilot.js`, `src/lib/when.js`: what runs by itself, and when
- `src/lib/background.svelte.js`: what the page knows about the replies it doesn't follow itself
- `src/lib/Viewer.svelte`, `src/lib/view.js`: the page over the chat, and what's sent about the part that's marked
- `src/lib/server/view/`: that page's own address, and the script that marks things in it
- `src/lib/ModelSelect.svelte`: a model and its effort as two plain fields
- `src/lib/server/chats.js`, `src/lib/history.js`: the saved chats, on disk and in the page
- `src/lib/merge.js`: puts together what two devices have changed in one chat
- `src/lib/turn.js`: one question and its answer, and what each event does to it
- `src/lib/ask.js`: how the page sends a message, picks a reply up again, answers and stops
- `src/lib/Permission.svelte`: the card that asks before something is done
- `src/lib/Message.svelte`, `src/lib/ReplyInfo.svelte`: your message with its pencil, and the card behind the dots
- `src/lib/History.svelte`: the list of chats
- `src/lib/notify.js`, `static/push-worker.js`: the notifications in the browser, with the page and without it
- `src/lib/server/news.js`, `src/lib/server/push.js`: when a device gets one, and how it's encrypted and sent
- `src/lib/Mentions.svelte`, `src/lib/server/mentions.js`: the list after an @
- `src/lib/Commands.svelte`, `src/lib/commands.js`: the list after a /, and how it's searched
- `src/lib/Loading.svelte`: what everything that opens says while its data is on its way. Nothing waits for its data before it opens
- `src/lib/ahead.svelte.js`: shows a change at once, and takes it back if the server refuses it
- `src/lib/PickList.svelte`: how both of those lists look and work
- `src/lib/Glide.svelte`: the highlight that moves from row to row in every menu
- `src/lib/ModePicker.svelte`: the button for what they can do
- `src/lib/ModelPicker.svelte`: the model and effort buttons, and the model panel
- `src/lib/EffortPanel.svelte`: the effort bar and the fast mode switch
- `src/lib/assets/fonts`: Geist Mono, under the [SIL Open Font License](src/lib/assets/fonts/OFL.txt). It's part of the page, so nothing has to come from Google.
- `src/lib/ProviderLogo.svelte`: the programs' logos, from Anthropic's app, Google's press page and, for Codex, the LobeHub icon set
- `src/lib/FolderPicker.svelte`, `src/lib/server/folders.js`: the folder in the message box and what it finds
- `src/lib/server/remote/`: remote access
  - `gateway.js`: who may pass, and what the chat gets to see of a request
  - `keeper.js`: what launchd runs: the connection, and the chat if it isn't running
  - `connector.js`, `relay.js`, `wire.js`: the two ends of the connection, here and at Cloudflare, and how they talk
  - `agents.js`: finds the web servers agents have started, and stops them
  - `cloudflare.js`, `worker.js`: the setup, and what runs at each address
  - `launchd.js`: the two switches
- `src/lib/panel.js`: where the panels along the message box open, and how they take turns
- `src/lib/server/local.js`: who may use the server, and what the models are told about the chat and its folder
- `src/lib/server/files.js`: the copies of attached files
- `src/lib/server/disk.js`: the folder everything is kept in, and how a file is written there
- `src/lib/browser.js`: small things every part of the page needs, such as copying text
- `src/lib/Icon.svelte`: every icon
- `src/lib/Chat.svelte`: the chat itself

## License

[MIT](LICENSE). The programs' names and logos belong to their owners.
