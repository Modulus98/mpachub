# Setup guide, part 3: the club map (Google Maps and your own campus map)

The Hub keeps a list of venues (campus rooms and outside places). Planners pick one in the idea, event and meeting forms, and the event or meeting page shows the venue with **Open in Google Maps** and **Directions**. Those two buttons work straight away.

With a Google Maps key, the Hub also draws the **club map**: the club's own map on Google Maps, in the club's colours, with the Hub's pins for every venue, filters (*All*, *On campus*, *Outside*) and a details panel with the venue's tips and directions. It shows on the **Venues** page, and on every event and meeting held at a saved venue. Advisors place a venue's pin by clicking the map.

The club map uses Google's **Maps JavaScript API**. The **Maps Embed API** is the fallback: if Google refuses the key for the club map, events and meetings show Google's embedded map instead. Turn both on for the same key.

Nothing in `index.html` needs editing: the key goes into **Club settings → Google Maps**.

**You need:** the Google account that owns the Firebase project **mpachub**, the Hub's web address (for example `https://mpac-hub.vercel.app`) and about 10 minutes.

## A. Turn on the two Maps APIs

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and choose the project **mpachub** at the top.
2. Menu (☰) → **APIs & Services** → **Library**. Search for **Maps JavaScript API**, open it and press **Enable**. Do the same for **Maps Embed API**.
3. If Google asks you to link a billing account, follow its steps. Check Google's **Maps Platform pricing** page first: the Maps JavaScript API counts each map loaded against a free monthly amount and charges beyond it. A club Hub loads few maps, but look at the current numbers before you agree. You can also set a budget alert under **Billing → Budgets & alerts**.

## B. Make a key just for maps

4. **APIs & Services** → **Credentials** → **Create credentials** → **API key**. Copy it (it starts with `AIza`).
5. Press **Edit API key** (or the key's name):
   - **Application restrictions:** **Websites**. Add `https://mpac-hub.vercel.app/*` (your Hub's address, with `/*` at the end). Add a second line for any other address the Hub uses.
   - **API restrictions:** **Restrict key** → tick **Maps JavaScript API** and **Maps Embed API** only.
   - **Save.** Changes can take a few minutes to work.

Use a separate key from the Google Drive key, so each one is limited to its own APIs. If you already made a Maps key for the embedded map, edit that key: add **Maps JavaScript API** to its API restrictions (step 5) after enabling it (step 2).

## C. Enter it in the Hub

6. Sign in as an Advisor → **Club settings** → **Google Maps**.
7. Paste the key and press **Save Maps key**. The card shows **Set up**. If you changed an existing key, reload the page.

The key is not a password: Google only accepts it from the Hub's web address. Only the Advisors can change it, and only signed-in committee members and Advisors can read it.

## D. Add the venues and their pins

8. Advisor menu → **Venues** → **Add venue**. Give each one a name, campus or outside, the building and room, capacity, and tips for planners (for example "Book through Student Affairs a week ahead").
9. **Place the pin:** in the venue form, zoom the map in and **click where the venue is**; click again to move it. The other venues show faintly so you can line them up. You can also paste a Google Maps link to the place or its coordinates (like `5.2766, 100.4380`) into **Map pin**. Short links (`maps.app.goo.gl`) can't be read: open the link on a computer and copy the full address from the browser bar. Without a pin, the venue is found by its address and isn't drawn on the club map.
10. Open **Venues**: the club map shows every pinned venue. Tap a pin for its details, or press **Show** on a venue in the list.

## E. Your own campus map (no Google needed)

For rooms on campus you can use the college's own map instead of Google's: a picture of the campus map or a floor plan.

11. **Venues** → **Campus maps** → **Add campus map**. Give it a name (for example *Campus*, or *Block B, level 2*) and choose a picture: a photo, a screenshot or an image file, or a PDF (its first page is used). The Hub makes it smaller to fit (up to 2000 pixels across) and shows a preview. Press **Add campus map**. You can add up to 6; each gets a tab, and **Move up** sets which one opens first.
12. Edit each campus venue: under **Place it on the campus map**, choose the tab and **click where the room is** (zoom in with **+** on a detailed floor plan). A room placed on the campus map needs no Google pin or address; add one only if you want the **Directions** button.
13. Open **Venues**: the club map now opens **On campus** with your picture and its pins; **Outside** shows Google Maps for outside places. Events and meetings at a campus venue show the picture with that venue's pin.

The pictures are kept in the Hub (Firestore), read by committee members and Advisors only, and downloaded only when a page shows them. They aren't in the backup file, so keep the original files. To change a picture, edit the campus map and choose a new one; if the new picture is laid out differently, move the pins afterwards. Removing a campus map takes its pins off the venues (the Hub lists them for you to place again).

## F. If something goes wrong

| What you see | What to do |
|---|---|
| A sketch with a note "Demo sketch" | You're in demo mode (`?demo`). Demo mode never contacts Google. |
| "Google refused the Maps key for the club map" on the Venues page or in Club settings, and events show the plain embedded map | The **Maps JavaScript API** isn't enabled (step 2) or isn't ticked in the key's API restrictions (step 5). Fix it, wait a few minutes and reload. |
| The map is dark with "For development purposes only", or "This page can't load Google Maps correctly" | Billing isn't set up on the project (step 3). |
| "RefererNotAllowedMapError" (in the browser console) or a grey map | The Hub's address isn't listed exactly under Websites (step 5). Include `https://` and `/*`. |
| "Google Maps Platform rejected your request" inside an event's map | The **Maps Embed API** isn't enabled or isn't ticked (steps 2 and 5). |
| A venue is in the wrong place | Edit the venue and click the right spot on the map (step 9). |
| No map at all, only the buttons | No key saved yet, the venue has no pin and no address, or the event's venue isn't from the venue list. |
| "That picture couldn't be opened" when adding a campus map | The file isn't a picture the browser can read (for example an iPhone HEIC photo). Save it as JPG or PNG first. |
| "Too much detail to fit the Hub" | Crop the picture to the part the club uses and try again. |
| "Couldn't load the PDF reader" | The PDF reader loads from cdnjs the first time; check the connection, or use a JPG or PNG of the map. |
| A campus venue isn't on the campus map | Edit it and click where it is on the picture (step 12). Advisors see the list of campus venues not placed yet under the club map. |
