# D365 EnvRadar - Privacy Policy

Last updated: 21 December 2026

D365 EnvRadar is a browser extension that shows which Power Platform or Dynamics 365 environment you are in.

## What data we collect

None. The extension does not collect, sell, share or send any personal data or browsing data to the developer or to anyone else. Nothing leaves your browser.

The extension does handle two kinds of data on your own computer, only so its features can work:

- Web history: the address (URL) and title of pages you open on make.powerapps.com, make.powerautomate.com and *.dynamics.com, to match them to your environments, colour the page and add the environment name to the tab title.
- Website content: on a Dynamics form, the field names, labels and choice values, the ID of the open record, the form's audit history and script list, and a screenshot of the tab, only when you start a Bug report.

## What is saved on your computer

The extension saves your settings (the list of environments you add, their names, colours and options) in your own browser profile, using Chrome's extension storage. This data stays on your computer. It is removed when you remove the extension.

If "Remember recent records" is on (it is on by default), the extension also saves, for each environment, the last 5 Dynamics records you opened: the table name, the record ID and the record's main name (for example a case title), plus the time. This list stays in your browser profile, is never sent anywhere, and can be deleted any time with Clear recent records in Settings. Turning the feature off stops it saving new entries.

## What the extension reads

On make.powerapps.com, make.powerautomate.com and *.dynamics.com pages, the extension reads the page address and, in Dynamics apps, which record or list is open. This is used only to colour the page, change the tab title and build links. It is processed in your browser and is never sent anywhere.

When you click one of the form options in Dev Tools (field names, field list, choice values or Power View), the extension reads the field names, labels and choice values of the form you have open. The field list and choice values are kept only in your browser's temporary session storage so the new tab can show them. They are cleared when you close the browser and are never sent anywhere. Power View changes only what is shown on your screen. It does not save anything to Dynamics.

When you turn on Field history, or open the Script map, the extension asks your own Dynamics environment (the same address as the page you have open, using your own sign-in) for that record's audit history or that form's definition. These are read-only requests. The answer is shown on your screen or in a new tab and is kept only in memory or in your browser's temporary session storage. It is never sent to the developer or to anyone else. You need the audit-read permission in Dynamics for Field history.

When you start a Bug report, the extension takes a screenshot of the tab and collects details a tester usually adds (environment name, page address, table, record ID, form, Dynamics version, your security roles, browser, screen size). They are shown on a report page in your browser and kept only in temporary session storage. They leave your browser only if you copy them yourself and paste them somewhere, for example into your own work-tracking board. The extension does not collect your name.

## Network use

The extension sends nothing to the developer or to any third party. Its only network requests are the read-only requests to your own Dynamics environment described above (Field history and Script map), made only when you use those options. It has no analytics, no tracking, no advertising and no remote code. All code is inside the package you install.

The Report issue link opens this project's GitHub Issues page in a new tab. Nothing is sent from the extension; anything you write there is up to you, and please do not paste environment addresses, record IDs or customer data.

## Permissions

- storage: to save your settings in your browser.
- activeTab: to read the address of the current tab and take the bug report screenshot when you click the toolbar icon or press Alt+Shift+B.
- sidePanel: to show the same toolbar tools in the browser side panel when you open it. The panel reads the same page details as the popup and sends nothing anywhere.
- Access to make.powerapps.com, make.powerautomate.com and *.dynamics.com: to colour the page, label the tab and add the buttons.

## Limited Use

The use of information received from Chrome APIs and from the pages you visit will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements. The data above is used only to provide the extension's single purpose: showing which environment you are in and helping you move between environments. It is not transferred to anyone, not used for advertising, not used to judge creditworthiness, and no person reads it.

## Children

The extension is a work tool and is not directed at children.

## Changes

If this policy changes, the new version will be posted at this address with a new date.

## Contact

Jivesh Batra - jivesh.batra@gmail.com
