# Results design conventions

The Artifact Identification viewer supplies the shared control pattern.

- Black L-shaped brackets: major result categories (Personality, Recorded EEG,
  Calibration phase, Inference). Electrode brackets retain their electrode colors.
  Steady state and Event-related use black category brackets.
- Session name and details, star, and delete share the first line.
- Averages / Single trials on the left; trial navigation immediately follows
  Single trials. Available plot types use rounded controls on the right, followed
  by Display options. Switching plots never moves this toolbar beneath plots.
- Display options opens a right-side panel with one closing arrow. Options must
  work for the current plot; unavailable features are labeled accordingly.
- Left electrodes occupy the left column; right electrodes the right column.
  Canvas resolution follows its actual layout width after a panel opens/closes.
- Psychology estimates and recorded spectra are side by side on wide screens,
  stacked on narrow screens. Recorded spectra overlay all four electrodes.
- Survey and EEG inference are static colored legend labels. Invented EEG
  estimates use a clickable Hypothetical data label, which holds their explanation.
- Radar plots show multidimensional personality scores. Keep reasoning's actual
  percentile distribution; do not invent dimensions to fill a radar chart.
- Survey radial intervals are explicitly exploratory item-mean intervals, not
  validated personality uncertainty. Hypothetical EEG whiskers remain profile SD.
  Missing information is never replaced by a fabricated interval or score.
- P300 time-wise analysis holds out entire calibration letters at each fixed
  50 ms window. It is retrospective diagnostic evidence, not the live decoder.
  Its analysis runs in the saved-results worker; acquisition never waits for it.
