<div align="center">

<img src="logo/devpath-logo.svg" alt="DevPath AI logo" width="96">

# DevPath AI

**Turn a YouTube tutorial or a PDF into a lesson you can read, practise and ask questions about.**

![React 18](https://img.shields.io/badge/React-18-2f4bff?logo=react&logoColor=white)
![TypeScript 5](https://img.shields.io/badge/TypeScript-5-2f4bff?logo=typescript&logoColor=white)
![Python 3.11+](https://img.shields.io/badge/Python-3.11+-2f4bff?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-2f4bff?logo=fastapi&logoColor=white)

[Features](#features) · [Get started](#get-started) · [Settings](#settings) · [How it works](#how-it-works) · [Deploy](DEPLOY.md)

</div>

![The DevPath AI landing page, with a video turning into a summary, a quiz, coding tasks and a concept graph](docs/screenshots/landing.webp)

## Features

- **Lessons from videos and PDFs.** Paste a YouTube link or upload a PDF of up to 25 MB, and get a written summary.
- **Quizzes.** Choose how many questions to answer, and see an explanation after each one.
- **Coding tasks.** Programming lessons come with small tasks, an editor, hints and an AI mentor that can see your code.
- **Concept graph.** See what to learn first and what builds on it. Open a box for a simple explanation, smaller topics and related videos.
- **Ask AI.** Ask about the video or PDF. Answers about a PDF tell you which pages they came from.
- **Video suggestions.** Find more videos on any concept in Hindi, Hinglish or English.
- **Your own storage.** Sign in with Google, and your lessons are saved in your own Google Drive.

## Screenshots

| Learn | Quiz |
| :---: | :---: |
| ![A lesson with the video, learning goals and a written summary](frontend/public/screens/learn.webp) | ![A quiz question with the right answer marked](frontend/public/screens/quiz.webp) |
| **Code** | **Graph** |
| ![A coding task with the editor and the AI mentor](frontend/public/screens/code.webp) | ![A graph of how the ideas in a lesson connect](frontend/public/screens/graph.webp) |

**Dashboard**

![The dashboard, with the last opened lesson and all saved lessons](docs/screenshots/dashboard.webp)

## Get started

You need [Python 3.11+](https://www.python.org/downloads/), [Node.js 20+](https://nodejs.org/) and one AI key. The key can be from [OpenAI](https://platform.openai.com/api-keys), or from [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi), a free app that runs on your computer.

**1. Get the code**

```bash
git clone https://github.com/shashank-tandan21/DevPath-AI.git
cd DevPath-AI
```

**2. Install the backend**

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS and Linux: source .venv/bin/activate
pip install -r requirements.txt
```

**3. Add your key**

Create a file called `.env` in the `backend` folder:

```env
OPENAI_API_KEY=your-key
```

**4. Start the backend**

```bash
python main.py
```

**5. Start the website** in a second terminal, from the `DevPath-AI` folder

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:8080** and paste a video link.

Without Google keys, the app runs without sign-in and keeps lessons in `backend/data`. To turn on Google sign-in and Drive, follow step 1 of [DEPLOY.md](DEPLOY.md).

## Settings

Only `OPENAI_API_KEY` is required. Everything goes in `backend/.env`, which Git ignores. Never commit it.

| Setting | What it does |
| --- | --- |
| `OPENAI_API_KEY` | Writes lessons and answers questions. A key starting with `freellmapi-` uses FreeLLMAPI on your computer, which picks a free model by itself. |
| `GEMINI_API_KEY` | Lets Gemini choose the suggested videos, and nothing else. Without it, simple rules rank them. |
| `GOOGLE_CLIENT_ID`<br>`GOOGLE_CLIENT_SECRET` | Turn on Google sign-in and saving to Google Drive. |

<details>
<summary><b>More settings</b></summary>

| Setting | What it does | Default |
| --- | --- | --- |
| `OPENAI_BASE_URL`<br>`OPENAI_MODEL` | Use another OpenAI-compatible service | OpenAI, `gpt-4o-mini` |
| `GEMINI_MODEL` | The Gemini model that picks videos | `gemini-flash-lite-latest` |
| `APP_URL` | The address people open in their browser | `http://localhost:8080` |
| `FIREBASE_PROJECT_ID` | Your Firebase project. Change `frontend/src/lib/firebase.ts` too. | `devpath-21` |
| `LESSONS_PER_DAY`<br>`QUESTIONS_PER_DAY` | Daily limits for each signed-in person | `5` and `100` |
| `QDRANT_URL`<br>`QDRANT_API_KEY` | A Qdrant server for PDF search | Runs inside the backend |
| `QDRANT_MODEL`<br>`QDRANT_MODEL_SIZE` | A search model that Qdrant Cloud runs, and its dimensions | Runs on your computer |

The first PDF downloads a free search model (220 MB) that understands English and Hindi.

</details>

## How it works

```mermaid
flowchart LR
    A[Video or PDF] --> B[Plan]
    B --> C[Write the summary, quiz,<br>graph and coding tasks]
    C --> D{Check}
    D -- problems found --> E[Rewrite those parts]
    E --> D
    D -- all good --> F[Save]
```

1. **Read.** The backend gets the video's captions or the PDF's text. If a video has no captions, it tries to transcribe the audio, then falls back to the title and description and says so in the lesson.
2. **Plan and write.** An AI agent plans the lesson, then writes its parts at the same time.
3. **Check.** Each part is checked against fixed rules and the source. Parts with problems are rewritten.
4. **Save.** The lesson goes to the person's Google Drive, or to your computer when sign-in is off.

| Part | Built with |
| --- | --- |
| Website | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Flow, Monaco Editor |
| Backend | Python, FastAPI |
| AI | Any OpenAI-compatible service, plus Gemini for video suggestions |
| PDF search | Qdrant |
| Sign-in and storage | Google, Firebase Authentication, Google Drive |

## Project structure

```text
DevPath-AI/
├── backend/
│   ├── main.py          Server and API routes
│   ├── agent/           Plans, writes and checks lessons
│   ├── google_auth.py   Google sign-in
│   ├── firebase_auth.py Verifies who signed in
│   ├── drive.py         Google Drive files
│   └── tests/
├── frontend/
│   └── src/
│       ├── pages/       Landing, sign-in, lessons and privacy
│       ├── components/  Lesson, quiz, code and graph views
│       └── lib/         Helpers and API calls
├── docs/screenshots/
└── logo/
```

## Tests

```bash
# In backend, with the virtual environment active
python -m pytest

# In frontend
npm test
```

## More documentation

- [DEPLOY.md](DEPLOY.md): set up Google sign-in and put the app online for free
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md): the backend's API
- [CONTRIBUTING.md](CONTRIBUTING.md): how to contribute

## License

ISC

Made by [Shashank Tandan](https://github.com/shashank-tandan21) and [contributors](https://github.com/shashank-tandan21/DevPath-AI/graphs/contributors).
