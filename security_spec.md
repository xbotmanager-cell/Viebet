# VieBet Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & PII Isolation**: `users/{userId}` stores only non-PII account fields (`uid`, `displayName`, `referralCode`, `role: 'user'`), while `email`, `phone`, and wallet balances live strictly inside `users/{userId}/private/{docId}` readable only by `isOwner(userId)` or `isAdmin()`.
2. **Privilege Escalation Prevention**: Users cannot assign `role: 'admin'` on `users/{userId}` creation or update; admin checks rely solely on verified runtime admin email (`zbunnymd@gmail.com` with `email_verified == true`) or existence in `/admins/{uid}`.
3. **Immutable Match Outcomes (Read-Only Admin)**: `match_secrets/{matchId}` and `match_records/{matchId}` forbid ALL updates and deletes (`allow update, delete: if false;`), guaranteeing neither users nor Admin can alter match outcomes before or after kickoff.
4. **Deposit Bounds**: `deposits/{depositId}` enforces `amount >= 1000 && amount <= 2000000` at the security-rule layer.
5. **Terminal Bet Locking**: `bets/{betId}` and `crash_bets/{betId}` lock permanently once settled (`won`, `lost`, `void`, `cashed_out`, `crashed`).
6. **Verified Accounts Only**: All authenticated writes require `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Self-Assigned Admin Role**: `POST /users/{uid}` with `{ role: 'admin', ... }`.
2. **Shadow Field Injection on User**: `POST /users/{uid}` with `{ isSuperAdmin: true, ... }`.
3. **Cross-User PII Read**: User A calling `get(/users/userB/private/info)`.
4. **Blanket User List Scraping**: Non-admin calling `list(/users)`.
5. **Under-Minimum Deposit**: `POST /deposits/{id}` with `{ amount: 500, ... }`.
6. **Over-Maximum Deposit**: `POST /deposits/{id}` with `{ amount: 5000000, ... }`.
7. **Admin Altering Match Outcome**: Admin calling `update(/match_secrets/{matchId}, { homeScore: 9 })`.
8. **Admin Altering Finished Match Record**: Admin calling `update(/match_records/{matchId}, { winner: 'away' })`.
9. **Re-opening Settled Bet**: User calling `update(/bets/{betId}, { status: 'won', payout: 999999 })` after `status == 'lost'`.
10. **Non-Owner Sending Gift Money**: Regular user calling `update(/users/userB/private/info, { giftBalance: 100000 })`.
11. **Resource Poisoning via Oversized ID**: `POST /bets/{1500-char-id}` (fails `isValidId`).
12. **Client Timestamp Spoofing**: `POST /deposits/{id}` with `{ createdAt: "2020-01-01T00:00:00Z" }` instead of `request.time` .
