# carcosa

One place to run, compare and schedule the coding agents and local models on your computer, with remote access and sharing through Cloudflare. It runs on your Mac and opens in the browser, on your phone too if you want.

carcosa works with the agents you already have installed and signed in to, and with any model server that has an OpenAI-compatible API. You choose which ones to use, and you can change the model in the middle of a chat.

## Features

- **One place for all your models.** Each chat has its own model, effort, folder and permissions. Another model can take over a chat and gets what it missed.
- **Live replies.** You see every step while it happens: files read, commands run, lines changed. A reply goes on when you close the page.
- **Permissions.** Read only, plan first, ask before each action, or full access, set for each chat.
- **Undo.** Take back what a reply changed in your files, and put it in again.
- **Projects.** Chats, instructions, files and memory kept together.
- **Memory.** Agents remember decisions and preferences from chat to chat.
- **Arena.** Send one prompt to two models, compare the results side by side and keep the better one.
- **Second opinion.** Have another model check a reply.
- **Autopilot.** Schedule a prompt to run once or regularly.
- **Light when idle.** Agents start with your first message and close after a few minutes without work. Your next message brings them back to the same chat. See `/performance`.
- **Page preview.** Open the page an agent is building, point at a part of it and say what to change.
- **Remote access.** Open carcosa from your phone or another computer through your own Cloudflare account, and get notifications.
- **Sharing.** Give a friend a temporary link to chat with selected models or open a page an agent is building.

## Requirements

- macOS
- At least one supported coding agent, installed globally and signed in, or a running model server

## Installation

```sh
curl -fsSL https://raw.githubusercontent.com/cschwnn/carcosa/main/install.sh | sh
```

The installer puts the app in `~/.carcosa` and the `carcosa` command in `~/.local/bin`. It also installs [Bun](https://bun.sh) if you don't have it, and adds the command to your PATH.

## Getting started

1. Run `carcosa` in a new terminal. The chat opens in your browser.
2. Click the message box and switch on the agents and models you want to use. Everything is off at first.
3. Pick a folder if the chat needs one, and write your first message.

The line in the message box shows the chat's model, effort, folder, permissions and when the message goes out. Click any of them to change it. Type `/` for commands and `@` to point at a file. The other settings are behind the three dots in the bottom right corner.

| Command | What it does |
| --- | --- |
| `carcosa` | Opens the chat, and starts it if it isn't running |
| `carcosa stop` | Stops it, along with the replies in progress |
| `carcosa update` | Installs the newest version |
| `carcosa uninstall` | Removes the app and keeps your chats and settings |

## Permissions

| Mode | What an agent can do |
| --- | --- |
| Read only | Read files and search the web |
| Plans first | The same, and propose a plan for you to approve |
| Asks first | Also change files, run commands and use your MCP servers, after you allow it |
| Full access | All of that without asking |

New chats start in Asks first. Models from a model server only talk: they can't open files or run commands.

Use full access only where a mistake wouldn't hurt, such as a project under version control. An allowed command runs with everything your account can do, not only in the chat's folder.

## Remote access and sharing

Type `/remote` to set it up. It needs a Cloudflare account, where the free plan is enough, and no domain. Cloudflare asks who you are before anything reaches your computer.

Whoever gets past that sign-in can do on your computer what you can, so use a second factor for your Cloudflare account and your email.

With remote access on, you can also make a link for a friend. It works without signing in, for an hour, four hours or a day, and you can end it sooner. There are two kinds:

- **A chat.** Pick the providers your friend can use. You can give them an empty folder for their files. On macOS, you can also let Codex run commands in that folder and start a local Bun server. Your friend can preview the page and select elements to discuss in the chat. Commands and servers run in a sandbox with outbound connections blocked. Claude Code and Antigravity are unavailable on friend links.

  Your friend can attach pictures, and only they can open them through the link. The pictures are deleted when you end the link, and otherwise after a day. Your friend also sees how much is left of your Codex limits. You can give them 10%, 25% or 50% of the 5-hour limit. A reply that reaches it stops, and their part starts over when the limit does. Codex only says how much is used in total, so what you use while it's replying to your friend counts as theirs.
- **A web server an agent started.** Your friend opens that one page and nothing else on your computer. A development server also shows the project's code.

## Updating

carcosa looks for a new version every six hours while it's open. The arrow in the bottom right corner gets a dot when there is one. Nothing is installed until you press **Update**, and if the new version doesn't start, the old one comes back.

## Configuration

Most settings are in the app. A few can be set as environment variables:

| Variable | What it does | Default |
| --- | --- | --- |
| `CHAT_PORT` | The port the `carcosa` command uses | `5173` |
| `CHAT_NAME` | The name in the greeting | Your account name |
| `CHAT_HISTORY` | Where chats are saved | `~/.local-chat/chats` |
| `CHAT_FILES` | Where copies of attached files are kept | `~/.local-chat/files` |
| `CHAT_PAST` | Where file versions for undo are kept, or `off` | `~/Library/Carcosa/past` |

## Privacy and security

- Chats and settings are stored on your computer, in `~/.local-chat`. Messages go to the agents and model servers you switch on, and through them to their providers.
- Private chats aren't saved by carcosa.
- The page has no password on your own computer. It refuses requests from other websites, but any program on the computer can reach it, so don't run carcosa on a computer you share.

## Development

carcosa is built with [Svelte](https://svelte.dev) and Bun.

```sh
git clone https://github.com/cschwnn/carcosa.git
cd carcosa
bun install
bun --bun run dev
```

Then open http://localhost:5173. An installed copy uses the same port, so stop it first with `carcosa stop`.

`bun --bun run start` builds the app and runs the built version. `bun test` runs the tests.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). You can use, change and share carcosa for any noncommercial purpose. Commercial use needs permission from the author.

The bundled Geist Mono font is under the [SIL Open Font License](src/lib/assets/fonts/OFL.txt). Names and logos of other programs belong to their owners.
