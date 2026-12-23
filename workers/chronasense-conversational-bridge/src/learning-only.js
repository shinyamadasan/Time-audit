// workers/chronasense-conversational-bridge/src/learning-only.js
//
// The learning-only Worker (TASK-099, DECISIONS #70, docs/LEARNING_RELEASE_RUNBOOK.md): the same Worker as src/index.js
// with the five Execution Review Log tools left out of tools/list and tools/call (unknown tool) and the five learning
// tools kept, so 16 tools. chronasense:review.write stays a known, advertised scope, so no existing grant breaks.
// It is selected only at deploy time, by passing this file as wrangler's entry point
// (`npm run deploy -- --learning-only ...`); it reads no var or secret of its own.
import { createWorker } from './index.js';
import { LEARNING_ONLY } from './mcp.js';

export default createWorker(LEARNING_ONLY);
