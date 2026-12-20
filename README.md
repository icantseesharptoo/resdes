# Design Desk

Exercises for a Research Design course. Students read a case, set the parameters of a study, and submit their design. The server scores it and accepts it if it reaches the threshold. Moodle opens the exercises and receives the grade through LTI 1.3.

The site also has a narrated demo lesson, "Video GenAI for STEM lessons", with a 3D speaker and seven questions: `/demo/`.

## What students do

| Method | What they set |
|---|---|
| Choose the method | design, key assumption, most useful check |
| Observational study with controls | which variables to control for in a causal diagram |
| Randomized experiment | sample size, share treated, significance level, estimator, who is compared |
| Cluster randomized trial | unit of randomization, clusters, people per cluster, analysis |
| Difference-in-differences | comparison group, periods before and after, checks, standard errors |
| Regression discontinuity | window, shape of the line, sorting, estimator |
| Instrumental variables | instrument, sample, estimator, for whom the result holds |
| Survey and sampling | sampling method, invitations, reminders, weights |
| Interview study | whom to interview, interviews per group, coders, when to stop |

There are 12 fixed cases and an unlimited number of random studies in computer science, economics and pedagogy. The cases are inspired by well-known studies, but their numbers are simplified for teaching.

A design gets 0 to 100 points from several criteria. The default threshold is 70. A serious mistake, such as very low power or a control group with a different trend, limits the score to 45, so such a design is never accepted. After each attempt, students see which criteria cost points. A good design is shown only when the study is accepted or the attempts are used up.

## Run it on your computer

You need Node.js 22.13 or newer.

```
npm install
npm start
```

Open http://localhost:3000. Without Moodle, the site works in practice mode, and nothing is graded. `npm test` runs the tests.

## Put it online

Moodle needs a public **https** address. GitHub Pages is not enough, because the site must receive launches and sign grades on a server.

### Cloudflare Workers (free plan)

You need a Cloudflare account with a verified email address.

```
npm install
npx wrangler login
npm run deploy
npx wrangler secret put REGISTRATION_KEY
```

The last command asks for a secret. Make up a long random one and keep a copy, because Cloudflare does not show it again. The registration address for Moodle is then `https://YOUR-SITE/lti/register/YOUR-SECRET`.

Cloudflare serves the static files. The exercises and grades run in one Durable Object with its own SQLite database, which stays when you deploy again. If a daily limit of the free plan is reached, requests fail until the next day (00:00 UTC). `npm run test:worker` runs the LTI tests on this version on your computer.

### A Node.js host, for example Railway

Any Node.js host with a permanent disk works. On Railway:

1. Create a project from this repository.
2. Add a volume to the service (for example at `/data`). The database, with all grades and the signing key, is stored there. Without a volume, every new deployment deletes it and the connection to Moodle breaks.
3. Create a public domain.
4. Open the deployment log and copy the line "Moodle registration address".

Run one copy of the service only, because the database is a single SQLite file.

### Settings

| Variable | Meaning |
|---|---|
| `PUBLIC_URL` | public address of the site; found automatically on Cloudflare and Railway |
| `REGISTRATION_KEY` | your own secret for the registration address; on a Node.js host it is created automatically if empty |
| `LTI_PLATFORMS` | platforms entered by hand, see below |
| `DB_FILE` | Node.js only: path of the database file; on Railway the volume is used automatically |
| `PORT` | Node.js only: default 3000 |

## Connect Moodle (once, by an administrator)

1. Go to **Site administration → Plugins → Activity modules → External tool → Manage tools**.
2. Paste the registration address into **Tool URL** and choose **Add LTI Advantage**.
3. Activate the new tool "Design Desk".

Keep the registration address private: anyone who has it can connect a platform.

### Without administrator rights, or by hand

A teacher can add the tool to one course, if the site allows it: in the course, open **More → LTI External tools → Add tool**. Choose LTI version 1.3 and these values:

| Moodle field | Value |
|---|---|
| Tool URL | `https://YOUR-SITE/lti/launch` |
| Public key type, Public keyset | Keyset URL, `https://YOUR-SITE/lti/jwks` |
| Initiate login URL | `https://YOUR-SITE/lti/login` |
| Redirection URI(s) | `https://YOUR-SITE/lti/launch` |
| Supports Deep Linking | yes |
| IMS LTI Assignment and Grade Services | use this service for grade sync and column management |
| Share launcher's name with tool | always (for the teacher's result list) |
| Accept grades from the tool | always |

Save, then open the tool settings again and copy the **Client ID**. Open `https://YOUR-SITE/lti/connect/YOUR-REGISTRATION-KEY`, and enter the address of Moodle and the client ID.

For a platform other than Moodle, put its addresses into `LTI_PLATFORMS` instead:

```json
[{"issuer":"https://moodle.example.edu","client_id":"abc123",
  "auth_url":"https://moodle.example.edu/mod/lti/auth.php",
  "token_url":"https://moodle.example.edu/mod/lti/token.php",
  "jwks_url":"https://moodle.example.edu/mod/lti/certs.php"}]
```

## Make an assignment (teachers)

In the course, add an activity "Design Desk" (or "External tool") and press **Select content**. Choose the cases, the number of random studies, the threshold and the attempts, and save.

You can also type the settings into **Custom parameters**, one per line:

| Parameter | Meaning | Default |
|---|---|---|
| `cases` | fixed cases, separated by commas | none |
| `random` | number of random studies, 0 to 12 | 3 if there are no cases |
| `methods` | methods for random studies: `choose, adjust, rct, cluster, did, rd, iv, survey, qual` | all |
| `fields` | `cs`, `econ`, `ped` | all |
| `threshold` | points needed, 50 to 95 | 70 |
| `attempts` | attempts per study, 1 to 10 | 4 |
| `grading` | `accepted`: share of accepted studies; `score`: average of the best scores | `accepted` |

Case names: `assistant, classsize, minwage, merit, attend, college, poll, tutoring, review, draft, helpdesk, homework`.

The grade goes to Moodle after every attempt. If Moodle does not answer, the site tries again every five minutes. Teachers who open the activity see the results of all students and can download them as CSV.

## What has been tested

The tests cover the scoring (all cases and thousands of random studies) and the full LTI exchange with a stand-in for Moodle: registration, launch, deep linking, grades, and refused forged or repeated launches. **It has not been tested with a real Moodle site yet.** Try it with a test course and a test student first.

## Change the demo lesson

The text, questions and answers are in `public/demo/deck.json`. To record the voice again (needs an NVIDIA GPU, Python and ffmpeg):

```
pip install chatterbox-tts openai-whisper
python tools/demo_voice.py reference.wav            # parts without a recording
python tools/demo_voice.py reference.wav where,q2   # only these parts
```

`reference.wav` is about 10 to 20 seconds of one speaker. Use only a voice you have permission to copy. Parts without a recording still play with captions.

`public/vendor/three.js` is a bundle of the parts of three.js 0.187.0 that the speaker needs.

## Files

| Folder | Content |
|---|---|
| `engine/` | cases, random studies and scoring |
| `server/` | web server, database, LTI; `worker.js` is the start file for Cloudflare, `index.js` for Node.js |
| `public/` | pages; `public/demo/` is the lesson |
| `test/` | tests |

See [NOTICE.md](NOTICE.md) for the sources of the avatar, the voice and three.js.
