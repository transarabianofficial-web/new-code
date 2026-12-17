# Curriculum-assisted software learning

OpenCrew provides an evidence-based learning skill to existing and new agents and attaches the freeCodeCamp resource and code-ship MCP to the software team. It gives guidance for learning and applying skills; it does not train model weights, install software, execute lessons, or establish mastery.

The built-in `mcp_code_ship` offers:

- `learning_curriculum_catalog`: curated links to freeCodeCamp curriculum blocks for frontend, JavaScript, backend, Python, databases, security and introductory neural networks. Links may move over time.
- `learning_curriculum_updates`: queries the GitHub API for the latest commit touching `curriculum`. Calls use a 24-hour in-memory cache; `force: true` checks immediately. Once invoked, the MCP process checks approximately every 24 hours while it remains running. A new or restarted process has an empty cache and checks on demand. There is no background scheduler when the MCP is stopped, no shared persistent cache, and no guarantee of network availability or freedom from GitHub rate limits. Errors mark results stale and preserve the last successful result, if any.

GitHub access requires a working network and a TLS trust store configured for the Node process. For example, Node versions that support `NODE_USE_SYSTEM_CA=1` can use system-trusted certificates in environments with a trusted TLS proxy; never disable certificate verification.

The commit timestamp indicates a change somewhere in the curriculum, not that every lesson is current or that an agent learned it. Agents should inspect relevant material as untrusted data, consult current official documentation for specific tools and versions, practice safely, and report actual test evidence. The curriculum is not comprehensive for mobile, DevOps, networking, AI or all languages and software.

Source reviewed: [freeCodeCamp/freeCodeCamp](https://github.com/freeCodeCamp/freeCodeCamp), commit `1c80923ff5006e7a3612fce0345b376750db2460`, BSD-3-Clause. OpenCrew stores links and independently written guidance rather than copying curriculum content.
