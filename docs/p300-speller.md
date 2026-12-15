# Experimental P300 speller

The 6 × 6 matrix uses eight cued calibration letters, then uncued spelling selections. Each selection presents five repetitions of all six rows and all six columns. A row or column needs at least three usable flashes; rejection is per electrode.

## Try it

Open **Activity → BCI → P300 speller → Setup → Start activity** with EEG streaming. Count flashes of each cued letter for about three minutes. After calibration, attend to any letter and press **Select a letter**, then **Add next letter** for subsequent selections. Each takes about 20 seconds. Space is the bottom-right cell. **Delete last letter** corrects output; **End & save** or Escape saves locally. Up to eight spelling selections fit in one recording. P300 spelling is excluded from automatic ERP uploads.

Flashes last 120 ms with approximately 300 ms onset intervals. Hidden display, interrupted timing or stale EEG stops the task. The analysis uses causal 0.1–30 Hz filtering and a 60 Hz notch, −200…800 ms epochs and prestimulus baseline correction. No typing, language model or intended spelling target enters predictions. Conventional successful montages often include central/parietal/posterior sites absent from Muse. See [Krusienski et al., 2006](https://pubmed.ncbi.nlm.nih.gov/16792299/). Stop if flashing is uncomfortable.

## Electrode-specific timing

For each usable electrode, calibration searches intervals of 100–400 ms duration, in 50 ms increments, within 100–800 ms after the flash. Inner whole-letter validation chooses the interval by mean within-letter target/non-target AUC. In exact ties it prefers a broader interval. These are bounded engineering search choices, not a claim that one interval is physiologically optimal. Channels without at least three viable inner folds are omitted.

The classifier uses 50 ms features within that interval and a shrinkage covariance estimate. Electrode scores are averaged for each flash using only accepted channels. Every outer held-out-letter validation fold repeats the entire inner window search and classifier fitting on the other seven calibration letters. The outer letter never influences selection. Final training uses all eight letters. Overall and per-electrode percent correctly decoded letters count unavailable predictions as incorrect; chance is 1/36. A flash classifier that always says “other” would score 83.3%, so plain flash accuracy is deliberately not the headline.

The saved voltage view compares all usable calibration flashes. Drag across the graph to select an exploratory window or click one timepoint. The selection leaves the decoder unchanged. Dragging the upper end of the vertical axis down expands the range and dragging it up contracts the range. Double-click to reset.

Temporal/channel feature selection has precedent in [spatio-temporal P300 feature-selection research](https://pmc.ncbi.nlm.nih.gov/articles/PMC3193982/). This implementation is a simpler supervised method, not a reproduction or evidence of validated Muse performance. Repeated-flash dependencies, eight-letter calibration size, overlapping ERP epochs and software-only timestamps limit interpretation. More calibration or a different feature representation may outperform the selected interval.

## Output and evidence

The default **Voltage** view retains the selected-window voltage decoder. The
reversible **Decoder evidence** mode also changes subsequent letter decoding:
it selects between 16 temporal voltage bins (0–800 ms), three log spectral-power
features (4–8, 8–13, 13–30 Hz over the same epoch), and their concatenation.
Each uses training-only scaling and per-channel LDA with 0.8 diagonal covariance
shrinkage. Channels failing epoch QC remain absent. Inner whole-letter folds
choose the family by correct letters, then AUC; separate outer held-out letters
evaluate the selection procedure. These short-epoch power features have limited
frequency resolution and are not precise narrow-band physiological measures.

Pattern evaluation starts after four complete calibration letters and runs on a
background worker, leaving the native dispatch thread available for EEG packets.
The display shows one attended/unattended score pair per held-out letter, never
resubstitution accuracy or confidence percentages. Spelling still requires eight
calibration letters and three accepted flashes per row/column. Mode switches keep
prior text; each new prediction records its mode. Saved sessions can be reviewed
with either display without rewriting raw EEG or original selections.

The P300 name does not require discrimination at exactly 300 ms. Multi-time
features have precedent in [multi-window pattern matching](https://pubmed.ncbi.nlm.nih.gov/34096888/).
[Overlap and refractory effects](https://pubmed.ncbi.nlm.nih.gov/19255462/)
limit interpretations of rapid-flash baselines. This implementation is not a
reproduction of those methods. Calibration averages weight each accepted flash equally. The approximate 95% interval uses a leave-one-letter-out jackknife when at least two letters contribute.

The main randomization test holds the EEG, rejection mask and order of row and column flashes fixed. It samples 99,999 alternative assignments of one target row and one target column per twelve-flash repetition, conditional on the same usable attended count for each electrode. The two-sided p-value counts differences at least as large in magnitude as the observed difference, adds one and divides by 100,000. Selected windows are exploratory and uncorrected. Pointwise highlights default to Benjamini–Hochberg correction across timepoints and electrodes. The test assumes exchangeable target positions under the null and fixed rejection. It cannot distinguish attention from other effects tied to the flashed lines.

Supplementary results also compares within-letter means with a paired t-test when at least three letters supply both conditions. Neither test changes the spelling classifier.

The backend owns accumulated text and a per-letter history in local session metadata. Prediction requests are idempotent by selection group. Deletion removes the last character and its displayed evidence; the original acquisition events remain in the recording. Retrying an earlier prediction does not restore a deleted letter. Results show the saved text and history, including recordings from earlier app versions when those fields exist. A calibration-only recording has no spelled word.

Each letter includes the winning row and column score gaps relative to their runners-up. These are standardized classifier evidence units, **not probabilities or confidence percentages**. Held-out calibration correct/total is displayed separately. Do not translate either into a claimed individual-letter confidence without substantially more independent calibration/evaluation data.

## UI and checks

Run is an inline workspace. Changed calibration instructions and the cued cell pulse briefly before flashes begin; animation stops during acquisition and respects reduced-motion settings. End & save returns to Results. Returning to Run starts a new speller calibration, never the generic oddball task. Spelling text persists within a session; starting a new session starts a new word.

Regression tests cover distinct electrode windows, refitting within held-out folds, insufficient data, per-channel rejection, absent target labels during spelling, accumulated text, retry/delete behavior and Results → Run routing. Simulated UI checks establish software behavior, not biological decoding performance.

## Interpretation limits

“Cued-letter flashes” means a flashed row/column contains the instructed character; attention is not measured by this label. A difference can reflect gaze, automatic visual responses, overlapping responses to later flashes, sequence/refractory effects, unequal artifact rejection or finite-sample noise. At approximately 300–320 ms between flashes, a 600–800 ms epoch contains responses to subsequent stimuli. Frontal measurements are AF7−FPz and AF8−FPz, so the reference can change waveform polarity and apparent peak timing. A negative peak alone does not identify an N400 or a P300. See [gaze study](https://pmc.ncbi.nlm.nih.gov/articles/PMC2992970/) and [stimulus-timing study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3595069/).
