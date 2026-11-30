# Project rules

- Use semantic HTML5, modern CSS custom properties and named Grid lines, and
  vanilla JavaScript ES modules. Keep the site zero-build and inspectable.
  Do not introduce a framework, utility CSS library, or bundler.
- Keep the homepage focused on bio, research interests, selected projects,
  and recent writing. Keep the CV at `cv.html`, its PDF at
  `assets/files/cv.pdf`, and the writing index at `blog/index.html`.
- Define the light theme and Okabe–Ito colors in `assets/css/tokens.css`.
  Use Inter for UI and headings, and JetBrains Mono with tabular figures
  for code and numeric readouts. Use Google Fonts with system fallbacks
  and load KaTeX from a pinned jsDelivr URL in the article HTML. Keep
  readable equation source for offline use. Do not vendor CDN dependencies.
- Use named Grid lines for 680px prose and 1000px figures, with responsive
  gutters and prose line height of 1.72.
- Keep computation in `js/math-engine.js`, independent of browser APIs.
  Keep drawing in `js/renderer.js`, which accepts computed data. Wire
  controls, sampling, and drawing in `js/main.js`.
- Size Canvas elements in CSS pixels and scale their backing stores using
  `devicePixelRatio`. Reapply the transform and redraw when size or DPR changes.
- Use case-exact, relative URLs for local article dependencies. The export
  preserves paths under `posts/distribution-shift/` and `assets/`. Keep
  runtime asset URLs literal or teach the exporter how to verify them.
- Keep reports, chat logs, and generated bundles in the ignored
  `submission_private/` directory. The export owns only its
  `export_source/` directory and optional `export_source.zip`.
- Cap article prose at 1,200 English words. Include headings and figure
  captions. Exclude scripts, styles, code blocks, UI controls (mark custom
  groups with `data-word-count-ignore`), and `section#references`.

## Verification

- Run `python scripts/count_words.py`. It fails above 1,200 words.
- Run `python scripts/export_zip.py` to regenerate the source directory.
  Add `--zip` to also write the ZIP.
- Run `git check-ignore submission_private/test.txt`. Confirm that
  `git ls-files -- submission_private/` returns no tracked files.
- In the repository and again in the export directory, run
  `python -m http.server 8000` and open `/posts/distribution-shift/` over
  HTTP. Check the slider with pointer and keyboard, resize the figure,
  and check Canvas drawing at DPR 1 and 2. Check KaTeX online and the
  formula and font fallbacks offline. Check the main site's links once the
  CV PDF is supplied.
