# Realm World Studio AGENTS.md

> Authoritative module-level instructions for AI assistants working on Realm World Studio.

## Identity

- **App name (English)**: Realm World Studio
- **Canonical Nimi app_id**: `nimi.realm-world-studio`
- **Electron App Access id**: `nimi.realm-world-studio`
- **One-line**: Creator-facing world and world-character operation Desktop and Web app for creator-owned Realm worlds.
- **Status**: Pre-Alpha, not yet launched.

## Architecture

| Layer | Technology | Location |
|-------|-----------|----------|
| Desktop shell | Home-managed Web container | `.nimi/config/build-profile.yaml`, `src/shell/renderer/main.tsx` |
| Renderer | React 19 + Vite 8 + Tailwind 4 | `src/shell/renderer/` |
| Routing | react-router-dom 7 | `src/shell/renderer/app-shell/routes.tsx` |
| Auth & runtime bridge | Shared Kit session with protected Desktop or admitted Web carrier | `src/shell/renderer/main.tsx`, `src/shell/renderer/main.web.tsx` |
| UI components | `@nimiplatform/kit` (npm) | renderer-wide |
| Platform client | `@nimiplatform/sdk` (npm) | `app-shell/studio-platform.ts` |
| State | Connection-scoped draft stores and QueryClient | `src/shell/renderer/features/worlds/`, `src/shell/renderer/infra/query-client.ts` |
| Dev port | 1451 | `vite.config.ts` |

The platform packages consume the public versions selected by app-tools sync through their built exports.

For the user-authorized local world/character closure iteration, SDK, Kit and the
native carrier may consume complete matching npm tarballs built from the current Nimi checkout on the actual development platform.
Keep that development dependency staging under `.nimi/local/`; it does not establish
public package availability or authorize a direct Realm transport.

## Spec Authority & Sync

Closed v2 containers under `.nimi/spec/realm-world-studio/canonical/**` are
Realm World Studio's canonical product/app authority. Read only the affected
containers or bounded authority context; do not create parallel authority roots
(`apps/realm-world-studio/spec/**`, repo-root `spec/**`, sibling
`.nimi/spec/<other>/**`).

`.nimi/methodology/authority-authoring.yaml` is the package-managed authoring
guide; refresh with `pnpm exec nimicoding sync --apply` after bumping the
package.

Studio canonical world surfaces are `Realm WorldCoreController.getWorldCreationEligibility`,
`listWorldCores`,
`getWorldCore`, `createWorldCore`, `replaceWorldCore`,
`listWorldCharacters`, `getWorldCharacter`, `createWorldCharacter`,
`replaceWorldCharacter`, `listWorldEntities`, `getWorldEntity`, `createWorldEntity`,
`listWorldRelationships`, and `getWorldRelationship`. RealmPersona portfolio surfaces belong
to Realm Persona Studio and must not be used as world-character authority.
`WorldPublicController.*`, `/api/agent/forge-imported-system/**`,
`/api/creator/characters/**`, resource upload/direct-publication APIs, and
public world catalog reads are explicitly non-current anti-targets.

Nimi-generated Realm world data is maintained by `halliday@nimi.ai`. Studio
must not synthesize maintenance authority for worlds owned by any other
creatorId.

## Hard Boundaries

### Scope boundary
- **In scope:** WorldCore records, WorldCharacterCore detail, creator world creation/update, world-character settings, profile media references, voice/source settings, canonical World / WorldCharacter setting creation and maintenance through Realm core authority.
- **Out of scope:** RealmPersona owner portfolio, LocalAgent materialization / trials / configuration / conversation / private runtime / memory / emotion state, owner-authored post scheduling, fallback from world reads to owner-persona reads, gift/economic settlement, team collaboration.

### Failure mode
- Fail-closed on every typed contract or source-availability gap. No pseudo-success, no synthesized placeholders, no zero-fill metrics, no parallel app-local shadow truth.
- Creator/world writes only succeed after the corresponding Realm core endpoint returns canonical data. WorldCharacter is a source-setting template; materialization readiness is not a Studio completion condition.
- AI generation output is candidate material until creator human review.

### Auth boundary
- Studio does **not** own access or refresh tokens (mirrors parentos PO-SHELL-008 / K-ACCSVC-008).
- Desktop follows Home through the supervised carrier. Web uses shared Kit official Nimi login, its admitted HTTPS source and first PC Home source confirmation. Business methods and exact App Access rules are shared.
- Shared Kit owns the displayed Nimi identity and connection. Draft state, queries, writes and activity subscriptions belong to their captured scope. Studio must not add embedded login, a generic Runtime bridge, direct Realm transport or app-owned credentials.

## Development Principles

### No legacy, no shims
- This project starts standalone. There is no prior deployed version, no migration burden.
- No compatibility layers, adapters, or shims.
- No "simple version first, fix later" shortcuts.
- No backward-compatible fallback logic.
- Full storybook scope from day one.

### Fail-close
- Missing platform client → fail-close, show capability unavailable in product copy.
- Realm API failure → show typed failure category (`realm-unavailable`, `access-denied`, etc.), not silent retry.
- AI generation failure → preserve owner draft, never invent placeholder text.
- Schedule due time arrives but post draft missing → fail, do not publish stale draft.

## Admission Inputs

`nimi.app.yaml`, `ADMISSION.md`, `SECURITY.md`, and `.nimi/admission/**` are
developer-submitted review inputs, not platform admission truth. They mark
their own role:

- `nimi.app.yaml` → `manifest_role: submitted-input`
- `.nimi/admission/submission.yaml` → `submission_role: developer-submitted-input` and `admission_truth: platform-owned-after-review`
- `.nimi/config/build-profile.yaml` → `profile_role: developer-workflow-input`

Reviewer boundary: Nimi Platform review owns final admission, release
descriptors, ordinary-user visibility, and install availability. App Access
is declared in `nimi.app.yaml` (`app_access`) and applies exactly as
declared — there is no permission/request/approval/grant surface. Do not
promote any local file or `dist/nimi-app-submission.json` field into a
release or access claim.

When editing admission inputs:

- Keep `app_id: nimi.realm-world-studio` identical across the manifest,
  `submission.yaml`, `.nimi/config/app-identity.yaml` and Runtime/SDK callers.
- Keep the `app_access` domain set in `nimi.app.yaml` minimal — declare only
  domains the product actually consumes (currently `realm.data`, `runtime.consume`
  and `app.activity`).
  Unknown entries are inert; do not declare speculative domains.
- Never add fields that claim grant/approval semantics
  (`permission_grant: granted`, `public_admission_truth: true`, etc.).

## Verification

```bash
pnpm validate                  # published app-tools configuration check
pnpm build                     # Desktop renderer build
pnpm build:web                 # Web renderer build
pnpm test
pnpm lint
pnpm check:spec-consistency
```

## CI

`.github/workflows/ci.yml` checks the App configuration, spec, i18n, types, lint and tests, then builds the Desktop renderer. CI success does not establish platform admission.

## Retrieval Defaults

Start with: `.nimi/spec/realm-world-studio/canonical/`, `src/shell/renderer/app-shell/`, `src/shell/renderer/features/worlds/`. For carrier integration, see the renderer entry points in the architecture table.

Skip: `node_modules/`, `dist/`, `dist-electron/`, `src-tauri/target/`, `src-tauri/gen/`, lockfiles.

## Code Conventions

- ULID for new app-level IDs.
- ISO 8601 for date/time fields.
- ESM imports use `.js` extension even for `.ts` files.
- The Desktop renderer installs the Kit shell bridge and creates a Desktop session. The Web renderer creates a Kit Web session from its configured origin and client ID.

<!-- nimicoding:managed:agents:start -->
# Nimi Coding Managed Block

- Canonical product authority lives under `.nimi/spec/**` (`*.authority.yaml` or `*.authority.md` only). Keep derived and local verification output under `.nimi/local/**`; it is never product authority.
- Invoke the pinned project-local CLI as `pnpm exec nimicoding` from the repository root (never a global `nimicoding` binary in `PATH`). Routine implementation against settled contracts needs no authority call; query on demand when editing `.nimi/spec/**` or resolving an authority, ownership, static-dependency, or explicit-link question.
- Before editing authority, running authority or code queries, or adding `@nimi-authority` markers, read `.nimi/methodology/authority-authoring.yaml` on demand for full commands, budgets, boundaries, and examples.
- After editing `.nimi/spec/**`, run `pnpm exec nimicoding authority fmt` on each changed file, then `pnpm exec nimicoding authority check .nimi/spec` on the complete canonical root. Refused, missing, or incomplete results supply no usable context; pause only decisions that depend on them.
<!-- nimicoding:managed:agents:end -->

<!-- nimi-app:managed:start -->
## Nimi App development

- For auditing adaptation feasibility or cost, creating, adapting, upgrading or releasing this App, read [the lifecycle skill](.agents/skills/nimi-app-lifecycle/SKILL.md) and only the relevant scenario. Audit-only requests do not begin implementation; prior reports remain evidence-dependent.
- `nimi.app.yaml` (`schema_version: 2`) is the sole declarative intent file (`carriers`, `locales.en`, `ai_slots`, `remote_access`, `surface_tone`, `storage_policy`, `build`), and `package.json` is the sole version source. Use `@nimiplatform/app-shell` (`<nimi-shell>`, `<nimi-status-pill>`, `<nimi-model-pill slot-id="...">`, `waitForNimiShell()`) and `nimiAppVitePlugin()` from `@nimiplatform/app-tools/vite`. Never import `@nimiplatform/app-shell/runtime` in `web`/`managed-web` carriers or use `<nimi-model-pill slot=...>`.
- Keep App-owned product behavior, Host code, business accounts and non-AI services with this repository. Declare registry versions for `@nimiplatform/sdk` and `@nimiplatform/app-shell`, plus `@nimiplatform/kit` for `native` Electron hosts or optional Kit UI and loopback OpenAI support. Keep the App's ranges when updating App Tools.
- Development and local `pack --target <t> --production` may consume complete local `.tgz` overrides; public `check --production`, `build --production`, `check/pack --storefront --production`, and `web-release` require published registry resolutions. `check` unconditionally verifies installed `node_modules` freshness for all `@nimiplatform/*` dependencies.
- App Tools owns its lifecycle skill, this block, managed release workflows and scaffold lock (for fresh scaffolds); preserve other instructions, product source and licenses. Existing adoption does not create a scaffold lock or redundant `.nimi/*.yaml` files.
- Maintain root `NIMI_APP.md` as the canonical English (`en`) user introduction (purpose, first steps, configuration, data handling, limitations and help) and `NIMI_APP.<lang>.md` for non-`en` locales; `NIMI_APP.en.md`, `metadata.readme` and README fallback are strictly forbidden. Sync never overwrites or recreates user introductions.
- Product-operation guides apply to their specific business tasks; they do not replace the Nimi development boundary.
- Reuse the user's confirmed scope and authorization. Report command checks separately from actual App journeys; unrun relevant paths remain NOT-VERIFIED.
<!-- nimi-app:managed:end -->
