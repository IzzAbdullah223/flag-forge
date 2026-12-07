// DEV ONLY: realistic flag-change history (with reasons) for testing "Ask the audit log".
// Adds 3 fake teammates and ~15 audit entries to the "netflix" and "spotify" demo projects,
// and embeds each one through the real RAG indexer.
//
//   npx tsx --env-file=.env scripts/seed-rag-demo.ts --confirm   (re-running replaces the old seed)
//   npx tsx --env-file=.env scripts/seed-rag-demo.ts --remove    (deletes the seed data)
//
// Seed data is recognised by the teammates' email domain, so removal never touches real entries.
import prisma from "../lib/db";
import { indexAuditEntry } from "../lib/rag/indexAuditEntry";
import type { RuleGroup } from "../lib/evaluation/rules";

const SEED_DOMAIN = "@seed.flagforge.dev";
const TEAMMATES = {
  sara: { name: "Sara Khan", kindeId: "seed_sara" },
  omar: { name: "Omar Haddad", kindeId: "seed_omar" },
  lina: { name: "Lina Park", kindeId: "seed_lina" },
} as const;

type State = { enabled: boolean; rolloutPercent: number; rules?: RuleGroup | null };
type SeedChange = {
  date: string;
  who: keyof typeof TEAMMATES;
  project: string;
  flag: string;
  env: string; // environment name
  before: State;
  after: State;
  reason: string;
};

const CHANGES: SeedChange[] = [
  // ---- netflix: checkout-redesign story (canary → expand → incident → re-enable)
  { date: "2026-11-03", who: "sara", project: "netflix", flag: "checkout-redesign", env: "Staging",
    before: { enabled: false, rolloutPercent: 0 }, after: { enabled: true, rolloutPercent: 100 },
    reason: "QA signed off the new 2-step checkout, enabling it fully in staging" },
  { date: "2026-11-10", who: "sara", project: "netflix", flag: "checkout-redesign", env: "production",
    before: { enabled: false, rolloutPercent: 0 }, after: { enabled: true, rolloutPercent: 10 },
    reason: "starting a 10% canary in production" },
  { date: "2026-11-14", who: "omar", project: "netflix", flag: "checkout-redesign", env: "production",
    before: { enabled: true, rolloutPercent: 10 }, after: { enabled: true, rolloutPercent: 50 },
    reason: "conversion up 4% in the canary and no errors, expanding" },
  { date: "2026-11-18", who: "omar", project: "netflix", flag: "checkout-redesign", env: "production",
    before: { enabled: true, rolloutPercent: 50 }, after: { enabled: false, rolloutPercent: 0 },
    reason: "payment errors spiking in prod after the Stripe API change, turning off" },
  { date: "2026-11-19", who: "lina", project: "netflix", flag: "checkout-redesign", env: "production",
    before: { enabled: false, rolloutPercent: 0 }, after: { enabled: true, rolloutPercent: 20 },
    reason: "Stripe fixed the webhook signature issue, re-enabling slowly" },
  // ---- netflix: recommendation engine
  { date: "2026-11-25", who: "lina", project: "netflix", flag: "new-recommendation-engine", env: "Staging",
    before: { enabled: false, rolloutPercent: 0 }, after: { enabled: true, rolloutPercent: 100 },
    reason: "testing ML model v3 in staging before production" },
  { date: "2026-11-28", who: "omar", project: "netflix", flag: "new-recommendation-engine", env: "production",
    before: { enabled: true, rolloutPercent: 30 }, after: { enabled: true, rolloutPercent: 5 },
    reason: "watch time dropped 8% in the experiment group, scaling back" },
  { date: "2026-12-03", who: "lina", project: "netflix", flag: "new-recommendation-engine", env: "Development",
    before: { enabled: true, rolloutPercent: 100 },
    after: { enabled: true, rolloutPercent: 100,
      rules: { operator: "AND", conditions: [{ attribute: "plan", op: "in", value: ["premium"] }] } },
    reason: "only premium accounts while we check the GPU cost of the new model" },
  // ---- netflix: dark mode
  { date: "2026-11-21", who: "sara", project: "netflix", flag: "dark-mode", env: "production",
    before: { enabled: true, rolloutPercent: 55 },
    after: { enabled: true, rolloutPercent: 55,
      rules: { operator: "AND", conditions: [{ attribute: "country", op: "in", value: ["AE", "SA", "EG"] }] } },
    reason: "launching dark mode in the Middle East first, most requests came from there" },
  { date: "2026-12-02", who: "sara", project: "netflix", flag: "dark-mode", env: "production",
    before: { enabled: true, rolloutPercent: 55 }, after: { enabled: false, rolloutPercent: 55 },
    reason: "accessibility team reported low contrast on smart TVs" },
  // ---- spotify
  { date: "2026-11-12", who: "omar", project: "spotify", flag: "lyrics-sync", env: "Production",
    before: { enabled: true, rolloutPercent: 100 }, after: { enabled: false, rolloutPercent: 100 },
    reason: "licensing dispute with a music publisher, legal asked us to turn it off" },
  { date: "2026-11-20", who: "sara", project: "spotify", flag: "queue-based-shuffle", env: "Staging",
    before: { enabled: false, rolloutPercent: 0 }, after: { enabled: true, rolloutPercent: 100 },
    reason: "testing the new shuffle on internal accounts" },
  { date: "2026-11-27", who: "lina", project: "spotify", flag: "podcast-autoplay", env: "Production",
    before: { enabled: true, rolloutPercent: 31 }, after: { enabled: false, rolloutPercent: 0 },
    reason: "users complained autoplay was using up their mobile data" },
  { date: "2026-12-01", who: "omar", project: "spotify", flag: "queue-based-shuffle", env: "Production",
    before: { enabled: false, rolloutPercent: 0 },
    after: { enabled: true, rolloutPercent: 25,
      rules: { operator: "AND", conditions: [{ attribute: "country", op: "in", value: ["SE", "NO"] }] } },
    reason: "Nordic beta for the new shuffle" },
];

async function removeSeed() {
  const users = await prisma.user.findMany({ where: { email: { endsWith: SEED_DOMAIN } } });
  const ids = users.map((u) => u.id);
  const { count } = await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  console.log(`Removed ${count} seed audit entries and ${users.length} seed users.`);
}

async function seed() {
  await removeSeed(); // re-running replaces the old seed

  const users: Record<string, string> = {};
  for (const [key, t] of Object.entries(TEAMMATES)) {
    const user = await prisma.user.create({
      data: { name: t.name, kindeId: t.kindeId, email: `${key}${SEED_DOMAIN}` },
    });
    users[key] = user.id;
  }

  for (const c of CHANGES) {
    const project = await prisma.project.findUniqueOrThrow({ where: { slug: c.project } });
    const flag = await prisma.flag.findUniqueOrThrow({
      where: { projectId_key: { projectId: project.id, key: c.flag } },
    });
    const env = await prisma.environment.findFirstOrThrow({
      where: { projectId: project.id, name: c.env },
    });

    // Same shape as the FlagState snapshots that updateFlagState() stores.
    const snapshot = (s: State) =>
      JSON.parse(
        JSON.stringify({
          flagId: flag.id,
          environmentId: env.id,
          enabled: s.enabled,
          rolloutPercent: s.rolloutPercent,
          rules: s.rules ?? null,
        })
      );

    const entry = await prisma.auditLog.create({
      data: {
        action: "FLAG_STATE_UPDATED",
        targetType: flag.key,
        targetId: `${flag.id}:${env.id}`,
        before: snapshot(c.before),
        after: snapshot(c.after),
        reason: c.reason,
        createdAt: new Date(`${c.date}T10:00:00Z`),
        projectId: project.id,
        userId: users[c.who],
      },
    });

    console.log(`✓ ${await indexAuditEntry(entry.id)}`);
  }
  console.log(`\nSeeded ${CHANGES.length} audit entries.`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--remove")) return removeSeed();
  if (args.includes("--confirm")) return seed();
  console.log("DEV ONLY. Add --confirm to seed, or --remove to delete the seed data.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
