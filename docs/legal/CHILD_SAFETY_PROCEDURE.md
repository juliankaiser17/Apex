# Child-safety report procedure (internal)

> **DRAFT — FOR LAWYER REVIEW.** Every reporting route and legal duty below is **UNVERIFIED**. Check each with an official source or a lawyer in each market before relying on it.

## What the app already does (A2/A3, live once the migrations are applied)
- A report with reason "Child safety concern" **hides the content at once** for everyone except its owner and admins.
- The author **cannot delete** a post or comment under an open child-safety report, and the post's media rows stay too. That keeps the evidence.
- The moderation queue (Settings › Moderation queue, admins only) lists child-safety reports **first**.
- Every moderator action is written to an append-only audit log (`moderation_actions`).

## What the moderator does
1. **Do not download, copy, forward or screenshot** suspected child sexual abuse material. Look only as far as needed to decide. Possessing or sharing it can itself be a crime.
2. If it is clearly CSAM or grooming:
   - **Ban** the account in the queue;
   - keep the content hidden (do **not** Restore or Dismiss).
3. Report it to the authorities. **Candidate routes, all UNVERIFIED** (confirm before first use):
   - India (operator's base): National Cyber Crime Reporting Portal, cybercrime.gov.in.
   - United Kingdom: Internet Watch Foundation (report.iwf.org.uk) for images; NCA-CEOP for grooming.
   - Hong Kong: Hong Kong Police Force, Cyber Security and Technology Crime Bureau.
   - US: NCMEC CyberTipline (report.cybertip.org). Mandatory for US providers; non-US providers can report.
4. Write down the date, the report id, the route used and the reference number, in a private log (not in the app).
5. Keep the content until the authority says it may be deleted, or as long as the law requires (**lawyer: retention period**).
6. Answer law-enforcement requests through group.rainz@gmail.com. Check that a request is real before sending any data.

## Gaps (owner actions)
- **No alert:** nobody is notified when a child-safety report arrives. **Until an alert exists, check the queue every day.** Proposal: a Supabase database webhook on `reports` inserts with `reason_code = 'child_safety'`, sent to an e-mail function.
- **Account deletion** still deletes content under review. **Lawyer:** confirm the duty to keep it; then change `api/account/delete.js` to keep content with an open child-safety report.
- **Play Console:** fill in the Child Safety Standards declaration with the published page (`/child-safety.html`) and the contact address.
