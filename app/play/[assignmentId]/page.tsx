import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuizArena } from "@/components/QuizArena";

export const metadata: Metadata = { title: "Arena kuis — EZQuiz" };

export default async function PlayPage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await params;
  const id = Number(assignmentId);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return <QuizArena assignmentId={id} />;
}
