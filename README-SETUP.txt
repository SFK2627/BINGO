EVENT LIVE V13 — RAFFLE, CHRISTMAS GIFT EXCHANGE + BINGO
=======================================================

START HERE
1. Extract the entire ZIP into a new folder.
2. Keep the HTML, CSS, JavaScript and audio folder together.
3. Open index.html. Choose Raffle, Play Bingo or Monito / Monita.
4. Raffle: open Setup, paste names or generate numbers, and set winner targets.
5. Gift exchange: open Setup and paste one distinct participant name per line.

No npm installation or build step is required. For a hosted copy, upload the
whole extracted folder, including all scripts, stylesheets and audio files.
The Monito page can also be opened directly with monito.html.

To move an existing event, export Save session in the old version and load that
JSON file in the corresponding V13 page. Older raffle setup/session files and
V12 gift-exchange files remain supported. Browser autosave may differ between
folders, browsers and website origins; exported files are portable.

NEW IN V13: CHRISTMAS MONITO / MONITA
The home page now has a direct Monito / Monita card. The gift page uses English
labels, instructions and dialogs:
- LEFT: GIVER — the person giving the gift.
- RIGHT: RECIPIENT — the person receiving it.

The page has forest-green, cranberry, cream and gold themes, serif headings,
edge garlands and warm lights. Gifts shake, open and sparkle as names appear.
A gentle snowfall effect can be switched off with Snow. The snow pauses while
the page is hidden, and reduced-motion preferences use a still decoration.
Light/dark themes and fullscreen remain available.

Setup accepts pasted names, one per line, or a saved TXT file. Use at least two
different names. People with the same first name need surnames or other distinct
labels. Names are trimmed and compared without letter-case differences. User
names, event titles and subtitles are not translated.

Pairing modes:
1. Separate: click DRAW GIVER, then DRAW RECIPIENT. Review the pair and click
   Next pair before drawing the next two roles.
2. Continuous: draw the first giver and recipient. Next pair carries that
   recipient to the LEFT as the next giver. Then draw only the next recipient.
   For example: Ana -> Ben -> Cara -> Dan -> Ana.

Everyone gives once and receives once. Nobody draws themselves. Continuous
mode reserves the first giver as the final recipient so the chain includes
every participant. Separate mode avoids leaving the last participant assigned
to themselves. The last eligible recipient still opens on the host's click.

Each draw is saved before its animation so refreshing never rerolls a committed
selection. Completed pairs remain in paged history. Undo reopens the most recent
recipient selection with its giver retained. Changes to the roster or pairing
mode after selections use a centered app-styled confirmation before restarting.

CHRISTMAS SOUND
This page has a new, original Christmas-style instrumental score:
- Celesta melody, bells, warm string-style chords and plucked bass.
- Continuous background music.
- A draw buildup with a rising flourish.
- A gift-name reveal cue and a separate final-exchange fanfare.

Effects and music have separate volume sliders and enable switches. Use Preview
music, Preview draw or Preview reveal to hear them. Slider changes adjust the
current sound immediately instead of restarting it. Stop previews ends the
settings preview; the main-page Stop sound button stops all music and effects.

Music starts on a Draw click or an explicit preview. It can continue between
pairs and becomes quieter during the draw/reveal. Closing settings cancels
preview playback. Loading a file or opening the page does not autoplay music.
All five new WAV files are bundled for offline use. There is no static/noise
layer or downloaded carol recording. See audio/CHRISTMAS-SOURCES.txt.

GIFT FILES
Save / load contains:
- Save setup: event, roster and rules for a new exchange.
- Save session: setup, completed pairs and a pending giver.
- Save / load names: plain text, one name per line.
- Export pairs: CSV with all revealed givers and recipients.

Gift files load in Monito / Monita. Raffle files load in Raffle. New clears the
current exchange after confirmation; exported files stay available.

NEW IN V13: ONE DUCK RACE FOR THE ENTIRE ROUND
All ducks start stationary, with their beaks aligned at the left start line.
Only after the race begins do they spread across the shared river, weave and
overtake. There are no lanes. Paddling, body movement, ripples and wakes animate
together. Entry labels remain attached to the same duck.

Winners per round is now the FIRST N finishers in one continuous race.
Example: 6 per round, 18 overall = three races, with six winners in each.
The button says START RACE · FIRST 6 WIN. Click once and let that race finish.
No extra draw click is needed for the second through sixth finisher.

The ordered winners are selected once from the entire eligible pool before
animation. The same selected entries cross in that exact order; redraw/resize
does not reroll the result. No participant repeats within one race. When repeat
winners are enabled, an entry may win again in a later round. If the pool is
smaller than the requested group, the round uses the number of distinct entries
available. The final round also respects the remaining overall target.

Finishers are saved as they cross. The group appears in a large center reveal,
then moves into the winners tray. The next round starts only with the host's
click. Undo round returns every winner from that run to its original field.

NEW IN V13: LAST N BALLS STANDING
Winners per round is now the number of actual survivors in one physical game.
Example: 4 per round = play once until exactly four balls remain inside.
Those four are the winners. There is no separate draw for each survivor.

One rigid ring turns clockwise with a fixed-size opening. The opening never
grows. Ball-to-ball impacts, wall bounces and the rounded opening endpoints
determine exits. Surviving balls freeze at the exact target count, including
when multiple exits occur within the same simulation step.

Escaped balls stay solid and keep moving until their entire disc is outside
the arena. They do not fade or vanish on a timer. Winners are saved as soon as
the target is reached, then revealed after outgoing balls clear the viewport.
If the winner target equals the field size, the entire field wins.

Circle has a natural physical finish, not a countdown; its duration varies.
The clean tonal collision sounds and continuous score from V11 remain.
Other modes keep their configurable animation duration.

NEW IN V13: MATCHING WINNER APPEARANCE
The actual winning entry keeps its name/number, game artwork and color across
the large reveal, round tray, winner details, History and saved session:
- Duck Race: the same duck design and duck color, with finishing rank.
- Last Ball Standing: the actual survivor's ball color.
- Bingo Ball Draw: the selected mixing ball's color.
- Wheel: the selected wheel segment's color.
- Line Elimination: the surviving card's color.
- Dual Raffle: participant and prize keep their own selected segment colors.

Grouped reveals show up to six entries at once. Larger groups use pages and
stay open until Show in winners is clicked. Long labels wrap/fit inside the
artwork; clicking a winner also opens its full name and prize in Details.
V13 sessions retain appearance metadata. Older records without that metadata
load with compatible default artwork; their original colors were not saved.

RAFFLE CONTROLS AND DUAL RAFFLE
For Wheel, Bingo Ball Draw, Line Elimination and Dual Raffle, manual draw remains
one click per selection. Auto round is optional for these modes and completes
only the current round. Duck/Circle instead complete one group in one run.

Winners per round controls the group. Overall winner target controls the event.
The stage keeps completed winners until the next round. Groups above six have
paged winner trays and complete records in History.

Dual Raffle has separate NAME/NUMBER and PRIZE panels. Choose participant first,
prize first or both together. The button identifies the next selection.
A first selection stays locked; a completed pair consumes one prize and counts
as one winner. Prize inventory sets the overall target. Saved sessions retain
pending selections. Center reveals show each selected side and completed pair.

BINGO BALL DRAW
The existing glass drum, tumbling balls, funnel and outlet remain. Each eligible
entry has one persistent ball. Numbers, names and leading-zero labels work.
The selected ball moves from the drum to the outlet, gets a large center
reveal, then appears in the winners tray. The latest large ball remains until
the next draw. Its color now matches the selected ball and saved result.

PARTICIPANTS, EDITING AND SAVED DATA
- Type/paste entries directly; an Excel upload is not required.
- Generate a configurable range of numbers.
- Choose original order, alphabetical order or shuffle.
- Set the event title and purpose, e.g. AGAPE — FIRST 6 TO EAT.
- Edit targets and participants while retaining already-awarded entries.
- New raffle clears the current setup after a centered app-styled confirmation.
- Files > Save setup stores reusable participants, prizes and draw settings.
- Files > Save session includes winners, remaining entries and round state.
- Setup > Save/load entries uses plain text.
- Browser presets stay in that browser; exported JSON files can be moved.

LAYOUT AND PRACTICAL SIZE LIMITS
Duck/Circle use the full-width arena and a compact winners tray. Fullscreen
preserves the large center reveal independently of tray sizing. Portrait
fullscreen uses two rows of three slots; short layouts use compact artwork.
The main stage is constrained to the viewport. Setup and History dialogs may
scroll internally to keep their controls usable.

Raffle accepts up to 10,000 entries. All eligible ducks/balls remain in their
field, but dense rosters necessarily use smaller markers and shorter labels.
Up to 32 duck labels were checked for persistent, non-overlapping placement in
compact test scenes. Thousands of full labels cannot all stay large in one
small viewport. Full results remain available in winner details and exports.
Wheel labels are omitted above 160 slices; Line features up to 24 entries while
selection still uses the full pool.

EXISTING BINGO
Play Bingo still opens the existing Bingo application. Its application file,
sound, Firebase configuration, database rules and QR code files are preserved.
The home page retains room-link redirects. Multiplayer Bingo continues to need
its existing Firebase/HTTPS setup; the raffle Bingo Ball game is separate.
Earlier setup notes remain in docs/PREVIOUS-SETUP-NOTES.txt.

VALIDATION
See docs/V13-VALIDATION.txt for the current verification scope. Checks execute
the actual game/controller/file/reveal/audio modules with native canvas and
DOM/media substitutes. They cover grouped winners, collisions, color identity,
Undo, save/load, Christmas controls, snowfall and sound lifecycle/waveforms.
Production canvas frames were rendered and inspected.

A real-browser viewport/fullscreen and physical-speaker run was not available
in this build environment. The checks do not establish actual-device frame
rates or speaker playback. Rehearse on the presentation device before the event.

