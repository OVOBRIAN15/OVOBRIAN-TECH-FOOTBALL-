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

## 2. Dirty Dozen Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/user123/private/profile`.
2. Authenticated User A reading `/users/userB/private/profile`, `/memberAccounts/userB`, or `/notifications/n_for_userB`.
3. Authenticated User A listing `/memberAccounts` or `/admins`.
4. Authenticated User A creating `/memberAccounts/userA` with `vipGranted: true` or updating `vipGranted: true` on their own doc.
5. Authenticated User A creating `/admins/userA` to escalate their own role.
6. Authenticated User A creating/updating `/appAnnouncements/a1`, `/notifications/n1`, `/faqs/f1`, `/homeCards/c1`, or `/appConfig/siteContent`.
7. Spoofed Admin with `email: 'tumusiimeryanpro@gmail.com'` and `email_verified: false` attempting to list `/feedbackMessages` or update `/publicComments/c1`.
8. User creating a `PublicComment` with `pinned: true` or pre-filled `adminReply: 'Official'`.
9. User updating another user's `PublicComment` or modifying `adminReply` / `hidden` / `pinned` on their own `PublicComment`.
10. Unauthenticated guest attempting to `get` or `list` `/notifications/n_user` where `targetType == 'user'`.
11. User creating a `FeedbackMessage` with `consentGiven: false`, `status: 'resolved'`, or non-empty `adminReply`.
12. User injecting a 1.5KB malformed ID in `/publicComments/{veryLongInvalidId}` or forging `updatedAt` != `request.time`.
