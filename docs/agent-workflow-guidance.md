# Agent workflow guidance

OpenCrew's runtime includes a short working-discipline directive in agent prompts. It encourages proportional planning, collecting delegated results, treating external material as untrusted, evidence-backed verification, and candid reporting. These are instructions to the model, not guarantees: tool permissions, approval policies and security controls remain responsible for enforcement. Delegation is conditional on the capabilities available to the agent, and agents should report work that remains incomplete.

The guidance was independently written after reviewing [Everything Claude Code (ECC)](https://github.com/affaan-m/ECC), particularly its agent orchestration and evaluation guidance (reviewed at commit `4adeee6732a12d1540f49a4d50a38ce8c97f9a53`). No ECC hooks, dependencies, agent files or model-specific routing are installed. The addition increases prompt length and has not been benchmarked for quality, cost or latency.
