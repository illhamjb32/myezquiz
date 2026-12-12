"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  Flame,
  Lightbulb,
  LoaderCircle,
  Rocket,
  Sparkles,
  Star,
  Target,
  Trophy,
  X,
  Zap,
} from "lucide-react";

type Question = { q: string; options: string[]; answer?: number; points?: number; explanation?: string; image?: string; optionImages?: Array<string | null> };
type PlayerAssignment = {
  id: number;
  title: string;
  desc: string;
  timePerQ: number;
  questions: Question[];
  currentQuestion: number;
  totalQuestions: number;
  attemptXP: number;
  streak: number;
  serverNow?: number;
  questionStartedAt?: number;
  timePerQuestion?: number;
};
type AnswerResult = {
  isCorrect: boolean;
  correctAnswer: number;
  gain: number;
  xp: number;
  streak: number;
  finished: boolean;
  correct: number;
  total: number;
  nextQuestion: number;
  answeredCount?: number;
  explanation?: string;
};
type LoadPayload = { assignment: PlayerAssignment; serverNow?: number; questionStartedAt?: number; timePerQuestion?: number };
type Phase = "lobby" | "countdown" | "starting" | "playing" | "done";

const cx = (...values: Array<string | false | null | undefined>) => values.filter(Boolean).join(" ");
const LETTERS = ["A", "B", "C", "D"];

async function call<T>(path: string, data?: unknown, method?: "GET" | "POST"): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: method ?? (data === undefined ? "GET" : "POST"),
    headers: data === undefined ? undefined : { "Content-Type": "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const text = await response.text();
  let body: T & { error?: string };
  try {
    body = JSON.parse(text) as T & { error?: string };
  } catch {
    throw new Error(`Server mengembalikan respons tidak valid (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(body.error || `Permintaan gagal (HTTP ${response.status}).`);
  return body;
}

function multiline(value: string) {
  return value.replace(/\\n/g, "\n");
}

/** Konfeti ringan: hanya transform/opacity, deterministik per soal supaya tidak lompat saat re-render. */
function Confetti({ seed }: { seed: number }) {
  const pieces = useMemo(() => {
    const colors = ["#ff6846", "#ffd166", "#4ade80", "#7c9cff", "#f472b6", "#fef3c7"];
    return Array.from({ length: 22 }, (_, index) => {
      const wobble = Math.sin(seed * 7.31 + index * 1.7);
      const spread = Math.cos(seed * 3.17 + index * 2.3);
      return {
        left: 50 + wobble * 34,
        dx: spread * 150,
        dy: -60 - Math.abs(wobble) * 130,
        delay: index * 22,
        rotate: spread * 420,
        color: colors[index % colors.length],
        size: 5 + (index % 3) * 2,
      };
    });
  }, [seed]);

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((piece, index) => (
        <span
          key={index}
          className="arena-confetti absolute top-1/2 block rounded-[2px]"
          style={{
            left: `${piece.left}%`,
            width: piece.size,
            height: piece.size * 1.6,
            background: piece.color,
            animationDelay: `${piece.delay}ms`,
            ["--dx" as string]: `${piece.dx}px`,
            ["--dy" as string]: `${piece.dy}px`,
            ["--rot" as string]: `${piece.rotate}deg`,
          }}
        />
      ))}
    </span>
  );
}

function TimerRing({ remaining, total }: { remaining: number; total: number }) {
  const fraction = total > 0 ? Math.min(1, Math.max(0, remaining / total)) : 0;
  const circumference = 2 * Math.PI * 26;
  const urgent = remaining <= 5;
  return (
    <div className={cx("relative grid size-[74px] shrink-0 place-items-center", urgent && "animate-timer-urgent")}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 size-full -rotate-90">
        <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke={urgent ? "#ff6b6b" : fraction > 0.5 ? "#4ade80" : "#ffd166"}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className="transition-[stroke-dashoffset,stroke] duration-300 ease-linear"
        />
      </svg>
      <span className={cx("text-[22px] font-black tabular-nums", urgent ? "text-[#ff8a8a]" : "text-white")}>{remaining}</span>
    </div>
  );
}

function ScoreRing({ percent }: { percent: number }) {
  const circumference = 2 * Math.PI * 62;
  return (
    <div className="relative grid size-[170px] place-items-center">
      <svg viewBox="0 0 140 140" className="absolute inset-0 size-full -rotate-90">
        <circle cx="70" cy="70" r="62" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="9" />
        <circle
          cx="70"
          cy="70"
          r="62"
          fill="none"
          stroke="url(#arena-score)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference}
          className="arena-score-arc"
          style={{ ["--target" as string]: `${circumference * (1 - percent / 100)}` }}
        />
        <defs>
          <linearGradient id="arena-score" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffd166" />
            <stop offset="100%" stopColor="#ff6846" />
          </linearGradient>
        </defs>
      </svg>
      <span className="animate-count text-[46px] font-black leading-none tracking-[-2px] text-white">
        {percent}
        <small className="text-[18px]">%</small>
      </span>
    </div>
  );
}

export function QuizArena({ assignmentId }: { assignmentId: number }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("lobby");
  const [assignment, setAssignment] = useState<PlayerAssignment | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [countdown, setCountdown] = useState(3);
  const [selected, setSelected] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<AnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [error, setError] = useState("");
  const [showExit, setShowExit] = useState(false);
  const autoSubmitRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const question = assignment?.questions[0];
  const perQuestion = assignment ? assignment.timePerQuestion ?? assignment.timePerQ : 20;
  const remaining = deadline === null ? perQuestion : Math.max(0, Math.ceil((deadline - nowMs) / 1000));
  const explanation = feedback ? feedback.explanation?.trim() || question?.explanation?.trim() || undefined : undefined;

  const apply = useCallback((payload: LoadPayload) => {
    const next = {
      ...payload.assignment,
      serverNow: payload.serverNow,
      questionStartedAt: payload.questionStartedAt,
      timePerQuestion: payload.timePerQuestion ?? payload.assignment.timePerQ,
    };
    const total = typeof payload.timePerQuestion === "number" ? payload.timePerQuestion : next.timePerQ;
    const clientNow = Date.now();
    const end =
      typeof payload.serverNow === "number" && typeof payload.questionStartedAt === "number"
        ? clientNow + Math.max(0, (payload.questionStartedAt + total) * 1000 - payload.serverNow * 1000)
        : clientNow + total * 1000;
    setAssignment(next);
    setDeadline(end);
    setNowMs(Date.now());
  }, []);

  const begin = useCallback(async () => {
    setPhase("starting");
    try {
      await call(`/start/${assignmentId}`, {});
      apply(await call<LoadPayload>(`/quiz/${assignmentId}`));
      setPhase("playing");
    } catch (cause) {
      setError((cause as Error).message);
      setPhase("lobby");
    }
  }, [apply, assignmentId]);

  useEffect(() => {
    let cancelled = false;
    call<LoadPayload>(`/quiz/${assignmentId}`)
      .then((payload) => { if (!cancelled) apply(payload); })
      .catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [apply, assignmentId]);

  useEffect(() => {
    if (phase !== "countdown") return;
    const timer = window.setTimeout(() => {
      if (countdown <= 0) void begin();
      else setCountdown((value) => value - 1);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [begin, countdown, phase]);

  useEffect(() => {
    if (phase !== "playing" || feedback) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [feedback, phase]);

  const answer = useCallback(async (choice: number) => {
    if (!assignment || submitting || feedback || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    setSelected(choice >= 0 ? choice : null);
    try {
      const payload = await call<AnswerResult>(`/answer/${assignmentId}`, { answer: choice, question_index: assignment.currentQuestion });
      setFeedback(payload);
    } catch (cause) {
      autoSubmitRef.current = null;
      setError((cause as Error).message);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }, [assignment, assignmentId, feedback, submitting]);

  useEffect(() => {
    if (phase !== "playing" || !assignment || deadline === null || feedback || submitting || remaining > 0) return;
    if (autoSubmitRef.current === assignment.currentQuestion) return;
    autoSubmitRef.current = assignment.currentQuestion;
    void answer(-1);
  }, [answer, assignment, deadline, feedback, phase, remaining, submitting]);

  async function next() {
    if (!feedback || busyRef.current) return;
    if (feedback.finished) { setResult(feedback); setPhase("done"); return; }
    busyRef.current = true;
    setSubmitting(true);
    try {
      await call<LoadPayload>(`/quiz/${assignmentId}`).then(apply);
      setFeedback(null);
      setSelected(null);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }

  async function abandon() {
    setSubmitting(true);
    try {
      const payload = await call<AnswerResult>(`/abandon/${assignmentId}`, {}, "POST");
      setResult(payload);
      setPhase("done");
      setShowExit(false);
    } catch (cause) {
      setError((cause as Error).message);
      setShowExit(false);
    } finally {
      setSubmitting(false);
    }
  }

  const progressIndex = assignment ? assignment.currentQuestion : 0;
  const percent = result && result.total > 0 ? Math.round((result.correct / result.total) * 100) : 0;

  return (
    <main className="arena relative min-h-screen overflow-hidden text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="arena-blob arena-blob-one" />
        <span className="arena-blob arena-blob-two" />
        <span className="arena-blob arena-blob-three" />
        <span className="arena-grid absolute inset-0" />
      </div>

      <header className="relative z-20 flex items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-6">
        <Link href="/dashboard" className="flex items-center gap-2.5 text-white/70 transition hover:text-white">
          <span className="grid size-9 place-items-center rounded-xl bg-[#ff6846] text-white shadow-[0_8px_20px_rgba(255,104,70,0.35)]">
            <Zap size={17} fill="currentColor" strokeWidth={2.5} />
          </span>
          <span className="hidden text-[15px] font-black tracking-tight sm:block">ezquiz<span className="text-[#ff8f73]">.</span></span>
        </Link>
        <div className="flex items-center gap-2">
          {assignment && (
            <span className="max-w-[46vw] truncate rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-[11px] font-bold text-white/70 sm:max-w-[340px]">
              {assignment.title}
            </span>
          )}
          <button
            type="button"
            onClick={() => (phase === "playing" || phase === "countdown" || phase === "starting" ? setShowExit(true) : router.push("/dashboard"))}
            aria-label="Keluar dari kuis"
            className="grid size-9 place-items-center rounded-xl border border-white/10 bg-white/[0.06] text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="relative z-10 mx-auto w-full max-w-[1020px] px-4 pb-16 pt-1 sm:px-8">
        {error && assignment && phase !== "done" ? (
          <div role="alert" className="animate-enter mb-4 flex items-start justify-between gap-3 rounded-2xl border border-[#ff7b7b]/30 bg-[#ff7b7b]/10 px-4 py-3 text-[11px] font-semibold text-[#ffd1d1]">
            <span className="min-w-0">{error}</span>
            <button type="button" onClick={() => setError("")} className="shrink-0 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-white/70 transition hover:bg-white/20 hover:text-white">Tutup</button>
          </div>
        ) : null}
        {error && !assignment ? (
          <section className="mx-auto mt-16 max-w-[460px] rounded-3xl border border-white/10 bg-white/[0.05] p-8 text-center backdrop-blur-xl">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#ff6846]/15 text-[#ff9a80]"><Target size={26} /></span>
            <h1 className="mt-5 text-[19px] font-black">Kuis tidak bisa dibuka</h1>
            <p className="mt-2 text-[12px] leading-6 text-white/55">{error}</p>
            <Link href="/dashboard" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#ff6846] px-5 py-3 text-[12px] font-bold text-white transition hover:bg-[#f25332]">
              <ChevronLeft size={15} /> Kembali ke dashboard
            </Link>
          </section>
        ) : phase === "lobby" ? (
          <section className="mx-auto mt-6 max-w-[620px] animate-pop-in overflow-hidden rounded-[30px] border border-white/10 bg-white/[0.055] p-7 text-center shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:mt-12 sm:p-11">
            <span className="arena-orb animate-float-soft mx-auto grid size-[74px] place-items-center rounded-[24px] bg-gradient-to-br from-[#ff8a63] to-[#ff5b3a] text-white shadow-[0_16px_40px_rgba(255,104,70,0.45)]">
              <Rocket size={30} />
            </span>
            <p className="mt-7 text-[9px] font-extrabold tracking-[2px] text-[#ffd8c8]">SIAP BERLATIH?</p>
            <h1 className="mt-2 text-[27px] font-black leading-tight tracking-[-0.8px] sm:text-[34px]">{assignment?.title ?? "Memuat kuis..."}</h1>
            <p className="mx-auto mt-3 max-w-[420px] text-[12px] leading-6 text-white/55">
              {assignment?.desc || "Jawab setiap soal sebelum waktu habis. Semakin cepat dan tepat, semakin besar XP-mu."}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[11px] font-bold text-white/70"><Target size={13} /> {assignment?.totalQuestions ?? 0} soal</span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[11px] font-bold text-white/70"><Clock3 size={13} /> {perQuestion} detik/soal</span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[11px] font-bold text-[#ffd166]"><Zap size={13} fill="currentColor" /> {assignment?.attemptXP ?? 0} XP terkumpul</span>
            </div>
            <div className="mt-9 flex flex-col-reverse gap-2.5 sm:flex-row">
              <Link href="/dashboard" className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3.5 text-center text-[12px] font-bold text-white/60 transition hover:bg-white/10 hover:text-white">Nanti saja</Link>
              <button
                type="button"
                disabled={!assignment}
                onClick={() => { setCountdown(3); setPhase("countdown"); }}
                className="group flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#ff6846] px-5 py-3.5 text-[13px] font-black text-white shadow-[0_14px_30px_rgba(255,104,70,0.35)] transition hover:-translate-y-0.5 hover:bg-[#f25332] disabled:opacity-50"
              >
                <Rocket size={16} className="transition-transform group-hover:-translate-y-0.5 group-hover:rotate-[-8deg]" /> Mulai sekarang <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </button>
            </div>
          </section>
        ) : phase === "countdown" ? (
          <section className="mt-16 grid place-items-center text-center sm:mt-28">
            <p className="text-[10px] font-extrabold tracking-[2px] text-white/40">BERSIAP</p>
            <span key={countdown} className="arena-countdown mt-3 block text-[110px] font-black leading-none tracking-[-6px] text-white sm:text-[150px]">
              {countdown === 0 ? "GO" : countdown}
            </span>
            <p className="mt-4 max-w-[320px] text-[12px] leading-6 text-white/45">Baca pertanyaan dengan teliti. Waktu mulai berjalan otomatis.</p>
          </section>
        ) : phase === "starting" ? (
          <div className="grid min-h-[50vh] place-items-center">
            <div className="flex items-center gap-3 text-[12px] font-bold text-white/50"><LoaderCircle size={18} className="animate-spin text-[#ff6846]" /> Memulai ronde...</div>
          </div>
        ) : phase === "playing" && assignment && question ? (
          <section className="arena-stage">
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[9px] font-extrabold tracking-[1.2px] text-white/70">SOAL {progressIndex + 1} / {assignment.totalQuestions}</span>
                  {feedback?.streak && feedback.streak >= 2 ? (
                    <span className="animate-streak inline-flex items-center gap-1 rounded-full bg-[#ffd166]/15 px-2.5 py-1 text-[9px] font-black text-[#ffd166]"><Flame size={11} fill="currentColor" /> STREAK x{feedback.streak}</span>
                  ) : null}
                </div>
                <div className="mt-3 flex gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={assignment.totalQuestions} aria-valuenow={progressIndex + 1}>
                  {Array.from({ length: assignment.totalQuestions }, (_, index) => (
                    <span
                      key={index}
                      className={cx(
                        "h-1.5 flex-1 rounded-full transition-all duration-500",
                        index < progressIndex ? "bg-[#4ade80]/80" : index === progressIndex ? (feedback ? "bg-[#ffd166]" : "progress-sheen bg-[#ff6846]") : "bg-white/12",
                      )}
                    />
                  ))}
                </div>
              </div>
              <TimerRing remaining={remaining} total={perQuestion} />
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ffd166]/25 bg-[#ffd166]/10 px-3 py-1.5 text-[11px] font-black text-[#ffd166]">
                <Zap size={12} fill="currentColor" /> {assignment.attemptXP + (feedback?.gain ?? 0)} XP
              </span>
              {feedback ? (
                <span className="text-[10px] font-bold text-white/45">Tekan lanjut untuk soal berikutnya</span>
              ) : (
                <span className={cx("inline-flex items-center gap-1.5 text-[10px] font-bold", remaining <= 5 ? "text-[#ff8a8a]" : "text-white/40")}>
                  <Clock3 size={12} /> {submitting ? "Memeriksa..." : `${remaining} detik tersisa`}
                </span>
              )}
            </div>

            <div key={`${assignment.currentQuestion}-q`} className={cx("relative mt-4 overflow-hidden rounded-[26px] border border-white/10 bg-white/[0.055] p-6 backdrop-blur-xl sm:p-8", feedback?.isCorrect ? "arena-glow-good" : feedback ? "animate-wrong" : "animate-pop-in")}>
              {feedback?.isCorrect ? <Confetti seed={assignment.currentQuestion} /> : null}
              {feedback?.isCorrect ? <span className="burst-ring pointer-events-none absolute left-1/2 top-1/2 size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#4ade80]/60" aria-hidden="true" /> : null}
              <h2 className="relative z-10 whitespace-pre-wrap text-[21px] font-black leading-snug tracking-[-0.4px] sm:text-[27px]">{multiline(question.q)}</h2>
              {question.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={question.image} alt="Gambar soal" className="relative z-10 mt-4 max-h-[260px] w-full rounded-2xl border border-white/10 object-cover" />
              ) : null}
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {question.options.map((option, index) => {
                const isCorrect = feedback?.correctAnswer === index;
                const isWrongPick = !!feedback && !feedback.isCorrect && selected === index;
                const img = question.optionImages?.[index] ?? null;
                return (
                  <button
                    key={`${index}-${option}`}
                    type="button"
                    disabled={submitting || !!feedback}
                    onClick={() => void answer(index)}
                    style={{ animationDelay: `${index * 70}ms` }}
                    className={cx(
                      "arena-option group relative flex items-center gap-3 overflow-hidden rounded-2xl border px-4 py-4 text-left text-[13px] font-bold transition-all duration-200",
                      index % 2 === 0 ? "animate-slide-left" : "animate-slide-right",
                      isCorrect && feedback
                        ? "animate-correct border-[#4ade80]/60 bg-[#4ade80]/15 text-[#c9ffdd]"
                        : isWrongPick
                          ? "border-[#ff7b7b]/60 bg-[#ff7b7b]/12 text-[#ffd1d1]"
                          : "border-white/10 bg-white/[0.045] text-white/85 hover:-translate-y-0.5 hover:border-[#ff9a80]/60 hover:bg-white/[0.09] disabled:hover:translate-y-0",
                    )}
                  >
                    <span
                      className={cx(
                        "grid size-9 shrink-0 place-items-center rounded-xl text-[11px] font-black",
                        isCorrect && feedback ? "bg-[#4ade80] text-[#08331d]" : isWrongPick ? "bg-[#ff7b7b] text-[#3c0c0c]" : "bg-white/10 text-white/60 group-hover:bg-[#ff6846] group-hover:text-white",
                      )}
                    >
                      {LETTERS[index]}
                    </span>
                    <span className="min-w-0 flex-1">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt={`Pilihan ${LETTERS[index]}`} className="mb-2 max-h-[140px] w-full rounded-lg border border-white/10 object-cover" />
                      ) : null}
                      <span className="block leading-5">{option}</span>
                    </span>
                    {isCorrect && feedback ? <CheckCircle2 size={18} className="shrink-0 text-[#4ade80]" /> : null}
                    {isWrongPick ? <X size={18} className="shrink-0 text-[#ff8a8a]" /> : null}
                  </button>
                );
              })}
            </div>

            {feedback ? (
              <div className="animate-enter mt-4 space-y-3">
                <div className={cx("flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5", feedback.isCorrect ? "border-[#4ade80]/30 bg-[#4ade80]/10" : "border-[#ff7b7b]/25 bg-[#ff7b7b]/10")}>
                  <div className="flex items-center gap-2.5">
                    <span className={cx("grid size-9 place-items-center rounded-xl", feedback.isCorrect ? "bg-[#4ade80] text-[#08331d]" : "bg-[#ff7b7b] text-[#3c0c0c]")}>
                      {feedback.isCorrect ? <Check size={18} strokeWidth={3} /> : <X size={18} strokeWidth={3} />}
                    </span>
                    <div>
                      <b className={cx("block text-[12px] font-black", feedback.isCorrect ? "text-[#c9ffdd]" : "text-[#ffd1d1]")}>{feedback.isCorrect ? "Tepat sekali!" : "Belum tepat"}</b>
                      <small className="text-[10px] text-white/45">{feedback.isCorrect ? `+${feedback.gain} XP${feedback.streak >= 2 ? ` · streak x${feedback.streak}` : ""}` : "Jawaban benar ditandai hijau."}</small>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-bold text-white/45">
                    <Target size={12} /> {feedback.correct}/{feedback.total} benar
                  </div>
                </div>

                {explanation ? (
                  <div className="animate-enter flex items-start gap-3 rounded-2xl border border-[#a78bfa]/25 bg-[#a78bfa]/10 p-4">
                    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#a78bfa]/25 text-[#d9ccff]"><Lightbulb size={15} /></span>
                    <div className="min-w-0">
                      <b className="block text-[11px] font-black text-[#e6dbff]">Penjelasan</b>
                      <p className="mt-1 whitespace-pre-wrap text-[11px] leading-5 text-white/60">{multiline(explanation)}</p>
                    </div>
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void next()}
                  className="group flex w-full items-center justify-center gap-2 rounded-2xl bg-[#ff6846] px-5 py-4 text-[13px] font-black text-white shadow-[0_14px_30px_rgba(255,104,70,0.3)] transition hover:-translate-y-0.5 hover:bg-[#f25332] disabled:opacity-60"
                >
                  {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <>{feedback.finished ? "Lihat hasil" : "Soal berikutnya"}<ArrowRight size={15} className="transition-transform group-hover:translate-x-1" /></>}
                </button>
              </div>
            ) : null}
          </section>
        ) : phase === "done" && result ? (
          <section className="mx-auto mt-4 max-w-[720px] animate-pop-in text-center sm:mt-10">
            <div className={cx("relative overflow-hidden rounded-[30px] border border-white/10 bg-white/[0.055] px-6 py-9", percent === 100 && "animate-glow")}>
              {percent >= 60 ? <Confetti seed={result.total + 3} /> : null}
              <p className="text-[9px] font-extrabold tracking-[2px] text-[#ffd8c8]">TANTANGAN SELESAI</p>
              <h1 className="mt-2 text-[26px] font-black tracking-[-0.8px] sm:text-[32px]">{(result.answeredCount ?? result.total) < result.total ? "Selesai lebih awal" : percent === 100 ? "Sempurna, semua benar!" : percent >= 70 ? "Kerja bagus!" : "Terus berlatih!"}</h1>
              <div className="mt-7 flex flex-col items-center gap-7 sm:flex-row sm:justify-center sm:gap-12">
                <ScoreRing percent={percent} />
                <div className="space-y-3 text-left">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-[#ffd166]/15 text-[#ffd166]"><Zap size={18} fill="currentColor" /></span>
                    <div><b className="block text-[22px] font-black leading-none text-[#ffd166]">+{result.xp} XP</b><small className="text-[10px] text-white/40">XP dari sesi ini</small></div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-[#4ade80]/15 text-[#4ade80]"><CheckCircle2 size={18} /></span>
                    <div><b className="block text-[16px] font-black leading-none">{result.correct}<span className="text-white/40">/{result.total}</span></b><small className="text-[10px] text-white/40">jawaban benar</small></div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-[#a78bfa]/15 text-[#c4b5fd]"><Award size={18} /></span>
                    <div><b className="block text-[16px] font-black leading-none">{percent === 100 ? "Bintang penuh" : percent >= 70 ? "Hampir sempurna" : "Aman terkumpul"}</b><small className="text-[10px] text-white/40">{percent >= 70 ? "Pertahankan ritmenya" : "Coba lagi kuis berikutnya"}</small></div>
                  </div>
                </div>
              </div>
              <div className="mt-7 flex flex-wrap justify-center gap-1.5">
                {Array.from({ length: Math.min(result.total, 24) }, (_, index) => (
                  <span key={index} className={cx("grid size-7 place-items-center rounded-lg text-[9px] font-black", index < result.correct ? "bg-[#4ade80]/20 text-[#9df7bd]" : "bg-white/8 text-white/30")}>
                    {index < result.correct ? <Star size={11} fill="currentColor" /> : index + 1}
                  </span>
                ))}
              </div>
              <div className="mt-9 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-center">
                <Link href="/dashboard" className="rounded-xl border border-white/10 bg-white/[0.05] px-6 py-3.5 text-[12px] font-bold text-white/65 transition hover:bg-white/10 hover:text-white">Lihat riwayat</Link>
                <Link href="/dashboard" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#ff6846] px-6 py-3.5 text-[12px] font-black text-white shadow-[0_14px_30px_rgba(255,104,70,0.3)] transition hover:-translate-y-0.5 hover:bg-[#f25332]">
                  <Trophy size={15} /> Kembali ke dashboard
                </Link>
              </div>
            </div>
          </section>
        ) : (
          <div className="grid min-h-[50vh] place-items-center">
            <div className="flex items-center gap-3 text-[12px] font-bold text-white/50"><LoaderCircle size={18} className="animate-spin text-[#ff6846]" /> Menyiapkan arena kuis...</div>
          </div>
        )}
      </div>

      {showExit ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-[#0b0c12]/80 p-4 backdrop-blur-md">
          <div role="dialog" aria-modal="true" aria-labelledby="arena-exit-title" className="animate-scale-in w-full max-w-[420px] rounded-3xl border border-white/10 bg-[#171922] p-6 text-center shadow-2xl">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#ff6846]/15 text-[#ff9a80]"><Sparkles size={22} /></span>
            <h2 id="arena-exit-title" className="mt-4 text-[17px] font-black">Selesaikan kuis sekarang?</h2>
            <p className="mt-2 text-[11px] leading-6 text-white/50">Jawaban yang sudah terkumpul akan dinilai. Soal yang belum dijawab dianggap salah.</p>
            <div className="mt-6 flex gap-2.5">
              <button type="button" onClick={() => setShowExit(false)} className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-[12px] font-bold text-white/70 transition hover:bg-white/10">Lanjutkan</button>
              <button type="button" disabled={submitting} onClick={() => void abandon()} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#ff6846] px-4 py-3 text-[12px] font-bold text-white transition hover:bg-[#f25332] disabled:opacity-60">
                {submitting ? <LoaderCircle size={14} className="animate-spin" /> : "Selesaikan"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
