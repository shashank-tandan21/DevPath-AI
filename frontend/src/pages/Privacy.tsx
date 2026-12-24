import type { ReactNode } from "react";
import { Link } from "react-router-dom";

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-10">
    <h2 className="font-display text-2xl font-extrabold tracking-tight">{title}</h2>
    <div className="mt-3 space-y-3 leading-relaxed text-foreground/85">{children}</div>
  </section>
);

const Privacy = () => (
  <div className="min-h-dvh bg-board">
    <main className="mx-auto max-w-[68ch] px-5 pb-24 pt-8 md:pt-12">
      <Link to="/" className="font-display text-2xl font-extrabold tracking-tight">DevPath AI</Link>
      <h1 className="mt-14 font-display text-5xl font-extrabold leading-[0.95] tracking-tight">What happens to your data</h1>

      <Section title="What we ask Google for">
        <p>Your name, email address and profile picture, to show who is signed in. Firebase, Google's sign-in service, keeps a record of these and of when you signed in.</p>
        <p>Permission to create files in your Google Drive and work with those files. We can't see anything else in your Drive.</p>
      </Section>
      <Section title="Where your work is kept">
        <p>Your lessons, quiz scores, chats and PDFs are saved in a folder called DevPath AI in your own Google Drive. The server keeps a temporary copy of your lessons and scores in memory while you use the app.</p>
        <p>The text of your PDFs is also stored in Qdrant, a search service, so the app can find the right page. It's kept separate for each person.</p>
        <p>A cookie keeps you signed in for 30 days. It's encrypted, and holds your name, email and the permission Google gave us. We don't use tracking or advertising cookies.</p>
      </Section>
      <Section title="Who else sees it">
        <p>To make lessons and answer questions, the text of your video or PDF and your questions are sent to the AI service this site uses. To suggest videos, the name of the topic is searched on YouTube and may be sent to Google Gemini.</p>
        <p>We don't sell your data, and we don't use what's in your Google account for advertising.</p>
      </Section>
      <Section title="Deleting it">
        <p>Deleting a lesson in the app also deletes its files from your Drive and its text from the search service. Delete lessons here before you remove the folder yourself, because removing files in Drive doesn't clear the search service.</p>
        <p>
          You can take back the app's permission at any time in your{" "}
          <a href="https://myaccount.google.com/connections" className="text-primary underline underline-offset-4">Google account</a>.
        </p>
      </Section>
    </main>
  </div>
);

export default Privacy;
