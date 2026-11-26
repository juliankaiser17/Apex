# Age policy: decision for the owner

> **DRAFT — FOR LAWYER REVIEW.** Options only; this document does not choose. Rules marked UNVERIFIED need checking with an official source or a lawyer.

## Where we are
- Terms v2.0 say: at least 13, and under 18 needs a parent's permission. **Nothing in the app checks age**: no date of birth, no age band.
- Gemini is no longer used (A1). Its terms barred services "likely to be accessed by" under-18s (verified 2026-11-26), so that blocker is gone **only while Gemini stays off**.
- Cloudflare Workers AI is still used. Llama 3.2 needs a Meta licence and acceptable-use agreement. Whether they restrict minors or regions is **UNVERIFIED**; read them before choosing.
- Car spotting is popular with teenagers, so assume under-18s will use Apex unless we stop them.

## Option A: 18+ only
- **What to build:**
  - a date-of-birth step at sign-up;
  - under-18 refused, and the entered date deleted;
  - only "18+" stored, not the date of birth.
- **Rule risk:** the UK Online Safety Act expects "highly effective age assurance" before a service can treat children as unable to access it. A typed date of birth is probably **not** enough (UNVERIFIED, Ofcom guidance). Without stronger checks, Apex may still be "likely to be accessed by children".
- **Cost:** low to build. Real age assurance (ID or face estimation) costs money per check and adds friction.
- **Product:** loses the teen audience.

## Option B: 13+ with a locked Teen mode for 13–17
- **What to build:**
  - date of birth at sign-up; under 13 refused and the data deleted; store an age band only;
  - **Teen mode**, applied automatically and not changeable by the teen:
    - profile private by default;
    - messages only from accepted friends;
    - spots always Hidden (no public location);
    - no Hunts;
    - not on city leaderboards;
    - no paid items except a clearly priced subscription, if any;
    - no personalised ads.
- **Rule work:**
  - a children's risk assessment under the UK OSA (deadline in the brief: about 3 months after UK launch, roughly 18 Feb 2027; UNVERIFIED);
  - UK GDPR age of digital consent is 13 (UNVERIFIED);
  - parental-consent rules in India's DPDP Act for under-18s, once in force (UNVERIFIED).
- **Cost:** medium to build (about 1–2 sessions for the mechanism, plus the risk assessment).
- **Product:** keeps the teen audience with safer defaults.

## Mechanism common to both (can be built before the choice)
- A `profiles.age_band` column ('under13' | '13_17' | '18_plus' | null), written by a server function from the date of birth. The date itself is not stored.
- A sign-up step, plus a one-time step for existing users at next start.
- Server-side enforcement through RESTRICTIVE policies, keyed on `age_band`. This is the same pattern as the moderation restrictions (A3).

**Owner:** choose A or B (OQ-L3). The Terms §2, Privacy §7 and the Child Safety page then get the matching text (`drafts/TERMS_PRIVACY_v2.1.md` T1/P5).
