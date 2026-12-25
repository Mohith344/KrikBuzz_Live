# Krikbuzz Live feature guide

[Open the live match](https://krikbuzz-live-vkwx.onrender.com/) · [Setup, API and deployment](../README.md)

These screenshots come from a local run with fictional demo accounts. Scores, chat messages, rankings and admin readings reflect that session. Gemini was disabled for the captures, so commentary and Ask display **Local**.

## Watch a match and replay an over

The **Live** indicator shows the socket is connected. The scorecard displays both teams, the batting side, score, wickets, overs and current run rate. The delivery strip includes extras. A completed match leaves its result on the scorecard as the next fixture starts.

![Scorecard with a live simulated innings, over progress and recent deliveries](screenshots/match-centre.png)

Select an over under **Ball by ball** to read deliveries oldest first. The scorecard and predictions continue updating while you read. Choose **Back to live** to return to the current over. Each delivery labels its commentary source.

![Previous over selected with commentary and a Back to live control](screenshots/replay.png)

## Sign in and make a prediction

Anyone can watch or browse rankings. Choose **Sign in**, then **New fan? Create account** for a first visit. New accounts receive the fan role.

![Sign-in dialog with email and password fields and the create-account option](screenshots/sign-in.png)

Under **Predictions**, check the innings and over shown above the choices. Select one range and choose **Submit prediction**. Each fan has one pick per over. The first delivery of the predicted over locks that choice. The final over total includes extras.

![Next-over form showing all three run ranges](screenshots/predictions.png)

## See what a pick earned

An exact range earns 10 points. A neighboring range earns 3. For example, if an over finishes with 8 runs, a **6–10** pick earns 10 points and either other range earns 3. A **0–5** pick against an **11+** result earns 0.

Scoring picks trigger an in-app notice. **View rankings** opens the standings. The close button dismisses the notice. The browser remembers acknowledged awards for that fan. Under **My predictions**, the latest 12 picks show their pending or settled result, including misses.

![Exact prediction award with ten points, the over and a link to rankings](screenshots/prediction-award.png)

![Prediction history with the picked range and its settled points](screenshots/prediction-history.png)

## Compare rankings

**Match** previews five fans. **Rankings** shows up to 50, ordered by total settled points across fixtures. Gold, silver and bronze circles mark the first three positions. Rank numbers remain visible, and the signed-in fan’s row is marked **(you)**. Ties are ordered by fan ID.

![Leaderboard showing three numbered medals, points and the signed-in fan](screenshots/leaderboard.png)

## Join match chat

Signed-in users can post up to 280 characters. Approved messages appear live, newest first. The server allows five posting attempts per fan per ten seconds. Local checks filter messages before publication, with additional review for longer or flagged posts when Gemini is configured.

![Match room with the message field, moderation mode and fan reactions](screenshots/chat.png)

## Ask about the current innings

Choose a prompt or type a question about the score, overs, target, run rate, top scorer or last ball. The response names the delivery sequence it used, so a later score change has context. The source label shows whether Gemini or local formatting supplied the answer.

![Top scorer answer with the batter, runs, innings and source delivery](screenshots/ask.png)

## Operate the match as an admin

Sign in with a provisioned admin account. After a role change, sign out and back in to refresh the header shield. Open the account menu to see **Signed in as admin**.

- **Simulate next ball** advances the shared match by one delivery and displays its sequence number.
- **Check storage and connections** shows the app database size and the size of the ball-history table including its indexes. It also shows total WebSocket connections and how many have caught up to live delivery. One fan can open several connections across tabs.
- **Refresh storage and connections** requests a new snapshot. These figures are useful when checking storage growth or reconnect behavior.

![Admin scorecard with simulation, storage readings and live connection counts](screenshots/admin.png)
