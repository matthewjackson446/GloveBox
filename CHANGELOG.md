# Changelog

## Unreleased

- **Import from LubeLogger:** moving across? On a vehicle's page, **Import** takes the CSV files LubeLogger exports for that vehicle (Service, Repair, Upgrade, Odometer and Tax) and adds them to its service history and mileage log.
  - **Preview first:** you see what will come in before anything is saved.
  - **Works out the details:** it reads LubeLogger's dates and prices whichever way round its server wrote them (UK or US style, £ or $), converts kilometres if you need, and keeps notes, tags and extra fields. An extra field named Garage, Shop or Vendor becomes the garage.
  - **Safe to repeat:** importing the same file twice won't add anything twice.
  - **Not imported:** fuel, supplies, planner and equipment. LubeLogger can't export reminders, but your MOT and tax dates come from DVLA anyway.
- **Road tax in service history:** a new **Road tax** type for history entries, counted under Road tax on the Costs page.
- **Photo gallery:** each vehicle now has a **Photos** section. Add several photos at once (they're shrunk before uploading), pick the **default** one shown on the dashboard and the sale pack, and **Delete** photos for good. Deleting the default hands over to the newest other photo, and with none left the vehicle goes back to its stock photo or outline. Photos no longer appear in Documents, and any photo already there can be moved across with **Move to photos**. This replaces **Remove photo**, which only unset the photo and left it behind in the documents. Gallery photos can be attached to the sale pack.
- **Fix:** after deleting a photo and adding another, the old one could still show for up to a day, because the new photo could reuse its address. Photos are now checked each time they're shown.
- **Phone layout:** the Documents list uses icon buttons on phones, so file names aren't cut short. **Needs attention** shows the due date rather than the vehicle's name, which the number plate already gives.

## v0.7.0

- **Vehicle pictures:** every vehicle now has a picture on the dashboard and its page.
  - **Your own photo:** tap **Add a photo** on the vehicle page, or **Use as photo** on any photo in its documents. Big phone photos are shrunk before uploading. It's also on the front of the sale pack.
  - **Stock photo:** if you haven't added one, Glovebox shows a stock photo of the model for over 100 popular cars, vans and motorbikes, credited to its photographer. They come with the app, so nothing is looked up online. If it's the wrong model, **Hide it**.
  - **Outline:** otherwise there's a car, van or motorbike outline in the vehicle's colour.
- **Log it:** a due service now has a **Log it** button (on the dashboard and the vehicle page). It opens the service history form already filled in with today's date, the current mileage, your usual garage and the expected cost, and moves the next service on in the same step. The next date and mileage keep the interval the vehicle was already on (e.g. every 12 months or 10,000 miles) and follow along if you change the service's date or mileage. Untick it to just log the work.

## v0.6.0

- **Driver renewals:** a new **Drivers** page (in the header on wider screens, and linked from the dashboard) for renewals that belong to a person rather than a vehicle. It covers licence photocards (10 years), licences at 70+ (3 years), Driver CPC (5 years), tachograph cards (5 years), D4 medicals and your own items. **Renew** rolls an item on by its usual period. They appear in **Needs attention**, the 90-day list and a Drivers section on the dashboard, and in reminders and the calendar feed. People are private to the account that adds them.
- **Fix:** the **Needs attention** list no longer runs off the side of narrow phone screens when an item has a long line.
- **Security:** updated the web framework (SvelteKit 2 → 3) to fix several issues, including an open redirect and a cookie-parsing flaw. Nothing changes for you: sign-in, saved emergency cards and your data carry over as they are.

## v0.5.0

- **Emergency cards work with no signal:** while you're signed in and online, every vehicle's emergency card is saved on your phone. If there's no signal (or it's too weak to load within a few seconds), the saved copy opens instead, and the card says when it was saved. Saved cards are deleted when you sign out. Needs HTTPS.
- **New Emergency cards page** (`/emergency`) listing every vehicle's card. It's a shortcut on the home-screen icon, and it's what opens if you start Glovebox with no signal.
- **Clean air zones and road tax band:** each vehicle page shows whether London's ULEZ and the UK's Clean Air and Low Emission Zones are likely to charge it (Euro 4 petrol, Euro 6 diesel), and its road tax (VED) band: by engine size before March 2001, CO₂ band A–M until March 2017, then the standard rate, including when the expensive car supplement ends. Historic vehicles are recognised. DVLA usually leaves out the Euro status, so the clean air check is an estimate from the fuel and first registration date when it's missing, and says so. There are links to TfL, GOV.UK's zone checker and the current tax rates.
- **New vehicle details:** first registration month, CO₂, Euro status and type (car, van or motorcycle). They're filled in from DVLA where it can be, and editable from your V5C.
- **Sale pack (PDF):** a **Sale pack** button on each vehicle page makes a PDF of its history for a buyer. It covers the vehicle's details and summary, mileage history (with any reading lower than the one before flagged), service and repair history (job notes and costs are optional), MOT history from the DVSA with what happened to the latest advisories, and an optional note from you. Pick which documents to attach: PDFs and JPG/PNG photos go in at the end with an index. Receipts linked to jobs are ticked by default; your V5C and insurance documents aren't. Policy numbers, key codes, finance and contacts are never included.
- **Security:** updated the email library (nodemailer 7 → 10) to fix a number of high-severity issues in address parsing and SMTP handling. Your email settings work the same as before.

## v0.4.0

- **Needs attention:** the dashboard now opens with everything that’s overdue or due within 30 days (or 1,000 miles) across all your vehicles, each with a one-tap **Renew** or **Update** button.
- **Progress bars** on each renewal show how far through its year, policy or service interval you are (by date or mileage, whichever is further along). Service intervals start from your last logged service.
- **Phone layout fixes:** the dashboard and header no longer run off the side of narrow screens; **Sign out** becomes an icon on phones.
- **MOT advisories to-do list:** advisories and minor defects from the latest MOT become a checklist on the vehicle page. Tick each one off as **Fixed** or **Ignore** it, and anything flagged at earlier MOTs too is highlighted. Without DVSA keys you can add advisories by hand. Ticked-off items stay ticked off when the MOT history refreshes, and a new MOT replaces the list.
- **MOT reminders list your open advisories**, so the 30-day reminder is a nudge to get them sorted before the test. The MOT card and the dashboard show how many are still open.

## v0.3.0

- **ARM64 images:** Glovebox now runs on Raspberry Pi 4/5, Apple Silicon and other ARM64 machines as well as x86-64. The same tags (`latest`, `edge`, version numbers) work on both.
- **Two-factor sign-in (TOTP):** turn it on under **Settings → Two-factor sign-in** and scan the QR code with any authenticator app. Includes 10 single-use recovery codes, protection against code reuse, a 5-attempt limit, and an admin reset in **Settings → Users** for lost phones.
- **Backup download:** admins can download a ZIP of the database and all uploaded documents from **Settings → Server → Backup**, with restore instructions inside.
- **Light / dark mode toggle** in the header: match device, light or dark (remembered per browser).

## v0.2.0

- **Now in Unraid Community Apps:** search “Glovebox” in the Apps tab. Support thread: https://forums.unraid.net/topic/201296-support-glovebox-self-hosted-vehicle-tracker-mot-tax-insurance-servicing-reminders/
- **Running costs:** a new Costs page shows each year’s spend by vehicle and category, built from service history, renewal costs (including past renewals) and finance payments.
- **Archive vehicles** you no longer have, from the vehicle’s Edit page. They leave the dashboard, reminders, calendar and nightly DVLA/DVSA checks but keep their history and documents, and can be restored.

## v0.1.0 (first release)

Glovebox keeps track of your vehicles' renewals and paperwork, and reminds you before anything runs out.

### Vehicles and renewals
- Track MOT, road tax, insurance, servicing (by date or mileage), breakdown cover, warranty, finance and anything else, colour-coded by when it's due.
- Store providers, policy and membership numbers, claims lines, premiums and excesses.
- **Renew** an insurance, breakdown, warranty or tax item to roll it on a year, keeping a price history so you can compare premiums.
- **Emergency card** for the roadside: one-tap 999, breakdown and claims lines, policy numbers, VIN, locking wheel nut code and your emergency contacts.

### History and documents
- Service history with costs, garage and mileage, and spending over the last 12 months and all time.
- Mileage log combining your updates, services and MOT readings, with an annual average and an estimated date for mileage-based services.
- Upload PDFs and photos (V5C, certificates, receipts) and attach them to a renewal or a job.

### Reminders
- A daily digest by **email, ntfy, Gotify, Discord or webhook**. Each user picks their own lead times (60/30/14/7/3/1 days, and overdue) and channels.
- No repeat reminders; renewing an item starts its reminders again.
- A private **calendar link** for Google, Apple or Outlook Calendar.

### DVLA and DVSA (optional, bring your own free keys)
- Look up a registration to fill in the vehicle's details.
- Nightly refresh of tax and MOT dates, tax/SORN status and MOT history with advisories.
- Step-by-step instructions in the app for getting your own keys.

### Self-hosting
- One container with a single SQLite database and uploads in `/config`.
- Multi-user, with per-vehicle sharing (owner, can edit, can view).
- Unraid template with `PUID`/`PGID`/`UMASK`/`TZ`, and optional `SMTP_*` variables.
- Works on plain `http://<lan-ip>` and behind a reverse proxy over HTTPS.
