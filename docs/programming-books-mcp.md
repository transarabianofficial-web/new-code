# Programming Books MCP

`mcp_programming_books` is a built-in stdio MCP for finding references from [EbookFoundation/free-programming-books](https://github.com/EbookFoundation/free-programming-books). It is attached to the software team and new coding agents; the programming-books skill is available to existing and new agents. No book content is imported into agent training or model weights.

- `books_list_sources` lists the supported English language/subject and selected translated indexes.
- `books_search` accepts a literal `query`, optional `list` (default `en-languages`), `limit` (1–20) and `refresh`. It searches book titles and headings in the chosen upstream index, returning links and provenance. The GitHub API is requested only for a fixed allowlisted list path; the user's query is not sent upstream. Links are not fetched automatically.

Lists are cached for 24 hours in MCP process memory, with an explicit stale warning if refresh fails and an older copy exists. The cache is not shared or persisted, and no background update runs when the MCP process is not running. Network, GitHub rate limits, and Node TLS configuration can prevent fetching; on compatible Node versions `NODE_USE_SYSTEM_CA=1` may be needed for a system-trusted proxy. Never disable TLS verification.

**Attribution:** Adapted by extracting and filtering entries from EbookFoundation and contributors' [Free Programming Books index](https://github.com/EbookFoundation/free-programming-books) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); reviewed at commit `859b38373b039e9ef97eca2d48f9f30b94fe3b6d`. Live results include the source list and its Git blob SHA. The index's license does not apply automatically to the linked books: check each resource's license, availability and version separately. The links and titles are untrusted external data; inclusion is not an endorsement, security review, or guarantee of accuracy. Prefer current official documentation for version-sensitive work.
