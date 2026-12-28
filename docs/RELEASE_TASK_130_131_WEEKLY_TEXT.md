# Release: weekly review and plan are saved when you save them (TASK-130 and TASK-131)

**This part is now in one release with the others: read [RELEASE_INTEGRATED_REST.md](RELEASE_INTEGRATED_REST.md) first. "The order" and "How to go back" there replace the ones on this page.**

Status: candidate on `task-130-131-weekly-text`, not live. It is built on the offline opening release and goes live after it and after the planning release. It needs your OK.

## What changes
- **Your new text is no longer pushed out by an old one from a device with a wrong clock.** Before: a PC whose clock was an hour ahead saved a plan. You changed that plan on your phone. The PC ignored the change and later put its old text back. The same happened with the weekly review. When all your clocks are right, the newest text wins, as before.
- **"Save plan" hears you when the page moves.** Before: if you typed in a review box and went straight to "Save plan", the button could slide away under your press. Nothing was saved, and the app did not say so. Now the page stays still until your press is over. If the page still scrolls and takes the button away, the press counts too. If you slide off the button yourself, nothing is saved.
- **"Saved" goes away while you type.** Beside the button you see "Not saved yet" until the plan is saved.
- **A full device says so.** If this device has no room to keep the text, the app says "Not saved" and your text stays in the box. "Saved" means it is kept on this device. Without internet it goes to your other devices later.

The weekly review has no save button. It saves when you leave a box, as before.

## What stays the same
- If another device changed the same box, its text is kept and the app tells you, as before.
- Nothing saved is changed or moved. The server and its rules are not touched.

## Known limits
- If a text came from a device whose clock was a day ahead, "Saved ..." can show that later date for your next save too, until the real date catches up.
- A device that still runs the old version can still save with an earlier time. Reload the app on every device once.
- If you save without internet and this device has not yet heard about the other text, the text with the later time still wins.
- After a text from a device whose clock was ahead, and only until the real time has caught up: if two devices save without having heard each other, the text that reaches the server last stays. If one of them had saved several times, its text can win although the other one is newer. Leaving a review box counts as a save, even when you typed nothing. The app does not tell you then. Look at the text once when both are online.
- If your finger or mouse button is let go where the app cannot notice it, the labels can be old until your next click.
- If you close the app while it says "Not saved yet", that plan text is lost, as before.
- The Android app gets this only with its own new version.

## How to go back
Revert the one merge of this release on `main` and push:
```
git revert -m 1 <the merge commit of this release>
```
Then check that the site opens and shows your saved weeks. Your texts stay as they are, and the version before can read them. Only the two old faults come back.
