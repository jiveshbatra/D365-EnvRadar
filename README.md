# D365 EnvRadar

Always know where you are.

A Chrome / Edge extension that shows you which Power Platform or Dynamics 365 environment you are in, and helps you move between them.

## Easy setup (new users)

After install a **Welcome** page opens with three ways to start. You can use any one of them:

1. **Just browse.** Open any Dynamics 365 app or maker portal page. A card in the bottom-right corner offers to add the environment. The name, colour and production flag are guessed from the address (dev, sit, uat, preprod, prod and so on). If the CRM app belongs to a maker environment you already added, it is linked automatically.
2. **Paste your links.** Paste bookmarks or a team email. Every environment in the text is found and named.
3. **Use your team's file.** Open a settings file a colleague exported.

The toolbar popup also shows **Add environment** when the open tab is not set up yet. You can turn the card off under Settings > Features > "Offer to add new environments".

## What it does

All of these can be turned on or off in Settings.

- Colours the top bar of the maker portal and the Dynamics app, and shows the environment name in the bar and in the tab title.
- Puts the environment name in front of the tab title, for example `[SIT] Solutions`.
- Adds a **Switch env** button (or press Ctrl+Shift+E). It opens the same page in another environment in a new tab. In Dynamics apps that keep the address bar the same while you move between records, it reads which record or list is open.
- In environments marked **Production**, outlines Delete / Publish / Import / Deploy buttons in red and asks before they run. You can change the words.
- **Dev Tools** button (or Ctrl+Shift+Y; if your browser already uses that shortcut, use the button instead) on every page of a configured environment, and the same list in the toolbar popup:
  - *Record toolbox* (Dynamics app): copy the link, ID, table name, record name or Web API address of the open record, open its data as JSON, or open the record on its own in a new tab. This also works in the Customer Service workspace, where the address bar does not show the record. On a list it copies the list link and table name and can open the first 5 rows.
  - *This form* (on a record form): **Field names** shows the logical name next to every field on the form. Click a name to copy just that one, and click the tile again to hide the names. **Field list** opens a new tab with every field (label, logical name, type, required / hidden / read-only) that you can search and copy from. **Choice values** opens a new tab with the numbers and texts of every choice field on the form. **Power View** shows every hidden tab, section and field and unlocks read-only fields, on screen only, and keeps you on the form tab you were on. Nothing is saved, and refreshing the page puts the form back. **Field history** (click the tile, then hover a field) shows who last changed that field, when, and the old and new value, read from the record's audit log in your own environment (needs audit-read permission and auditing turned on). **Script map** opens a new tab listing every script file and function the form runs, grouped by event (On load, On change, On save).
  - *Bug report* (every page): builds a ready-to-paste bug report for testers with a screenshot, steps, expected and actual result, severity and priority, and the details a tester usually needs (environment, link, table, record ID, form, version, roles, browser). Copy it into Azure DevOps or any board. For an automatic screenshot use the toolbar icon or press **Alt+Shift+B**; from the page button you can paste or capture the screenshot on the report page.
  - *Admin quick links* for the current environment: plug-in trace logs, system jobs, audit logs, who-am-I, advanced settings, classic solutions, processes, security roles, users, plus maker solutions, connections, cloud flows and the Power Platform admin centre page.
- **Banner** (optional, per environment, in Settings): a thin strip along the bottom of every page with the environment name, in its colour. Handy on Production. It never blocks clicks.
- **Ticket note** (Testing section of Dev Tools, the popup and the side panel): one click copies a short note to paste into a ticket or test result: environment, record name, table, record ID, link and time. Built on your own screen and copied to your clipboard only.
- **Recent records**: the last 5 records you opened in each environment (table, ID and the record's name). Click one to open it again, or click a coloured dot to try the same record ID in another environment. Turn it off or clear it in Settings.
- **Toolbar icon opens the side panel** (optional, in Settings): the icon opens the side panel instead of the small popup.
- The toolbar icon opens a quick list of links for every environment. **Full launcher** opens the full page, and Chrome can open it as a pinned tab when it starts.

## Install

From the Chrome Web Store: open the extension page and click **Add to Chrome**.

Manually (for testing):

1. Unzip the folder somewhere it will stay, for example `Documents\envradar`.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder.
4. The Welcome page opens. Follow it, or open Settings and add your environments by hand.

## Add an environment by hand

In Settings, click **+ Add environment**, give it a name and colour, then paste any link from that environment into **Fill from link**. A maker portal link fills the environment ID, and a Dynamics link fills the CRM address and app ID. Do this once with each kind of link, then click **Save**.

## Privacy

Settings, and the short list of recent records (table, record ID and record name, 5 per environment), are kept in this browser profile only. The extension sends nothing to the developer or anyone else and has no tracking. Its only network calls are read-only requests to your own Dynamics environment, made when you use Field history or Script map. It runs only on make.powerapps.com, make.powerautomate.com and *.dynamics.com, and changes a page only when its address matches an environment you added.

### Permissions explained

- **storage**: saves your environment list and settings in this browser profile.
- **activeTab**: lets the toolbar popup read the address of the tab you are looking at, and take the bug report screenshot, only when you click the icon or press Alt+Shift+B.
- **sidePanel**: lets you open the same tools in the browser's side panel, which stays open while you work. It only shows when you choose it.
- **Page access to make.powerapps.com, make.powerautomate.com and *.dynamics.com**: needed to colour the page, change the tab title and add the buttons. The page address and the record or list that is open are read; form details are read only when you use the form options. Nothing leaves your browser except the read-only requests to your own environment described above.

## Report a problem

Use **Report issue** in the toolbar popup (next to Settings) to open the GitHub Issues page. Please do not paste environment addresses, record IDs or customer data.

## Uninstall

Remove the extension from `chrome://extensions`. This deletes all saved settings.

## Author

Built by Jivesh Batra.
