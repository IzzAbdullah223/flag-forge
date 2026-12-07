import { getCurrentUser } from "@/lib/auth";
import prisma from "@/lib/db";
import { getOrCreateFlagState } from "@/actions/flagStates";
import { notFound } from "next/navigation";
import FlagStateEditor from "@/components/FlagStateEditor";
import { RuleGroup } from "@/lib/evaluation/rules";

export const dynamic = "force-dynamic";

type FlagPageProps = {
  params: Promise<{ slug: string; flagKey: string }>;
};

export default async function FlagPage({ params }: FlagPageProps) {
  const { slug, flagKey } = await params;
  const user = await getCurrentUser();

  const project = await prisma.project.findUnique({
    where: { slug },
    include: { environments: true },
  });

  if (!project) notFound();

  const membership = await prisma.membership.findUnique({
    where: { userId_projectId: { userId: user.id, projectId: project.id } },
  });

  if (!membership) notFound();

  const flag = await prisma.flag.findUnique({
    where: { projectId_key: { projectId: project.id, key: flagKey } },
  });

  if (!flag) notFound();

  const flagStates = await Promise.all(
    project.environments.map((env) => getOrCreateFlagState(flag!.id, env.id))
  );

  return (
    <div>
      <div className="mb-10">
        <p className="font-mono-key text-xs text-[var(--text-muted)] mb-1">{project.name}</p>
        <h1 className="font-mono-key text-2xl font-semibold">{flag.key}</h1>
        {flag.description && (
          <p className="text-[var(--text-muted)] text-sm mt-1">{flag.description}</p>
        )}
      </div>

      <div className="space-y-6">
        {project.environments.map((env, i) => {
          const state = flagStates[i];
          const rules = Array.isArray(state.rules) ? null : (state.rules as RuleGroup | null);

          return (
            <div
              key={env.id}
              className="border border-[var(--border)] bg-[var(--panel)] rounded-xl overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-[var(--border)]">
                <p className="font-medium">{env.name}</p>
                <p className="font-mono-key text-xs text-[var(--text-muted)]">{env.key}</p>
              </div>

              <FlagStateEditor
                flagId={flag.id}
                environmentId={env.id}
                initialEnabled={state.enabled}
                initialRolloutPercent={state.rolloutPercent}
                initialRules={rules}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}