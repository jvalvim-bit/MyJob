<div align="center">

<img src="app/icone.png" alt="Painel de Vagas mascot" width="96" />

# Painel de Vagas

**A Windows app that finds jobs, tailors your résumé and applies for you.<br>You only step in for the human parts.**

![Platform](https://img.shields.io/badge/platform-Windows-3f7f74?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-41-47848F?style=flat-square&logo=electron&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-core-2EAD33?style=flat-square)
![Frontend](https://img.shields.io/badge/frontend-vanilla%20JS-f7df1e?style=flat-square&logo=javascript&logoColor=black)
![Tests](https://img.shields.io/badge/tests-77-3f7f74?style=flat-square)

<img src="docs/images/applications.png" alt="Applications screen: sent applications by day, with the current stage of each one" width="900" />

</div>

## About

Applying for entry-level jobs in Brazil means repeating the same form on several job boards, every day. **Painel de Vagas** ("Jobs Dashboard") does the repetitive part: it searches five job boards, discards what doesn't fit, builds a résumé for each type of job, fills in the forms and tracks every application.

Passwords, captchas, documents and final decisions stay with the person. When the robot reaches one of those, it stops and asks.

The interface is in Brazilian Portuguese, since it targets Brazilian job boards: **InfoJobs, Gupy, Vagas.com, BNE and Trabalha Brasil**.

> All people, companies and jobs in the screenshots are fictional.

## Features

- **Search across five job boards**, by city, by state or nationwide, on demand or every few hours.
- **Filtering with a reason.** Each job gets a score from 0 to 100. Discarded jobs show why: too old, outside the region, below the minimum salary, not a formal (CLT) contract.
- **Automatic applications** in a Chrome with no window. One only opens when a step needs you.
- **Questions answered once.** Employer questions appear in the app with suggested answers taken from your own résumé. Approved answers are reused in later applications.
- **One résumé per job type**, with a live preview and PDF output. It rearranges what you wrote and never invents experience.
- **Résumé check.** Rule-based analysis of the generated résumé or of your own PDF or Word file, done entirely offline.
- **Application tracking that updates itself.** Every hour the app reads your applications on Gupy and InfoJobs, updates the stage of each one and sends a Windows notification when something changes.
- **Runs in the background** from the system tray, with Windows notifications and a daily sending limit.

## Screenshots

### Pick the jobs worth applying to

Choose the areas you want, uncheck what you don't, and start. A job you skip doesn't come back.

<img src="docs/images/jobs.png" alt="Jobs screen: area filters and a list of jobs with salary, date, site and match score" width="900" />

### See how far each application got

The stage comes from the job board itself. If a company is waiting for you to take a test, the row says so and links to it.

<img src="docs/images/stages.png" alt="Applications with a response: one waiting for a test, one under review and one at the interview stage" width="900" />

### Answer the employer's questions without leaving the app

<img src="docs/images/questions.png" alt="Question card with suggested answers taken from the résumé" width="900" />

### Build and check your résumé

| Builder with live preview | Résumé check |
|---|---|
| <img src="docs/images/resume-builder.png" alt="Résumé builder with a live preview beside the form" /> | <img src="docs/images/resume-check.png" alt="Résumé check with a score and a list of verified items" /> |

### Connect accounts and choose where to search

| Accounts | Settings |
|---|---|
| <img src="docs/images/accounts.png" alt="Accounts screen listing the five connected job boards" /> | <img src="docs/images/settings.png" alt="Settings screen with search by city, by state or nationwide" /> |

## How it works

```mermaid
flowchart TB
  Search["Search public job pages"] --> Filter["Filter and score"]
  Filter --> You{"You approve"}
  You --> Robot["Robot applies in Chrome"]
  Resume["Résumé for that job type"] --> Robot
  Robot -->|"password, captcha, question"| Ask["Asks you"]
  Ask -->|"you answer"| Robot
  Robot -->|"site confirms"| Track["Sent and tracked"]
```

Some decisions behind it:

- **No local server.** The window talks to the app through a private Electron protocol (`painel://`), so no network port is opened. The renderer runs sandboxed, with context isolation and no Node.js access.
- **"Sent" means confirmed.** An application is only marked as sent when the site itself shows a confirmation, or when you confirm it yourself.
- **Your login stays in the browser.** You sign in through a regular Chrome window with its own profile. The app never asks for, types or stores your passwords.
- **Out of the way.** The robot works in headless Chrome. If it reaches a captcha or a document field, it restarts that application in a regular window and reuses the answers you already gave. BNE doesn't accept headless Chrome, so there a small PowerShell/C# helper keeps the window hidden and off the taskbar.
- **Stages are read, never guessed.** If two applications look the same, the app leaves both alone. A stage only moves forward, and one you set by hand is not moved back.
- **Crash-safe storage.** Data lives in local JSON files, written to a temporary file and then renamed.
- **No framework, no build step.** The interface is plain HTML, CSS and JavaScript.

## Privacy and limits

| The robot does | The robot never does |
|---|---|
| Reads public job pages, with pauses between requests | Types passwords, ID numbers or other sensitive data |
| Fills in forms with the profile and answers you provided | Solves or bypasses captchas |
| Stops searching a site that refuses access | Clicks on paid plans or upgrades |
| Respects a daily limit (25 by default) | Makes up experience or answers |
| Reads your applications page to update stages | Withdraws an application or takes a test for you |

Your profile, résumé and history stay on your computer, in the `dados/` folder, which Git ignores. A search sends only job titles and places to the job boards. Your details and résumé leave the computer only when you apply, and they go to that job's site.

Job boards have their own terms of use, and some restrict automation. Check them before using the app with your account. This is a personal project, not affiliated with any of the sites mentioned.

## Running it

You need Windows 10 or 11, [Node.js 20 or later](https://nodejs.org) and Google Chrome.

```bash
git clone https://github.com/jvalvim-bit/robo-de-vagas.git
cd robo-de-vagas
npm install
npm start
```

Or double-click `iniciar.bat`, which installs what is missing and opens the app.

On first use, fill in **Meus dados** (your details) and **Currículo** (résumé), then sign in to the job boards under **Contas** (accounts). Sending stays blocked until your details and résumé are filled in. The search starts in São Luís, MA; change the region under **Ajustes** (settings).

## Tests

```bash
npm test
```

The 77 tests cover filtering, résumé generation and reading, application stages, the app's routes, and the robot itself, which runs in a real Chrome against fake job pages. No real application is ever sent. Google Chrome must be installed.

## Project structure

```text
app/       Electron main process: window, tray, notifications
public/    Interface: HTML, CSS and JavaScript
src/       Search, filters, résumé, form filling, stages and the robot
modelo/    Blank profile and résumé used on first run
teste/     Automated tests
docs/      Images for this page
```

The code, comments and file names are in Portuguese.

**Built with** Electron, Node.js, Playwright, Cheerio and PDF.js.

## License

All rights reserved. This repository is public as a portfolio project: feel free to read the code, but see [LICENSE](LICENSE) before reusing any of it. The Inter and Fraunces fonts are under the [SIL Open Font License](public/licenses).

## Author

**Victor A.** · São Luís, Maranhão, Brazil · [@jvalvim-bit](https://github.com/jvalvim-bit)
