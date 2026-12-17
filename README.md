<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo.svg">
    <img src="public/brand/logo-on-light.svg" alt="Talk Is Cheap" width="318">
  </picture>
</h1>

[**Open Talk Is Cheap on GitHub Pages**](https://tajmahal226.github.io/talk-is-cheap/)

Listen to pitch changes in an audio recording or review facial movement and pitch together in a video. Talk Is Cheap processes recordings in your browser. You can import SRT or WebVTT captions, jump to a line, and export a PDF summary or CSV data.

**The deception index is a simulation.** It uses playback time and clip duration alone. Neither that score nor the displayed measurements can determine whether someone is lying.

[![Talk Is Cheap showing the synthetic guide, face tracking, voice measurements and signal timeline](docs/talk-is-cheap.png)](https://tajmahal226.github.io/talk-is-cheap/)

## Voice only

[**Try the voice demo**](https://tajmahal226.github.io/talk-is-cheap/?mode=voice) or choose **Upload audio or video**. Audio files open directly in **Voice only**. Try WAV, MP3 or M4A. Support depends on your browser and the codec. For a video, check **Use only the audio from a video** to skip face tracking. You can also switch between **Video** and **Voice only** during normal video review without losing your place.

[![Talk Is Cheap showing pitch shifts, a pitch contour and an audio waveform for the synthetic guide](docs/voice-only.png)](https://tajmahal226.github.io/talk-is-cheap/?mode=voice)

- The detailed chart follows playback. Drag to seek. The lower timeline shows the full recording and supports zoom.
- Choose **Hz** for frequency or **st** for semitones relative to the median. The typical range covers the middle 80% of pitch readings. Gaps mark times without a clear pitch estimate.
- Select a highlighted rise or fall to play a short excerpt around it. The list groups nearby shifts of at least two semitones over 0.15 to 0.6 seconds. This threshold helps with navigation and has no diagnostic meaning.
- The voice PDF includes a chart and up to six of the largest shifts. The CSV includes every 50 ms sample, its distance from the median and all marked shifts. For each shift, the row at its end gives the start time, starting pitch and signed change. Missing readings are blank.
- Voice only omits the simulated index and all facial measurements.

## Run locally

Use Node.js 22.18 or later with npm. Node.js 24 is tested.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

The app opens with a 22-second guide featuring a 3D face and a synthesized voice. Select **Upload audio or video** to review a local recording. Short, well-lit H.264 MP4 files with AAC audio work well. The title menu lets you switch between the guide and the most recent recording.

- Click or drag the timeline to seek. Zoom centers on the playhead.
- The layers menu toggles the mesh, frame and tracking status.
- Press Space to play or pause, arrow keys to skip five seconds, M for audio and F for full screen.
- Open **Transcript** to import timed captions. Select a caption to seek to its start.
- **Export report** downloads a summary or the sampled readings. Unavailable readings are left blank in the CSV.

## Build and publish

```sh
npm test
npm run build
npm run preview -- --base /talk-is-cheap/ --host 127.0.0.1
```

The source lives on `main`. The production site lives on `gh-pages`. Vite builds relative asset paths so the site can run under a repository name. The build checks the contents of `dist/` before deployment. MediaPipe uses WebAssembly and loads the model from the same site.

For a first deployment, push the source to your GitHub repository on `main`, then run `npm run deploy` with Git authenticated for that repository. In **Settings → Pages**, select **Deploy from a branch**, choose **gh-pages** and **/ (root)**, and save. The deployment command tests and builds the app, then updates the static site on the remote `gh-pages` branch. For future releases, push changes to `main` and run `npm run deploy` again.

For an offline copy, run `npm run standalone`. Open the resulting `Talk-Is-Cheap.html` in current desktop Chrome or Edge. It embeds the synthetic guide, fonts, model and processing code. Some managed browsers restrict local HTML, WebAssembly or WebGL.

## Privacy and measurement limits

Talk Is Cheap processes selected media locally. Opening another recording replaces the prior selection. Reloading the page clears the current recording and measurements. The static host serves the app files and may log ordinary web requests. The app never sends recordings, captions or reports to a service. Keep personal files outside the source tree and the public directory.

- Face Landmarker estimates 478 landmarks on one face. The most prominent face can change from frame to frame. A person is never matched across shots.
- Local video frames are sampled up to 12 times per second with a maximum of 2,400 frames. Longer videos have lower temporal resolution. The synthetic guide uses its renderer’s coordinates at 15 samples per second.
- Pitch estimates use normalized autocorrelation on mono audio, with a check for energy at the estimated fundamental frequency. The search range is roughly 65 to 400 Hz. Voice only estimates pitch every 50 ms. Video mode averages available pitch samples over the preceding 0.4 seconds.
- A clean recording of one speaker works best. The app does not separate people or remove background music. Noise, music, overlapping speakers and weak fundamentals can distort readings or leave gaps. Silence has no pitch. Very long files may exceed the browser’s available memory.
- Gaze shift approximates horizontal eye rotation from iris position. Head motion measures orientation changes over roughly 0.2 seconds.
- Blink rate uses brief eyelid closures over the preceding 15 seconds, scaled to one minute. It requires at least two seconds of data and at least five samples per second. The graph shows eyelid movement.
- Lighting, cuts, camera motion and occlusion affect the estimates. The software makes no inference about a person’s mental state or intent.

## Assets and source

The speech bubble has an audio waveform cut through its center. The logo uses outlined lettering, so it works without a font installation. Download the SVG for [dark backgrounds](public/brand/logo.svg), [light backgrounds](public/brand/logo-on-light.svg), or the [standalone symbol](public/brand/symbol.svg).

The demo includes a generic 3D model, synthetic motion, speech generated with Flite, and timed captions. Its files are already built. To recreate them, use Python 3 with NumPy, a C++17 compiler named `g++`, Node.js and FFmpeg with Flite and libx264. Run `python3 scripts/make-guide.py` on a little-endian machine. The script uses the neutral mesh bundled with the MediaPipe model. `node scripts/prepare-audio.mjs` rebuilds just the audio measurements.

The app uses [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) with the [float16 version 1 model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task). Inter and JetBrains Mono are provided by Fontsource. Icons come from Lucide and custom SVG paths. jsPDF handles PDF exports. Third-party license notices are in `public/licenses/` and the build output’s `third-party-licenses.md`.
