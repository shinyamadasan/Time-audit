# Release: weekly review and plan are saved when you save them (TASK-130 and TASK-131)

Status: candidate on `task-130-131-weekly-text`, not live. It is built on the offline opening release and goes live after it and after the planning release. It needs your OK.

## What changes
- **Your newest text wins, also when another device has a wrong clock.** Before: a PC whose clock was an hour ahead saved a plan. You changed that plan on your phone. The PC ignored the change and later put its old text back. The same happened with the weekly review.
- **"Save plan" always hears you.** Before: if you typed in a review box and went straight to "Save plan", the button could slide away under your press. Nothing was saved, and the app did not say so. Now the page stays still until your press is over. If the page is still scrolling, the press counts too. Sliding off the button still cancels it.
- **"Saved" is only shown when it is true.** While you type, "Saved" goes away. Beside the button you see "Not saved yet" until the plan is saved.

The weekly review has no save button. It saves when you leave a box, as before.

## What stays the same
- If another device changed the same box, its text is kept and the app tells you, as before.
- Nothing saved is changed or moved. The server and its rules are not touched.

## Known limits
- If a text came from a device whose clock was a day ahead, "Saved ..." can show that later date for your next save too, until the real date catches up.
- A device that still runs the old version can still save with an earlier time. Reload the app on every device once.
- If you save without internet and this device has not yet heard about the other text, the text with the later time still wins.
- If you close the app while it says "Not saved yet", that plan text is lost, as before.
- The Android app gets this only with its own new version.

## How to go back
Revert the one merge of this release on `main` and push:
```
git revert -m 1 <the merge commit of this release>
```
Then check that the site opens and shows your saved weeks. Your texts stay as they are, and the version before can read them. Only the two old faults come back.
