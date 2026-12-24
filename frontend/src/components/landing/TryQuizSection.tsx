import { useState } from "react";
import { Check, X } from "lucide-react";

// Taken from the quiz DevPath AI wrote for "Python in 100 Seconds"
const questions = [
  { question: "Which keyword is used to define a function in Python?", options: ["function", "def", "func", "define"], answer: 1, explanation: "The def keyword is used to define a function." },
  { question: "Which of these is a mutable data type in Python?", options: ["Tuple", "String", "List", "Integer"], answer: 2, explanation: "Lists are mutable, meaning they can be changed after creation." },
  { question: "What does [x for x in range(5)] create?", options: ["Numbers from 0 to 4", "Numbers from 1 to 5", "An empty list", "Squares from 0 to 4"], answer: 0, explanation: "This list comprehension generates the numbers from 0 to 4." },
];

const TryQuizSection = () => {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const done = index === questions.length;
  const current = questions[index];

  const pick = (i: number) => {
    setPicked(i);
    if (i === current.answer) setScore(s => s + 1);
  };

  const restart = () => {
    setIndex(0);
    setPicked(null);
    setScore(0);
  };

  const action = "mt-6 rounded-2xl bg-highlight-foreground px-5 py-3 font-semibold text-highlight transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-highlight";

  return (
    <section id="quiz" className="scroll-mt-16 bg-highlight text-highlight-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 md:px-8 md:py-28 lg:grid-cols-2 lg:gap-20">
        <div>
          <h2 className="font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.025em] md:text-7xl">Find out what actually stuck</h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed">
            Every lesson gets a quiz written from its own video, with an explanation after each answer. These three come from a Python lesson. Have a go.
          </p>
        </div>

        <div className="lg:min-h-[27rem]" aria-live="polite">
          {done ? (
            <>
              <p className="font-display text-7xl font-extrabold tracking-tight">{score} of {questions.length}</p>
              <p className="mt-3 text-lg">{score === questions.length ? "All correct. Try it on a tutorial you're watching now." : "Now try it on a tutorial you're watching, and see what you missed."}</p>
              <button type="button" onClick={restart} className={action}>Start again</button>
            </>
          ) : (
            <>
              <p className="text-sm font-medium">Question {index + 1} of {questions.length}</p>
              <h3 className="mt-2 text-2xl font-semibold leading-snug">{current.question}</h3>
              <div className="mt-5 grid gap-2">
                {current.options.map((option, i) => {
                  const right = picked !== null && i === current.answer;
                  const wrong = picked === i && !right;
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={picked !== null}
                      onClick={() => pick(i)}
                      className={`flex items-center justify-between rounded-2xl border-2 border-highlight-foreground px-4 py-3 text-left font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-highlight ${right ? "bg-highlight-foreground text-highlight" : picked === null ? "hover:bg-highlight-foreground/10" : wrong ? "line-through" : "opacity-50"}`}
                    >
                      {option}
                      {right && <Check size={20} aria-label="Correct answer" />}
                      {wrong && <X size={20} aria-label="Your answer, wrong" />}
                    </button>
                  );
                })}
              </div>
              {picked !== null && (
                <>
                  <p className="mt-5">{current.explanation}</p>
                  <button type="button" onClick={() => { setIndex(index + 1); setPicked(null); }} className={action}>
                    {index === questions.length - 1 ? "See your score" : "Next question"}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default TryQuizSection;
