import Navbar from "@/components/landing/Navbar";
import HeroSection from "@/components/landing/HeroSection";
import TryQuizSection from "@/components/landing/TryQuizSection";
import ConceptMap from "@/components/landing/ConceptMap";
import Screen from "@/components/landing/Screen";
import Footer from "@/components/landing/Footer";

const heading = "font-display text-4xl font-extrabold leading-[0.98] tracking-[-0.02em] md:text-6xl";

const Index = () => (
  <div className="min-h-screen bg-card">
    <Navbar />
    <main>
      <HeroSection />
      <TryQuizSection />

      <section id="code" className="mx-auto grid max-w-7xl scroll-mt-16 items-center gap-10 px-5 py-16 md:px-8 md:py-32 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <h2 className={heading}>Write the code yourself</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
            Each programming lesson comes with small coding tasks and an editor to do them in. When you get stuck, take a hint or ask the AI mentor, which can see what you've written so far.
          </p>
        </div>
        <Screen src="/screens/code.webp" alt="A Python coding task in DevPath AI, with the editor and the AI mentor" className="lg:rotate-1" />
      </section>

      <section id="graph" className="scroll-mt-16 bg-graph">
        <div className="mx-auto max-w-7xl px-5 py-16 md:px-8 md:py-28">
          <div className="mb-10 grid gap-5 md:mb-14 lg:grid-cols-2 lg:gap-16">
            <h2 className={heading}>See how the ideas fit together</h2>
            <p className="max-w-xl text-lg leading-relaxed">
              Every lesson gets a map of what to learn first and what builds on it. Click around this one. In your own lessons, each box also has questions to ask and videos in Hindi, Hinglish or English.
            </p>
          </div>
          <ConceptMap />
        </div>
      </section>
    </main>
    <Footer />
  </div>
);

export default Index;
