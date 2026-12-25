# My Valenced Plugins

Plugins for the [Valenced](https://github.com/Valenced/valenced) Discord mod client.

## Install

Open Discord -> Settings -> Valenced Plugins -> Settings Gear -> Paste the URL below -> Add Repository:

```text
https://diggingforce.github.io/Valenced-Plugins/index.json
```

## Plugins

| Plugin                | What it does                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Split Large Messages  | Breaks long messages into smaller parts when you go over Discord's character limit, without breaking codeblocks.    |
| FixEmbeds             | Swaps Twitter, Instagram, TikTok, Reddit, Bluesky, and Threads links to working embed domains before you send them. |
| View Raw              | Lets you check a message's raw text, IDs, timestamps, and JSON from the long-press menu.                            |
| Relationship Notifier | Tells you when someone unfriends you, kicks you from a server, or leaves a group DM, and saves a local history.     |
| Purge                 | Bulk-deletes your own recent messages with `/purge`, paced with random delays and cooldowns.                        |
| YouBar Voice          | Control your voice call right from the You Bar with mute, deafen, soundboard, and disconnect buttons.               |
| Pin Plugins           | Pin plugins to the top of the Valenced plugins list.                                                                |
| Landsat Text          | Spell words with NASA Landsat satellite images using `/landsat`.                                                    |
| Slowmode Queue        | Queue messages during channel slowmode and send them automatically when the timer ends.                             |
| Mutual Group DMs      | See group DMs you share with someone on their profile.                                                              |
| Radial Status         | Replaces avatar status dots with colored rings around profile pictures.                                             |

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
