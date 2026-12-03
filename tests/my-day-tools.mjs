// Secondary tools are deliberately collapsed on the execution homepage.
// Exercise their visible navigation before interacting with the preserved tools.
export async function openMyDayTools(page) {
  const tools = page.locator('#household-secondary');
  await tools.waitFor({ state: 'visible' });
  if (!(await tools.evaluate(el => el.open))) await tools.locator(':scope > summary').click();
}
