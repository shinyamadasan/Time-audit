// Open the visible disclosure path to a preserved agenda action, outermost first.
export async function revealAgendaItem(action) {
  const ancestors = action.locator('xpath=ancestor::details');
  const count = await ancestors.count();
  for (let index = 0; index < count; index++) {
    const detail = ancestors.nth(index);
    if (!await detail.evaluate(element => element.open)) {
      await detail.locator(':scope > summary').click();
    }
  }
}
