# Setting up sign-in and going live for free

Until step 1 is done, the app runs without sign-in and keeps lessons on your computer.
Put keys only in `backend/.env` or in Render's settings. Never put them in the code, in GitHub or in a chat.

## 1. Firebase, Google sign-in and Drive
Every part of this step uses the same Google project, **devpath-21**. Firebase refuses sign-ins that come from another project.
1. In [Firebase](https://console.firebase.google.com/project/devpath-21/authentication/providers), open **Authentication**, then **Sign-in method**, and turn on **Google**.
2. Open [Google Cloud](https://console.cloud.google.com/?project=devpath-21) and check that **devpath-21** is selected at the top. Search for **Google Drive API** and turn it on.
3. Open **Google Auth Platform** and fill in the app name and your email. Choose **External** for the audience.
4. Under **Data access**, add these permissions: `openid`, `userinfo.email`, `userinfo.profile` and `drive.file`.
5. Under **Audience**, add your own Gmail address as a test user.
6. Under **Clients**, create a client of type **Web application**. Add this redirect address exactly:
   `http://localhost:8080/api/auth/google/callback`
7. Put the client ID and secret in `backend/.env`, then restart the backend:
   ```env
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```

The backend verifies every Firebase sign-in with the Firebase Admin SDK. It needs only the project's name for this, so don't download a service account key.
To block someone, delete or disable them in Firebase. They can't sign in again, but a browser that's already signed in stays so for up to 30 days.

## 2. PDF search on Qdrant Cloud
Only needed online. On your own computer the search model runs locally.
1. Make a free cluster at [cloud.qdrant.io](https://cloud.qdrant.io/). Choose a US region, because the free search models only run there.
2. Open the cluster's **Inference** tab and pick a text model marked "Cost: Free". Choose a multilingual one if there is one, so questions in Hindi work well.
3. Keep its name, its dimensions, the cluster address and an API key for step 3.

A free cluster that nobody uses can be paused or deleted. The app stores a PDF's pages again from Drive when they're missing.

## 3. Backend on Render
1. Push the code to GitHub, then create a **Blueprint** on [Render](https://render.com/) from the repository. It reads `render.yaml`.
2. Fill in the values it asks for. `APP_URL` is your Vercel address, without a slash at the end, e.g. `https://devpath-ai.vercel.app`.

## 4. Website on Vercel
1. In `frontend/vercel.json`, check that the address is your Render backend.
2. Import the repository on [Vercel](https://vercel.com/), with `frontend` as the root folder and `npm ci` as the install command.
3. In Google Cloud, add a second redirect address: `https://<your Vercel address>/api/auth/google/callback`

## 5. Check these online before you share it
- Create a lesson from a YouTube video. YouTube often blocks hosted servers, so this may fail even though it works on your computer.
- Upload a large PDF (over 5 MB), in case Vercel limits the size.
- Create a lesson that takes over two minutes. If the connection drops, the lesson is still saved and appears in the list.

## 6. Open it to everyone
While the Google app is in **Testing**, only the test users you list (up to 100) can sign in, and they have to sign in again after 7 days.
Under **Audience**, choose **Publish app**, then complete Google's basic verification. It asks for your home page and a privacy page (`/privacy`).
Read the privacy page first and add a contact address.
