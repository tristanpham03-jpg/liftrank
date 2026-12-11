# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Mobile-first Next.js web app. The iPhone app (`ios-app/`, Capacitor shell, branch-only) wraps the same site and adds native extras (Live Activity for the running workout). Treat the phone as the primary screen; desktop gets a sidebar but is secondary.

## Users

Science-based lifters: people who train for hypertrophy and strength with deliberate set counts, specific exercise variants and progressive overload, and who care about which muscle a movement actually trains. Two situations matter equally:

- **Mid-workout on iPhone:** between sets, short glances, one hand, often sweaty. Logging a set, seeing the next one and the rest timer must take no thought.
- **Outside the gym:** reviewing progress, weekly volume, boards and what friends have done.

Today: the owner and a small group of friends (private beta). Next: a public launch in the near term.

## Product Purpose

A weightlifting workout tracker for science-based lifters, with nicher exercises and a focus on bringing the lifting community together. Users plan splits, log every set, see weekly volume per real muscle group and their progression per exercise, and choose which sets go to leaderboards shared with friends and groups.

Success: lifters use it for every session, trust its numbers, and keep coming back because their friends are on it.

## Positioning

- Exercise-level precision a generic tracker lacks: niche variants (e.g. Kelso shrug, top-half shoulder press, grip-specific lat work) and volume credited to specific muscles (upper vs. lower lats, traps, rear delts, erectors) with main-mover / helper weighting.
- Tracking and community in one place: private training log, plus opt-in leaderboards, friend verification of lifts with proof video, PR notifications and an activity feed.

## Operating Context

- Workout flow: pick the split day → log sets (weight × reps, left/right where relevant) → rest timer → finish. A session in progress is surfaced on Home ("Up next") and in the iPhone Live Activity.
- Review flow: Home (formerly Progress) shows consistency calendar, sets per week, weekly muscle volume with drill-down; exercise pages show best set, progression chart and history.
- Social flow: friends, groups with invite links, leaderboards per exercise, verification requests, reports and moderation.
- Units: lb or kg per user; weights shown in the viewer's unit without drift.

## Capabilities and Constraints

- Stack: Next.js 16 (App Router), React 19, TypeScript strict, Tailwind 4, hosted Supabase (Postgres, Auth, RLS, Storage), Vercel. Free tiers only, no AI APIs.
- Lift visibility rules (Private / Selected groups / Friends / Public) are enforced in the database; every surface showing a lift must respect them.
- Logged weight, reps, exercise and date are not editable after submission (delete and re-log).
- Multiple user-selectable looks exist (`src/lib/looks.ts`, dark and light). A new look is being explored; the "Steel" mockup (`design-previews/steel-demo.html`) is a prototype only, not a decision, and must be judged against the current running app.
- Undecided: final visual direction; public launch date and App Store submission (owner approval required).

## Brand Commitments

- Name: SBLift (formerly LiftRank; repo, domain and database names still say LiftRank and must not be renamed).
- Tagline in use: "Every lift is a leaderboard."
- Current app icon: white plate mark on navy (`src/app/icon.png`, `public/icons/`).
- Never imply cheating: disputed lifts read as "Disputed", never as accusations.

## Evidence on Hand

- Real product, live at https://liftrank-roan.vercel.app (unlisted), used by the owner and friends.
- Exercise catalog and per-exercise muscle weights in `scripts/catalog.py` and `src/lib/exercise-volume.ts`.
- No testimonials, user counts or press. Do not fabricate users, lifts, gyms or statistics; marketing examples must be labelled "Example".

## Product Principles

1. The mid-set glance comes first: anything used during a workout must read instantly and be operable with one thumb.
2. Numbers must be trustworthy and explained: say what a figure counts (sets so far, muscle credit, this week vs. same point last week).
3. Precision over breadth: support the exact variant a science-based lifter does rather than a generic stand-in.
4. Community is opt-in: training is private by default per lift choice; sharing to boards is deliberate.
5. Competition stays friendly: verification is social, and nothing shames or accuses a lifter.

## Accessibility & Inclusion

- Respect `prefers-reduced-motion`, iPhone safe areas and both light and dark looks.
- Tap targets sized for use mid-workout; tabular numerals for weights, reps and ranks.
