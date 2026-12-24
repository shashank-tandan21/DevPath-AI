import { useState, useEffect } from 'react';
import Editor from '@monaco-editor/react';
import { Check, ChevronLeft, ChevronRight, Lightbulb, Loader2, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ChatMessage } from '@/lib/askLesson';
import ChatPanel from './ChatPanel';
import { api } from '@/lib/api';

const fileExtensions: Record<string, string> = {
    python: 'py', javascript: 'js', typescript: 'ts', java: 'java', html: 'html', css: 'css',
};

interface GuidedCodingViewProps {
    moduleId: string | null;
}

const mockEvaluateStep = async (code: string, scaffold: string): Promise<{ passed: boolean; feedback: string }> => {
    await new Promise(r => setTimeout(r, 1200));
    const hasContent = code.length > 20 && !code.includes('pass\n') && code !== scaffold;
    return {
        passed: hasContent,
        feedback: hasContent
            ? `Marked as done. This only checks that you changed the starter code. It doesn't run your code, so ask the mentor if you want a review.`
            : `This still looks like the starter code. Finish the task and check again.`,
    };
};

export default function GuidedCodingView({ moduleId }: GuidedCodingViewProps) {
    const [session, setSession] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);

    const [currentStep, setCurrentStep] = useState(0);
    const [drafts, setDrafts] = useState<Record<number, string>>({}); // typed code, by task
    const [hintLevel, setHintLevel] = useState(0);
    const [isEvaluating, setIsEvaluating] = useState(false);
    const [stepPassed, setStepPassed] = useState(false);
    const [feedback, setFeedback] = useState('');
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [completedSteps, setCompletedSteps] = useState<number[]>([]);
    const [isChatting, setIsChatting] = useState(false);

    useEffect(() => {
        if (!moduleId) return;
        setIsLoading(true);
        api(`/api/tutorial-modules/${moduleId}`)
            .then(res => res.json())
            .then(mod => {
                const rawTasks = mod.content?.practice_tasks || [];

                const dynamicSession = {
                    project: `Practice: ${mod.title}`,
                    description: mod.description || "Guided practice tasks for this module.",
                    language: (mod.content?.starter_code_language || mod.content?.primary_language || 'javascript').toLowerCase(),
                    totalSteps: rawTasks.length > 0 ? rawTasks.length : 1,
                    steps: rawTasks.length > 0 ? rawTasks.map((pt: any, i: number) => ({
                        id: i + 1,
                        title: pt.title || `Objective ${i + 1}`,
                        description: pt.description,
                        requirements: pt.requirements || [],
                        scaffold: pt.starter_code || '// Write your code here\n',
                        hints: pt.hints || ['Think carefully about the concepts.']
                    })) : [{
                        id: 1,
                        title: "Exploratory Coding",
                        description: "Practice the concepts you've learned.",
                        requirements: ["Implement something based on the summary"],
                        scaffold: "// Start coding here\n",
                        hints: ["No hints for free text coding."]
                    }]
                };

                setSession(dynamicSession);
                setMessages([{
                    role: 'ai',
                    content: `Stuck? Ask me about this task. I can see the code in your editor.`,
                }]);
            })
            .catch(console.error)
            .finally(() => setIsLoading(false));
    }, [moduleId]);

    if (isLoading || !session) {
        return (
            isLoading
                ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 size={16} className="animate-spin" /> Loading tasks</p>
                : <p role="alert" className="text-sm text-destructive">Couldn't load the coding tasks. Refresh the page to try again.</p>
        );
    }

    const step = session.steps[currentStep];
    const code = drafts[currentStep] ?? step.scaffold;

    const requestHint = () => {
        if (hintLevel < step.hints.length) {
            const newHintIdx = hintLevel;
            setHintLevel(h => Math.min(h + 1, step.hints.length));
            setMessages(prev => [
                ...prev,
                { role: 'ai', content: `**Hint ${newHintIdx + 1}:**\n\n${step.hints[newHintIdx]}` },
            ]);
        }
    };

    const handleSubmit = async () => {
        setIsEvaluating(true);
        const result = await mockEvaluateStep(code, step.scaffold);
        setIsEvaluating(false);
        setFeedback(result.feedback);
        if (result.passed) {
            setStepPassed(true);
            setCompletedSteps(prev => [...new Set([...prev, currentStep])]);
            setMessages(prev => [
                ...prev,
                { role: 'ai', content: result.feedback + `\n\n${currentStep < session.steps.length - 1 ? "Click **Next task** when you're ready to continue." : "That was the last task."}` },
            ]);
        } else {
            setMessages(prev => [
                ...prev,
                { role: 'ai', content: result.feedback },
            ]);
        }
    };

    const goToStep = (idx: number) => {
        setCurrentStep(idx);
        setHintLevel(0);
        setStepPassed(completedSteps.includes(idx));
        setFeedback('');
    };

    const handleNextStep = () => {
        if (currentStep < session.steps.length - 1) {
            const nextIdx = currentStep + 1;
            goToStep(nextIdx);
            setMessages(prev => [
                ...prev,
                { role: 'ai', content: `Next up: **Task ${nextIdx + 1}: ${session.steps[nextIdx].title}**.\n\n${session.steps[nextIdx].description}` },
            ]);
        }
    };

    const handleSendMessage = async (msg: string) => {
        setMessages(prev => [...prev, { role: 'user', content: msg }]);
        setIsChatting(true);

        try {
            const response = await api("/api/tutorial-modules/ask-video-question", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    lessonId: moduleId,
                    question: `I am currently working on a practice task.
Task: "${step.title}" - ${step.description}
Requirements: ${step.requirements.join(', ')}
My current code:
\`\`\`${session.language}
${code}
\`\`\`

User Question: ${msg}`,
                    chatHistory: messages
                }),
            });

            const data = await response.json().catch(() => ({}));
            const content = response.ok ? data.answer : data.details ?? "I couldn't reach the backend. Check that it's running, then ask again.";
            setMessages(prev => [...prev, { role: 'ai', content }]);
        } catch (error) {
            console.error(error);
            setMessages(prev => [...prev, { role: 'ai', content: "I couldn't reach the backend. Check that it's running, then ask again." }]);
        } finally {
            setIsChatting(false);
        }
    };

    return (
        <div className="mx-auto grid w-full max-w-[1500px] gap-5 lg:h-full lg:min-h-[640px] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:grid-rows-[minmax(0,auto)_minmax(17rem,1fr)]">
            <section className="flex min-h-0 flex-col rounded-3xl border border-foreground/10 bg-code/20 p-5 md:p-7">
                <div className="flex shrink-0 items-center justify-between gap-3">
                    <div className="flex gap-2" role="group" aria-label="Tasks">
                        {session.steps.map((s: any, i: number) => (
                            <button
                                key={s.id}
                                type="button"
                                aria-current={i === currentStep ? 'step' : undefined}
                                aria-label={`Task ${i + 1}: ${s.title}${completedSteps.includes(i) ? ', done' : ''}`}
                                title={s.title}
                                onClick={() => goToStep(i)}
                                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${i === currentStep ? 'border-code bg-code' : 'border-foreground/25 hover:border-foreground/60'}`}
                            >
                                {completedSteps.includes(i) ? <Check size={18} /> : i + 1}
                            </button>
                        ))}
                    </div>
                    <p className="text-sm text-foreground/75">{completedSteps.length} of {session.totalSteps} done</p>
                </div>
                <div className="mt-5 min-h-0 overflow-y-auto">
                    <h2 className="font-display text-2xl font-extrabold leading-tight tracking-tight md:text-3xl">{step.title}</h2>
                    <p className="mt-3 leading-relaxed text-foreground/85">{step.description}</p>
                    {step.requirements.length > 0 && (
                        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-foreground/85 marker:text-primary">
                            {step.requirements.map((r: string, i: number) => <li key={i}>{r}</li>)}
                        </ul>
                    )}
                </div>
            </section>

            <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-0">
                <div className="flex h-[420px] flex-col overflow-hidden rounded-3xl border border-foreground/10 bg-card lg:h-auto lg:min-h-[240px] lg:flex-1">
                        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-foreground/10 py-3 pl-6 pr-3">
                            <span className="font-mono text-xs text-muted-foreground">main.{fileExtensions[session.language] ?? 'txt'}</span>
                            <div className="flex gap-2">
                                <Button variant="secondary" size="sm" className="rounded-full px-4" onClick={requestHint} disabled={hintLevel >= step.hints.length}>
                                    <Lightbulb size={14} /> Hint {hintLevel}/{step.hints.length}
                                </Button>
                                <Button size="sm" className="rounded-full px-4" onClick={handleSubmit} disabled={isEvaluating || stepPassed}>
                                    {isEvaluating ? <Loader2 size={14} className="animate-spin" /> : stepPassed ? <Check size={14} /> : <Play size={14} />}
                                    {isEvaluating ? 'Checking' : stepPassed ? 'Done' : 'Check'}
                                </Button>
                            </div>
                        </div>
                        <div className="min-h-0 flex-1">
                            <Editor
                                height="100%"
                                width="100%"
                                language={session.language}
                                value={code}
                                onChange={v => {
                                    // The editor also fires this when we swap tasks; only real edits count
                                    if ((v ?? '') === code) return;
                                    setDrafts(prev => ({ ...prev, [currentStep]: v ?? '' }));
                                    setStepPassed(false);
                                    setFeedback('');
                                }}
                                theme="devpath"
                                beforeMount={monaco => monaco.editor.defineTheme('devpath', {
                                    base: 'vs',
                                    inherit: true,
                                    rules: [],
                                    colors: { 'editor.background': '#ffffff', 'editor.lineHighlightBorder': '#e3e9fb' },
                                })}
                                options={{
                                    minimap: { enabled: false },
                                    fontSize: 16,
                                    fontFamily: 'JetBrains Mono, monospace',
                                    lineNumbers: 'on',
                                    scrollBeyondLastLine: false,
                                    padding: { top: 12 },
                                    wordWrap: 'on',
                                }}
                            />
                        </div>
                    </div>

                    {feedback && (
                        <p role="status" className={`shrink-0 rounded-2xl border px-5 py-3 text-sm ${stepPassed ? 'border-success/40 bg-success/10' : 'border-destructive/40 bg-destructive/10'}`}>
                            {feedback}
                        </p>
                    )}

                    <div className="flex shrink-0 justify-between">
                        <Button variant="secondary" className="rounded-full pr-5" onClick={() => goToStep(currentStep - 1)} disabled={currentStep === 0}>
                            <ChevronLeft size={16} /> Previous
                        </Button>
                        <Button className="rounded-full pl-5" onClick={handleNextStep} disabled={!stepPassed || currentStep === session.steps.length - 1}>
                            Next task <ChevronRight size={16} />
                        </Button>
                    </div>
                </div>

            <ChatPanel
                title="AI mentor"
                messages={messages}
                isBusy={isChatting}
                onSend={handleSendMessage}
                placeholder="Ask about this task"
                suggestions={['Explain this task', 'Review my code', 'What should I do next?']}
                className="h-[28rem] lg:h-auto lg:min-h-0"
            />
        </div>
    );
}
