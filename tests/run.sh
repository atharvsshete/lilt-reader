#!/bin/bash
set -eu
mkdir -p .test/home dist
export HOME="$PWD/.test/home"
echo '/Helvetica findfont 16 scalefont setfont 72 700 moveto (A sample document from the library. Another sentence follows.) show showpage /Helvetica findfont 16 scalefont setfont 72 700 moveto (The second page begins here. We have reached the end.) show showpage' | ps2pdf - .test/test.pdf
echo 'showpage' | ps2pdf - .test/blank.pdf
echo "72 600 translate 200 100 scale 2 2 8 [2 0 0 -2 0 2] {<005588ff>} image showpage" | ps2pdf - .test/scan.pdf
(cd extension && zip -qr ../dist/lilt-reader.zip .)
node tests/firefox.cjs
