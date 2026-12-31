# Bandstand

## Download and install

**[Download the latest Bandstand alpha for Mac](https://andneff.com/bandstand/download)** (Apple Silicon, macOS 14+)

Unzip the download, drag **Bandstand.app** to **Applications** and open it there. Bandstand checks for updates automatically when idle. You choose when to install. To check sooner, choose **Bandstand → Check for Updates…**. [Release notes and checksums](https://github.com/aneff8626/Bandstand/releases/latest)

**New in the 0.4.0 Mac alpha** — Bandstand automatically looks for Muse 2 and Muse S Athena. Use the headset button to switch devices. On Athena, open **Display settings** to explore fNIRS and heart rate. Optical estimates are experimental and can be affected by movement and fit. The Writing Decoder can compare EEG with other available headset signals.

**No headset?** Click **Click to connect headset** and choose **Try synthetic EEG** after a few seconds. Synthetic recordings demonstrate the interface and stay separate from real sessions. Experimental predictions are for exploration only.

## How the analyses work

Bandstand uses Python and NumPy for its EEG processing. The source includes [spectrum and band power calculations](analysis.py), [event-related wavelet power](ersp.py), [P300 decoding](speller.py) and [flash randomization](speller_randomization.py). See the [spectral notes](docs/spectral-statistics.md) and [speller analysis](docs/p300-speller.md) for assumptions and limits. The numerical tests use SciPy as an independent reference. Install SciPy 1.13 or later alongside the development requirements to run the full test suite.

## Windows preview

**[Download Windows x64 preview 2](https://github.com/aneff8626/Bandstand/releases/tag/v0.3.0-windows-preview.2)** — extract the entire ZIP and double-click **Launch Bandstand.cmd**. Python is bundled; WebView2 is required. This portable preview is not Windows-code-signed. See the [Windows setup and acceptance checklist](docs/windows-preview.md). Muse Bluetooth is experimental and awaiting physical headset validation. The app starts with clearly labeled synthetic EEG; choose Connect Muse to try live EEG. Across-app typing remains unavailable on Windows.

## Contributors: edit without rebuilding the app

Install the current desktop release once, clone this repository, and check out **`codex/desktop-release`**. Copy `backend.development.example.json` to the ignored `backend.json`, configure local Supabase or staging with a publishable client key, then run `python3 scripts/launch_development.py`. Quit other Bandstand windows first. The shell uses bundled Python and your checkout's web/Python code. Use `git pull --ff-only` to receive merged changes. While idle on Headset, Activity or Results, CSS refreshes in place and compatible web/Python changes reload in the same window. Recordings, fitting and open forms defer updates; no new download is needed for compatible edits.

All PRs target **`codex/desktop-release`**; releases are cut from it. Work on separate feature branches. New Python dependencies or Swift/native-interface changes need a new contributor build. [Development setup, backend configuration, and second-Mac acceptance checklist](docs/desktop-development.md).

---

A local macOS desktop app for Muse 2 and Muse S Athena EEG experiments and exploratory writing-to-EEG semantic retrieval. The self-contained development build is **Bandstand.app** (Apple Silicon, macOS 14+). Unzip the release and open it. The source checkout also supports **Muse Lab.app** and **Launch Muse Lab.command**. Participant data are stored separately.

A separate clean-Mac and physical-headset check remains required for this development release.

## Current readiness

- The native app is built and opens successfully. It uses local pipes, not a web-server port, and does not need package downloads to run on this computer.
- Bluetooth runs inside the native app so macOS associates access with Muse Lab. With existing access, it scans and connects automatically at launch. **Connect Muse** initiates setup when access is unavailable. The transport retries disconnected or stalled connections.
- Hardware verified on this Mac: live Muse EEG on TP9, AF7, AF8 and TP10 at 256 Hz, including automatic reconnection after app restart. Physical event timing and signal accuracy remain uncalibrated.
- **Preview synthetic EEG** explicitly enables a simulator. Every simulated recording and report is labeled. The app starts in live mode; it never silently substitutes synthetic EEG for a missing headset.
- Faces/cars and expertise tasks require locally imported photographic sets. Public source links and import controls are provided. No photograph pack is bundled, and no preset is claimed to be an exact replication.
- Optional accounts use Supabase. Supported completed ERP trials are uploaded automatically after explicit ERP-sharing opt-in; previous recordings stay local. Writing-decoder contributions remain disabled; writing, embeddings and personalized models stay local.

## Workflow

1. Choose ERP, time-frequency, or biofeedback. Choose a protocol and analysis electrodes.
2. Review the source-linked protocol notes, primary analysis window and artifact thresholds. Set display width and viewing distance if visual angle matters.
3. With live EEG available, inspect contact estimates and traces. The app requires recent samples. Contact warnings can be overridden in the task review; per-channel trial rejection remains active. These estimates are **not impedance measurements**.
4. Start recording. The participant display and analyst plots appear together. Escape or **End session** stops and preserves available data. Leaving the app's presentation tab stops a run if the visibility event is delivered. Gaps or interrupted presentation are flagged.
5. Export raw data/events, processed data, or a PDF. Native-app exports are saved under the private storage directory’s `exports` folder; their absolute path is shown. Saved Sessions exports the full saved session as a ZIP.

## Tasks

Time-frequency results show all four electrodes separately. Eyes-open/closed recordings alternate 12-second blocks and omit the first 2 seconds after each cue. Spectra use 2-second windows every 0.5 seconds; rejection is local to each electrode/window. A block needs at least 4 unique clean seconds per electrode. Statistical comparisons count completed blocks, not overlapping windows. Alpha (8–13 Hz), low beta (13–20 Hz), high beta (20–30 Hz), and custom bands within 2–40 Hz can be selected in setup or reviewed in results. Drag across a spectrum or use the band controls to select frequencies. Small comparison dots represent non-overlapping clean 2-second segments, including segments from otherwise ineligible blocks; means and tests still use eligible blocks. Changing the review band recalculates band-power comparisons without changing the original protocol; these comparisons are exploratory.

| Task | Built-in stimuli | Analysis / limitation |
| --- | --- | --- |
| Visual oddball | Blue/green circles; 25% targets; 800–1200 ms stimulus, 300–500 ms fixation | P300 default TP9/TP10; canonical Pz absent. Based on Krigolson 2017, with documented hardware and preprocessing changes. |
| Auditory oddball | 1000/1500 Hz; equal digital gain; 100 ms tones with 5 ms ramps; 20% targets | N1/P300 teaching adaptation. Physical SPL and audio latency are uncalibrated. This is not ERP CORE's intensity-MMN protocol. |
| Faces/cars | Import ≥20 unique images per condition | 300 ms presentations, 1100–1300 ms gaps. No scrambled controls in this adaptation. Canonical N170 sites are absent. |
| Expertise objects | Import images; choose most/least knowledgeable categories | Birds, dogs, car models, food, plants, instruments, aircraft, chess. Self-report is not an objective expertise test. |
| Flanker | Congruent/incongruent arrows; left/right key responses | Stimulus-locked N2, with accuracy and RT. Does not implement response-locked ERN. |
| Reward | Blue/green square choices; wins/losses | .60/.10 reward probability; randomized positions; feedback-locked AF7/AF8 re-referenced to TP9/TP10. Original color changes across blocks omitted. |
| Eyes open/closed | 12 s alternating blocks with tones | Alpha 8–13 Hz, all four electrodes (TP9/TP10 strongest on Muse); primary interval 2–12 s. Posterior sites absent. |
| Rest/arithmetic | Rest vs silent serial sevens | Theta 4–7 Hz, AF7/AF8; primary interval 2–8 s. Fz absent. |
| Custom conditions | User-defined labels/instructions | Configurable band/electrodes; naturalistic confounds must be controlled. No validated effect implied. |
| Biofeedback | Five math problems before/after; six 8 s rest blocks before and after (about a minute each); configurable training | Alpha feedback freezes during artifacts. Power and math accuracy/RT outcomes are reported descriptively. No causal efficacy claim. |

## Processing and statistical interpretation

- Muse 2 nominal 256 Hz, four channels TP9/AF7/AF8/TP10 in microvolts, FPz hardware reference.
- EEG packets are grouped by counter and channel; incomplete groups contain missing values. Counter gaps and wraparound are handled without copying another channel's samples.
- Sample timestamps use the first packet's receive time and nominal sample spacing, with slow bounded drift correction. **BLE transport delay remains uncalibrated.** Reconnection resets the packet clock.
- Browser frame callbacks and Web Audio output-clock estimates are mapped to host time with minimum-RTT clock pings. They are software timestamps, not photodiode/audio-loopback measurements. Raw receive timing and event timing are saved.
- Online ERP processing: causal 60 Hz notch (Q=30), first-order 0.1 Hz high-pass and second-order 30 Hz low-pass. These filters change phase/peak latency; do not treat online peaks as calibrated physiological latency. Raw EEG is retained for offline processing.
- Epoch: -200 to +800 ms; baseline -200 to 0 ms. Signal is interpolated to a common 256 Hz grid only after checking coverage and gaps. Reward trials additionally use the temporal mean as reference.
- Time-frequency: 60 Hz notched EEG; channel-local 2 s Hann windows every 0.5 s, 2–40 Hz, absolute log power. Condition differences are differences of mean log power. Welch-style band features use a periodogram over each nonoverlapping block analysis interval. No hidden baseline division.
- Artifact rules operate on raw EEG. Provisional thresholds flag large amplitude/steps, frontal blink-like changes, elevated 25–45 Hz activity, clipping, flatline, missing samples. Frontal blink flags are applied even when temporal channels are selected. ERP rejection is assessed per channel, including baseline and the primary interval, so a noisy channel does not automatically discard clean channels. No ICA or EOG/EMG validation is claimed.
- ERP display adds condition means and pointwise Student-t 95% intervals from 10 accepted trials per condition. Comparison plots show single trials, then means ± SE.
- Two-sided Welch tests compare trial-level features after every new usable trial, gated by at least 10 usable trials in both conditions (adjustable upward). Exact numeric p, t, df and thresholds for NS/*/**/*** are stored. Repeated looks are uncorrected, trials may be autocorrelated, and one participant's trials do not establish population effects. The threshold of 10 is for display, not a power calculation.
- Biofeedback uses overlapping two-second windows for display. Their summaries are descriptive and are not counted as independent inferential trials. Stable pre/post blocks provide separate features.

## Image controls

Use **Stimulus library** to import images with their publication/source and reuse terms. The importer preserves aspect ratio, fits images within 480 px, pads to 512 px, converts to grayscale and targets digital mean 0.5 and RMS contrast 0.18. It saves achieved values, clipping fraction and the original-file SHA-256. Duplicate original bytes cannot inflate exemplar counts.

These controls do not establish equality of physical luminance, spatial frequency, crop, object pose, identity, familiarity or source-study visual angle. They also do not recreate the full ERP CORE protocol. Use documented original assets for replication work. ERP CORE materials use CC BY-SA 4.0; retain required attribution when importing or redistributing.

## Files and recovery

- `data/<session-id>/continuous.csv`: raw and causal filtered samples, Unix timestamps and source label. Includes three seconds of pre-roll.
- `events.jsonl` and `events.json`: stimulus onset/offset, responses, phases, behavioral trials and timing issues.
- `session.json`: complete plan, random seed, analysis parameters, controls, timing limitations and status.
- `trial-####.npz`: raw, notched, filtered and accepted processed epochs; original relative timestamps and common grid.
- `trials.json`, `analysis.json`, processed ZIP CSVs: trial acceptance/reasons, features, mean ERP, SE, pointwise CI and TF arrays.
- `bandpower.csv`: time, training phase, power, quality status and rejection reasons.
- `report.pdf`: generated on export; simulated recordings are marked prominently.
- `data/desktop.log`: local diagnostic errors. Account credentials are sent only when you use account controls; only explicitly selected ERP trials are uploaded after consent.

Raw data and events flush during acquisition. An abrupt process termination may leave `running: true` in metadata, but previously flushed raw/event files remain. Do not interpret that field as proof a session is still recording after a crash.

## Development

Installed runtime is the existing Codex Python 3.12 distribution, exposed through `.venv` with system packages. Required libraries are listed in requirements.txt, including PyTorch and Transformers for local semantic encoding. macOS native code uses Foundation, CoreBluetooth, AppKit and WebKit; Swift command-line tools must be available to rebuild. No third-party BLE package is needed.

```sh
.venv/bin/python -m unittest discover -s tests -v
```

`server.py` is an optional loopback web frontend on port 8765 for environments that permit a listening socket. The desktop app uses `desktop_service.py` and needs no port. `build/qa/example-report.pdf` is a synthetic pipeline-test artifact, not a human recording. The 2026-10-08 release checks passed 92 Python tests and all JavaScript regression scripts. A synthetic 100-trial benchmark covered processing and raw/processed/PDF exports. These do not validate physical stimulus timing or current Bluetooth behavior.

Accounts use the production Supabase project unless a validated, git-ignored `backend.json` selects a development or staging project; there is no runtime override. A local staging stack, ordered migrations, a permission inventory and the account acceptance harness are described in `docs/milestone-1-accounts-and-consent.md`.

## Primary sources

- [Krigolson et al. 2017: Choosing MUSE](https://pmc.ncbi.nlm.nih.gov/articles/PMC5344886/)
- [ERP CORE and original materials](https://erpinfo.org/erp-core)
- [Luck: ERP CORE N170 design](https://socialsci.libretexts.org/Bookshelves/Psychology/Biological_Psychology/Applied_Event-Related_Potential_Data_Analysis_(Luck)/11%3A_EEGLAB_and_ERPLAB_Scripting/11.04%3A_Design_of_the_N170_Experiment)
- [Rossion et al. 2007: expertise and N170](https://pubmed.ncbi.nlm.nih.gov/17335400/)
- [Gärtner et al. 2015: frontal theta and arithmetic](https://pmc.ncbi.nlm.nih.gov/articles/PMC4403551/)
- [Ishii et al. 2014: rest and mental calculation](https://pmc.ncbi.nlm.nih.gov/articles/PMC4052629/)
- [Muse official hardware comparison](https://choosemuse.my.site.com/s/article/Comparing-Muse-Headbands?language=en_US)
- [Muse-LSL protocol reference](https://github.com/alexandrebarachant/muse-lsl)

## Live artifact attribution and contact display

Large EEG excursions are labeled as EEG transients or possible contact noise, not as evidence of physical movement. Live head movement uses Muse accelerometer variation (>0.035 g RMS over 0.5 seconds) or rotation (>8 degrees/s RMS). These are provisional thresholds, not a validated movement classifier. A muscle label may mention jaw clenching or facial tension as possible causes, never as a confirmed action. Clipping/flatness suppress finer EEG attribution. Trial rejection retains its conservative voltage thresholds.

The contact panel shows estimated signal quality and one-second raw peak-to-peak voltage per electrode. It does not measure impedance. Mind Monitor's developer describes its proprietary SDK horseshoe as based on raw EEG variance: https://mind-monitor.com/forums0/viewtopic.php?t=1840 . This app's estimates do not reproduce that proprietary algorithm. IMU packet scales and layout follow https://github.com/alexandrebarachant/muse-lsl/blob/master/muselsl/muse.py and constants.py.

### Channel-specific live annotations

The outer panel border is removed. Display annotations carry channel IDs and sample-clock onset/offset estimates. Local noise draws translucent boxes and red dotted segments only on affected channels; clean rows retain their colors. A probable blink gets one shared box across the four displayed channels, as a conservative display convention rather than proof of contamination at every electrode.

Live ocular labels require frontal polarity and morphology: a correlated bilateral pulse with recovery for probable blink, an opposed sustained shift for possible horizontal saccade, otherwise an unresolved eye-movement label. Muscle, clipping, flatness or missing data in either frontal channel suppresses ocular attribution. These provisional heuristics have synthetic regression tests, not EOG/eye-tracker validation. Temporal muscle and a separate frontal blink can coexist. Full-epoch trial rejection remains conservative and independent of these display labels.

Reference/ground waveforms are not decoded by this connection; they are explicitly unavailable. The reference is not reconstructed as a zero-valued EEG channel. Relevant sources: https://pmc.ncbi.nlm.nih.gov/articles/PMC3466435/ and https://www.frontiersin.org/journals/human-neuroscience/articles/10.3389/fnhum.2020.570419/full .

### Developer calibration and display behavior

Open **Developer tools → Artifact calibration**. Choose each action and record three examples. Each example has 5 s rest and 8 s action. Raw/filtered EEG (.npz), motion packets (.motion.json), action labels, signal features, rest comparison, and provisional annotations (.json) are saved in `data/developer`. Incomplete or gappy examples are flagged. Prompt times are software timestamps and requested actions are not confirmed ground truth. These files support manual revision in a later task; recording does not silently change thresholds.

The live plot runs on a continuous animation clock with a fixed 150 ms playback buffer. Developer tools shows the measured frame rate. Off-scale excursions use dotted horizontal connectors at the row edge; these are display markers, not measured flat voltages. Annotations shorter than 150 ms are hidden in the chart only. Full raw data remains available for trial rejection, and annotation updates are retained in recording exports as `artifact_annotations.jsonl`. Labels extend past event rectangles and wrap only when the plot itself is too narrow.

## Writing & EEG: temporal decoder and other-app capture

The writing workspace records text labels, edits, first-letter markers, continuous EEG and short display epochs under `data/typing/<session>/`. A separate `.context.npz` for each word holds up to 60 seconds of EEG context as 120 half-second tokens, with per-channel quality weights and relative timestamps. The history selector offers 10, 30 or 60 seconds; the inference cutoff is the first letter or one second afterward. Raw EEG is always retained.

Quality is localized to 250 ms channel segments. Missing/clipped/flat/strongly noisy segments are masked; moderate transients are downweighted. Words remain usable when at least two channels provide enough usable context, including recent context. Overlapping typing is retained and marked. A channel mask is also applied to ERP averages. This replaces the earlier rule that one bad channel or overlapping word rejected the whole trial. `scripts/reprocess_typing_context.py` rebuilds sidecars from existing raw recordings without overwriting original trial logs.

`sequence_decoder.py` implements a trainable PyTorch transformer: two causal encoder layers, four heads, 48 hidden units, learned channel embeddings, sinusoidal encodings of actual relative seconds, and channel/time masks. Every half-second token contains four temporal means, five log band-power features and a variability feature per channel. Text, app identity, key intervals and word lengths never enter this model. Model training uses AdamW with a fixed 24-epoch budget and training-only normalization; candidate vocabulary (up to 12 recurring words) is selected from training labels only. The existing ridge implementation remains a testable baseline, not the live decoder.

Live estimates require ≥30 training and ≥10 later-validation examples per candidate word across ≥8 training and ≥8 later two-minute blocks. A 60-second embargo separates training and validation contexts. The gate checks accuracy, balanced accuracy, a block-level comparison with chance/majority baselines with alpha spending across evaluations, and performance above a mask-only nuisance baseline. Low-margin and out-of-distribution estimates are withheld. These are exploratory within-writer checks; residual motor/eye/muscle and temporal confounds remain, and successful neural word decoding is not established. The checkpoint and review are local. Installed runtime: PyTorch 2.14.1.

`Typing source → Other apps on this Mac` starts a passive native event tap only after Start is clicked and existing Input Monitoring **and** Accessibility grants are confirmed. The Enable typing access button opens the required macOS settings and permission prompts; the user grants access. Start recording never opens Settings automatically. A visible menu-bar indicator provides Stop & save. Secure input, password/protected fields, terminals, password managers, unsupported field roles, clipboard/paste and modified shortcuts are skipped. No clipboard or field values are read. Focus/cursor changes cancel partial words, and the first partial word after switching fields is skipped until whitespace. Native key reconstruction cannot observe another application's autocorrect or IME replacements. Typed data stays local and capture is never enabled automatically at launch. This mode keeps recording in the background; editor-only recording stops when hidden. System access can be rechecked in the app.

[Apple event-tap documentation](https://developer.apple.com/documentation/coregraphics/cgevent/tapcreate(tap:place:options:eventsofinterest:callback:userinfo:)) · [PyTorch transformer masks](https://docs.pytorch.org/docs/stable/generated/torch.nn.Transformer) · [EEG temporal autocorrelation and evaluation](https://arxiv.org/abs/2405.17024).

## Active semantic free-writing decoder (2026-10-05)

The live path now uses `semantic_decoder.py` instead of repeated-word classification. Unprompted writing is grouped into non-overlapping 3–12-word phrases, split at punctuation, pauses over five seconds, invalid edits and recorded focus boundaries. Context features come from the first word, ending at the configured cutoff (default first-letter onset). Historical recordings without focus IDs only have session/pause boundaries available.

A frozen local `sentence-transformers/all-MiniLM-L6-v2` encoder (revision in `models/all-MiniLM-L6-v2/revision.txt`) supplies 384-dimensional targets. Text never enters the EEG predictor. A regularized linear map uses masked EEG summaries across eight time intervals, replacing the more expensive trainable transformer. Training reads each compressed context file individually. Results retrieve up to three previously recorded training phrases; they are not generated sentences or calibrated word probabilities. Unvalidated matches are labeled. Evaluation uses randomly held-out five-minute blocks with EEG-overlap exclusion, and mean-target, previous-text and mask-only baselines; the cumulative path uses a fixed randomized block split and reports exploratory scores without declaring the live model validated. No claim of neural language decoding is made.

Resource policy: 3,000 word records remain in the live display buffer, while cumulative semantic training reads every eligible archived session through a private SQLite feature/embedding cache. Training batches contain at most 64 examples; the retrieval library retains 256 candidates. One compute thread, a 1.5 GiB peak-RSS watchdog and a 180-second parent timeout bound worker use. Cached embeddings survive retries. Training attempts are at least five minutes and 100 new lifetime words apart, or explicitly requested with Update test. All raw files remain local. Evaluation uses a separate model on randomly held-out time blocks, then the live model is refit on all indexed examples. See [cumulative learning implementation and shared-learning roadmap](docs/cumulative-learning.html).

Validation: cumulative archive coverage, streaming/batch numerical equivalence, embedding-cache reuse, random-block evaluation, semantic boundary/masking, gzip roundtrip and bounded live-buffer tests, plus the existing acquisition suite. The pretrained model was downloaded once from its official Hugging Face repository and its embedding output checked locally.

### Live tentative phrase display

A provisional EEG-to-semantic model is now fitted after eight usable phrases with four distinct texts. It remains explicitly unvalidated. Live matches refresh once per second from the trailing EEG context, with three retrieved alternatives and cosine similarities. They are earlier writing excerpts, not generated next sentences. Held-out validation still uses a separate earlier/later split and is never replaced with training accuracy. Continuous sliding-window inference is exploratory and differs from the word-onset evaluation distribution. Poor-quality/out-of-distribution EEG abstains.


## Bandstand privacy and accounts (implementation status)

Private recordings are stored outside the code folder. `BANDSTAND_DATA_DIR` or ignored `local-settings.json` can override the default `~/Library/Application Support/Bandstand/data`. Keep local settings, recordings, logs, exports, imported stimuli, personalized models and phrase banks out of source releases. Local files are not application-encrypted.

Enrollment supports optional Supabase email/password accounts. Passwords are never intentionally persisted by Bandstand; access tokens are held in process memory and optional refresh tokens are stored in macOS Keychain. The authentication client sends only allowlisted credentials to the fixed project endpoint and does not follow redirects. Local recording does not require an account. Account deletion removes the signed-in cloud account and its consent row; local recordings remain. Provider backups are not erased immediately.

ERP consent is enforced in Supabase and selected numeric ERP trials can be shared. Shared decoder contributions remain disabled. There is no secure aggregation or differential privacy implementation yet. Do not upload personal decoder files: they may contain readable phrase libraries. Backup expiration policy must be finalized before research enrollment is released.

`hosting/` is a minimal coordinator deployment scaffold. Build only that directory as the Docker context. `/health` reports readiness; all POST requests are rejected. It is not a functioning federated training service.

Run `python scripts/audit_release.py` to construct and scan the explicit source review bundle. This checks selected text and credential patterns, not every possible source of sensitive information. Review dependencies, licensing and package assets before public release.

### Accounts and email delivery

GitHub hosts source and a static information site. Supabase handles authentication. Account creation, sign-in and password recovery are inside the local app. Recovery accepts an emailed recovery code, or a copied unopened Supabase recovery link. The local service validates the recovery proof with Supabase before updating the password. Do not enter passwords on GitHub Pages. The old standalone password page is not part of the release.

Custom SMTP must be configured in Supabase before inviting participants. Its default service restricts email delivery to project team addresses. Configure recovery emails to show `{{ .Token }}` for convenient in-app entry. Keep email verification enabled. SMTP credentials belong only in Supabase settings. Actual email confirmation, recovery, expired/reused links and delivery still need a designated test account. Automated tests use synthetic values and mocked requests.

ERP uploads and cloud consent synchronization are enabled. Protected shared decoder learning is not implemented. Supabase cannot recover lost local recordings or a lost email inbox. Provider backup retention must be defined before sharing opens.

## License and contact

Bandstand source is MIT licensed, copyright 2026 Andrew Neff. Research contact: aneff8626@gmail.com. Downloaded models and imported stimulus sets retain their own licenses.

For a fresh source checkout, create `.venv` with Python 3.12 and install `requirements.txt`. The writing semantic encoder needs the pinned public model downloaded by scripts/prepare_public_model.py; model weights are bundled in the app release, not the source repository. Use a signed app release. The launch script does not rebuild native executables; release builds require a persistent signing certificate. A clean-machine installation test remains pending.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
zsh "Launch Muse Lab.command"
```

The source release is not a signed or notarized installer. macOS Bluetooth, Accessibility and Input Monitoring prompts must be handled by the participant. Do not disable system security protections.

## Accounts and sharing

Sign-in, signup, email confirmation, password recovery, Account, and Data Sharing Settings are separate dialogs. Every dialog has a close button. Remembered sign-in stores a rotating refresh token in macOS Keychain, never a password. New Supabase confirmation and recovery emails contain codes entered in the app.

ERP sharing is manual and opt-in: choose a completed live visual oddball, auditory oddball, flanker or reward recording. Only protocol ID, numerical condition IDs, relative sample times, channel acceptance and processed waveforms leave the computer. Supabase links these records to the account. Other participants cannot read them; project administrators can. Sharing is not anonymous. Turning sharing off blocks new uploads; delete shared copies separately. Account deletion also deletes shared copies, subject to provider backup retention.

The writing decoder is an experimental local EEG-to-embedding model plus phrase retrieval; it is not a validated general-purpose intended-communication decoder. Shared training, secure aggregation, differential privacy, cohort management and shared model distribution are NOT implemented. The contribution choice records interest only.

## Build a distributable app

On Apple Silicon with Python 3.12 and Swift command-line tools:

```sh
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/prepare_public_model.py
.venv/bin/python scripts/build_desktop.py
```

The builder expects a relocatable Python base installation and includes the dependency closure and the public all-MiniLM-L6-v2 encoder at revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`. It verifies upstream model hashes. The model card declares Apache 2.0; its license and dependency license files are included. Personal checkpoints are never included. The generated bundle manifest records file hashes.

The source publication audit uses three checks: an explicit file allowlist, secret/identity pattern scanning, and exact comparison with local private text without printing that text. Passing these is evidence for the selected source bundle, not a guarantee that every possible identifier has been detected.


## Writing decoder setup (0.2.2)

1. Download the Apple Silicon app archive, unzip it, and place Bandstand.app in Applications. Quit older copies before opening it.
2. Connect your headset. In Writing decoder, grant Accessibility and Input Monitoring through the app's named settings button. Quit and reopen if macOS requests it. The app displays each permission separately.
3. For Google Docs in Chrome, open **Tools → Accessibility** and enable **screen reader support** and **braille support**. Return to the document body. These settings expose its focused editor to local capture.
4. Start recording, type a sentence ending with a space, and check that words increase. Stop & save, reopen, and confirm the session is retained.

Password/protected fields, Secure Input, and foreground terminal apps pause capture. Ordinary open terminal windows do not prevent capture elsewhere. Only new keystrokes are recorded; pasted or existing document contents are not collected by the native monitor.

Updates must keep the bundle identifier and Developer ID team identity. The signed executable update was tested locally: Accessibility and Input Monitoring stayed allowed. Users migrating from older ad-hoc builds may need a one-time permission replacement. This does not establish behavior on a fresh Mac; Nideesh should run the checklist above and report the exact permission/status text if blocked.

### Continuous writing storage
Typing is autosaved locally in each session's `events.jsonl` as an ordered stream of edits, timestamps, application identifiers and focus boundaries, independent of semantic phrase boundaries. Backspaces remain explicit edit operations. Completed word records are saved separately in `trials.jsonl`; phrase grouping can be recomputed later. The event stream is flushed on every event and synced to disk at completed words, focus boundaries, stop, and at most once per second during other incoming events. Completed processed trials are also synced. Abrupt power loss may lose the unsynced tail; a truncated final JSONL line can be ignored during recovery.

This is newly captured typing, not a copy of the document: existing text, paste, protected fields, autocorrection and unsupported edits may be absent. Keep app/focus boundaries when reconstructing text rather than joining unrelated documents. Older sessions retain their existing logs; missing historical boundaries cannot be recovered. All writing stays in private local storage.

### Public self-disclosure
Under Time–frequency → All paradigms, this exploratory task runs four 30-second blocks (ABBA or BAAB), with live on-screen answers, Enter to advance and Skip. The audience must be able to see the participant display; this does not publish answers online. Text is not saved by this task; timing, response length and skip markers are retained locally. Personal and impersonal conditions use non-overlapping 2-second clips for an explicitly labeled exploratory Welch comparison; correlated clips can overstate evidence. Channel-local artifact rejection remains active. Movement reminders use headset motion detection with a cooldown.


## Personal workspaces prototype (October 2026)

The shared headset panel now serves three areas: Personal Insights, Growth Activities, and Learn About Your Brain. Personal Insights contains the existing writing decoder, scored IPIP Extraversion and Big Five questionnaires, nine original Enneagram-inspired reflection prompts, and a one-minute EEG profile. Enneagram prompts are unvalidated reflections, not a type classifier.

Growth Activities provides Find Your Reset (three randomly ordered 45-second activities, each preceded by a 30-second eyes-open baseline) and 2-minute eyes-open meditation following a 30-second baseline. Two-second nonoverlapping EEG clips are checked per electrode. Each clip is autosaved. Results show per-electrode theta, alpha, low-beta, and high-beta power. Reset ranks average absolute spectral change from the preceding baseline, requiring at least five usable clips per electrode in each phase. A larger change does not establish a better state or clinical benefit. There are no inferential p-values for this short within-person comparison.

Personal activity files are under the configured private data directory, in `personal/`. They contain questionnaire answers/scores and timestamped spectral features with rejection reasons; these activity files also keep the raw EEG recorded during each activity (typically a few MB per activity). Existing research and writing storage is unchanged. Interrupted activity files are recovered as partial results. New optional local personalization settings default off and include explicit disclosure about cross-activity writing data. No personal-insight, writing, embedding, or model-weight upload is enabled by this prototype. Research contribution is interest only; ERP sharing retains its existing separate consent.

Scientific limitation: no verified Muse-compatible individual EEG-to-extraversion prediction model is included. More recordings do not automatically validate such a model. Questionnaire scores are not EEG estimates or calibrated probabilities. Future cross-activity predictive training needs an explicit model, participant-separated validation, and an implemented protected sharing protocol before contribution can be enabled.

Validation: Python regression suite, existing JavaScript regression scripts, isolated synthetic EEG and browser checks of questionnaire saving, activity recording/stopping, history, and navigation. Physical-headset performance requires a subsequent real-device check.

Questionnaires now require an active EEG stream. Raw four-channel EEG is saved locally as gzip JSONL, linked by recording ID to question/answer timestamps and scores. Questionnaires stop on sustained signal loss and cannot finalize without fresh EEG; partial records are retained. These recordings do not establish an EEG personality classifier. The research picker starts with no type selected; each paradigm card provides Advanced and expected-results controls.

### Messaging response and focused activity screens
Introversion/extraversion begins with 60 seconds browsing messages and 60 seconds composing/sending a participant-chosen message. Bandstand does not send messages or capture their content in this activity. A short cue marks phase changes. Local raw EEG, per-channel spectral clips, montage metadata and optional effort/social-ease ratings are retained. The subsequent Extraversion questionnaire links to that recording ID. These paired records support later validation; no automatic trait-model improvement is claimed.

The initial psychological hypothesis concerns possible mental effort, motivated by frontal-theta workload research (https://pubmed.ncbi.nlm.nih.gov/35128686/). Both AF7 and AF8 need ten usable clips in each phase. Concordant changes exceeding 0.5 dB produce explicitly ultra-tentative wording; that cutoff is an unvalidated display heuristic, not statistical significance or probability. Muse montage differences, eye activity, typing and fixed task order limit interpretation. EEG-only extraversion classification remains unsupported (https://doi.org/10.1002/per.2197).

Growth activities use a separate full-window recording screen, with Stop & save and Escape. Questionnaire sections flow vertically without sticky positioning so signal and results cannot overlap. The sidebar uses a left chevron when expanded and a menu icon when collapsed.

Personal activity screens and questionnaires include live per-electrode band-power trends (last 30 two-second clips), frequency selection, gaps for rejected channels, and a baseline reference when available. Meditation defaults to alpha; messaging and questionnaires to theta. These are measured EEG features, not validated psychology scores. Headset setup collapses when experiments, personal activities or writing recordings end. Collapsed navigation retains the menu and Account icons.

Writing decoder Activity setup offers **Write in Bandstand app** (local editor, no system typing permissions) and **Write across all apps** (desktop capture with macOS permissions). Choose before recording; stop to switch modes. Both use local EEG-linked word events and autosaving. Contributor acceptance work is listed in [the handoff](docs/contributor-handoff.html).

### Matrix reasoning test

The optional MaRs-IB short test provides a live **reference-sample reasoning estimate**, not a validated full-scale IQ score. Its EEG comparison is a clearly labeled synthetic demonstration. [Methods and limitations](docs/matrix-reasoning.md). **License exception:** the original matrix stimulus images are [CC BY-NC 3.0](docs/matrix-stimulus-license.md), not MIT; commercial use requires permission or replacement images.

Original Bandstand pilot puzzles are now randomly interspersed, with responses saved separately for future calibration. They do not affect the reference percentile. [Original-bank design, local inventory and validation plan](docs/matrix-original-bank.md). The mixed app still contains noncommercial MaRs-IB assets.

### Desktop update work

See [desktop updates and release ownership](docs/desktop-updates.md) for the tested implementation, signing boundary and remaining activation checks. Published Mac builds 400 and newer include **Bandstand → Check for Updates…**. Updates require your choice to download/install and relaunch; they do not silently install on opening.
