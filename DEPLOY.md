# Deploying Eon on the Free Firebase Spark Plan (€0/month)

Eon runs entirely on the **Firebase Spark Plan** (free tier — no credit card required).

## 1. Create a Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/) and click **Create a project** (stays on the free Spark Plan by default).
2. Disable Google Analytics if you want the simplest setup, then finish creating the project.

## 2. Enable Authentication (Google Sign-In)
1. In the left sidebar, open **Build → Authentication** and click **Get started**.
2. Under **Sign-in method**, enable **Google**, choose a support email, and click **Save**.

## 3. Create Cloud Firestore
1. In the left sidebar, open **Build → Firestore Database** and click **Create database**.
2. Choose a region near you (e.g. `europe-west1` or `eur3`) and start in **Production mode** (our `firestore.rules` file will set the exact security rules).

## 4. Register a Web App & Configure `.env.local`
1. Open **Project Overview → Project settings** (gear icon) → **Your apps** → click the **Web (`</>`)** icon.
2. Register the app (you can skip "Also set up Firebase Hosting" here since `firebase.json` is already in this repo).
3. Copy `.env.example` to `.env.local` (never commit `.env.local` to Git):
   ```powershell
   Copy-Item .env.example .env.local
   ```
4. Paste the 6 values from the Firebase `firebaseConfig` snippet into `.env.local`:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`

> **Optional tip (lock down to your account only):** After your first sign-in, you can also view your UID in **Authentication → Users** and optionally tighten `firestore.rules` further to `request.auth.uid == "YOUR_UID"` if you want only that single Google account to ever read/write.

## 5. Build & Deploy Rules + Hosting
On Windows PowerShell in this repository folder:

```powershell
# 1. Log in to Firebase CLI
npx.cmd firebase-tools login

# 2. Link this folder to your Firebase project (create .firebaserc)
npx.cmd firebase-tools use --add

# 3. Build the production PWA bundle
npm.cmd run build

# 4. Deploy Firestore security rules & static PWA hosting
npx.cmd firebase-tools deploy --only firestore:rules,hosting
```

Firebase will print your live HTTPS URL (e.g., `https://<your-project>.web.app`).
If you use a custom domain or `.web.app`, verify it is listed under **Authentication → Settings → Authorized domains** (`.web.app` and `.firebaseapp.com` are authorized automatically).

## 6. Migrate Existing Local Data (Optional)
1. Open your deployed Eon URL and go to **Settings → Cloud Sync**.
2. Click **Sign in with Google**.
3. If you already had local planner data in that browser, click **Merge local data to cloud** (or import a previously exported `.json` backup).

## 7. Install as an App (PWA) on Phone & Laptop
- **iOS (Safari):** Open your `.web.app` URL → tap the **Share** button → **Add to Home Screen**.
- **Android (Chrome):** Open your `.web.app` URL → tap the **⋮** menu → **Install app** (or **Add to Home screen**).
- **Desktop (Chrome / Edge):** Click the install icon in the address bar → **Install Eon**.
