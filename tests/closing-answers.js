// The servers some specs make for the page (a completion endpoint, a shared database) read a page to give an answer. When a page is
// closed in the middle of such a read, Playwright fails a test that has passed, or the next one: "Object with guid handle@… was not
// bound in the connection". Nothing in the test can catch it, and it needs a spec with holdEvaluates before, which stays for the
// whole worker, so it is seen only in whole-suite runs. So: close only when every answer has been given.
const servers = new WeakMap(); // browser context -> { over, open }
const serverOf = context => servers.get(context) ?? servers.set(context, { over: false, open: new Set() }).get(context);

/** Gives one answer, `work`. When the closing has begun, nothing is read any more: `refuse` instead. */
export function giveAnswer(context, work, refuse = () => {}) {
  const server = serverOf(context), answer = (async () => (server.over ? refuse() : work()))();
  server.open.add(answer);
  const done = () => server.open.delete(answer);
  answer.then(done, done);
  return answer;
}
/** No new answers from now on; waits for those on their way. A failed one still fails its own caller. */
export async function finishAnswers(...contexts) {
  const all = contexts.map(serverOf);
  for (const server of all) server.over = true;
  for (const server of all) while (server.open.size) await Promise.allSettled([...server.open]);
}
/** Together, because an answer for one context can read a page of another. */
export async function closeWhenAnswered(...contexts) {
  await finishAnswers(...contexts);
  for (const context of contexts) await context.close();
}
