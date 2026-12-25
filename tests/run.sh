#!/bin/bash
set -eu
mkdir -p .test/home dist
export HOME="$PWD/.test/home"
ps2pdf - .test/test.pdf <<'PS'
%!
/page {
  .12 .32 .30 setrgbcolor 60 730 480 44 rectfill
  .90 .65 .22 setrgbcolor 60 720 480 10 rectfill
  0 setgray /Helvetica findfont 16 scalefont setfont
  72 680 moveto show
  gsave 72 420 translate 220 140 scale
  2 2 8 [2 0 0 -2 0 2] {<005588ff>} image grestore
  showpage
} def
(A sample document from the library. Another sentence follows.) page
(The second page begins here. We have reached the end.) page
PS
echo 'showpage' | ps2pdf - .test/blank.pdf
echo "72 600 translate 200 100 scale 2 2 8 [2 0 0 -2 0 2] {<005588ff>} image showpage" | ps2pdf - .test/scan.pdf
bash build.sh
node tests/firefox.cjs
node tests/site.cjs
node tests/print-large.cjs
