// workers/chronasense-conversational-bridge/src/forward-fix.js
//
// The forward-fix Worker of docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md sec. 9.1 (owner decision R1): the same Worker as
// src/index.js with the five Execution Review Log tools left out of tools/list and tools/call (unknown tool), while
// chronasense:review.write stays a known, advertised scope and /authorize still accepts it, so no grant breaks and no
// reconnect is needed. It is selected only at deploy time, by passing this file as wrangler's entry point
// (`npm run deploy -- --forward-fix ...`); it reads no var or secret of its own. The normal deploy keeps src/index.js.
import { createWorker } from './index.js';
import { REVIEW_TOOLS_HIDDEN } from './mcp.js';

export default createWorker(REVIEW_TOOLS_HIDDEN);
