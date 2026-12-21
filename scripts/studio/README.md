# Agent Factory Studio

From the repository root run node scripts/studio/index.mjs and visit http://127.0.0.1:8791/. Requires Node, installed project dependencies, Chrome and local Ollama with qwen2.5:1.5b. Stop with Ctrl+C in the launching terminal. No remote deployment.

Review the brief, approve and open the verified app. Studio uses the existing role router for the supported UI/test roles, two local model calls for design and configuration, trusted application templates and a Playwright verifier. It does not execute generated scripts. It runs independently of the original task database. An unsupported brief or failing test cannot publish an app. Inspect .data/studio/<build-id>/progress.json for stage history and index.html for source.

Builds of the same type share browser storage at this origin. Data is neither encrypted nor backed up. Keep originals. Only run trusted code at this address. Personal pictures are not part of the build input.
