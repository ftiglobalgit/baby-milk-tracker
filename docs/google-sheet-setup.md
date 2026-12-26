# Set up Google Sheet sync (about 5 minutes, once)

The app stores everything on the phone and syncs with **your own Google Sheet** through a small script.
No Google Cloud project or sign-in in the app is needed. Every phone that uses the same link and password sees the same data.

## 1. Create the Sheet and add the script

1. On a computer, go to [sheets.new](https://sheets.new) and name the sheet, for example **Bo - nhật ký**.
2. Menu **Extensions > Apps Script**.
3. Delete the sample code, then paste everything from [`apps-script/Code.gs`](../apps-script/Code.gs).
4. On the line `const SECRET = 'change-me';` replace `change-me` with your own password (letters and numbers only).
5. Click **Save** (disk icon).

## 2. Publish it as a web app

1. Click **Deploy > New deployment**.
2. Click the gear next to "Select type" and pick **Web app**.
3. Set **Execute as: Me** first, then **Who has access: Anyone**. (With "Execute as: User accessing the web app", the "Anyone" option is hidden and the app fails with HTTP 401.)
4. Click **Deploy**, then **Authorize access**, pick your Google account.
   Google shows "Google hasn't verified this app": click **Advanced > Go to (project name) (unsafe)** > **Allow**.
   This is your own script, running in your own account.
5. Copy the **Web app URL** (it ends with `/exec`).

## 3. Connect each phone

In the app: **Settings > Google Sheet sync**, paste the Web app URL and the password, then tap **Save and sync**.
Do the same on your partner's phone.

The app syncs when it opens, a moment after each change, and when you tap **Sync** on the Day screen.
Without internet it keeps working and sends the changes next time.

## 4. iPhone (or any browser)

Open the same **Web app URL** in Safari, enter the password once, then tap **Share > Add to Home Screen**.
It opens like an app with the same screens (Day, Progress, Settings, English / Tiếng Việt) and works on the same Sheet data
as the Android app. It needs internet. Nothing to install, no App Store, nothing to renew.

## 5. Import the old Keep notes

For each Keep note (one per month): open it in Keep, tap **⋮ > Send > BoSip**, check the preview, tap **Import**.
(Or copy the note text and paste it into **Settings > Import from Google Keep**.)
The entries go to the Sheet, into one tab per month named `month_year`, for example `12_2026`.
Importing the same note again does not create duplicates.

What the importer understands:

| In the note | Becomes |
| --- | --- |
| `1/12` or `20/08/2026` | start of a day (no year = this year, or last year if the date is still ahead) |
| `2h40 20ml`, `3h 80`, `00h: 100`, `16h5 bỉm tắm + 80ml` | bottle feeding at that time |
| `6h30-7h30 80ml`, `15-16h 130ml` | bottle feeding over that period (start and end are both kept) |
| `3h53 ~110ml` | estimated amount, shown as "about 110 ml" and `~110` in the Sheet |
| `22h28 pha sữa` | time a bottle was prepared |
| `ti mẹ`, `ti mẹ trái`, `ti mẹ phải` | breastfeeding (no ml), with the side if written |
| `13h-15h30 ngủ` | sleep from 13:00 to 15:30 (an end before the start means the next morning) |
| `bỉm tè` | pee diaper |
| `bỉm ị`, `phọt`, `phọt cứt` | poop diaper (with `tè` on the same line it counts as both) |
| a line with only a number, like `130` | bottle feeding with no time, placed at 12:00 |

Lines it does not understand (for example `còn 280`), and `ăn dặm` lines, are listed in the preview and not imported.

## What the Sheet looks like

Each month tab (`12_2026`, `11_2026`, ...) has:

- **Columns A-G**: one row per entry (Date, Time, Type, ml, id, Updated, End). You can edit these by hand, or add a row
  (Date, Time, Type such as `sữa` / `ti mẹ trái` / `ti mẹ phải` / `bỉm tè` / `bỉm ị` / `bỉm tè + ị` / `ngủ`, ml for `sữa`,
  End = wake-up time for `ngủ` or end of a feeding period, `pha sữa` = bottle prepared). For an estimate type `~110` in the ml
  column: the script turns it into the number 110 displayed as `~110`, so SUM and other formulas still work.
  Leave **id** empty; it is filled in on the next sync.
  To delete an entry, delete it in the app (deleting rows in the Sheet also works).
- **Columns I-P**: totals per day (00:00 to 24:00): total ml, bottles, breastfeeds, hours of sleep (a sleep past midnight
  is split between the two days), pee, poop, and a note written in your Keep style, e.g. `2h40 20ml + bỉm tè`, `13h-15h30 ngủ`.
- A column chart of ml per day.

Solid food is in one tab of its own, **Ăn dặm**, for all months. It is created with the first meal and has one row per meal:
Date, Time, Món (`cháo` or `bột`), ml, Rau (g), Rau gì, Thịt (g), Thịt gì, Dầu/mỡ (`dầu` or `mỡ`), Dầu/mỡ gì, id, Updated.
You can edit rows or add them by hand here too; leave **id** empty. The ml in this tab are never added to the milk totals.
It needs the `Code.gs` that came with version 4.0.26: with an older script the Android app keeps meals on the phone and sends
them once the script is updated.

## Changing the script later

If you paste a new version of `Code.gs` (it now includes the web page, so it is one file), use **Deploy > Manage deployments > edit (pencil) > Version: New version > Deploy**,
so the URL stays the same.

### The web page updates itself

Since web version 3.7 the script loads the web page from this GitHub repo each time it is opened
(cached for 10 minutes), so new web versions appear without pasting `Code.gs` again. Deploying does not always ask
for the extra permission this needs, so once after pasting: pick **checkUpdate** in the function list next to
**Run**, click Run and allow access ("Connect to an external service"). The log should say `Web page source: GitHub`.
Settings > About in the web page also shows where the page came from.
If GitHub can't be reached, or a new page needs a newer `Code.gs`, the copy built into `Code.gs` is used.
You only need to paste `Code.gs` again when the Sheet logic itself changes. To turn this off, set
`AUTO_UPDATE = false` at the top of the page section in `Code.gs`.

### Notes on the data (since 4.0)

- A feeding's time is when the baby **finished** eating (parents log it afterwards, roughly).
- `pha sữa` rows: Time = when the bottle was made, End = when "baby started drinking" was ticked
  in the app. Usable 2h after making; once ticked, 1h after making (unticking gives the hour back).
- Sync quick check: the script keeps a revision number (Script properties, `rev`) that changes on every
  change from the apps and on hand edits in the Sheet (`onEdit`). A phone with nothing to upload that
  already has the latest revision gets "unchanged" without the whole Sheet being read.
