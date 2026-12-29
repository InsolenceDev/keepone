# Keepone

Find exact duplicates in a folder, choose which copies to keep, and download a clean ZIP. Keepone reads files in your browser and leaves the originals untouched.

**[Open Keepone](https://insolencedev.github.io/keepone/)** · [Mobile preview](docs/mobile.png) · [How matching works](#how-matching-works)

[![Keepone comparing three identical mountain prints with different names, dates and folders](docs/preview.png)](https://insolencedev.github.io/keepone/)

## Try the print studio example

The sample has 12 files, including three copies of the same mountain poster. Keepone finds four duplicate groups. By default, seven files go into the ZIP.

1. Set **For all groups** to **Keep newest**. The mountain poster now keeps the name `Downloads/Poster 01.png`.
2. Select `Alpine pass copy.png` to keep the backup instead. The other groups keep their newest copies.
3. Open **Review files**, choose **Excluded**, and search for `Alpine`. Both excluded copies point to the backup. **Save report** records every decision as JSON.
4. Choose **Download ZIP**. The archive includes the selected copies and every unique file.

For your own collection, use **Choose folder** to preserve nested paths, or select or drop individual files. Each selection replaces the previous one. To keep identical files in several folders, choose the option below the group list that keeps every copy. On the sample poster it reads **Keep all 3 copies**.

## How matching works

The [scanner](src/core.js) groups files by size in a [web worker](src/worker.js). It skips files with unique sizes and compares pairs directly. For larger groups, it can use SHA-256 on a 32 KiB prefix and then on 1 MiB blocks to rule out differences early. **Every match gets a byte-for-byte check.** Renamed copies and empty files match. Photos with different metadata or encodings stay separate.

| Detail                   | Behavior                                                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scan                     | Up to 10,000 files per selection. Dates display in UTC. Ties favor the first listed copy.                                                                      |
| [ZIP export](src/zip.js) | Up to 256 MiB of selected file contents, stored uncompressed. Larger collections can still save a report.                                                      |
| Paths                    | Long, conflicting or incompatible names may change. Check **Adjusted paths** before exporting. Empty directories are omitted.                                  |
| Privacy                  | Files stay on your device. The ZIP keeps embedded metadata and uses a fixed entry date. The report includes names and folder paths. Check both before sharing. |

## Run and test

Use Node.js 24 and npm. The browser suite uses Edge on Windows and Chrome elsewhere. Set `BROWSER_CHANNEL=chrome` to choose Chrome on Windows.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run test:browser
npm run dev
```

Open [localhost on port 4204](http://127.0.0.1:4204/). The [unit tests](test/core.test.js) cover block boundaries, forced fingerprint matches, path collisions and ZIP round trips. The [browser tests](scripts/browser.js) open the example, change decisions, read the actual downloads and check accessibility and layout.

## Credits

[fdupes](https://github.com/adrianlopezroche/fdupes) and [Czkawka](https://github.com/qarmin/czkawka) were references for narrowing the search by file size and content. Keepone uses its own browser implementation and exports a separate archive so you can review the result before changing anything in the source folder.

Keepone uses [fflate](https://github.com/101arrowz/fflate) for ZIP writing, [Lucide](https://github.com/lucide-icons/lucide) for icons, and locally bundled [Figtree](https://github.com/erikdkennedy/figtree) and [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) via [Fontsource](https://fontsource.org/). The sample prints are [drawn locally](src/sample.js) with Canvas.

[MIT license](LICENSE) · [Bundled dependency notices](https://insolencedev.github.io/keepone/credits.txt)
