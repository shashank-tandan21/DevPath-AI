import { useState, useEffect } from 'react';
import { Check, CheckCircle, Clock, Loader2, X, XCircle } from 'lucide-react';
import { api } from '@/lib/api';

type QuizState = 'intro' | 'taking' | 'results';

interface Answer {
    questionId: string;
    selected: number | null;
}

interface Attempt {
    moduleId: string;
    score: number;
    totalQuestions: number;
}

// Questions may hold fenced code blocks, with line breaks either real or written as "\\n"
const QuestionText = ({ text }: { text: string }) => (
    <>
        {text.split('```').map((part, idx) => {
            const body = part.trim();
            if (!body) return null;
            if (idx % 2 === 0) return <p key={idx} className="whitespace-pre-wrap">{body}</p>;
            const lines = body.split(body.includes('\n') ? '\n' : '\\n');
            const hasLang = lines.length > 1 && /^[\w+#-]+$/.test(lines[0].trim());
            return (
                <pre key={idx} className="overflow-x-auto rounded-2xl bg-foreground p-5 font-mono text-sm text-background font-normal leading-relaxed">
                    <code>{(hasLang ? lines.slice(1) : lines).join('\n')}</code>
                </pre>
            );
        })}
    </>
);

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const solidButton = `rounded-full bg-highlight px-8 py-3.5 font-semibold text-highlight-foreground transition-opacity hover:opacity-90 disabled:opacity-40 ${ring}`;
const outlineButton = `rounded-full bg-foreground/10 px-8 py-3.5 font-semibold transition-colors hover:bg-foreground/15 ${ring}`;
const letters = 'ABCDEFGH';

export default function QuizView({ moduleId, onBack }: { moduleId: string, onBack: () => void }) {
    const [quizState, setQuizState] = useState<QuizState>('intro');
    const [currentQ, setCurrentQ] = useState(0);
    const [answers, setAnswers] = useState<Answer[]>([]);
    const [selectedOption, setSelectedOption] = useState<number | null>(null);
    const [showExplanation, setShowExplanation] = useState(false);
    const [timeLeft, setTimeLeft] = useState(300);
    const [quiz, setQuiz] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedCount, setSelectedCount] = useState<number | null>(null);
    const [attempts, setAttempts] = useState<Attempt[]>([]);

    useEffect(() => {
        setIsLoading(true);
        api(`/api/tutorial-modules/${moduleId}/quiz`)
            .then(res => res.json())
            .then(setQuiz)
            .catch(err => console.error("Failed to load quiz", err))
            .finally(() => setIsLoading(false));
    }, [moduleId]);

    useEffect(() => {
        if (quizState !== 'intro') return;
        api('/api/tutorial-modules/quiz/attempts')
            .then(res => res.json())
            .then(data => Array.isArray(data) && setAttempts(data.filter((a: Attempt) => a.moduleId === moduleId)))
            .catch(err => console.error("Failed to load past attempts", err));
    }, [moduleId, quizState]);

    useEffect(() => {
        if (quizState !== 'taking' || timeLeft <= 0 || showExplanation) return;
        const timer = setInterval(() => setTimeLeft(prev => Math.max(0, prev - 1)), 1000);
        return () => clearInterval(timer);
    }, [quizState, timeLeft, showExplanation]);

    if (isLoading) {
        return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Loading quiz</p>;
    }

    if (!quiz?.questions?.length) {
        return <p className="text-sm text-muted-foreground">There's no quiz for this lesson.</p>;
    }

    const allQuestions = quiz.questions;
    const lengths = [3, 5, 10].filter(n => n < allQuestions.length);
    const activeCount = selectedCount ?? allQuestions.length;
    const activeQuestions = allQuestions.slice(0, activeCount);
    const question = activeQuestions[currentQ];
    const isLastQuestion = currentQ === activeQuestions.length - 1;

    const handleNext = () => {
        const newAnswers = [...answers, { questionId: question.id, selected: selectedOption }];
        setAnswers(newAnswers);

        if (isLastQuestion) {
            setQuizState('results');

            // Save attempt to backend
            const scoreCalc = newAnswers.filter((a, i) => a.selected === activeQuestions[i]?.correctAnswer).length;
            const scorePercentCalc = Math.round((scoreCalc / activeQuestions.length) * 100);

            api(`/api/tutorial-modules/${moduleId}/quiz/attempt`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    score: scoreCalc,
                    totalQuestions: activeQuestions.length,
                    passed: scorePercentCalc >= 70
                })
            }).catch(console.error);

        } else {
            setCurrentQ(q => q + 1);
            setSelectedOption(null);
            setShowExplanation(false);
        }
    };

    const handleRestart = () => {
        setQuizState('intro');
        setCurrentQ(0);
        setAnswers([]);
        setSelectedOption(null);
        setShowExplanation(false);
        setSelectedCount(null);
    };

    if (quizState === 'intro') {
        const best = attempts.length
            ? Math.max(...attempts.map(a => Math.round((a.score / a.totalQuestions) * 100)))
            : null;
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-col items-center pt-[6vh] text-center">
                <h2 className="font-display text-6xl font-extrabold leading-[0.95] tracking-[-0.025em] md:text-8xl">What stuck?</h2>
                <p className="mt-6 max-w-lg text-lg leading-relaxed text-foreground/80">
                    Answer at your own pace and see an explanation after each question. You need 70% to pass.
                </p>
                {best !== null && (
                    <p className="mt-4 font-semibold text-primary">Your best score is {best}% from {attempts.length} {attempts.length === 1 ? 'attempt' : 'attempts'}.</p>
                )}
                <fieldset className="mt-10">
                    <legend className="mx-auto text-sm font-medium text-muted-foreground">How many questions?</legend>
                    <div className="mt-3 inline-flex rounded-full bg-foreground/10 p-1.5">
                        {[...lengths, allQuestions.length].map(count => (
                            <button
                                key={count}
                                type="button"
                                aria-pressed={activeCount === count}
                                onClick={() => setSelectedCount(count)}
                                className={`rounded-full px-6 py-2.5 font-semibold transition-colors ${ring} ${activeCount === count ? 'bg-foreground text-background' : 'text-foreground/75 hover:text-foreground'}`}
                            >
                                {count === allQuestions.length ? `All ${count}` : count}
                            </button>
                        ))}
                    </div>
                </fieldset>
                <button
                    type="button"
                    className={`${solidButton} mt-8 px-12 text-lg`}
                    onClick={() => {
                        setTimeLeft(activeCount * 120); // 2 min per question
                        setQuizState('taking');
                    }}
                >
                    Start quiz
                </button>
                <p className="mt-4 text-sm text-muted-foreground">You'll have {activeCount * 2} minutes.</p>
            </div>
        );
    }

    if (quizState === 'results') {
        const score = answers.filter((a, i) => a.selected === activeQuestions[i]?.correctAnswer).length;
        const scorePercent = Math.round((score / activeQuestions.length) * 100);
        const passed = scorePercent >= 70;
        return (
            <div className="mx-auto w-full max-w-4xl">
                <div className="flex flex-col items-center pt-[4vh] text-center">
                    <div className="relative flex h-56 w-56 items-center justify-center">
                        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
                            <circle cx="50" cy="50" r="45" fill="none" strokeWidth="7" className="stroke-foreground/10" />
                            <circle cx="50" cy="50" r="45" fill="none" strokeWidth="7" strokeLinecap="round" pathLength={100} strokeDasharray={`${scorePercent} 100`} className={scorePercent === 0 ? 'stroke-transparent' : passed ? 'stroke-success' : 'stroke-highlight'} />
                        </svg>
                        <span className="font-display text-6xl font-extrabold tracking-tight">{scorePercent}%</span>
                    </div>
                    <h2 className="mt-6 font-display text-4xl font-extrabold tracking-tight">{passed ? 'You passed' : 'Not there yet'}</h2>
                    <p className="mt-2 max-w-md text-lg text-foreground/80">
                        You got {score} of {activeQuestions.length} right.{!passed && ' Go through the explanations below, then try again.'}
                    </p>
                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                        <button type="button" className={solidButton} onClick={handleRestart}>Try again</button>
                        <button type="button" className={outlineButton} onClick={onBack}>Back to lesson</button>
                    </div>
                </div>

                <h3 className="mt-12 font-display text-3xl font-extrabold tracking-tight">Your answers</h3>
                <ol className="mt-4 divide-y divide-border">
                    {activeQuestions.map((q: any, i: number) => {
                        const userAnswer = answers[i]?.selected;
                        const isCorrect = userAnswer === q.correctAnswer;
                        return (
                            <li key={q.id ?? i} className="flex gap-4 py-6">
                                {isCorrect
                                    ? <CheckCircle size={22} className="mt-0.5 shrink-0 text-success" aria-label="Correct" />
                                    : <XCircle size={22} className="mt-0.5 shrink-0 text-destructive" aria-label="Wrong" />}
                                <div className="min-w-0 max-w-[75ch] flex-1 space-y-2">
                                    <div className="space-y-2 text-lg font-semibold leading-snug"><QuestionText text={q.question} /></div>
                                    {!isCorrect && <p className="text-destructive">You chose: {userAnswer != null ? q.options[userAnswer] : 'nothing'}</p>}
                                    <p className="font-medium text-success">Answer: {q.options[q.correctAnswer]}</p>
                                    <p className="text-muted-foreground">{q.explanation}</p>
                                </div>
                            </li>
                        );
                    })}
                </ol>
            </div>
        );
    }

    return (
        <div className="mx-auto w-full max-w-3xl">
            <div className="flex items-center gap-4 text-sm font-medium text-muted-foreground">
                <span className="shrink-0">Question {currentQ + 1} of {activeQuestions.length}</span>
                <div aria-hidden="true" className="h-2.5 flex-1 overflow-hidden rounded-full bg-foreground/10">
                    <div className="h-full rounded-full bg-highlight transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${((currentQ + (showExplanation ? 1 : 0)) / activeQuestions.length) * 100}%` }} />
                </div>
                <span className={`flex shrink-0 items-center gap-1.5 tabular-nums ${timeLeft < 30 ? 'text-destructive' : ''}`}>
                    <Clock size={16} /> {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, '0')}
                </span>
            </div>

            <div className="mt-10 space-y-5 font-display text-3xl font-extrabold leading-tight tracking-tight md:text-4xl md:leading-tight">
                <QuestionText text={question.question} />
            </div>

            <div className="mt-8 grid gap-3">
                {question.options.map((option: string, i: number) => {
                    const isRight = showExplanation && i === question.correctAnswer;
                    const isWrong = showExplanation && i === selectedOption && !isRight;
                    const isSelected = !showExplanation && i === selectedOption;
                    return (
                        <button
                            type="button"
                            key={i}
                            aria-pressed={i === selectedOption}
                            onClick={() => setSelectedOption(i)}
                            disabled={showExplanation}
                            className={`flex w-full items-center gap-4 rounded-2xl border-2 p-3 pr-5 text-left text-lg transition-colors ${ring} ${
                                isRight ? 'border-success bg-success/10' :
                                isWrong ? 'border-destructive bg-destructive/10' :
                                isSelected ? 'border-highlight bg-highlight/25' :
                                showExplanation ? 'border-transparent bg-foreground/5 opacity-50' : 'border-border bg-card hover:border-primary hover:bg-primary/5'
                            }`}
                        >
                            <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-semibold ${isRight ? 'bg-success text-white' : isWrong ? 'bg-destructive text-destructive-foreground' : isSelected ? 'bg-highlight text-highlight-foreground' : 'bg-foreground/10'}`}>{letters[i]}</span>
                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option}</span>
                            {isRight && <Check size={22} className="shrink-0 text-success" aria-label="Correct answer" />}
                            {isWrong && <X size={22} className="shrink-0 text-destructive" aria-label="Your answer, wrong" />}
                        </button>
                    );
                })}
            </div>

            {showExplanation && (
                <div role="status" className="mt-6 rounded-2xl bg-foreground/5 p-5 text-lg leading-relaxed">
                    <p className={`font-semibold ${selectedOption === question.correctAnswer ? 'text-success' : 'text-destructive'}`}>{selectedOption === question.correctAnswer ? 'Correct' : 'Not quite'}</p>
                    <p className="text-foreground/85">{question.explanation}</p>
                </div>
            )}

            {showExplanation ? (
                <button type="button" className={`${solidButton} mt-7`} onClick={handleNext}>{isLastQuestion ? 'See results' : 'Next question'}</button>
            ) : (
                <button type="button" className={`${solidButton} mt-7`} onClick={() => setShowExplanation(true)} disabled={selectedOption === null}>Check answer</button>
            )}
        </div>
    );
}
