# Tribunal

A Mac app where two personalities argue over your idea and a judge rules on it.

You write the idea and the facts. Each side gives an opening statement without seeing the other's, then they answer each other for one to four rounds. The judge says who won each point, what is still unresolved and what to do next.

- **Watch it live.** The two sides argue in facing columns as the words arrive.
- **Step in.** Tell both sides something mid-debate, and the next speaker has to deal with it.
- **Stop and continue.** A debate that is stopped, or cut off by a lost connection, carries on from the next turn.
- **Change the personalities.** Name them and describe what each one cares about and fears. They start as a growth lead and a finance chief.
- **See the cost.** Each debate shows what it cost, added up from the token counts Anthropic reports. Turns that are stopped partway are not counted.

## Run it

You need a Mac with Apple silicon, Node.js 22 or newer, and an [Anthropic API key](https://platform.claude.com/settings/keys).

```sh
npm install
npm run dev     # run it while working on the code
npm run dist    # check, test and package it into dist/
```

Open the `.dmg` in `dist/`, drag Tribunal to Applications, then add your API key in Settings. Debates are billed to your Anthropic account.

The packaged app is signed for the Mac that built it. Giving it to other people needs an Apple Developer ID and notarization.

## Your data

Debates and settings are JSON files in `~/Library/Application Support/Tribunal`. Your API key is in the same folder, encrypted with a secret held in your Keychain. The idea, facts and arguments go to Anthropic and nowhere else.

## How the code fits together

| Path | What it does |
| --- | --- |
| `src/main/steps.ts` | Works out whose turn is next from what has been said |
| `src/main/engine.ts` | Runs a debate, including notes, stopping and continuing |
| `src/main/prompts.ts` | What the two sides and the judge are told |
| `src/main/claude.ts` | Calls the Claude API and explains its errors |
| `src/main/index.ts` | The window, the Keychain and the messages from the interface |
| `src/renderer/` | The interface, in React |
| `test/` | Tests for the debate logic, which make no API calls |

In development, `TRIBUNAL_API_URL` points the app at a stand-in API. The packaged app ignores it.
