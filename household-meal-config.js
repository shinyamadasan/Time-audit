// Household My Day — Meal Prep PRODUCTION connection (local candidate; deployment requires owner approval).
// Public web identifiers only, copied from Meal Prep's own public index.html (meal-prep-f8907, source e678141):
// a Firebase web config and a reCAPTCHA v3 site key are not secrets; access is enforced by Meal Prep's
// Firestore rules (users/{uid} owner-only) and its API-key / App Check settings.
// Applies ONLY on the production web origin; every other origin (local, test, preview) stays unconfigured.
(() => {
  if (location.origin !== 'https://shinyamadasan.github.io') return;
  globalThis.HouseholdFoodSource?.configure({
    firebase: {apiKey: 'AIzaSyBg3-oS41S9gpZ6-KKiD_Ktst3ejOjficI', authDomain: 'meal-prep-f8907.firebaseapp.com', projectId: 'meal-prep-f8907', appId: '1:976337827559:web:170e295cfde0e5d3fe1442'},
    appCheckSiteKey: '6LcvDCUtAAAAAA6rnxwQixdC1V9JMpGb-BVRqFI3'
  });
})();
