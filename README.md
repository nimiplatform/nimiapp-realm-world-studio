# Realm World Studio · 世界工坊

Write a premise or start from a blank world. Describe places, rules and characters in the same draft. The [user guide](NIMI_APP.md) and [中文使用指南](NIMI_APP.zh-CN.md) walk through creating and saving a world.

## Drafts and proposals

The author controls each change. Use the Nimi button on the side to choose a writing model if you want suggestions. Review entries separately, add them to the draft or leave them out. Asking for another proposal replaces the unaccepted suggestions. You can undo edits in the draft.

World characters belong to the world description. Creating a local Agent and starting a conversation happen separately. Check the signed-in owner and review visibility before saving world or character settings to Realm. A cloud writing model receives relevant parts of the draft.

## Development

The desktop and web entries share the world editor. Use the versions in `package.json` and run `pnpm install --frozen-lockfile`. Sign in to Nimi Home and enable Developer Mode. Use `pnpm dev` for the supervised app or `pnpm run dev:web` at the declared browser origin.

Run `pnpm run typecheck`, `pnpm test`, `pnpm run check:spec-consistency`, `pnpm run lint` and `pnpm exec nimi-app check --production`. Use `pnpm run build` for the desktop renderer and `pnpm run build:web:release` for hosted Web. When reviewing a change, exercise hand editing, proposal replacement, undo and a save to a test world.

Earlier release links  [v0.1.6](https://github.com/nimiplatform/nimiapp-realm-world-studio/releases/tag/v0.1.6) · [#82](https://github.com/nimiplatform/nimi-app-registry/pull/82)
