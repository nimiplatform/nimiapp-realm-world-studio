# Realm World Studio User Guide

Draft a world, describe its rules and places, and create characters who live there. You can write by hand or review suggestions before adding them to your draft.

---

## Workflow Overview

### 1. Start from an Idea

- Open **Create a world**, write a premise (for example, *"an archipelago suspended above a sea of clouds by acoustic resonance"*), and choose **Create draft**. You can also choose **Start with a blank page** to open the notebook directly.
- Write settings in the notebook, or open **AI coauthor** and choose **Develop the world** to generate candidate suggestions. When ready, go to **Review & save** to save your world to Realm.
- Use **Drafts** to find unfinished notebooks by name or idea. **My worlds** lists up to 50 recent worlds loaded from Realm, with search, visibility filtering, and sorting by last updated time or name.

### 2. Refine the World Notebook

- The notebook is organized into four core sections:
  - **Core concept**: the world's atmosphere, era, and genre tone.
  - **Rules & laws**: governing principles, taboos, and their costs.
  - **Places & geography**: defining landmarks, cities, or ruins.
  - **World characters**: key character concepts rooted in the world.
- AI suggestions never overwrite your manuscript automatically. Review each suggestion and choose **Use this** selectively so only the ideas you approve enter your draft.

### 3. Check Consistency and Rule Conflicts

- Ask focused review questions (for example, *"Do these two rules conflict under extreme conditions?"* or *"Give the leads of these two factions competing goals"*).
- Use AI consistency checks to spot contradictions and strengthen internal coherence.

### 4. Review and Save to Realm

- Inspect the full world on **Review & save** and choose its visibility (private by default).
- Once confirmed, save the world as a canonical `WorldCore` record in Realm (saving writes only your world record and does not automatically publish it publicly). After saving the world, you can open its character concepts to review behavior declarations and save them as canonical **world characters**.

---

## Model & Configuration Requirements

For suggestions, choose a text model in **Nimi Center → AI Models**. If a model is missing, use **Choose text model**, then retry when ready. Wait for your draft to finish saving before you disconnect or sign out. Model installation and shared cloud connectors are managed in Nimi Home.

- **`text.generate` (Text Generation)**: used for world development, rule refinement, character concepts, and consistency reviews.

---

## Local Data, Privacy & Limitations

- **Local drafts & AI routing**: Drafts, AI proposals, and character concepts are stored in App private storage on the host PC serving your Runtime. Avoid editing the same draft in multiple windows at once, as edits are not merged automatically. UI language preference stored in browser local storage holds only non-sensitive preference state and may persist after uninstalling the App. AI coauthoring requires a configured text model; when using a Cloud route, the context needed for that request is sent to the selected provider.
- **Realm sync & storage**: Reading and saving Realm records requires an active Runtime connection. Submissions use your current Nimi account; wait for Realm to confirm the save before proceeding.
- **Account & connection**: The Desktop app opens from Nimi Home and follows the active Nimi account. The Web app opens from its app page (`https://nimi.ai/apps/realm-world-studio`), signs in through Nimi's official page, and connects to your account's primary Runtime without a separate studio account. Your PC Home and primary Runtime must stay running and reachable; the first connection from a new website origin requires one-time confirmation in Nimi Home (**Settings → Account Security → Remote access**).
- **Creation eligibility**: Signing in to Nimi and opening the App does not automatically grant world-creation permission; Realm verifies your current account's eligibility before creating or updating a world.
- **Disconnect & sign-out**: Losing connection or identity withdraws the private workspace without replaying AI or Realm writes; reconnecting loads saved records from storage. Closing the browser tab does not stop your PC Runtime, and a closed Studio window cannot receive open-draft requests.
