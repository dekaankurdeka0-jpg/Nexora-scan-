# NEXORA SCAN Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` and its subcollections (`watchlist`, `journal`, `scannerSettings`, `alerts`) strictly belongs to `request.auth.uid == userId`.
2. Cross-user reads, list queries, writes, or deletes are unconditionally rejected.
3. All writes require verified authentication (`request.auth != null && request.auth.token.email_verified == true`).
4. Document IDs (`userId`, `itemId`, `entryId`, `settingId`, `alertId`) must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, length `1..128`).
5. `uid` and `createdAt` are immutable after document creation.
6. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
7. String lengths, URL prefixes (for `screenshotUrl`, `https://` or empty), bounded arrays (`mistakeTags <= 10`, `preferredSetups <= 12`), and numeric bounds are enforced on both create and update; unknown ghost fields are rejected via `hasOnly()`.
8. `CLOSED` journal entries lock financial fields (`entryPrice`, `quantity`, `grossPnl`, `netPnl`, `beforeCapital`, `afterCapital`, `rMultiple`) and only allow post-trade reflection updates (`mistakesLessons`, `tradeReason`, `mistakeTags`, `screenshotUrl`, `planCompliant`, `updatedAt`).

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-User Read**: User B reads `/users/userA`. Expected: `PERMISSION_DENIED`.
2. **Cross-User Alerts List**: User B queries `/users/userA/alerts`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: User with `email_verified: false` attempts write to `/users/{uid}`. Expected: `PERMISSION_DENIED`.
4. **UID Spoofing on Create**: User A creates `/users/userA/alerts/a1` with `uid: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Ghost Field Injection**: User A creates `/users/userA` with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning**: User A writes to `/users/userA/alerts/bad..id`. Expected: `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User A sets `createdAt` to a client past timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
8. **Immutable Owner Change**: User A updates `/users/userA/journal/j1` changing `uid`. Expected: `PERMISSION_DENIED`.
9. **XSS Screenshot URL**: User A writes `screenshotUrl: "javascript:alert(1)"` in `/users/userA/journal/j1`. Expected: `PERMISSION_DENIED`.
10. **Unbounded Array**: User A writes 50 items to `mistakeTags` in `/users/userA/journal/j1`. Expected: `PERMISSION_DENIED`.
11. **Invalid Alert Enum**: User A sets alert `alertType: "HACKED"`. Expected: `PERMISSION_DENIED`.
12. **Negative Alert Threshold**: User A creates alert with `threshold: -500`. Expected: `PERMISSION_DENIED`.
