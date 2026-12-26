# Growing the catalogue from scans (proposal, nothing built)

Owner's idea (2026-12-25): every scanned car should be saved in the catalogue, so today's scanner gets trained too.

## What already happens
- Every scan is saved as a card. A car outside the catalogue is marked `garage.in_catalogue = false`.
- With Haiku and its specs switched on, a new car's specs are written once and shared with everyone (`outside_specs`).

## Why not add every scan automatically
In the 140-photo test Haiku would have given 16 wrong cards. Added automatically, a wrong name would become a catalogue car
for everyone, with a rarity and specs. The catalogue is also what the scanner trusts when it checks an answer.

## Proposed: scans suggest, the owner approves
1. A car becomes a suggestion when at least 3 different people have scanned it. The query below is the whole list.
2. The owner picks. Claude checks the name, years and specs against sources and prepares the catalogue entries.
3. They go into the catalogue in a protected window, with the usual tests. From then on every scanner can use them.

```sql
-- cars people scan that the catalogue does not have (read only)
select make, model, count(*) as cards, count(distinct user_id) as people
  from public.garage
 where in_catalogue = false
 group by make, model
having count(distinct user_id) >= 3
 order by people desc, cards desc;
```
On 2026-12-25 there were no such cards yet, with or without the 3-people rule.

## "Training" today's scanner
- It does not learn from scans: it uses ready-made AI models plus our catalogue. A bigger catalogue helps it; photos do not.
- Training our own model on Haiku's answers needs a lawyer first: Anthropic's Commercial Terms (D.4) forbid using the service
  to train competing AI models, and whether a car recogniser counts is unclear.
- Using players' photos needs their permission: the privacy policy says scan photos are sent to the AI provider only to
  identify the car, and the drafted opt-in (P7) is not live and must not be offered to under-18s.
- A clean route if we ever train one: photos players agreed to share, with names confirmed by people.
