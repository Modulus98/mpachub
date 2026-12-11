/* =====================================================================
   MPAC HUB — CONFIGURATION  (edit this block only)
   ---------------------------------------------------------------------
   Paste the web app config from Firebase Console → Project settings →
   General → Your apps → (web app) → SDK setup and configuration → Config.
   While apiKey still starts with "PASTE", the Hub runs in DEMO MODE:
   sample data, persona picker, nothing is saved.
   Web API keys are not secrets — Firestore rules are the real lock.
   ===================================================================== */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCVqHBecKF-O3jsEHA5tbk48n5X2iE3tso",
  authDomain: "mpachub.firebaseapp.com",
  projectId: "mpachub",
  storageBucket: "mpachub.firebasestorage.app",
  messagingSenderId: "1074598403224",
  appId: "1:1074598403224:web:90d0df661b4718892e44ed",
  measurementId: "G-61E25MLJ1E"
};
const FIREBASE_SDK_VERSION = "10.14.1";

// Advisors (Admins). Signing in with one of these emails, once verified, makes that account an
// Admin automatically. Keep this list the same as ADMIN_EMAILS in firestore.rules.
const ADMIN_EMAILS = ["boon-keong.teow@vitrox.com", "hoong-yang.teoh@vitrox.com"];
const ADMIN_NAMES = { "boon-keong.teow@vitrox.com": "Teow Boon Keong", "hoong-yang.teoh@vitrox.com": "Teoh Hoong Yang" };

// Google Drive upload for photos and videos (optional; setup guide, Part 2).
// An Advisor enters these three values in the Hub (Club settings → Google Drive), so you don't need
// to edit them here. Values here are only a fallback when Club settings has none; leave them as PASTE_….
const GOOGLE_CLIENT_ID = "PASTE_OAUTH_CLIENT_ID.apps.googleusercontent.com";
const GOOGLE_API_KEY = "PASTE_PICKER_API_KEY";
const GOOGLE_APP_ID = "PASTE_PROJECT_NUMBER";
const CLUB_NAME = "Music & Performing Arts Club";
const CLUB_SHORT = "MPAC";
const COLLEGE_NAME = "ViTrox College";
// Registered address (Constitution Art. 2.1) — printed on notices of meeting.
const CLUB_ADDRESS = ["746, Persiaran Cassia Selatan 3,", "Batu Kawan Industrial Park,", "14110 Bandar Cassia,", "Pulau Pinang"];
// Official Student Affairs templates and the club constitution. These are only the
// starting values: the Advisor can change them in the Hub (Club settings) each term.
const DEFAULT_LINKS = {
  report: "https://docs.google.com/document/d/1UXUjDJKZ2OMRxY72DYS_nSVWAKvfcbEMUiLt1QgYcsk/edit?usp=sharing",
  proposal: "https://docs.google.com/document/d/1AspisMlGwYfKBYewehhoM8d93W7pyxY7PDQ0HJKfR1E/edit?usp=sharing",
  minutes: "https://drive.google.com/file/d/1AqAnpcYkevetqihABmfdb73KlKph4VYY/view?usp=sharing",
  notice: "https://drive.google.com/file/d/1ttGrtNDvJG2wVb2TTb1Ab4DMN_mgwlgj/view?usp=sharing",
  noticeAgm: "https://drive.google.com/file/d/1oVJloquL3FHf3R4ToyLPD1_qPBJtrs1h/view?usp=sharing",
  constitutionUrl: "https://docs.google.com/document/d/17f6cN35XF0I9zPxJ1tbGWyLyctZ90pCl/edit?usp=sharing&ouid=116724299180445802301&rtpof=true&sd=true",   // updated constitution (Event Coordinator Exco)
  constitutionLabel: ""
};
/* ===================================================================== */
