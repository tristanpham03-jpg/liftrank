import { readdirSync, readFileSync } from "node:fs";
import { LOADING_TWINS, besideTwins, loadingTwin } from "./exercise-loading";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Exercise } from "./types";
import { normalize, scoreExercise, searchExercises, similarity } from "./exercise-search";
import { gapInUnit, relativeGap, rivalComparison } from "./rival";
import { standingText, topPercent } from "./standing";
import {
  LB_TO_KG, computeScore, displayWeight, estimatedMax, formatEstimatedMax, formatLift, roundForDisplay, toKg,
} from "./scoring";
import { RESERVED_USERNAMES, isUnrankedRepCount, liftSchema, usernameSchema } from "./validation";
import { errorCode, friendlyError } from "./errors";
import { BADGE_LABEL, badgeKind, checkProofDuration, checkProofFile, formatMegabytes, proofMime, statusExplainer } from "./verification";

describe("scoring", () => {
  it("uses Epley for multi-rep sets and the weight for singles", () => {
    expect(computeScore("e1rm", 100, 1)).toEqual({ score: 100, isRanked: true });
    expect(computeScore("e1rm", 100, 5).score).toBeCloseTo(116.666667, 6);
    expect(computeScore("e1rm", 93.75, 2).score).toBe(100);
  });

  it("ranks 1–12 reps and stores 13+ unranked", () => {
    expect(computeScore("e1rm", 60, 12).isRanked).toBe(true);
    expect(computeScore("e1rm", 60, 13).isRanked).toBe(false);
    expect(isUnrankedRepCount("e1rm", 13)).toBe(true);
    expect(isUnrankedRepCount("max_reps", 40)).toBe(false);
  });

  it("scores bodyweight by reps and weighted variants by added load", () => {
    expect(computeScore("max_reps", null, 18)).toEqual({ score: 18, isRanked: true });
    expect(computeScore("added_load_e1rm", 20, 5).score).toBeCloseTo(23.333333, 6);
    expect(computeScore("added_load_e1rm", 0, 5).isRanked).toBe(false);
    expect(computeScore("none", 50, 5)).toEqual({ score: null, isRanked: false });
  });

  it("matches the brief's example: 185 × 8 is about 234 lb", () => {
    const { score } = computeScore("e1rm", toKg(185, "lb"), 8);
    expect(estimatedMax(score, "e1rm", "lb")).toBe(234);
    expect(formatEstimatedMax(score, "e1rm", "lb")).toBe("234 lb");
  });

  it("shows entered weights exactly and rounds converted ones", () => {
    const load = { entered_weight: 165, entered_unit: "lb" as const, weight_kg: 165 * LB_TO_KG, reps: 8 };
    expect(displayWeight(load, "lb")).toBe(165);
    expect(displayWeight(load, "kg")).toBe(74.75);
    expect(roundForDisplay(100.3, "lb")).toBe(100.5);
    expect(formatLift(load, "e1rm", "lb")).toBe("165 × 8");
    expect(formatLift(load, "e1rm", "kg", true)).toBe("74.75 kg × 8");
    expect(formatLift({ ...load, reps: 1 }, "max_reps", "lb")).toBe("1 rep");
    expect(formatLift({ entered_weight: 45, entered_unit: "lb", weight_kg: 45 * LB_TO_KG, reps: 5 }, "added_load_e1rm", "lb")).toBe("+45 × 5");
    expect(estimatedMax(10, "max_reps", "lb")).toBeNull();
  });
});

describe("rival comparison", () => {
  const plain = (t: string) => t.replace(/\u00a0/g, " ");
  const lb = (w: number, reps: number) => {
    const kgv = w * LB_TO_KG;
    return { entered_weight: w, entered_unit: "lb" as const, weight_kg: kgv, reps, score: computeScore("e1rm", kgv, reps).score! };
  };
  const kg = (w: number, reps: number) => ({ entered_weight: w, entered_unit: "kg" as const, weight_kg: w, reps, score: computeScore("e1rm", w, reps).score! });
  const r = (n: number) => ({ entered_weight: null, entered_unit: null, weight_kg: null, reps: n, score: n });

  it("gives close rivals the estimated-1RM gap, never a weight to train for", () => {
    const c = rivalComparison(lb(225, 5), lb(230, 5), "e1rm", "lb", "Alex");
    expect(c.kind).toBe("close");
    expect(plain(c.text)).toBe("6 lb behind Alex on estimated 1RM.");
    expect(c.text).not.toMatch(/hit|lift \d/);
    // Different rep counts compare on estimated 1RM too.
    expect(plain(rivalComparison(lb(205, 5), lb(185, 10), "e1rm", "lb", "Jordan").text)).toBe("8 lb behind Jordan on estimated 1RM.") // 239.2 vs 246.7;
    expect(plain(rivalComparison(kg(100, 3), kg(105, 3), "e1rm", "kg", "Kim").text)).toBe("5.5 kg behind Kim on estimated 1RM.");
  });

  it("shows a distant rival's lift without suggesting a jump", () => {
    const c = rivalComparison(lb(135, 5), lb(315, 5), "e1rm", "lb", "Alex");
    expect(c.kind).toBe("distant");
    expect(plain(c.text)).toBe("Alex leads with 315 lb × 5.");
  });

  it("calls ties ties, and keeps machine comparisons informal", () => {
    expect(rivalComparison(lb(225, 5), lb(225, 5), "e1rm", "lb", "Alex").kind).toBe("tied");
    const m = rivalComparison(lb(300, 8), lb(310, 8), "e1rm", "lb", "Sam", { mixedMachines: true });
    expect(m.kind).toBe("informal");
    expect(m.text).not.toMatch(/\d+ lb behind/);
  });

  it("counts reps on bodyweight boards", () => {
    expect(rivalComparison(r(10), r(12), "max_reps", "lb", "Sam").text).toBe("2 reps behind Sam.");
    expect(rivalComparison(r(10), r(11), "max_reps", "lb", "Sam").text).toBe("1 rep behind Sam.");
    expect(rivalComparison(r(5), r(30), "max_reps", "lb", "Sam").kind).toBe("distant");
  });

  it("formats tiny gaps and orders rivals by relative gap", () => {
    expect(gapInUnit(0.1, "lb")).toBe("less than 1 lb");
    expect(relativeGap({ score: 95 }, { score: 100 })).toBeCloseTo(0.05);
  });
});

describe("exercise search", () => {
  const catalog = [
    { name: "Incline Smith Press", aliases: ["incline smith", "smith incline"], popular_rank: 18 },
    { name: "Smith Machine Bench Press", aliases: ["smith bench"], popular_rank: 20 },
    { name: "Lat Pulldown", aliases: ["pulldown", "lat pull"], popular_rank: 7 },
    { name: "Preacher Curl", aliases: ["preacher"], popular_rank: 36 },
    { name: "Romanian Deadlift", aliases: ["rdl", "romanian"], popular_rank: 14 },
    { name: "Deadlift", aliases: ["dl"], popular_rank: 3 },
    { name: "Barbell Overhead Press", aliases: ["ohp", "overhead press"], popular_rank: 5 },
    { name: "Barbell Bench Press", aliases: ["bench", "bench press"], popular_rank: 1 },
    { name: "Pull-Up", aliases: ["pullup"], popular_rank: 6 },
  ];
  const first = (q: string) => searchExercises(catalog, q)[0]?.name;

  it("handles the brief's examples, aliases and abbreviations", () => {
    expect(first("incl smith")).toBe("Incline Smith Press");
    expect(first("lat pull")).toBe("Lat Pulldown");
    expect(first("preacher")).toBe("Preacher Curl");
    expect(first("rdl")).toBe("Romanian Deadlift");
    expect(first("ohp")).toBe("Barbell Overhead Press");
    expect(first("BENCH")).toBe("Barbell Bench Press");
    expect(first("pull up")).toBe("Pull-Up");
    expect(first("pull-up")).toBe("Pull-Up");
  });

  it("tolerates typos and returns nothing for nonsense", () => {
    expect(first("benhc press")).toBe("Barbell Bench Press");
    expect(searchExercises(catalog, "zzzz")).toEqual([]);
    expect(searchExercises(catalog, "   ")).toEqual([]);
  });

  it("normalizes punctuation and measures similarity", () => {
    expect(normalize("EZ-Bar  Curl!")).toBe("ez bar curl");
    expect(similarity("bench", "bench")).toBe(1);
    expect(scoreExercise(catalog[0], "smith")).toBeGreaterThan(0);
  });
});

describe("validation", () => {
  const bench = { ranking_method: "e1rm" as const, max_weight_kg: 500 };
  const base = {
    exerciseId: "6f1c2b9e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    weight: 185,
    unit: "lb" as const,
    reps: 8,
    performedAt: null,
    visibility: "public" as const,
    groupIds: [],
    notes: null,
    idempotencyKey: "0b7c1f3e-5a4d-4c2b-9e8f-1a2b3c4d5e6f",
  };

  it("accepts a normal lift", () => {
    expect(liftSchema(bench).safeParse(base).success).toBe(true);
  });

  it("rejects impossible values while allowing elite ones", () => {
    expect(liftSchema(bench).safeParse({ ...base, weight: 1100 }).success).toBe(true); // 499 kg
    expect(liftSchema(bench).safeParse({ ...base, weight: 1105 }).success).toBe(false);
    expect(liftSchema(bench).safeParse({ ...base, weight: 0 }).success).toBe(false);
    expect(liftSchema(bench).safeParse({ ...base, weight: 100.125 }).success).toBe(false);
    expect(liftSchema(bench).safeParse({ ...base, reps: 0 }).success).toBe(false);
    expect(liftSchema(bench).safeParse({ ...base, reps: 51 }).success).toBe(false);
    expect(liftSchema(bench).safeParse({ ...base, reps: 2.5 }).success).toBe(false);
  });

  it("requires no weight for bodyweight and allows high reps", () => {
    const pullup = { ranking_method: "max_reps" as const, max_weight_kg: null };
    expect(liftSchema(pullup).safeParse({ ...base, weight: null, reps: 120 }).success).toBe(true);
    expect(liftSchema(pullup).safeParse({ ...base, weight: 10 }).success).toBe(false);
  });

  it("rejects future dates and empty group shares", () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(liftSchema(bench).safeParse({ ...base, performedAt: future }).success).toBe(false);
    expect(liftSchema(bench).safeParse({ ...base, visibility: "groups" }).success).toBe(false);
  });

  it("validates usernames", () => {
    expect(usernameSchema.parse("  Tristan_P ")).toBe("tristan_p");
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("no spaces").success).toBe(false);
    expect(usernameSchema.safeParse("admin").success).toBe(false);
    expect(usernameSchema.safeParse("sblift").success).toBe(false);
    expect(usernameSchema.safeParse("liftrank").success).toBe(false);
    expect(usernameSchema.safeParse("a".repeat(21)).success).toBe(false);
  });

  it("keeps the reserved list identical to the database", () => {
    // The latest migration that (re)defines the function is the one in force.
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    const latest = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      .filter((f) => /function public\.is_reserved_username/.test(readFileSync(path.join(dir, f), "utf8"))).at(-1)!;
    const sql = readFileSync(path.join(dir, latest), "utf8");
    const def = sql.slice(sql.search(/function public\.is_reserved_username/));
    const block = def.slice(def.indexOf("array["), def.indexOf("])"));
    const fromSql = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect([...RESERVED_USERNAMES].sort()).toEqual(fromSql.sort());
  });
});

describe("errors", () => {
  it("maps database codes to friendly messages", () => {
    expect(errorCode({ message: "weight_too_high" })).toBe("weight_too_high");
    expect(friendlyError(new Error("username_taken"))).toBe("That username is taken. Try another.");
    expect(friendlyError(new Error("duplicate key value violates…"))).toBe("Something went wrong. Try again.");
  });
});

describe("percentiles", () => {
  it("only shows Top X% from 20 participants, rounding up, minimum 1", () => {
    expect(topPercent(3, 19)).toBeNull();
    expect(topPercent(1, 20)).toBe(5);
    expect(topPercent(13, 143)).toBe(10);
    expect(topPercent(1, 500)).toBe(1);
    expect(topPercent(20, 20)).toBe(100);
  });

  it("names the participant count and scope", () => {
    expect(standingText(12, 143, "Bench Press", "within 10 mi of your gym")).toBe(
      "Top 9% of 143 ranked Bench Press lifters within 10 mi of your gym",
    );
    expect(standingText(3, 12, "Bench Press", "at your gym")).toBe("#3 of 12 lifters");
  });
});

describe("proof verification", () => {
  const limits = { max_bytes: 25 * 1024 * 1024, max_seconds: 30 };

  it("distinguishes insufficient evidence from a confirmed-invalid lift", () => {
    expect(badgeKind("unverified")).toBe("unverified");
    expect(badgeKind("proof_uploaded")).toBe("proof_uploaded");
    expect(badgeKind("under_review")).toBe("proof_uploaded");
    expect(badgeKind("disputed")).toBe("disputed");
    expect(badgeKind("rejected")).toBe("invalid");
    expect(badgeKind("verified")).toBe("verified");
    expect(badgeKind(undefined)).toBe("unverified");
    expect(Object.values(BADGE_LABEL)).toEqual(["Self-reported", "Video attached", "Disputed", "Not accepted", "Verified"]);
  });

  it("explains each state without implying cheating", () => {
    for (const status of ["unverified", "proof_uploaded", "disputed", "rejected", "verified"]) {
      for (const owner of [true, false]) {
        expect(statusExplainer(status, owner)).not.toMatch(/\b(cheat\w*|fake\w*|lie[sd]?|lying|dishonest\w*)\b/i);
      }
    }
    expect(statusExplainer("disputed", false)).toMatch(/still counts/);
    expect(statusExplainer("rejected", false)).toMatch(/doesn’t count on leaderboards/);
    expect(statusExplainer("rejected", true)).toMatch(/stays in your history/);
    expect(statusExplainer("verified", false)).toMatch(/friend watched the video/);
    expect(statusExplainer("proof_uploaded", false)).toMatch(/Friends and groupmates/);
  });

  it("accepts MP4, MOV and WebM, by type or by extension when the type is missing", () => {
    expect(proofMime({ type: "video/mp4", name: "a.mp4" })).toBe("video/mp4");
    expect(proofMime({ type: "video/quicktime", name: "IMG_1.MOV" })).toBe("video/quicktime");
    expect(proofMime({ type: "", name: "IMG_1.MOV" })).toBe("video/quicktime");
    expect(proofMime({ type: "video/x-m4v", name: "a.m4v" })).toBe("video/mp4");
    expect(proofMime({ type: "image/png", name: "a.mp4" })).toBeNull();
    expect(proofMime({ type: "video/x-msvideo", name: "a.avi" })).toBeNull();
  });

  it("checks size and length before uploading", () => {
    expect(checkProofFile({ type: "video/mp4", name: "a.mp4", size: 5_000_000 }, limits)).toBeNull();
    expect(checkProofFile({ type: "video/mp4", name: "a.mp4", size: 26 * 1024 * 1024 }, limits)).toMatch(/limit is 25 MB/);
    expect(checkProofFile({ type: "video/mp4", name: "a.mp4", size: 0 }, limits)).toMatch(/empty/);
    expect(checkProofFile({ type: "application/pdf", name: "a.pdf", size: 10 }, limits)).toMatch(/Pick a video/);
    expect(checkProofDuration(29.9, limits)).toBeNull();
    expect(checkProofDuration(30.4, limits)).toBeNull();
    expect(checkProofDuration(45, limits)).toMatch(/Trim it to 30 seconds/);
    expect(checkProofDuration(Number.NaN, limits)).toMatch(/Couldn’t read/);
    expect(checkProofDuration(Number.POSITIVE_INFINITY, limits)).toMatch(/Couldn’t read/);
    expect(formatMegabytes(2433)).toBe("2 KB");
    expect(formatMegabytes(3.4 * 1024 * 1024)).toBe("3.4 MB");
    expect(formatMegabytes(25 * 1024 * 1024)).toBe("25 MB");
  });

  it("has a friendly message for every proof error the database raises", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/20261011000800_verification.sql"), "utf8");
    const codes = [...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]);
    expect(codes.length).toBeGreaterThan(10);
    for (const code of new Set(codes)) expect(errorCode({ message: code }), code).toBe(code);
    expect(friendlyError({ message: "proof_storage_full" })).toMatch(/paused/);
  });
});

describe("verification wording", () => {
  it("separates self-reported, video attached and verified, without official language", () => {
    expect(BADGE_LABEL.unverified).toBe("Self-reported");
    expect(BADGE_LABEL.proof_uploaded).toBe("Video attached");
    expect(statusExplainer("verified", false)).toMatch(/every rep/);
    expect(statusExplainer("verified", false)).toMatch(/not an official/);
  });
});

describe("training templates", () => {
  it("only use exercises that exist in the catalog", async () => {
    const { TEMPLATES, FEATURED_SLUGS } = await import("./training");
    const { EXERCISE_MUSCLES } = await import("./exercise-muscles"); // one entry per catalog slug (tested below)
    for (const t of TEMPLATES) for (const d of t.days) for (const slot of d.exercises) for (const slug of [slot.slug, ...(slot.alts ?? [])]) expect(EXERCISE_MUSCLES[slug], `${t.id}: ${slug}`).toBeDefined();
    for (const slug of FEATURED_SLUGS) expect(EXERCISE_MUSCLES[slug], slug).toBeDefined();
  });
  it("frequency repeats the same days instead of copying them", async () => {
    const { TEMPLATES, rotationText } = await import("./training");
    const ul = TEMPLATES.find((t) => t.id === "ul")!;
    expect(ul.days).toHaveLength(2);
    expect(rotationText(["Upper", "Lower"], "2x")).toBe("Upper → Lower → Upper → Lower");
    expect(rotationText(["Upper", "Lower"], "3x")).toBe("Upper → Lower → Upper → Lower → Upper → Lower");
    expect(rotationText(["Upper", "Lower"], "infinite")).toBe("Upper → Lower → repeat");
    expect(rotationText(["Full Body"], "infinite", "fbeod")).toBe("Full Body → rest → repeat");
    // "Full Body Every Other Day" is folded into Full Body; saved fbeod splits still describe themselves.
    expect(TEMPLATES.map((t) => t.id)).toEqual(["ul", "ppl", "ap", "arnold", "full_body", "custom"]);
  });
  it("follow the owner's programming rules", async () => {
    const { TEMPLATES, templateDayEntries } = await import("./training");
    const by = (id: string) => TEMPLATES.find((t) => t.id === id)!;
    const slugs = (d: { exercises: { slug: string; alts?: string[] }[] }) => d.exercises.flatMap((s) => [s.slug, ...(s.alts ?? [])]);
    const defaults = (d: { exercises: { slug: string }[] }) => d.exercises.map((s) => s.slug);
    // Frequency choices.
    expect(by("ul").rotations).toEqual(["2x", "3x", "infinite"]);
    expect(by("ap").rotations).toEqual(["2x", "3x", "infinite"]);
    // 2 sets everywhere; Full Body is one day, 1 set each, covering every group.
    for (const t of TEMPLATES) expect(t.sets, t.id).toBe(t.id === "full_body" ? 1 : 2);
    expect(by("full_body").days).toHaveLength(1);
    const days = TEMPLATES.flatMap((t) => t.days.map((d) => ({ t: t.id, d })));
    for (const { t, d } of days) {
      const all = slugs(d), def = defaults(d);
      const tag = `${t}/${d.name}`;
      expect(all, tag).not.toContain("romanian-deadlift"); // SLDL is the hinge
      expect(def, tag).not.toContain("preacher-curl");
      expect(def, tag).not.toContain("triceps-pushdown");
      // One sternal-chest exercise per day: never a flat press and a pec deck/fly as defaults together.
      const flat = ["barbell-bench-press", "dumbbell-bench-press", "machine-chest-press", "smith-machine-bench-press"];
      const fly = ["pec-deck", "cable-fly"];
      expect(def.some((s) => flat.includes(s)) && def.some((s) => fly.includes(s)), `${tag}: flat press + fly`).toBe(false);
      // Back days: wide pulldown + wide/T-bar row + close row/pulldown, and Kelso instead of rear-delt flys.
      if (all.includes("chest-supported-wide-grip-row")) {
        expect(def, tag).toEqual(expect.arrayContaining(["lat-pulldown", "chest-supported-wide-grip-row", "chest-supported-close-grip-row", "kelso-shrug"]));
        expect(all, tag).not.toContain("rear-delt-fly");
      }
      // Biceps days: recline curl + reverse cable curl. Triceps days: cable extension + JM press.
      if (def.some((s) => /curl$/.test(s) && !/leg-curl/.test(s))) expect(def, tag).toEqual(expect.arrayContaining(["recline-curl", "reverse-cable-curl"]));
      if (def.includes("cable-triceps-extension") || def.includes("jm-smith-press")) expect(def, tag).toEqual(expect.arrayContaining(["cable-triceps-extension", "jm-smith-press"]));
    }
    // A/P placement: triceps with the presses, biceps with the pulls.
    const [ant, post] = by("ap").days;
    expect(defaults(ant)).toEqual(expect.arrayContaining(["cable-triceps-extension", "jm-smith-press"]));
    expect(defaults(post)).toEqual(expect.arrayContaining(["recline-curl", "reverse-cable-curl"]));
    expect(defaults(ant)).not.toContain("recline-curl");
    // Swap slots become alt groups (first = default); single exercises stay plain; unknown slugs are skipped.
    const ids = (slug: string) => (slug === "missing" ? undefined : `id-${slug}`);
    const entries = templateDayEntries({ name: "T", exercises: [{ slug: "a", alts: ["b", "missing"] }, { slug: "c" }, { slug: "missing" }] }, 2, ids);
    expect(entries).toEqual([
      { exercise_id: "id-a", set_count: 2, alt_group: 1 },
      { exercise_id: "id-b", set_count: 2, alt_group: 1 },
      { exercise_id: "id-c", set_count: 2 },
    ]);
    for (const t of TEMPLATES) for (const d of t.days) expect(templateDayEntries(d, t.sets, ids).length, `${t.id}/${d.name}`).toBeLessThanOrEqual(30);
  });
  it("suggests the day after the one you last trained, wrapping around", async () => {
    const { nextDayIndex } = await import("./training");
    expect(nextDayIndex(["a", "b", "c"], null)).toBe(0);
    expect(nextDayIndex(["a", "b", "c"], "a")).toBe(1);
    expect(nextDayIndex(["a", "b", "c"], "c")).toBe(0);
    expect(nextDayIndex(["a", "b"], "gone")).toBe(0);
  });
  it("shows sets in your unit, exactly as typed when the unit matches", async () => {
    const { formatSet } = await import("./training");
    expect(formatSet({ entered_weight: 185, entered_unit: "lb", weight_kg: 83.91, reps: 8 }, "e1rm", "lb")).toBe("185 × 8");
    expect(formatSet({ entered_weight: 100, entered_unit: "kg", weight_kg: 100, reps: 5 }, "e1rm", "lb")).toBe("220.5 × 5");
    expect(formatSet({ entered_weight: 25, entered_unit: "lb", weight_kg: 11.34, reps: 6 }, "added_load_e1rm", "lb")).toBe("+25 × 6");
    expect(formatSet({ entered_weight: null, entered_unit: null, weight_kg: null, reps: 12 }, "max_reps", "lb")).toBe("12 reps");
  });
});

describe("exercise catalog and muscle search", () => {
  // The real catalog, straight from every migration that adds exercises (0006, 0016, 0018, 0019, 0025, 0026).
  const sql = [
    "20261011000600_catalog.sql", "20261011001600_more_exercises.sql", "20261011001800_training_sessions.sql",
    "20261011001900_alternatives_quick_sessions_exercises.sql", "20261208000100_top_half_shoulder_press.sql", "20261211000100_cable_supination_tnf_cuffed.sql",
  ]
    .map((f) => readFileSync(path.join(process.cwd(), "supabase/migrations", f), "utf8"))
    .concat(readFileSync(path.join(process.cwd(), "docs/community-v1/pin_plate.sql"), "utf8"))
    .join("\n");
  const rows = [...sql.matchAll(/\('([^']+)', '([a-z0-9-]+)', '(\w+)', '([^']+)', '(\w+)', '(\w+)', '(\w+)', (?:true|false), (?:null|[\d.]+), (?:null|[\d.]+), (\d+)[,)]/g)];
  const aliasRows = [...sql.matchAll(/\('([a-z0-9-]+)', '([a-z0-9 ]+)'\)/g)];
  const moved = new Set(["sldl", "stiff leg deadlift"]); // 0016 moves these from RDL to SLDL
  const renamed: Record<string, string> = { "preacher-curl": "Barbell Preacher Curl" }; // 0019 renames in place
  const reequipped: Record<string, string> = { "bicep-supination": "cable" }; // 0026 converts in place
  const dropped = new Set(["dumbbell supination", "db supination"]); // 0026 removes these
  const catalog = rows.map((m) => ({
    name: renamed[m[2]] ?? m[1],
    slug: m[2],
    category: m[3] as Exercise["category"],
    muscle_group: m[4],
    equipment_type: (reequipped[m[2]] ?? m[5]) as Exercise["equipment_type"],
    popular_rank: Number(m[8]),
    aliases: aliasRows
      .filter((a) => a[1] === m[2] && !(m[2] === "romanian-deadlift" && moved.has(a[2])) && !dropped.has(a[2]))
      .map((a) => a[2]),
  }));
  const names = (q: string, n = 30) => searchExercises(catalog, q, n).map((e) => e.name);
  const slugs = (q: string, n = 30) => searchExercises(catalog, q, n).map((e) => e.slug);

  it("has 114 distinct exercises, seven of them Abs/Core, all tagged for search", async () => {
    const { EXERCISE_MUSCLES, CATEGORY_LABEL } = await import("./exercise-muscles");
    expect(catalog).toHaveLength(114);
    expect(new Set(catalog.map((e) => e.slug)).size).toBe(114);
    expect(new Set(catalog.map((e) => e.name.toLowerCase())).size).toBe(114);
    expect(catalog.filter((e) => e.category === "core").map((e) => e.slug).sort()).toEqual(
      ["cable-crunch", "hanging-knee-raise", "hanging-leg-raise", "machine-ab-crunch", "plate-loaded-ab-crunch", "standing-cable-crunch", "weighted-decline-sit-up"],
    );
    for (const e of catalog) expect(EXERCISE_MUSCLES[e.slug], e.slug).toBeDefined();
    expect(CATEGORY_LABEL.core).toBe("Abs/Core");
    // Every exercise has an approved illustration on disk, except these, which use the fallback until approved art exists.
    const pending = [
      "bicep-supination", "face-pull", "keenan-flaps", "kelso-shrug", "recline-curl",
      // 0019: no approved art yet (see docs/missing-exercise-images.md)
      "reverse-cable-curl", "machine-lateral-raise", "dumbbell-front-raise", "behind-the-back-cable-lateral-raise", "smith-decline-press",
      "low-to-high-cable-fly", "high-to-low-cable-fly", "chest-supported-wide-grip-row", "chest-supported-close-grip-row", "close-grip-lat-row",
      "back-extension", "smith-romanian-deadlift", "smith-shoulder-press", "smith-hip-thrust", "smith-split-squat",
      "cable-triceps-extension", "machine-close-grip-lat-row", "weighted-back-extension", "dumbbell-preacher-curl",
      // 0025, 0026
      "top-half-shoulder-press", "tnf-reverse-curl", "cuffed-cable-lateral-raise", "standing-cable-crunch",
      // Pin-loaded and plate-loaded versions
      ...Object.keys(LOADING_TWINS),
    ];
    const { EXERCISE_IMAGES } = await import("./exercise-images");
    expect([...EXERCISE_IMAGES].sort()).toEqual(catalog.map((e) => e.slug).filter((s) => !pending.includes(s)).sort());
    for (const slug of EXERCISE_IMAGES) {
      for (const f of [`${slug}.webp`, `${slug}-thumb.webp`]) expect(readFileSync(path.join(process.cwd(), "public/exercises/img", f)).byteLength, f).toBeGreaterThan(1000);
    }
  });

  it("curated Similar Exercises point at real exercises, never at themselves, with no duplicate pairs", async () => {
    const { RELATIONS, similarTo } = await import("./exercise-relations");
    const slugs = new Set(catalog.map((e) => e.slug));
    const seen = new Set<string>();
    for (const r of RELATIONS) {
      expect(slugs.has(r.a), r.a).toBe(true);
      expect(slugs.has(r.b), r.b).toBe(true);
      expect(r.a, `${r.a} relates to itself`).not.toBe(r.b);
      const key = [r.a, r.b].sort().join("|");
      expect(seen.has(key), `duplicate ${key}`).toBe(false);
      seen.add(key);
      expect(["close", "related"]).toContain(r.type);
      expect(r.reason.length).toBeGreaterThan(10);
    }
    // Works both ways, close alternatives first.
    expect(similarTo("machine-lateral-raise").map((x) => x.slug)).toEqual(expect.arrayContaining(["cable-lateral-raise", "lateral-raise"]));
    const lat = similarTo("lat-pulldown");
    // Wide vs close grip are different exercises (adduction vs extension), not swaps; the pull-up is the swap.
    expect(lat.slice(0, 2)).toMatchObject([{ slug: "plate-loaded-lat-pulldown", type: "close" }, { slug: "pull-up", type: "close" }]);
    expect(lat.filter((x) => x.type === "related").map((x) => x.slug)).toEqual(["close-grip-lat-pulldown", "close-grip-lat-row"]);
    const wideRow = similarTo("chest-supported-wide-grip-row");
    expect(wideRow.find((x) => x.slug === "chest-supported-close-grip-row")?.type).toBe("related");
    expect(wideRow.find((x) => x.slug === "t-bar-row")?.type).toBe("close");
    expect(similarTo("cable-triceps-extension").find((x) => x.slug === "jm-smith-press")?.type).toBe("related");
    expect(similarTo("triceps-pushdown")[0].reason).toMatch(/arm at your side/i);
    // No reused generic phrases: every pair has its own reason.
    const reasons = RELATIONS.map((r) => r.reason);
    for (const generic of ["Same movement, different grip", "Same movement, different angle", "Same muscle emphasis, different movement pattern"]) expect(reasons, generic).not.toContain(generic);
    expect(similarTo("preacher-curl").map((x) => x.slug)).toEqual(["machine-preacher-curl", "dumbbell-preacher-curl"]);
  });

  it("technique videos: real exercises, original https links, credited and verified", async () => {
    const { TECHNIQUE_VIDEOS, techniqueVideoFor } = await import("./technique-videos");
    const slugs = new Set(catalog.map((e) => e.slug));
    for (const v of TECHNIQUE_VIDEOS) {
      expect(slugs.has(v.slug), v.slug).toBe(true);
      expect(v.url).toMatch(/^https:\/\/(www\.youtube\.com\/watch\?v=[\w-]{11}|www\.tiktok\.com\/|www\.instagram\.com\/)/);
      expect(v.creator.trim().length).toBeGreaterThan(1);
      expect(v.verified.method).toBe("oembed");
    }
    // Unreviewed videos are kept in the catalog but never shown.
    expect(TECHNIQUE_VIDEOS.find((v) => v.slug === "kelso-shrug")?.creator).toBe("All Strength Training");
    for (const v of TECHNIQUE_VIDEOS.filter((x) => !x.verified.reviewed)) expect(techniqueVideoFor(v.slug), v.slug).toBeNull();
    expect(techniqueVideoFor("barbell-bench-press")).toBeNull();
  });

  it("finds triceps work by any spelling, name matches first", () => {
    for (const q of ["tricep", "triceps", "tris", "TRICEPS"]) {
      const r = names(q);
      expect(r[0], q).toBe("Triceps Pushdown");
      for (const n of ["Overhead Triceps Extension", "Skull Crusher", "Smith Machine JM Press"]) expect(r, `${q}: ${n}`).toContain(n);
      // Primary-muscle matches rank above secondary ones.
      expect(r.indexOf("Skull Crusher"), q).toBeLessThan(r.indexOf("Barbell Bench Press"));
    }
  });

  it("finds biceps, hamstrings, quads and lats", () => {
    for (const q of ["bicep", "biceps"]) expect(names(q)).toEqual(expect.arrayContaining(["Dumbbell Curl", "Incline Dumbbell Curl", "Barbell Preacher Curl", "Machine Preacher Curl"]));
    for (const q of ["hamstring", "hamstrings", "hams"]) expect(names(q)).toEqual(expect.arrayContaining(["Romanian Deadlift", "Stiff-Leg Deadlift", "Seated Leg Curl", "Lying Leg Curl"]));
    for (const q of ["quad", "quads"]) expect(names(q)).toEqual(expect.arrayContaining(["Leg Extension", "Front Squat", "Hack Squat"]));
    const lat = names("lat");
    expect(lat.slice(0, 2).sort()).toEqual(["Close-Grip Lat Pulldown", "Lat Pulldown"]);
    expect(lat).toContain("Pull-Up");
    expect(names("lats")).toEqual(expect.arrayContaining(["Lat Pulldown", "Close-Grip Lat Pulldown", "Pull-Up"]));
  });

  it("'abs' and 'core' list the abdominal exercises first", () => {
    const core = ["cable-crunch", "hanging-knee-raise", "hanging-leg-raise", "machine-ab-crunch", "plate-loaded-ab-crunch", "weighted-decline-sit-up"];
    for (const q of ["abs", "core", "Abs"]) expect(slugs(q).slice(0, 6).sort(), q).toEqual(core);
  });

  it("finds the 0026 exercises by their community names (migration 0026)", () => {
    expect(slugs("tnf")[0]).toBe("tnf-reverse-curl");
    expect(slugs("cuffed lateral")[0]).toBe("cuffed-cable-lateral-raise");
    expect(slugs("standing crunch")[0]).toBe("standing-cable-crunch");
    expect(slugs("cable supination")[0]).toBe("bicep-supination");
  });

  it("filters by equipment and combines words", () => {
    const cable = searchExercises(catalog, "cable", 40);
    expect(cable.length).toBe(catalog.filter((e) => e.equipment_type === "cable").length);
    expect(cable.every((e) => e.equipment_type === "cable")).toBe(true);
    expect(names("cable bicep")[0]).toBe("Cable Curl");
    expect(names("db bicep")).toEqual(expect.arrayContaining(["Dumbbell Curl", "Incline Dumbbell Curl", "Hammer Curl"]));
  });

  it("has every machine both pin-loaded and plate-loaded", async () => {
    const { EXERCISE_VOLUME } = await import("./exercise-volume");
    const { EXERCISE_MUSCLES } = await import("./exercise-muscles");
    const { similarTo } = await import("./exercise-relations");
    const bySlug = new Map(catalog.map((e) => [e.slug, e]));
    for (const e of catalog.filter((x) => ["selectorized", "plate_loaded"].includes(x.equipment_type))) {
      const twin = bySlug.get(loadingTwin(e.slug) ?? "");
      expect(twin, e.slug).toBeDefined();
      // The lat pulldown is listed as a cable; every other pair is one of each.
      if (twin!.slug !== "lat-pulldown") expect([e.equipment_type, twin!.equipment_type].sort(), e.slug).toEqual(["plate_loaded", "selectorized"]);
      expect(twin!.category, e.slug).toBe(e.category);
      expect(twin!.muscle_group, e.slug).toBe(e.muscle_group);
      expect(EXERCISE_MUSCLES[e.slug], e.slug).toEqual(EXERCISE_MUSCLES[twin!.slug]);
      expect(EXERCISE_VOLUME[e.slug], e.slug).toBeDefined();
      expect(EXERCISE_VOLUME[e.slug], e.slug).toEqual(EXERCISE_VOLUME[twin!.slug]);
      expect(similarTo(e.slug)[0].slug, e.slug).toBe(twin!.slug);
    }
    // An added version offers the original's swaps, never itself.
    expect(similarTo("plate-loaded-chest-press").map((x) => x.slug)).toEqual(["machine-chest-press", "barbell-bench-press", "dumbbell-bench-press"]);
    // The original is still first by its plain name; the loading narrows it down.
    expect(slugs("leg press").slice(0, 2)).toEqual(["leg-press", "pin-loaded-leg-press"]);
    expect(slugs("chest press")[0]).toBe("machine-chest-press");
    expect(slugs("pin leg press")[0]).toBe("pin-loaded-leg-press");
    expect(slugs("plate loaded leg extension")[0]).toBe("plate-loaded-leg-extension");
    expect(slugs("pin loaded leg extension")[0]).toBe("leg-extension");
    expect(slugs("plate loaded", 60)).toEqual(expect.arrayContaining(["leg-press", "plate-loaded-chest-press"]));
    expect(slugs("pin loaded", 60)).toEqual(expect.arrayContaining(["leg-extension", "pin-loaded-row"]));
    // Listed side by side, nothing lost.
    const legs = besideTwins(catalog.filter((e) => e.category === "legs"));
    expect(legs).toHaveLength(catalog.filter((e) => e.category === "legs").length);
    expect(legs[legs.findIndex((e) => e.slug === "leg-press") + 1].slug).toBe("pin-loaded-leg-press");
    // No search word belongs to two exercises.
    const owners = new Map<string, string>();
    for (const e of catalog) for (const a of e.aliases) { expect(owners.get(a) ?? e.slug, a).toBe(e.slug); owners.set(a, e.slug); }
  });

  it("allows left/right only where it makes sense (migration 0017)", () => {
    const m = readFileSync(path.join(process.cwd(), "supabase/migrations/20261011001700_unilateral_sets.sql"), "utf8");
    const list = m.slice(m.indexOf("supports_unilateral = true where slug in ("), m.indexOf(");", m.indexOf("supports_unilateral = true")));
    const slugs = [...list.matchAll(/'([a-z0-9-]+)'/g)].map((x) => x[1]);
    expect(slugs).toHaveLength(28);
    const bySlug = new Map(catalog.map((e) => [e.slug, e]));
    for (const slug of slugs) {
      const e = bySlug.get(slug);
      expect(e, slug).toBeDefined();
      expect(["barbell", "smith_machine", "bodyweight", "assisted_bodyweight"], slug).not.toContain(e!.equipment_type);
    }
    for (const slug of ["dumbbell-curl", "hammer-curl", "cable-lateral-raise", "bulgarian-split-squat", "leg-extension"]) expect(slugs).toContain(slug);
    for (const slug of ["barbell-bench-press", "deadlift", "pull-up", "barbell-back-squat", "hip-abduction"]) expect(slugs).not.toContain(slug);
  });

  it("keeps abbreviations apart: SLDL and RDL are different exercises", () => {
    expect(names("sldl")[0]).toBe("Stiff-Leg Deadlift");
    expect(names("stiff-leg deadlift")[0]).toBe("Stiff-Leg Deadlift");
    expect(names("rdl")[0]).toBe("Romanian Deadlift");
    expect(names("romanian deadlift")[0]).toBe("Romanian Deadlift");
    expect(names("jm press")[0]).toBe("Smith Machine JM Press");
    expect(names("abductors")[0]).toBe("Hip Abduction");
    expect(names("adductor")[0]).toBe("Hip Adduction");
    expect(names("wrist curl")[0]).toBe("Cable Wrist Curl");
  });
});

describe("new SBL exercises in search", () => {
  it("finds them by alias and muscle", async () => {
    const { EXERCISE_MUSCLES } = await import("./exercise-muscles");
    for (const slug of ["keenan-flaps", "recline-curl", "kelso-shrug", "bicep-supination", "face-pull"]) expect(EXERCISE_MUSCLES[slug], slug).toBeDefined();
    expect(EXERCISE_MUSCLES["face-pull"].primary).toContain("rear_delts");
    expect(EXERCISE_MUSCLES["kelso-shrug"].primary).toContain("upper_back");
  });
});

describe("training session drafts", () => {
  const ex = new Map([
    ["bench", { id: "bench", ranking_method: "e1rm" as const }],
    ["pullup", { id: "pullup", ranking_method: "max_reps" as const }],
    ["curl", { id: "curl", ranking_method: "e1rm" as const }],
  ]);
  it("saves only touched rows, keeps blank RIR distinct from 0, and validates partial rows", async () => {
    const { draftToSets, newBlock, newDraft } = await import("./session");
    const bench = { ...newBlock("b", "bench", 3, false), values: { "1": { w: "185", r: "8", rir: "1" }, "2": { w: "205", r: "6", rir: "" }, "3": { w: "", r: "", rir: "" } } };
    const pull = { ...newBlock("p", "pullup", 1, false), values: { "1": { w: "", r: "12", rir: "0" } } };
    const { sets, errors } = draftToSets(newDraft([bench, pull]), ex, "lb");
    expect(errors).toEqual([]);
    expect(sets.map((s) => [s.exercise_id, s.weight, s.reps, s.rir])).toEqual([["bench", 185, 8, 1], ["bench", 205, 6, null], ["pullup", null, 12, 0]]);
    const bad = { ...newBlock("b", "bench", 2, false), values: { "1": { w: "185", r: "", rir: "" }, "2": { w: "100", r: "5", rir: "11" } } };
    expect(draftToSets(newDraft([bad]), ex, "lb").errors.map((e) => e.rowKey)).toEqual(["1", "2"]);
  });
  it("uses left/right rows only in left/right mode, and reads stored drafts defensively", async () => {
    const { draftToSets, newBlock, newDraft, parseDraft, differsFromRoutine, blockRows } = await import("./session");
    const curl = { ...newBlock("c", "curl", 1, true), values: { "1L": { w: "30", r: "10", rir: "" }, "1R": { w: "30", r: "9", rir: "" }, "1": { w: "60", r: "8", rir: "" } } };
    expect(blockRows(curl).map((r) => r.key)).toEqual(["1L", "1R"]);
    expect(draftToSets(newDraft([curl]), ex, "lb").sets.map((s) => s.side)).toEqual(["left", "right"]);
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft({ blocks: [{ key: "x", exerciseId: "bench", setCount: 99, values: { "1": { w: 5 } } }] })!.blocks[0]).toMatchObject({ setCount: 30, values: { "1": { w: "5", r: "", rir: "" } } });
    expect(differsFromRoutine(newDraft([newBlock("b", "bench", 3, false)]), [{ exerciseId: "bench", setCount: 3, altGroup: null }])).toBe(false);
    expect(differsFromRoutine(newDraft([newBlock("b", "bench", 4, false)]), [{ exerciseId: "bench", setCount: 3, altGroup: null }])).toBe(true);
  });
});

describe("Training Buddy tips", () => {
  const exercises = new Map([
    ["inc", { id: "inc", slug: "incline-smith-press", name: "Incline Smith Press", ranking_method: "e1rm" }],
    ["rdl", { id: "rdl", slug: "romanian-deadlift", name: "Romanian Deadlift", ranking_method: "e1rm" }],
  ]);
  const base = { today: "2026-11-15", sessions: [], sets: [], split: null, exercises, dismissed: new Set<string>() };
  it("says nothing without enough real data", async () => {
    const { trainingTips } = await import("./training-tips");
    expect(trainingTips(base)).toEqual([]);
    const oneEach = [{ exercise_id: "inc", local_date: "2026-11-10", score: 110, is_ranked: true }, { exercise_id: "inc", local_date: "2026-10-01", score: 100, is_ranked: true }];
    expect(trainingTips({ ...base, sets: oneEach })).toEqual([]); // one day per window isn't enough
  });
  it("reports measured progress, PRs, consistency and split contents, and honors dismissals", async () => {
    const { trainingTips } = await import("./training-tips");
    const sets = ["2026-11-10", "2026-11-03"].map((d) => ({ exercise_id: "inc", local_date: d, score: 106, is_ranked: true }))
      .concat(["2026-10-10", "2026-10-03"].map((d) => ({ exercise_id: "inc", local_date: d, score: 100, is_ranked: true })));
    const sessions = ["2026-11-10", "2026-11-11", "2026-11-13"].map((d, i) => ({ id: `s${i}`, local_date: d, prs: i === 2 ? ["rdl"] : [] }));
    const tips = trainingTips({ ...base, sets, sessions, split: { id: "sp", exerciseSlugs: ["barbell-bench-press", "lat-pulldown", "barbell-back-squat", "lateral-raise"] } });
    expect(tips.map((t) => t.kind)).toEqual(["pr", "progress", "consistency", "split", "split"]);
    expect(tips[1].text).toBe("Your Incline Smith Press estimated 1RM is up 6% on the 30 days before.");
    expect(tips[2].text).toBe("You've completed training sessions on 3 different days this week.");
    expect(trainingTips({ ...base, sets, sessions, dismissed: new Set(tips.map((t) => t.key)) })).toEqual([]);
  });

  it("a dismissed tip stays dismissed until there's genuinely new information", async () => {
    const { trainingTips } = await import("./training-tips");
    const day = (d: string, i: number, prs: string[] = []) => ({ id: `s${i}`, local_date: d, prs });
    const three = [day("2026-11-10", 0), day("2026-11-11", 1), day("2026-11-12", 2, ["rdl"])];
    const shown = trainingTips({ ...base, sessions: three });
    const dismissed = new Set(shown.map((t) => t.key));
    // Another training day this week: the consistency tip doesn't come back with a new count.
    const four = [...three, day("2026-11-13", 3)];
    expect(trainingTips({ ...base, sessions: four, dismissed })).toEqual([]);
    // Two PR sessions on the same day: dismissing the latest one's tip doesn't surface the earlier one.
    const sameDay = [day("2026-11-12", 9, ["rdl"]), ...three];
    const latest = trainingTips({ ...base, sessions: sameDay }).find((t) => t.kind === "pr")!;
    expect(latest.key).toBe("pr:s9");
    expect(trainingTips({ ...base, sessions: sameDay, dismissed: new Set([latest.key, ...dismissed]) }).filter((t) => t.kind === "pr")).toEqual([]);
    // A newer workout with a new personal best is new information.
    const newer = [day("2026-11-13", 4, ["rdl"]), ...sameDay];
    expect(trainingTips({ ...base, sessions: newer, dismissed: new Set([latest.key, ...dismissed]) }).map((t) => t.key)).toEqual(["pr:s4"]);
  });
});

describe("routine persistence and alternative slots", () => {
  const routine = [
    { key: "k1", exerciseId: "bench", setCount: 3, altGroup: null },
    { key: "k2", exerciseId: "incline", setCount: 2, altGroup: 7 },
    { key: "k3", exerciseId: "decline", setCount: 3, altGroup: 7 },
    { key: "k4", exerciseId: "curl", setCount: 2, altGroup: null },
  ];
  const none = { unilateral: () => false, lastDone: [] as string[] };

  it("starts a session from the saved routine: a slot is one block, first option by default", async () => {
    const { routineToDraft } = await import("./session");
    const d = routineToDraft(routine, none);
    expect(d.blocks.map((b) => b.exerciseId)).toEqual(["bench", "incline", "curl"]);
    expect(d.blocks[1].alts?.map((a) => a.exerciseId)).toEqual(["incline", "decline"]);
    expect(d.blocks[0].alts).toBeUndefined();
  });

  it("picks the option you did most recently, never suggesting anything outside the slot", async () => {
    const { routineToDraft } = await import("./session");
    const d = routineToDraft(routine, { unilateral: (id) => id === "decline", lastDone: ["squat", "decline", "incline"] });
    expect(d.blocks[1].exerciseId).toBe("decline");
    expect(d.blocks[1].setCount).toBe(3);
    expect(d.blocks[1].unilateral).toBe(true);
  });

  it("an unchanged session (whichever option was chosen) doesn't differ from the routine", async () => {
    const { routineToDraft, differsFromRoutine, switchOption } = await import("./session");
    const d = routineToDraft(routine, none);
    expect(differsFromRoutine(d, routine)).toBe(false);
    const switched = { ...d, blocks: d.blocks.map((b) => (b.alts ? switchOption(b, "decline") : b)) };
    expect(switched.blocks[1]).toMatchObject({ exerciseId: "decline", setCount: 3, values: {} });
    expect(differsFromRoutine(switched, routine)).toBe(false);
  });

  it("an exercise added mid-session is session-only until saved, and saving keeps it next time", async () => {
    const { routineToDraft, differsFromRoutine, draftToRoutine, newBlock } = await import("./session");
    const d = routineToDraft(routine, none);
    const added = { ...d, blocks: [...d.blocks, newBlock("x", "fly", 2, false)] };
    expect(differsFromRoutine(added, routine)).toBe(true);
    // "Save to routine" writes this; the next session starts from what was saved.
    const saved = draftToRoutine(added).map((r, i) => ({ ...r, key: `s${i}` }));
    expect(saved.map((r) => r.exerciseId)).toEqual(["bench", "incline", "decline", "curl", "fly"]);
    expect(routineToDraft(saved, none).blocks.map((b) => b.exerciseId)).toEqual(["bench", "incline", "curl", "fly"]);
    expect(differsFromRoutine(routineToDraft(saved, none), saved)).toBe(false);
  });

  it("doing both options keeps one slot in the routine; each logs under its own exercise", async () => {
    const { routineToDraft, draftToRoutine, alsoOption, differsFromRoutine, draftToSets } = await import("./session");
    const d = routineToDraft(routine, none);
    const both = { ...d, blocks: [d.blocks[0], d.blocks[1], alsoOption(d.blocks[1], "decline", "extra"), d.blocks[2]] };
    expect(both.blocks[2]).toMatchObject({ exerciseId: "decline", setCount: 3, slot: d.blocks[1].slot });
    expect(draftToRoutine(both).filter((r) => r.altGroup != null).map((r) => r.exerciseId)).toEqual(["incline", "decline"]);
    expect(differsFromRoutine(both, routine)).toBe(false);
    both.blocks[1] = { ...both.blocks[1], values: { "1": { w: "135", r: "8", rir: "" } } };
    both.blocks[2] = { ...both.blocks[2], values: { "1": { w: "155", r: "6", rir: "" } } };
    const ex = new Map(["incline", "decline"].map((id) => [id, { id, ranking_method: "e1rm" as const }]));
    expect(draftToSets(both, ex, "lb").sets.map((s) => s.exercise_id)).toEqual(["incline", "decline"]);
  });

  it("normalizes slots: together, renumbered, and a slot of one is just an exercise", async () => {
    const { normalizeRoutine } = await import("./session");
    expect(
      normalizeRoutine([
        { exerciseId: "a", setCount: 2, altGroup: 4 },
        { exerciseId: "b", setCount: 2, altGroup: null },
        { exerciseId: "c", setCount: 2, altGroup: 4 },
        { exerciseId: "d", setCount: 2, altGroup: 9 },
      ]),
    ).toEqual([
      { exerciseId: "a", setCount: 2, altGroup: 1 },
      { exerciseId: "c", setCount: 2, altGroup: 1 },
      { exerciseId: "b", setCount: 2, altGroup: null },
      { exerciseId: "d", setCount: 2, altGroup: null },
    ]);
  });

  it("adds routine alternatives to the right slot of a running session", async () => {
    const { withSlotOptions, newBlock, newDraft } = await import("./session");
    const opts = (...ids: string[]) => ids.map((exerciseId) => ({ exerciseId, setCount: 3 }));
    // Slots 1 and 3 in this session (numbers the routine no longer uses after renumbering).
    const d = newDraft([
      { ...newBlock("a", "a", 3, false), slot: 1, alts: opts("a", "a2") },
      newBlock("b", "b", 3, false),
      { ...newBlock("c", "c", 3, false), slot: 3, alts: opts("c", "c2") },
      { ...newBlock("c2", "c2", 3, false), slot: 3, alts: opts("c", "c2") }, // also done
    ]);
    // A plain exercise gets a new slot number no other block uses.
    const b = withSlotOptions(d, "b", opts("b", "b2")).blocks;
    expect(b[1]).toMatchObject({ slot: 4, alts: opts("b", "b2") });
    expect(b.filter((x) => x.slot === 4)).toHaveLength(1);
    // Adding from the second block of a slot updates the whole slot (the first block shows the options).
    const c = withSlotOptions(d, "c2", opts("c", "c2", "c3")).blocks;
    expect(c[2].alts).toEqual(opts("c", "c2", "c3"));
    expect(c[3].alts).toEqual(opts("c", "c2", "c3"));
    expect(c[0].alts).toEqual(opts("a", "a2"));
    expect(withSlotOptions(d, "missing", [])).toBe(d);
  });

  it("keeps slot data through a stored draft", async () => {
    const { routineToDraft, parseDraft } = await import("./session");
    const d = routineToDraft(routine, none);
    expect(parseDraft(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(parseDraft({ v: 1, blocks: [{ key: "a", exerciseId: "x", setCount: 2, values: {}, note: "", slot: 1, alts: [{ exerciseId: "x", setCount: 2 }] }] })!.blocks[0].alts).toBeUndefined();
  });
});

describe("Progress", () => {
  let n = 0;
  const s = (over: Partial<import("./progress").PSet> & { local_date: string }): import("./progress").PSet => ({
    id: `s${++n}`,
    exercise_id: "bench",
    set_number: 1,
    entered_weight: 100,
    entered_unit: "kg",
    weight_kg: 100,
    reps: 5,
    score: 116.67,
    is_ranked: true,
    side: null,
    rir: null,
    session_id: null,
    ...over,
  });
  const methods = new Map<string, import("./types").RankingMethod>([["bench", "e1rm"], ["pullup", "max_reps"], ["supination", "none"]]);
  const today = "2026-11-22";

  it("overview counts completed sessions, saved sets, distinct days and session PRs in the window", async () => {
    const { overview } = await import("./progress");
    const sets = [s({ local_date: "2026-11-20" }), s({ local_date: "2026-11-20" }), s({ local_date: "2026-11-01" }), s({ local_date: "2026-09-01" })];
    expect(overview(sets, [{ local_date: "2026-11-20", prs: 2 }, { local_date: "2026-08-01", prs: 5 }], "2026-10-24")).toEqual({ workouts: 1, sets: 3, days: 2, prs: 2 });
    // A left + right pair is one set, as in weekly volume.
    const sides = [s({ local_date: "2026-11-20", side: "left" }), s({ local_date: "2026-11-20", side: "right" }), s({ local_date: "2026-11-21" })];
    expect(overview(sides, [], "2026-10-24").sets).toBe(2);
  });

  it("more weight for the same reps and RIR is an improvement; a blank RIR is never compared with a recorded one", async () => {
    const { improvements } = await import("./progress");
    const before = s({ local_date: "2026-11-10", weight_kg: 100, entered_weight: 100, reps: 5, rir: 2 });
    const now = s({ local_date: "2026-11-20", weight_kg: 105, entered_weight: 105, reps: 5, rir: 2 });
    const [w] = improvements([before, now], methods, today);
    expect(w).toMatchObject({ kind: "weight", now: { weight_kg: 105 }, before: { weight_kg: 100 } });
    // Same numbers but the old set had no RIR: not like for like (no weight/reps claim); only a clear e1RM jump could count.
    const noRir = s({ local_date: "2026-11-10", weight_kg: 100, entered_weight: 100, reps: 5, rir: null, score: 116.67 });
    const now2 = s({ local_date: "2026-11-20", weight_kg: 102, entered_weight: 102, reps: 5, rir: 2, score: 119 });
    expect(improvements([noRir, now2], methods, today)).toEqual([]);
  });

  it("more reps at the same weight and RIR; bodyweight compares reps only", async () => {
    const { improvements } = await import("./progress");
    const r = improvements(
      [
        s({ local_date: "2026-11-10", reps: 6, rir: 1 }),
        s({ local_date: "2026-11-21", reps: 8, rir: 1 }),
        s({ exercise_id: "pullup", local_date: "2026-11-01", entered_weight: null, weight_kg: null, reps: 10, score: 10 }),
        s({ exercise_id: "pullup", local_date: "2026-11-19", entered_weight: null, weight_kg: null, reps: 12, score: 12 }),
      ],
      methods,
      today,
    );
    expect(r.map((x) => [x.exerciseId, x.kind, x.now.reps, x.before.reps])).toEqual([
      ["bench", "reps", 8, 6],
      ["pullup", "reps", 12, 10],
    ]);
  });

  it("never compares left with right or both, and never another exercise", async () => {
    const { improvements } = await import("./progress");
    const r = improvements(
      [
        s({ local_date: "2026-11-10", side: "left", weight_kg: 20, entered_weight: 20 }),
        s({ local_date: "2026-11-20", side: "right", weight_kg: 25, entered_weight: 25 }),
        s({ local_date: "2026-11-10", exercise_id: "supination", weight_kg: 10, entered_weight: 10 }),
        s({ local_date: "2026-11-20", exercise_id: "bench", weight_kg: 30, entered_weight: 30 }),
      ],
      methods,
      today,
    );
    expect(r).toEqual([]);
  });

  it("estimated 1RM only for 1RM-ranked exercises, only ranked sets, and only a clear (2.5%+) rise", async () => {
    const { improvements, metricsFor } = await import("./progress");
    const prior = s({ local_date: "2026-11-10", reps: 3, weight_kg: 110, score: 121 });
    expect(improvements([prior, s({ local_date: "2026-11-20", reps: 8, weight_kg: 95, score: 120.33 })], methods, today)).toEqual([]);
    const up = improvements([prior, s({ local_date: "2026-11-20", reps: 8, weight_kg: 100, score: 126.67 })], methods, today);
    expect(up[0]?.kind).toBe("e1rm");
    expect(metricsFor("none", [{ rir: null, weight_kg: 10 }])).toEqual(["weight", "reps", "volume"]);
    expect(metricsFor("max_reps", [{ rir: 1, weight_kg: null }])).toEqual(["reps", "volume", "rir"]);
    expect(metricsFor("e1rm", [{ rir: null, weight_kg: 100 }])).toEqual(["weight", "reps", "e1rm", "volume"]);
  });

  it("nothing old, nothing new: no improvement claimed", async () => {
    const { improvements } = await import("./progress");
    expect(improvements([s({ local_date: "2026-11-20", weight_kg: 120 })], methods, today)).toEqual([]);
    expect(improvements([s({ local_date: "2026-08-01" }), s({ local_date: "2026-09-01", weight_kg: 120 })], methods, today)).toEqual([]);
  });

  it("series: one point per day per side; RIR averages only recorded values; ranges filter by date", async () => {
    const { series, inRange } = await import("./progress");
    const sets = [
      s({ local_date: "2026-11-01", weight_kg: 100, entered_weight: 100, reps: 5, rir: 2 }),
      s({ local_date: "2026-11-01", weight_kg: 90, entered_weight: 90, reps: 8, rir: null }),
      s({ local_date: "2026-11-08", weight_kg: 102.5, entered_weight: 102.5, reps: 4, rir: 1 }),
      s({ local_date: "2026-11-08", side: "left", weight_kg: 500, entered_weight: 500, reps: 1 }),
    ];
    expect(series(sets, "e1rm", "kg", "weight", null)).toEqual([{ date: "2026-11-01", value: 100 }, { date: "2026-11-08", value: 102.5 }]);
    expect(series(sets, "e1rm", "kg", "reps", null).map((p) => p.value)).toEqual([5, 4]);
    expect(series(sets, "e1rm", "kg", "volume", null).map((p) => p.value)).toEqual([1220, 410]);
    expect(series(sets, "e1rm", "kg", "rir", null).map((p) => p.value)).toEqual([2, 1]);
    expect(series(sets, "e1rm", "kg", "weight", "left")).toEqual([{ date: "2026-11-08", value: 500 }]);
    expect(inRange([{ date: "2026-01-01", value: 1 }, { date: "2026-11-01", value: 2 }], "1m", "2026-11-22")).toEqual([{ date: "2026-11-01", value: 2 }]);
  });
});

import { guardFor, isDocumentRequest } from "./route-guard";

describe("route guard (real 404s on full page loads)", () => {
  it("matches only detail routes", () => {
    expect(guardFor("/lifts/abc")?.param).toBe("abc");
    expect(guardFor("/lifts/abc/edit")?.param).toBe("abc");
    expect(guardFor("/lifts/exercise/deadlift")?.param).toBe("deadlift");
    expect(guardFor("/groups/new")).toBeNull();
    expect(guardFor("/groups")).toBeNull();
    expect(guardFor("/training")).toBeNull();
    expect(guardFor("/training/sessions")).toBeNull();
    expect(guardFor("/training/exercise/x")?.param).toBe("x");
    expect(guardFor("/u/someone")?.param).toBe("someone");
    expect(guardFor("/moderation")).not.toBeNull();
    expect(guardFor("/lifts/abc/share-image")).toBeNull();
  });
  it("skips in-app navigations, prefetches and server actions", () => {
    expect(isDocumentRequest(new Headers({ "sec-fetch-dest": "document" }), "GET")).toBe(true);
    expect(isDocumentRequest(new Headers(), "GET")).toBe(true);
    expect(isDocumentRequest(new Headers({ rsc: "1" }), "GET")).toBe(false);
    expect(isDocumentRequest(new Headers({ "next-router-prefetch": "1" }), "GET")).toBe(false);
    expect(isDocumentRequest(new Headers({ "next-action": "x" }), "POST")).toBe(false);
    expect(isDocumentRequest(new Headers({ "sec-fetch-dest": "empty" }), "GET")).toBe(false);
  });
});


describe("My Exercises muscle groups", () => {
  it("files every catalog exercise under exactly one group, from its first primary muscle", async () => {
    const { groupOf, trains, GROUPS } = await import("./exercise-groups");
    const { EXERCISE_MUSCLES } = await import("./exercise-muscles");
    const ids = new Set(GROUPS.map((g) => g.id));
    for (const slug of Object.keys(EXERCISE_MUSCLES)) {
      const g = groupOf({ slug });
      expect(ids.has(g), slug).toBe(true);
      expect(GROUPS.filter((x) => trains({ slug }, x.id) === "home"), slug).toHaveLength(1);
    }
    expect(groupOf({ slug: "barbell-bench-press" })).toBe("chest");
    expect(groupOf({ slug: "romanian-deadlift" })).toBe("hamstrings");
    expect(groupOf({ slug: "deadlift" })).toBe("glutes");
    expect(groupOf({ slug: "dip" })).toBe("chest");
    // Secondary muscles are a filter, not a second home.
    expect(trains({ slug: "barbell-bench-press" }, "triceps")).toBe("secondary");
    expect(trains({ slug: "dip" }, "triceps")).toBe("primary");
    expect(trains({ slug: "barbell-bench-press" }, "quads")).toBeNull();
    // Unknown slugs fall back to the database's muscles.
    expect(groupOf({ slug: "custom-thing", muscle_group: "Hamstrings" })).toBe("hamstrings");
    expect(groupOf({ slug: "mystery" })).toBe("other");
  });
});

describe("safe redirect after sign-in", () => {
  it("keeps same-site paths and refuses everything that could leave the site", async () => {
    const { safeNext } = await import("./safe-next");
    expect(safeNext("/training")).toBe("/training");
    expect(safeNext("/groups/abc?joined=1#x")).toBe("/groups/abc?joined=1#x");
    expect(safeNext("/reset-password", "/x")).toBe("/reset-password");
    for (const bad of [null, "", "training", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r/evil.com",
      " /evil", "/ /evil.com", "\\/evil.com", "/%09/evil.com".replace("%09", "\t"), "javascript:alert(1)", "/" + "a".repeat(600)]) {
      expect(safeNext(bad as string | null, "/fallback"), JSON.stringify(bad)).toBe("/fallback");
    }
  });
});

describe("password rules", () => {
  it("refuses short, very common and single-character passwords", async () => {
    const { passwordSchema } = await import("./validation");
    for (const bad of ["1234567", "password", "Password", "12345678", "qwertyuiop", "aaaaaaaaaa", "sblift123"]) expect(passwordSchema.safeParse(bad).success, bad).toBe(false);
    for (const good of ["correct-horse-42", "Lift3rs!Rank", "my bench is 225"]) expect(passwordSchema.safeParse(good).success, good).toBe(true);
  });
});

import { formatSets, lastWeekSoFar, recentWeeks, weekStart, weekVolume } from "./muscle-volume";
import { weekStreak } from "@/components/training/progress-panels";

describe("weekly muscle volume", () => {
  const ex = (slug: string, name = slug) => ({ name, aliases: [], slug }) as unknown as Exercise;
  const catalog = new Map([
    ["bench", ex("barbell-bench-press", "Bench")],
    ["incline", ex("incline-dumbbell-bench-press", "Incline")],
    ["pulldown", ex("lat-pulldown", "Pulldown")],
    ["closepd", ex("close-grip-lat-pulldown", "Close Pulldown")],
    ["curl", ex("ez-bar-curl", "Curl")],
    ["wide", ex("chest-supported-wide-grip-row", "Wide Row")],
    ["cable", ex("seated-cable-row", "Cable Row")],
    ["kelso", ex("kelso-shrug", "Kelso")],
    ["ohp", ex("machine-shoulder-press", "Shoulder Press")],
    ["tophalf", ex("top-half-shoulder-press", "Top-Half")],
    ["sldl", ex("stiff-leg-deadlift", "SLDL")],
    ["legext", ex("leg-extension", "Leg Ext")],
    ["custom", { name: "My Thing", aliases: [], slug: "my-thing", muscle_group: "Hamstrings" } as unknown as Exercise],
  ]);
  const region = (v: ReturnType<typeof weekVolume>, r: string) => v.regions.find((x) => x.region === r)!;
  const m = (v: ReturnType<typeof weekVolume>, name: string) => v.regions.flatMap((r) => r.muscles).find((x) => x.muscle === name)!;
  const sets = (id: string, n: number, side?: string) => Array.from({ length: n }, () => ({ exercise_id: id, local_date: "2026-12-08", side }));

  it("compares this week so far with last week up to the same weekday", () => {
    const at = (d: string, n: number) => Array.from({ length: n }, () => ({ exercise_id: "bench", local_date: d }));
    // Last week: Mon 3 sets, Tue 2, Sat 5. Today is Tuesday Dec 8, so only Mon + Tue count.
    const all = [...at("2026-11-30", 3), ...at("2026-12-01", 2), ...at("2026-12-05", 5)];
    expect(lastWeekSoFar(all, catalog, "2026-12-08").total).toBe(5);
    expect(lastWeekSoFar(all, catalog, "2026-12-08").start).toBe("2026-11-30");
    expect(lastWeekSoFar(all, catalog, "2026-12-13").total).toBe(10); // Sunday: the whole week
  });

  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-08")).toBe("2026-12-07"); // Tuesday
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday
  });

  it("counts compounds toward every muscle they train, by the rules", () => {
    const v = weekVolume(
      [...sets("legext", 2), ...sets("wide", 2), ...sets("kelso", 3), ...sets("ohp", 3), ...sets("tophalf", 2), ...sets("cable", 2), ...sets("sldl", 3), ...sets("pulldown", 2), ...sets("closepd", 2)],
      catalog,
      "2026-12-07",
    );
    expect(m(v, "quads").sets).toBe(2); // 2 sets of leg extensions = 2 quad sets
    expect(m(v, "traps").sets).toBe(2 + 3 + 2); // wide row 1 each, kelso 1 each, cable row 1 each
    expect(m(v, "rear_delts").sets).toBe(2 + 1); // wide row 1 each, sagittal cable row ½ each
    expect(m(v, "front_delts").sets).toBe(3 + 2);
    expect(m(v, "side_delts").sets).toBe(1.5); // shoulder press ½ each; top-half adds none
    expect(m(v, "erectors").sets).toBe(3); // SLDL
    expect(m(v, "lower_lats").sets).toBe(2 + 2); // regular pulldown + cable row
    expect(m(v, "upper_lats").sets).toBe(2); // close-grip pulldown
    expect(region(v, "back").sets).toBe(2 + 3 + 2 + 3 + 2 + 2); // each back set once
    expect(m(v, "side_delts").from).toEqual([{ exerciseId: "ohp", name: "Shoulder Press", sets: 3, weight: 0.5, total: 1.5 }]);
    expect(m(v, "rear_delts").from.map((c) => [c.name, c.total])).toEqual([["Wide Row", 2], ["Cable Row", 1]]);
  });

  it("counts a region once per set, left/right as half, unknown exercises not at all, custom ones by their main muscles", () => {
    const v = weekVolume(
      [...sets("bench", 1), ...sets("incline", 1), ...sets("curl", 1, "left"), ...sets("curl", 1, "right"), ...sets("custom", 2), ...sets("unknown", 1), { exercise_id: "bench", local_date: "2026-12-14" }],
      catalog,
      "2026-12-07",
    );
    expect(v.total).toBe(5);
    expect(region(v, "chest").sets).toBe(2);
    expect(m(v, "triceps").sets).toBe(1); // ½ from each press
    expect(m(v, "biceps").sets).toBe(1); // the left/right pair
    expect(m(v, "hamstrings").sets).toBe(2);
  });

  it("returns recent weeks oldest first, and formats half sets", () => {
    const weeks = recentWeeks([{ exercise_id: "bench", local_date: "2026-11-30" }], catalog, "2026-12-08", 3);
    expect(weeks.map((w) => [w.start, w.total])).toEqual([["2026-11-23", 0], ["2026-11-30", 1], ["2026-12-07", 0]]);
    expect(formatSets(7.5)).toBe("7.5");
    expect(formatSets(12)).toBe("12");
  });

  it("counts a weekly streak, waiting for this week", () => {
    expect(weekStreak(new Set(["2026-11-24", "2026-12-02"]), "2026-12-08")).toBe(2);
    expect(weekStreak(new Set(["2026-11-17", "2026-12-02"]), "2026-12-08")).toBe(1);
    expect(weekStreak(new Set(["2026-12-08", "2026-12-02"]), "2026-12-08")).toBe(2);
  });
});

describe("beatsPrevious (green arrow during a session)", () => {
  it("compares loaded sets by estimated 1RM and bodyweight sets by reps", async () => {
    const { beatsPrevious } = await import("./training");
    const prev = { weight: 185, reps: 5 };
    expect(beatsPrevious(false, prev, { weight: 195, reps: 5 })).toBe(true); // more weight
    expect(beatsPrevious(false, prev, { weight: 185, reps: 6 })).toBe(true); // more reps
    expect(beatsPrevious(false, prev, { weight: 185, reps: 5 })).toBe(false); // equal isn't better
    expect(beatsPrevious(false, prev, { weight: 195, reps: 3 })).toBe(false); // heavier but a lower estimate
    expect(beatsPrevious(false, prev, { weight: 205, reps: 3 })).toBe(true);
    expect(beatsPrevious(false, null, { weight: 195, reps: 5 })).toBe(false); // nothing to compare with
    expect(beatsPrevious(false, prev, { weight: null, reps: 5 })).toBe(false);
    expect(beatsPrevious(false, prev, { weight: 195, reps: 0 })).toBe(false);
    expect(beatsPrevious(true, { weight: null, reps: 8 }, { weight: null, reps: 9 })).toBe(true);
    expect(beatsPrevious(true, { weight: null, reps: 8 }, { weight: null, reps: 8 })).toBe(false);
  });
});

describe("setImprovement (what went up since last time)", () => {
  it("names the change when a set is heavier or better overall", async () => {
    const { setImprovement } = await import("./training");
    const prev = { weight: 185, reps: 5 };
    expect(setImprovement(false, prev, { weight: 185, reps: 6 })).toEqual({ weight: 0, reps: 1 });
    expect(setImprovement(false, prev, { weight: 195, reps: 5 })).toEqual({ weight: 10, reps: 0 });
    expect(setImprovement(false, prev, { weight: 205, reps: 3 })).toEqual({ weight: 20, reps: -2 });
    expect(setImprovement(false, prev, { weight: 195, reps: 3 })).toEqual({ weight: 10, reps: -2 }); // heavier still shows
    expect(setImprovement(false, prev, { weight: 175, reps: 8 })).toEqual({ weight: -10, reps: 3 }); // lighter but better overall
    expect(setImprovement(false, prev, { weight: 135, reps: 6 })).toBeNull(); // lighter and worse
    expect(setImprovement(false, prev, { weight: 185, reps: 5 })).toBeNull(); // same
    expect(setImprovement(false, null, { weight: 195, reps: 5 })).toBeNull();
    expect(setImprovement(false, prev, { weight: 187.5, reps: 5 })).toEqual({ weight: 2.5, reps: 0 });
    expect(setImprovement(true, { weight: null, reps: 8 }, { weight: null, reps: 10 })).toEqual({ weight: 0, reps: 2 });
    expect(setImprovement(true, { weight: null, reps: 8 }, { weight: null, reps: 7 })).toBeNull();
  });
});

describe("export CSV", () => {
  it("quotes, escapes and neutralises formula-looking text", async () => {
    const { csvCell, toCsv } = await import("./export-csv");
    expect(csvCell(185)).toBe("185");
    expect(csvCell(null)).toBe("");
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('said "go", then')).toBe('"said ""go"", then"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("- felt good")).toBe("'- felt good");
    expect(csvCell("@me")).toBe("'@me");
    expect(toCsv(["a", "b"], [[1, "x"]])).toBe("\uFEFFa,b\r\n1,x\r\n");
  });
  it("one row per set, with the workout's name and notes", async () => {
    const { workoutRows } = await import("./export-csv");
    const sessions = new Map([["s1", { id: "s1", day_name: "Upper", notes: "good day", exercise_notes: { e1: "elbow ok" } }]]);
    const rows = workoutRows(
      [
        { local_date: "2026-12-18", session_id: "s1", exercise_id: "e1", set_number: 1, side: null, set_type: "warmup", entered_weight: 135, entered_unit: "lb", weight_kg: 61.234991, reps: 8, rir: null },
        { local_date: "2026-12-18", session_id: null, exercise_id: "e2", set_number: 2, side: "left", entered_weight: null, entered_unit: null, weight_kg: null, reps: 12, rir: 2 },
      ],
      sessions,
      (id) => (id === "e1" ? "Barbell Bench Press" : "Pull-up"),
    );
    expect(rows[0]).toEqual(["2026-12-18", "Upper", "Barbell Bench Press", 1, "Warm-up", "", 135, "lb", 61.23, 8, null, "good day", "elbow ok"]);
    expect(rows[1]).toEqual(["2026-12-18", "", "Pull-up", 2, "Normal", "Left", null, "", null, 12, 2, "", ""]);
  });
});

describe("set types", () => {
  it("labels warm-ups W and numbers working sets among themselves", async () => {
    const { setLabels } = await import("./training");
    expect(setLabels(["warmup", "warmup", "normal", "drop", "failure"])).toEqual(["W", "W", "1", "2", "3"]);
    expect(setLabels([undefined, null, "normal"])).toEqual(["1", "2", "3"]);
  });
  it("pairs warm-ups with warm-ups and working sets with working sets", async () => {
    const { pairWithPrevious } = await import("./training");
    const prev = [
      { set_number: 3, set_type: "normal" as const, reps: 5 },
      { set_number: 1, set_type: "warmup" as const, reps: 10 },
      { set_number: 2, set_type: undefined, reps: 6 },
    ];
    // Today: no warm-up, then two sets → set 1 pairs with last time's first working set (set_number 2), not its warm-up.
    expect(pairWithPrevious(["normal", "normal"], prev).map((p) => p?.reps)).toEqual([6, 5]);
    expect(pairWithPrevious(["warmup", "normal", "normal", "normal"], prev).map((p) => p?.reps ?? null)).toEqual([10, 6, 5, null]);
    expect(pairWithPrevious(["warmup", "warmup"], []).every((p) => p === null)).toBe(true);
  });
  it("keeps a row's type through a draft round trip and sends it with the set", async () => {
    const { parseDraft, draftToSets } = await import("./session");
    const draft = parseDraft({
      v: 1,
      blocks: [{ key: "b", exerciseId: "e", unilateral: false, setCount: 2, note: "", values: { "1": { w: "95", r: "10", rir: "", t: "warmup" }, "2": { w: "185", r: "5", rir: "", t: "bogus" } } }],
    })!;
    expect(draft.blocks[0].values["1"].t).toBe("warmup");
    expect(draft.blocks[0].values["2"].t).toBeUndefined();
    const { sets } = draftToSets(draft, new Map([["e", { id: "e", ranking_method: "estimated_1rm" as never }]]), "lb");
    expect(sets.map((s) => s.type ?? "normal")).toEqual(["warmup", "normal"]);
  });
});

describe("restoreLocal (which copy a reopened session starts from)", () => {
  // Drafts told apart by the reps in their only row; `by`/`n` = the edit stamp (none = saved by older code).
  const draft = (r: string, by?: string, n = 1) => ({
    v: 1 as const,
    blocks: [{ key: "b", exerciseId: "bench", unilateral: false, setCount: 1, values: { "1": { w: "100", r, rir: "" } }, note: "" }],
    ...(by ? { edit: { by, n } } : {}),
  });
  const run = async (local: unknown, server: { draft: unknown; version: number }) => {
    const { restoreLocal } = await import("./session");
    const res = restoreLocal(local, server);
    return res && { reps: res.draft.blocks[0].values["1"].r, base: res.base, dirty: res.dirty };
  };

  it("keeps the last edit when this device's own save landed after the page closed", async () => {
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("8", "me", 4), version: 4 })).toEqual({ reps: "9", base: 4, dirty: true });
    // Two saves landed without their responses arriving.
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("8", "me", 4), version: 5 })).toEqual({ reps: "9", base: 5, dirty: true });
    // A delayed older save landed over a newer one already marked saved.
    expect(await run({ draft: draft("9", "me", 5), base: 4, dirty: false }, { draft: draft("8", "me", 4), version: 5 })).toEqual({ reps: "9", base: 5, dirty: true });
  });
  it("uses the server's copy when another device saved last", async () => {
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("7", "other", 1), version: 4 })).toBeNull();
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("7", "other", 2), version: 5 })).toBeNull(); // on top of one of ours
  });
  it("uses the server's copy when it's the same edit or a later one", async () => {
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("9", "me", 5), version: 4 })).toBeNull();
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("10", "me", 6), version: 5 })).toBeNull();
    expect(await run({ draft: draft("9", "me", 5), base: 4, dirty: false }, { draft: draft("9", "me", 5), version: 4 })).toBeNull();
  });
  it("never treats unstamped drafts as this device's own", async () => {
    expect(await run({ draft: draft("9"), base: 3, dirty: true }, { draft: draft("8"), version: 4 })).toBeNull();
    expect(await run({ draft: draft("9", "me", 5), base: 3, dirty: true }, { draft: draft("8"), version: 4 })).toBeNull();
  });
  it("keeps unsynced changes on the same version, and a copy newer than a cached page", async () => {
    expect(await run({ draft: draft("9"), base: 4, dirty: true }, { draft: draft("8"), version: 4 })).toEqual({ reps: "9", base: 4, dirty: true });
    expect(await run({ draft: draft("9", "me", 1), base: 6, dirty: false }, { draft: draft("8", "other", 3), version: 4 })).toEqual({ reps: "9", base: 6, dirty: false });
  });
  it("ignores missing or damaged storage", async () => {
    for (const bad of [null, 5, "x", {}, { draft: draft("9", "me", 5), dirty: true }, { draft: { blocks: "?" }, base: 4, dirty: true }])
      expect(await run(bad, { draft: draft("8", "me", 4), version: 4 })).toBeNull();
  });
  it("recognises whether storage still holds the same edit", async () => {
    const { sameEdit } = await import("./session");
    const raw = (d: unknown) => JSON.stringify({ draft: d, base: 3, dirty: true });
    expect(sameEdit(raw(draft("9", "me", 5)), draft("9", "me", 5))).toBe(true);
    for (const other of [raw(draft("10", "me", 6)), raw(draft("9", "other", 5)), raw(draft("9")), null, "{oops"]) expect(sameEdit(other, draft("9", "me", 5))).toBe(false);
    expect(sameEdit(raw(draft("9")), draft("9"))).toBe(false);
  });
  it("counts edits per logger, starting over in a new one, and keeps the stamp through storage", async () => {
    const { parseDraft, stampEdit } = await import("./session");
    const one = stampEdit(draft("8"), "me");
    expect(one.edit).toEqual({ by: "me", n: 1 });
    expect(stampEdit(one, "me").edit).toEqual({ by: "me", n: 2 });
    expect(stampEdit(one, "other").edit).toEqual({ by: "other", n: 1 });
    expect(parseDraft(JSON.parse(JSON.stringify(one)))).toEqual(one);
  });
});

describe("mergeDrafts (the same workout open on two devices)", () => {
  type V = Record<string, [string, string]>;
  const block = (key: string, vals: V = {}, over: object = {}) => ({
    key, exerciseId: `ex-${key}`, unilateral: false, setCount: 3, note: "",
    values: Object.fromEntries(Object.entries(vals).map(([k, [w, r]]) => [k, { w, r, rir: "" }])), ...over,
  });
  const draft = (...blocks: ReturnType<typeof block>[]) => ({ v: 1 as const, blocks });
  const show = (d: { blocks: { key: string; exerciseId: string; setCount: number; values: Record<string, { w: string; r: string }> }[] }) =>
    d.blocks.map((b) => `${b.key}:${b.exerciseId.replace("ex-", "")}/${b.setCount} ${Object.keys(b.values).sort().map((k) => `${k}=${b.values[k].w}x${b.values[k].r}`).join(" ")}`.trim());
  const merge = async (s: ReturnType<typeof draft> | null, m: ReturnType<typeof draft>, t: ReturnType<typeof draft>, prefer: "mine" | "theirs" = "mine") => (await import("./session")).mergeDrafts(s, m, t, prefer);

  it("keeps sets logged on both, and lets `prefer` decide only the very same set, whole", async () => {
    const s = draft(block("a", { "1": ["100", "8"] }), block("b"));
    const m = draft(block("a", { "1": ["100", "9"], "2": ["100", "7"] }), block("b"));
    const t = draft(block("a", { "1": ["105", "10"] }), block("b", { "1": ["50", "12"] }));
    expect(show(await merge(s, m, t))).toEqual(["a:a/3 1=100x9 2=100x7", "b:b/3 1=50x12"]);
    expect(show(await merge(s, m, t, "theirs"))).toEqual(["a:a/3 1=105x10 2=100x7", "b:b/3 1=50x12"]);
  });
  it("a number cleared on one device stays cleared", async () => {
    const s = draft(block("a", { "1": ["100", "8"], "2": ["100", "8"] }));
    expect(show(await merge(s, draft(block("a", { "1": ["100", "8"] }, { setCount: 1 })), s))).toEqual(["a:a/1 1=100x8"]);
    expect(show(await merge(s, s, draft(block("a", { "1": ["100", "8"] }, { setCount: 1 }))))).toEqual(["a:a/1 1=100x8"]);
  });
  it("a set or exercise removed on one device stays if the other just logged it", async () => {
    const s = draft(block("a"), block("b"));
    const logged = draft(block("a", { "3": ["60", "5"] }), block("b", { "1": ["20", "10"] }));
    const removed = draft(block("a", {}, { setCount: 2 }));
    for (const [m, t] of [[logged, removed], [removed, logged]]) expect(show(await merge(s, m, t))).toEqual(["a:a/3 3=60x5", "b:b/3 1=20x10"]);
    expect(show(await merge(s, s, removed))).toEqual(["a:a/2"]); // nothing logged: the removal stands
  });
  it("keeps exercises added on each, and the order one of them changed", async () => {
    const s = draft(block("a"), block("b"));
    expect((await merge(s, draft(block("a"), block("m"), block("b")), draft(block("b"), block("a"), block("t")))).blocks.map((b) => b.key)).toEqual(["b", "a", "m", "t"]);
  });
  it("never mixes numbers between exercises when one device swapped, and keeps both", async () => {
    const s = draft(block("a"));
    const swapped = draft(block("a", { "1": ["30", "12"] }, { exerciseId: "ex-new" }));
    const logged = draft(block("a", { "1": ["100", "8"] }));
    const once = await merge(s, logged, swapped);
    expect(show(once)).toEqual(["a:new/3 1=30x12", "a+ex-a:a/3 1=100x8"]);
    // The device that logged meanwhile adds another set, then meets the merged copy: nothing doubles, nothing is lost.
    const more = draft(block("a", { "1": ["100", "8"], "2": ["100", "6"] }));
    expect(show(await merge(s, more, once as ReturnType<typeof draft>))).toEqual(["a:new/3 1=30x12", "a+ex-a:a/3 1=100x8 2=100x6"]);
    expect(show(await merge(s, s, swapped))).toEqual(["a:new/3 1=30x12"]);
  });
  it("puts together a weight typed here and reps typed there", async () => {
    expect(show(await merge(draft(block("a")), draft(block("a", { "1": ["100", ""] })), draft(block("a", { "1": ["", "8"] }))))).toEqual(["a:a/3 1=100x8"]);
  });
  it("switching to left/right on one device never hides a set the other just logged", async () => {
    const s = draft(block("a"));
    const lr = draft(block("a", {}, { unilateral: true }));
    const logged = draft(block("a", { "1": ["100", "8"] }));
    for (const [m, t] of [[lr, logged], [logged, lr]]) expect((await merge(s, m, t)).blocks).toMatchObject([{ unilateral: false, values: { "1": { w: "100", r: "8" } } }]);
    const both = await merge(s, logged, draft(block("a", { "1L": ["40", "8"] }, { unilateral: true })));
    expect(both.blocks.map((b) => [b.unilateral, Object.keys(b.values)])).toEqual([[true, ["1L"]], [false, ["1"]]]);
  });
  it("sees no difference in row order or blank rows, and never takes over the other device's End", async () => {
    const { sameBlocks } = await import("./session");
    expect(sameBlocks(draft(block("a", { "1R": ["5", "5"], "1L": ["6", "6"], "2L": ["", ""] })), draft(block("a", { "1L": ["6", "6"], "1R": ["5", "5"] })))).toBe(true);
    expect((await (await import("./session")).mergeDrafts(null, draft(block("a")), { ...draft(block("a")), finishKey: "k" }, "mine")).finishKey).toBeUndefined();
  });
  it("random edits, swaps, left/right and removals: End saves every set typed on one device, once, and invents none", async () => {
    const { draftToSets, mergeDrafts, blockRows } = await import("./session");
    let seed = 7;
    let n = 100;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    const byId = new Map(["ex-a", "ex-b", "ex-c", "ex-n0", "ex-n1"].map((id) => [id, { id, ranking_method: "e1rm" as never }]));
    const saved = (d: Parameters<typeof draftToSets>[0]) => draftToSets(d, byId, "lb").sets.map((x) => ({ id: `${x.exercise_id} ${x.side ?? "both"} ${x.weight}x${x.reps}`, ref: x.ref! }));
    for (let i = 0; i < 3000; i++) {
      const base = draft(...["a", "b", "c"].map((k) => block(k, rnd(2) ? { "1": [String(n++), "5"] } : {})));
      const edit = () => {
        const d = structuredClone(base);
        for (let e = 0; e < 1 + rnd(5); e++) {
          const b = d.blocks[rnd(d.blocks.length)];
          const act = rnd(9);
          if (act === 0 && d.blocks.length > 1) d.blocks.splice(d.blocks.indexOf(b), 1);
          else if (act === 1) Object.assign(b, { exerciseId: `ex-n${rnd(2)}`, values: {}, unilateral: false });
          else if (act === 2) b.unilateral = !b.unilateral;
          else {
            const rows = blockRows(b);
            b.values[rows[rnd(rows.length)].key] = { w: String(n++), r: `${1 + rnd(20)}`, rir: "" };
          }
        }
        return d;
      };
      const [m, t] = [edit(), edit()];
      const was = new Set(saved(base).map((x) => x.id));
      const check = (out: ReturnType<typeof mergeDrafts>) => {
        const got = saved(out).map((x) => x.id);
        expect(new Set(got).size, `twice (${i})`).toBe(got.length);
        // Typed, then hidden by switching modes there, still counts as typed: it may show again, never vanish unseen.
        const known = new Set([m, t].flatMap((d) => [false, true].flatMap((unilateral) => saved({ ...d, blocks: d.blocks.map((b) => ({ ...b, unilateral })) }))).map((x) => x.id));
        for (const g of got) expect(known.has(g) || was.has(g), `invented ${g} (${i})`).toBe(true);
        for (const [d, o] of [[m, t], [t, m]])
          for (const x of saved(d)) {
            const rival = saved(o).find((y) => y.ref === x.ref);
            if (was.has(x.id) || (rival && !was.has(rival.id))) continue; // not new, or both filled in this very set
            expect(got, `lost ${x.id} (${i})`).toContain(x.id);
          }
        return out;
      };
      const first = check(mergeDrafts(base, m, t, "mine"));
      check(mergeDrafts(base, t, first, "mine")); // the other device then meets the merged copy
      check(mergeDrafts(base, t, first, "theirs"));
    }
  });
  it("reopening adds this device's unsent sets to the other device's newer copy", async () => {
    const { restoreLocal } = await import("./session");
    const s = draft(block("a", { "1": ["100", "8"] }));
    const local = { draft: { ...draft(block("a", { "1": ["100", "9"], "2": ["100", "7"] })), edit: { by: "me", n: 5 } }, base: 3, dirty: true, synced: s };
    const theirs = { ...draft(block("a", { "1": ["100", "10"], "3": ["90", "6"] })), edit: { by: "other", n: 1 } };
    const res = restoreLocal(local, { draft: theirs, version: 6 })!;
    expect(show(res.draft)).toEqual(["a:a/3 1=100x10 2=100x7 3=90x6"]);
    expect([res.base, res.dirty, res.draft.edit]).toEqual([6, true, { by: "me", n: 6 }]);
    // Already sent (not dirty): the server's copy as it is.
    expect(restoreLocal({ ...local, dirty: false }, { draft: theirs, version: 6 })).toBeNull();
  });
});
