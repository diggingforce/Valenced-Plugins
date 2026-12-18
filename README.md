# My Valenced Plugins

Plugins for the [Valenced](https://github.com/Valenced/valenced) Discord mod client.

## Install

Open Discord -> Settings -> Valenced -> Plugins -> Repositories -> Add Repository and paste this URL:

```text
https://diggingforce.github.io/Valenced-Plugins/index.json
```

## Plugins

| Plugin               | ID                             | What it does                                                                                                    |
| -------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Split Large Messages | `hxraira.split-large-messages` | Splits messages over the character limit into multiple messages while keeping paragraphs and codeblocks intact. |
| FixEmbeds            | `hxraira.fix-embeds`           | Rewrites X/Twitter, Instagram, TikTok, Reddit, Bluesky, and Threads links to embed-friendly domains on send.    |
| View Raw              | `hxraira.view-raw`              | Inspect raw markdown, snowflake timestamps, IDs, and message JSON from the message menu.                              |
| Relationship Notifier | `hxraira.relationship-notifier` | Notifies you and keeps a local log when someone unfriends you, removes you from a server, or leaves a group DM.       |

## Build from source

Requires [Bun](https://bun.sh).

```sh
bun install
bun run lint
bun run package   # typechecks, builds, and zips plugins into build/dist/
bun run serve     # serve locally on your network for testing
```

## License

[GPL-3.0](LICENSE), maintained by hxraira ([@diggingforce](https://github.com/diggingforce)).
