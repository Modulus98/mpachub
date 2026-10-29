# Setup guide, part 2: photos and videos to Google Drive

With this set up, the Multimedia Exco (and the Advisor, President, VP or an event's director) presses **Upload photos & videos** on an activity's **After the event** tab. The files go straight into the club's Google Drive, one folder per event, renamed like `2026-10-15 Mid-term Acoustic Concert 001.jpg`.

Until you finish this guide, the Hub shows a box for pasting the event's Drive folder link instead. Nothing breaks, and nothing in `index.html` needs editing.

**You need:** the Google account that owns the Firebase project **mpachub**, the Hub's web address (for example `https://mpac-hub.vercel.app`) and about 20 minutes.

## A. Open the project

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and sign in with the account that owns the Firebase project.
2. In the project list at the top, choose **mpachub**. (Every Firebase project is also a Google Cloud project.)

## B. Turn on two APIs

3. Open the menu (☰) → **APIs & Services** → **Library**.
4. Search for **Google Drive API**, open it and press **Enable**.
5. Go back, search for **Google Picker API**, open it and press **Enable**.

## C. The sign-in screen people see (consent screen)

6. Menu → **Google Auth Platform** → **Branding**. If it says it isn't configured yet, press **Get started**.
7. **App name:** `MPAC Hub`. **User support email:** your email. Press **Next**.
8. **Audience:** choose **External** (students sign in with all kinds of Google accounts). Press **Next**.
9. **Contact information:** your email. Press **Next**, tick that you agree to the Google API Services User Data Policy, then **Continue** and **Create**.
10. Skip the app logo. Adding one can make Google ask to review the app first.
11. Go to **Data Access** → **Add or remove scopes**. Tick `.../auth/drive.file` ("see, edit, create and delete only the specific Google Drive files you use with this app"), press **Update**, then **Save**. This is the only permission the Hub asks for. Google classes it as non-sensitive: the Hub can only see files and folders it made, or that the person picked in Google's folder window.
12. Go to **Audience**. The app starts in **Testing**:
    - Only the people under **Test users** can sign in (up to 100). Press **Add users** and add the Google accounts of the Multimedia Exco, both Advisors, the President, the VP and anyone else who will upload.
    - A test user's permission lasts 7 days. After that, the Hub simply asks them to connect again.
    - Or press **Publish app** to move to **In production**: then anyone with a Google account can connect. They still need to be on the Hub and have Editor access to the club folder.

## D. The client ID (lets the Hub open Google's sign-in)

13. Menu → **Google Auth Platform** → **Clients** → **Create client**.
14. **Application type:** **Web application**. **Name:** `MPAC Hub`.
15. Under **Authorized JavaScript origins** press **Add URI** and type the Hub's address exactly as the browser shows it, for example `https://mpac-hub.vercel.app`. Use `https`, no path and no `/` at the end. Add another line for any other address you use. Leave **Authorized redirect URIs** empty.
16. Press **Create** and copy the **Client ID** (it ends in `.apps.googleusercontent.com`). You don't need the client secret. Changes can take from 5 minutes to a few hours to work.

## E. The API key (lets the Hub open Google's folder window)

17. Menu → **APIs & Services** → **Credentials** → **Create credentials** → **API key**. Copy the key.
18. Open the key to restrict it:
    - **Application restrictions:** **Websites**. Add `https://mpac-hub.vercel.app/*` (your Hub's address) **and** `https://docs.google.com/*`. Google's folder window runs on docs.google.com; without that line it says "API developer key is invalid".
    - **API restrictions:** **Restrict key** → tick **Google Picker API**.
    - Press **Save**.

## F. The App ID (the project number)

19. In the [Firebase console](https://console.firebase.google.com), open **mpachub** → gear icon → **Project settings** → **General**. Copy the **Project number** (digits only). In Google Cloud it's on the project **Dashboard** under **Project info**.

## G. Enter the three values in the Hub

20. Sign in to the Hub as an Advisor → **Club settings** → **Google Drive for photos & videos**.
21. Paste the **OAuth client ID** (step 16), the **API key** (step 17) and the **project number** (step 19), then press **Save Drive keys**. The Hub checks each value and says which one looks wrong. Everyone who uploads picks the keys up at once; there's no file to edit and nothing to redeploy. These values aren't secrets: the key restrictions in step 18 protect them.

## H. Make the club folder in Drive

22. In Google Drive press **New** → **New folder**, for example `MPAC Photos & Videos`.
23. Press **Share** and add the Multimedia Exco, the other Advisor, the President and the VP as **Editor**. Add each event director too before they upload.
24. Storage: in My Drive, each file uses the Google storage of the person who uploads it (15 GB free on a personal account). If the college can give the club a **shared drive**, make the folder there instead: files then belong to the club and use the shared drive's storage.

## I. First use in the Hub

25. Sign in to the Hub as the Advisor or the Multimedia Exco. Open an activity that has been marked as held → **After the event** → **Photos & videos**.
26. Press **Connect Google Drive**. A Google window opens: choose the account, then allow MPAC Hub to "see, edit, create and delete only the specific Google Drive files you use with this app". While the app is in Testing, Google may first warn that it hasn't verified the app: press **Continue**.
27. Press **Choose club folder** and pick the folder from step 22 in Google's folder window. You only do this once; the Advisor, Multimedia Exco and Publicity Exco can change it later.
28. Press **Upload photos & videos** and choose the files. The Hub makes the event's folder inside the club folder, renames each file and shows the progress. Keep the page open until it finishes. The event's report gets the folder link in Part F (Photos) if it's still empty.

**Other uploaders** (another Advisor, President, VP, a director, a new Multimedia Exco) press **Connect Google Drive** once with their own Google account. On their first upload Google's folder window may open and ask them to choose the club folder or the event's folder. Picking it once is how Google lets the Hub use that folder from their account.

## J. If something goes wrong

| What you see | What to do |
|---|---|
| "Your browser blocked the Google sign-in window" | Allow pop-ups for the Hub's site (address bar icon), then press the button again. |
| "Access blocked: MPAC Hub has not completed the Google verification process" or "Error 403: access_denied" | The app is in Testing and this person isn't a test user. Add them (step 12) or press **Publish app**. |
| "Error 400: origin_mismatch" | The Hub's address isn't listed exactly under Authorized JavaScript origins (step 15). Fix it and wait a few minutes. |
| Google's folder window says "API developer key is invalid" | Check step 18: both website lines, and that the Google Picker API is enabled (step 5). |
| "Google Drive says you can't add files to this folder" | Share the club folder with that person's Google account as **Editor** (step 23). |
| "Google Drive storage is full" | Free up space in the uploader's Google storage, or use a shared drive (step 24). |
| "Google sign-in needed" partway through | A Google sign-in lasts about an hour. Press **Sign in again**; the uploads carry on. |
| "You're offline" or "Can't reach Google Drive" | Reconnect and press **Retry**. The upload continues from where it stopped. |

Checked against Google's documentation (October 2026): Google Picker web guide and reference (`setAppId` is required for the `drive.file` scope; API key website restriction must include `docs.google.com`), Google Identity Services token model and error handling, Drive resumable uploads, Drive API scopes (`drive.file` is non-sensitive), Workspace guides for enabling APIs, credentials and the consent screen, and Google Cloud Help on Audience (Testing: up to 100 test users, 7-day authorisations) and Clients (origin rules).
