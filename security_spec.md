# Security Specification & Payload-First Verification

## 1. Data Invariants
1. Every document ID across all collections must match `^[a-zA-Z0-9_\-]+$` and stay within 128 characters.
2. User PII (`/users/{userId}/private/{docId}`, `/memberAccounts/{userId}`), preferences (`/users/{userId}/preferences/{prefId}`), and assistant conversations (`/users/{userId}/conversations/{conversationId}/...`) are strictly isolated to `request.auth.uid == userId` or verified admin (`isAdmin()`).
3. On `/memberAccounts/{userId}`, new accounts must start with `vipGranted == false` and `vipTierNote == ''`. Only `isAdmin()` can list member accounts or modify `vipGranted` and `vipTierNote`.
4. A `FeedbackMessage` cannot be created without explicit consent (`consentGiven == true`), must start in `status == 'new'` with `adminReply == ''`, and if `senderType == 'user'` then `senderUid == request.auth.uid`.
5. Unauthenticated guests can create a `FeedbackMessage` or `DataDeletionRequest` only with `senderType == 'guest' && senderUid == 'guest'`, and can never `get` or `list` private feedback messages or other users' targeted notifications.
6. Admin access requires `request.auth != null && request.auth.token.email_verified == true` AND either `request.auth.token.email == 'tumusiimeryanpro@gmail.com'` or membership in `/admins/{uid}`.
7. Global announcements (`/appAnnouncements/{id}`), site config (`/appConfig/{settingId}`), FAQs (`/faqs/{faqId}`), home card configs (`/homeCards/{cardId}`), and notifications (`/notifications/{notifId}`) can ONLY be created, modified, or deleted by `isAdmin()`.
8. Targeted `/notifications/{notifId}` with `targetType == 'user'` can only be read by `isAdmin()` or the user whose `request.auth.uid == targetUid`. Inactive notifications (`active == false`) are readable only by `isAdmin()`.
9. `/publicComments/{commentId}` can be created by signed-in users (`authorUid == request.auth.uid`) or guests (`authorType == 'guest' && authorUid == 'guest'`), must initialize `adminReply == ''`, `adminRepliedBy == ''`, `pinned == false`, and `hidden == false`. Only `isAdmin()` can set `adminReply`, `adminRepliedBy`, `pinned`, or `hidden`.
10. `/bookmakerCodes/{codeId}` can only be created, updated, or deleted by `isAdmin()`, must include a bounded `legs` array (`1..20`) validated by `isValidSlipLegMap`, and inactive codes (`active == false`) can only be read or listed by `isAdmin()`.
11. `/sharedSlips/{slipCode}` supports exact-code `get` lookups only (`allow list: if isAdmin()`), enforces `legs.size() <= 15` and `legs[0] is map` validation, binds `creatorUid` to `request.auth.uid` (or `'guest'` when unauthenticated), and disallows updates (`allow update: if false`).
12. `/vipPaymentRequests/{requestId}` requires a signed-in user (`uid == request.auth.uid`), must initialize with `status == 'pending'`, `adminNote == ''`, and `expiresAtIso == ''`, can only be read or listed by `isAdmin()` or the owner (`resource.data.uid == request.auth.uid`), and can ONLY be updated (`status`, `adminNote`, `expiresAtIso`) or deleted by `isAdmin()`.
13. Only `isAdmin()` may modify `vipGranted`, `vipTierNote`, or `vipExpiresAtIso` on `/memberAccounts/{userId}`, or update Mobile Money numbers, UGX plan prices, `referralBonusDays`, and `memberEmailReceiptsEnabled` on `/appConfig/publicSettings`.
14. On `/memberAccounts/{userId}`, `referralsCount` and `referralBonusDaysEarned` initialize to `0` (if provided on create) and can ONLY be modified by `isAdmin()`.
15. On `/vipPaymentRequests/{requestId}`, `referralCodeUsed` is immutable after creation (`maxLength: 24`) and `referralRewarded` must initialize to `false` (if provided) and can only be set by `isAdmin()`.
16. On `/vipPaymentRequests/{requestId}`, `planId` may be `'daily' | 'weekly' | 'monthly' | 'lifetime'`; `planId == 'lifetime'` requires `durationDays == 0`, while timed plans require `1 <= durationDays <= 365`. `vipLifetimeUgx` on `/appConfig/publicSettings` is admin-writable only.
17. `/referralLeaderboard/{userId}` is a strictly non-PII public leaderboard (`uid`, first-name-only `displayName`, `referralCode`, `referralsCount`, `referralBonusDaysEarned`, optional `milestoneBonusDaysEarned`, `updatedAt`). Anyone may `get` or `list`; ONLY `isAdmin()` may `create`, `update`, or `delete`. Emails and phone numbers are strictly excluded via `hasOnly`.
18. `/promoCodes/{codeId}` allows exact-code `get` ONLY when `active == true` (or `isAdmin()`), strictly forbids non-admin `list` so coupons cannot be enumerated, bounds `discountPercent` to `1..90`, and allows `create`, `update`, and `delete` ONLY by `isAdmin()`.

## 2. Dirty Dozen Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/user123/private/profile`.
2. Authenticated User A reading `/users/userB/private/profile`, `/memberAccounts/userB`, or `/notifications/n_for_userB`.
3. Authenticated User A listing `/memberAccounts` or `/admins`.
4. Authenticated User A creating `/memberAccounts/userA` with `vipGranted: true` or updating `vipGranted: true` / `vipExpiresAtIso` on their own doc.
5. Authenticated User A creating `/admins/userA` to escalate their own role.
6. Authenticated User A creating/updating `/appAnnouncements/a1`, `/notifications/n1`, `/faqs/f1`, `/homeCards/c1`, `/bookmakerCodes/bc1`, or `/appConfig/siteContent`.
7. Spoofed Admin with `email: 'tumusiimeryanpro@gmail.com'` and `email_verified: false` attempting to list `/feedbackMessages`, update `/publicComments/c1`, or create `/bookmakerCodes/bc1`.
8. User creating a `PublicComment` with `pinned: true` or pre-filled `adminReply: 'Official'`.
9. User updating another user's `PublicComment` or modifying `adminReply` / `hidden` / `pinned` on their own `PublicComment`.
10. Unauthenticated guest attempting to `get` or `list` `/notifications/n_user` where `targetType == 'user'`.
11. User creating a `FeedbackMessage` with `consentGiven: false`, `status: 'resolved'`, or non-empty `adminReply`.
12. User injecting a 1.5KB malformed ID in `/publicComments/{veryLongInvalidId}` or forging `updatedAt` != `request.time`.
13. Non-admin attempting `list` on `/sharedSlips` to enumerate other users' slips, or attempting `update` on `/sharedSlips/OVB-123456`.
14. User creating `/sharedSlips/OVB-123456` with `creatorUid != request.auth.uid`, an empty `legs` list, or > 15 `legs`.
15. Unauthenticated guest or User A creating `/vipPaymentRequests/req1` with `status: 'approved'`, `uid: 'userB'`, or non-empty `expiresAtIso`.
16. Authenticated User A attempting to `update` their own `/vipPaymentRequests/req1` to `status: 'approved'` or read/list User B's payment requests.
17. Authenticated User A creating or updating their own `/memberAccounts/userA` with forged `referralsCount: 50` or `referralBonusDaysEarned: 50`.
18. Authenticated User A submitting `/vipPaymentRequests/req1` with `referralRewarded: true` or toggling `memberEmailReceiptsEnabled` on `/appConfig/publicSettings`.
19. Authenticated User A or unauthenticated guest attempting to `create`, `update`, or `delete` `/referralLeaderboard/userA` or inject an `email` field into the leaderboard document.
20. Non-admin attempting `list` on `/promoCodes`, reading an inactive coupon, or creating a coupon with `discountPercent: 100`.


