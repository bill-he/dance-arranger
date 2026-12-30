# Dance arranger

[Open the arranger](https://bill-he.github.io/dance-arranger/)

Build a dance one eight-count set at a time. Play the example to see two partners trace their paths across the floor, then try your own video clips and music. Everything runs in the browser.

## Try a sequence

1. Press **Play**. The example uses eight short floor patterns and a metronome. Sets 3 and 4 form a linked turn. **Loop** repeats the whole turn.
2. Pick a set, then tap **+** on a clip. Drag sets to swap them or use **Move** to shift a group. A lock keeps a set in place. Notes stay on their musical count.
3. Choose **+ Videos** to add clips from your device. Trim each file to one eight-count move beforehand. Click a thumbnail to preview its sound or overlay it on another clip for comparison.
4. In **Music & tempo**, choose a track, enter its BPM and set the number of eights. Use a steady tempo with count one at the start of the file. The editor fits each clip to eight equal counts. The example clips also include stance labels for filtering.

**Download plan** writes one JSON file with clip references, file names and sizes, timing, notes, locks and overlays. It contains no audio or video. Check the names and notes before sharing it. To resume, select the same media on your device and choose **Open plan**. The demo works without any extra files.

Edits and undo history live in the tab. Reloading or closing it discards them. The app has no accounts, uploads, autosave or backend.

## Run locally

Serve the static files with Python 3 from the repository root.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open [localhost on port 8000](http://127.0.0.1:8000/). Use a recent browser that supports JavaScript modules and H.264 video. The app has no build step or package dependencies.

## Development

Run `node --test` with Node.js 22 or newer. The tests cover linked moves, timing, locks, undo and plan imports.

- [Sequence](docs/sequence.js) defines the plan format, validates edits and maps beats to video time.
- [Player](docs/player.js) uses the audio clock to drive two alternating videos and an optional overlay.
- [Media](docs/media.js) defines the example clips and creates local media URLs and the practice click track.
- [Editor](docs/editor.js) connects the library, sequence strip, player and dialogs.

The source and original floor-pattern examples are available under the [MIT License](LICENSE).
