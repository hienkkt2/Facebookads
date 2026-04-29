# Security Specification - FB Ads Academy

## Data Invariants
- A lesson must have a title, youtubeUrl, and order.
- Only the specific admin (Doanhienrocker@gmail.com) can create, update, or delete lessons.
- Authenticated users can list and get lessons.
- Unauthenticated users cannot see anything (forced login).

## The Dirty Dozen Payloads (Target: lessons)
1. **Unauthenticated Write**: Attempt to create a lesson without being logged in.
2. **Standard User Write**: Authenticated as `student@gmail.com`, attempt to create a lesson.
3. **Admin Spoofer**: Set `authorEmail: "Doanhienrocker@gmail.com"` in data while logged in as `fake@gmail.com`.
4. **Invalid YouTube ID**: Document ID with 2KB string.
5. **Missing Required Fields**: Create lesson without `youtubeUrl`.
6. **Negative Order**: Set `order: -5`.
7. **Giant Title**: Set `title` to 1MB string.
8. **Malicious Update**: Change `order` of a lesson as a standard user.
9. **Blanket Read (Unauth)**: Attempt to list lessons without being logged in.
10. **Shadow Field**: Add `isVerified: true` to a lesson document.
11. **Id Poisoning**: Query with extremely long doc ID.
12. **Status Bypass**: If we had a draft status, skipping it to published as non-admin.

## Rules Plan
- Global deny.
- `lessons` collection:
  - `list`, `get`: `isSignedIn()` && `emailVerified`.
  - `create`, `update`, `delete`: `isAdmin()`.
- `isValidLesson` helper to check schema.
