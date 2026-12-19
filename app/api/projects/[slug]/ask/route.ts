import { NextRequest, NextResponse } from "next/server";
import { APICallError, RetryError } from "ai";
import { z } from "zod";
import prisma from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { answerAuditQuestion } from "@/lib/rag/answerAuditQuestion";

// "Ask the audit log": POST /api/projects/<slug>/ask  { "question": "..." }
// A Route Handler, not a Server Action: asking is a read, and Server Actions run one at a time
// per browser, so a slow answer would block flag saves behind it.

const bodySchema = z.object({
  question: z.string().trim().min(3, "Question is too short").max(500, "Question is too long"),
});

export async function POST(req: NextRequest, ctx: RouteContext<"/api/projects/[slug]/ask">) {
  // 1) Who is asking?
  let user;
  try {
    user = await getCurrentUser();
  } catch {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  // 2) Valid input?
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  // 3) Tenant check BEFORE any search: only members may ask about a project.
  //    Same 404 for "doesn't exist" and "not a member", so outsiders can't probe project slugs.
  const { slug } = await ctx.params;
  const project = await prisma.project.findUnique({ where: { slug } });
  const membership = project
    ? await prisma.membership.findUnique({
        where: { userId_projectId: { userId: user.id, projectId: project.id } },
      })
    : null;
  if (!project || !membership) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  // 4) RAG: retrieve (scoped to this project) → prompt → answer with citations.
  try {
    const { answer, sources } = await answerAuditQuestion(project.id, parsed.data.question);
    return NextResponse.json({
      answer,
      sources: sources.map((s) => ({ label: s.label, id: s.id, text: s.chunkText, createdAt: s.createdAt })),
    });
  } catch (err) {
    console.error("Ask the audit log failed:", err);

    // The model server is down or out of quota
    if (APICallError.isInstance(err) || RetryError.isInstance(err)) {
      return NextResponse.json({ error: "The AI assistant is not available right now." }, { status: 503 });
    }
    // Anything else (database, wrong config) is a bug on our side
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
